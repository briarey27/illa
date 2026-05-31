import { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

import {
  type IdempotencyStore,
  type IntakeClassifier,
  type IntakePersistence,
  type TelegramCorrectionService,
  type TelegramClient,
  type TelegramMessage,
  type TelegramUpdate,
  type UsageQuotaExceededReason,
  type UsageTracker,
  type RateLimiter,
  type UserDeletionService,
  type VoiceTranscriptionService
} from "./types.js";
import { looksLikeTelegramCorrection } from "./correction-service.js";
import { createIntakePersistenceInput, getUserTelegramId } from "./intake-mapper.js";

const telegramSecretHeader = "x-telegram-bot-api-secret-token";
const maxVoiceDurationSec = 120;
const maxVoiceFileSizeBytes = 20 * 1024 * 1024;

export type TelegramWebhookDependencies = {
  classifier: IntakeClassifier;
  correctionService: TelegramCorrectionService;
  deletionService?: UserDeletionService;
  idempotencyStore: IdempotencyStore;
  persistence: IntakePersistence;
  rateLimiter?: RateLimiter;
  telegramClient: TelegramClient;
  transcriber: VoiceTranscriptionService;
  usageTracker: UsageTracker;
};

export type TelegramWebhookOptions = {
  dependencies: TelegramWebhookDependencies;
  secretToken: string | undefined;
  allowedUserIds?: ReadonlySet<string>;
  awaitProcessing?: boolean;
};

type TelegramWebhookHeaders = {
  "x-telegram-bot-api-secret-token"?: string;
};

type TelegramWebhookRoute = {
  Body: TelegramUpdate;
  Headers: TelegramWebhookHeaders;
};

export async function registerTelegramWebhook(
  app: FastifyInstance,
  options: TelegramWebhookOptions
): Promise<void> {
  app.post<TelegramWebhookRoute>(
    "/webhooks/telegram",
    async (request, reply) => {
      const secretValidation = validateSecret(request, reply, options.secretToken);

      if (!secretValidation.ok) {
        return secretValidation.response;
      }

      const message = getProcessableMessage(request.body);

      if (!message) {
        return reply.code(202).send({
          ok: true,
          ignored: true
        });
      }

      const processing = processMessage(
        request.body,
        message,
        options.dependencies,
        options.allowedUserIds
      ).catch((error: unknown) => {
        request.log.error(
          {
            err: error,
            updateId: request.body.update_id
          },
          "Telegram intake failed"
        );
      });

      if (options.awaitProcessing) {
        await processing;
      }

      return reply.code(202).send({
        ok: true
      });
    }
  );
}

async function processMessage(
  update: TelegramUpdate,
  message: TelegramMessage,
  dependencies: TelegramWebhookDependencies,
  allowedUserIds: ReadonlySet<string> | undefined
): Promise<void> {
  const idempotencyKey = buildTelegramIdempotencyKey(update, message);

  if (await dependencies.idempotencyStore.has(idempotencyKey)) {
    return;
  }

  const envelopeValidation = validateMessageEnvelope(message);

  if (!envelopeValidation.ok) {
    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: envelopeValidation.message
    });
    await dependencies.idempotencyStore.mark(idempotencyKey);
    return;
  }

  const userTelegramId = getUserTelegramId(message);

  if (allowedUserIds && !allowedUserIds.has(userTelegramId)) {
    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: "Nuqora beta пока доступна по приглашению."
    });
    await dependencies.idempotencyStore.mark(idempotencyKey);
    return;
  }

  if (dependencies.rateLimiter) {
    const rateLimit = await dependencies.rateLimiter.check({
      key: `telegram-user:${userTelegramId}`,
      occurredAt: new Date()
    });

    if (!rateLimit.allowed) {
      await dependencies.telegramClient.sendMessage({
        chatId: message.chat.id,
        text: `Слишком много сообщений. Попробуйте ещё раз через ${rateLimit.retryAfterSec} секунд.`
      });
      await dependencies.idempotencyStore.mark(idempotencyKey);
      return;
    }
  }

  if (message.text && isDeleteMeCommand(message.text)) {
    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: "Это удалит все ваши данные Nuqora. Для подтверждения отправьте /delete_me confirm."
    });
    await dependencies.idempotencyStore.mark(idempotencyKey);
    return;
  }

  if (message.text && isDeleteMeConfirmation(message.text)) {
    await dependencies.deletionService?.deleteByTelegramId(userTelegramId);
    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: "Данные удалены."
    });
    await dependencies.idempotencyStore.mark(idempotencyKey);
    return;
  }

  const quotaReservation = await dependencies.usageTracker.reserve({
    messageCount: 1,
    occurredAt: new Date(),
    userTelegramId,
    voiceSeconds: message.voice?.duration ?? 0
  });

  if (!quotaReservation.allowed) {
    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: createQuotaExceededMessage(quotaReservation.reason)
    });
    await dependencies.idempotencyStore.mark(idempotencyKey);
    return;
  }

  const intakeText = await resolveIntakeText(message, dependencies);

  if (!intakeText.ok) {
    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: intakeText.message
    });
    await dependencies.idempotencyStore.mark(idempotencyKey);
    return;
  }

  if (intakeText.inputType === "voice") {
    await dependencies.usageTracker.logAiUsage({
      audioSeconds: intakeText.voiceDurationSec,
      estimatedCostUsd: null,
      model: getTranscriberModel(dependencies.transcriber),
      operation: "transcribe",
      provider: "openai",
      userTelegramId
    });
  }

  if (
    intakeText.inputType === "text" &&
    looksLikeTelegramCorrection(intakeText.text)
  ) {
    const correction = await dependencies.correctionService.applyCorrection({
      text: intakeText.text,
      userTelegramId
    });

    await dependencies.usageTracker.logAiUsage({
      audioSeconds: null,
      estimatedCostUsd: null,
      model: "rule-based",
      operation: "correction",
      provider: "nuqora",
      userTelegramId
    });

    await dependencies.idempotencyStore.mark(idempotencyKey);

    await dependencies.telegramClient.sendMessage({
      chatId: message.chat.id,
      text: correction
        ? `Исправил: ${correction.after.title} теперь ${correction.after.type}.`
        : "Не нашёл запись для исправления."
    });
    return;
  }

  const classifierOutput = await dependencies.classifier.classify({
    text: intakeText.text,
    userTelegramId,
    language: message.from?.language_code,
    timezone: "Europe/Amsterdam",
    defaultCurrency: "EUR"
  });

  await dependencies.usageTracker.logAiUsage({
    audioSeconds: null,
    estimatedCostUsd: null,
    model: getClassifierModel(dependencies.classifier),
    operation: "classify",
    provider: "openai",
    userTelegramId
  });

  await dependencies.persistence.createRawMessageWithEntries(
    createIntakePersistenceInput(update, message, classifierOutput, {
      inputType: intakeText.inputType,
      text: intakeText.inputType === "text" ? intakeText.text : null,
      transcribedText: intakeText.inputType === "voice" ? intakeText.text : null,
      voiceDurationSec: intakeText.voiceDurationSec
    })
  );

  await dependencies.idempotencyStore.mark(idempotencyKey);

  await dependencies.telegramClient.sendMessage({
    chatId: message.chat.id,
    text: createConfirmationMessage(classifierOutput.items.length)
  });
}

export function buildTelegramIdempotencyKey(
  update: TelegramUpdate,
  message: TelegramMessage
): string {
  return `telegram:${update.update_id}:${message.message_id}`;
}

function getProcessableMessage(update: TelegramUpdate): TelegramMessage | null {
  if (!update.message?.text && !update.message?.voice) {
    return null;
  }

  return update.message;
}

type ResolvedIntakeText =
  | {
      ok: true;
      inputType: "text";
      text: string;
      voiceDurationSec: null;
    }
  | {
      ok: true;
      inputType: "voice";
      text: string;
      voiceDurationSec: number;
    }
  | {
      ok: false;
      message: string;
    };

type MessageEnvelopeValidation =
  | {
      ok: true;
    }
  | {
      ok: false;
      message: string;
    };

function validateMessageEnvelope(
  message: TelegramMessage
): MessageEnvelopeValidation {
  if (!message.voice) {
    return {
      ok: true
    };
  }

  if (message.voice.duration > maxVoiceDurationSec) {
    return {
      ok: false,
      message: `Голосовое слишком длинное. Сейчас лимит ${maxVoiceDurationSec} секунд.`
    };
  }

  if (
    typeof message.voice.file_size === "number" &&
    message.voice.file_size > maxVoiceFileSizeBytes
  ) {
    return {
      ok: false,
      message: "Голосовой файл слишком большой. Сейчас лимит 20 MB."
    };
  }

  return {
    ok: true
  };
}

async function resolveIntakeText(
  message: TelegramMessage,
  dependencies: TelegramWebhookDependencies
): Promise<ResolvedIntakeText> {
  if (message.text) {
    return {
      ok: true,
      inputType: "text",
      text: message.text,
      voiceDurationSec: null
    };
  }

  if (!message.voice) {
    return {
      ok: false,
      message: "Не смог разобрать сообщение."
    };
  }

  const transcription = await dependencies.transcriber.transcribeVoice({
    fileId: message.voice.file_id,
    durationSec: message.voice.duration,
    fileSizeBytes: message.voice.file_size ?? null
  });

  return {
    ok: true,
    inputType: "voice",
    text: transcription.text,
    voiceDurationSec: message.voice.duration
  };
}

function validateSecret(
  request: FastifyRequest<TelegramWebhookRoute>,
  reply: FastifyReply,
  expectedSecret: string | undefined
):
  | { ok: true; response: null }
  | { ok: false; response: ReturnType<FastifyReply["send"]> } {
  if (!expectedSecret) {
    return {
      ok: false,
      response: reply.code(503).send({
        error: "telegram webhook secret is not configured"
      })
    };
  }

  if (request.headers[telegramSecretHeader] !== expectedSecret) {
    return {
      ok: false,
      response: reply.code(401).send({
        error: "invalid telegram webhook secret"
      })
    };
  }

  return {
    ok: true,
    response: null
  };
}

function createConfirmationMessage(itemCount: number): string {
  return itemCount === 1 ? "Сохранил 1 запись." : `Сохранил записей: ${itemCount}.`;
}

function createQuotaExceededMessage(reason: UsageQuotaExceededReason): string {
  return reason === "messages"
    ? "Лимит сообщений на месяц исчерпан."
    : "Лимит голосовых сообщений на месяц исчерпан.";
}

function getClassifierModel(classifier: IntakeClassifier): string {
  const model = (classifier as { model?: unknown }).model;

  return typeof model === "string" && model.length > 0 ? model : "unknown";
}

function getTranscriberModel(transcriber: VoiceTranscriptionService): string {
  const model = (transcriber as { model?: unknown }).model;

  return typeof model === "string" && model.length > 0 ? model : "unknown";
}

function isDeleteMeCommand(text: string): boolean {
  return text.trim().toLowerCase() === "/delete_me";
}

function isDeleteMeConfirmation(text: string): boolean {
  return text.trim().toLowerCase() === "/delete_me confirm";
}
