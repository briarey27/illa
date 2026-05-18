import { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

import {
  type IdempotencyStore,
  type IntakeClassifier,
  type IntakePersistence,
  type TelegramClient,
  type TelegramMessage,
  type TelegramUpdate
} from "./types.js";
import { createIntakePersistenceInput, getUserTelegramId } from "./intake-mapper.js";

const telegramSecretHeader = "x-telegram-bot-api-secret-token";

export type TelegramWebhookDependencies = {
  classifier: IntakeClassifier;
  idempotencyStore: IdempotencyStore;
  persistence: IntakePersistence;
  telegramClient: TelegramClient;
};

export type TelegramWebhookOptions = {
  dependencies: TelegramWebhookDependencies;
  secretToken: string | undefined;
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

      const message = getTextMessage(request.body);

      if (!message) {
        return reply.code(202).send({
          ok: true,
          ignored: true
        });
      }

      const processing = processTextMessage(
        request.body,
        message,
        options.dependencies
      ).catch((error: unknown) => {
        request.log.error(
          {
            err: error,
            updateId: request.body.update_id
          },
          "Telegram text intake failed"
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

async function processTextMessage(
  update: TelegramUpdate,
  message: TelegramMessage,
  dependencies: TelegramWebhookDependencies
): Promise<void> {
  const idempotencyKey = buildTelegramIdempotencyKey(update, message);

  if (await dependencies.idempotencyStore.has(idempotencyKey)) {
    return;
  }

  const classifierOutput = await dependencies.classifier.classify({
    text: message.text ?? "",
    userTelegramId: getUserTelegramId(message),
    language: message.from?.language_code,
    timezone: "Europe/Amsterdam",
    defaultCurrency: "EUR"
  });

  await dependencies.persistence.createRawMessageWithEntries(
    createIntakePersistenceInput(update, message, classifierOutput)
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

function getTextMessage(update: TelegramUpdate): TelegramMessage | null {
  if (!update.message?.text) {
    return null;
  }

  return update.message;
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
