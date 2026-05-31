import { Buffer } from "node:buffer";

import { type FastifyInstance, type FastifyRequest } from "fastify";

import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE } from "@nuqora/shared";

import { type SessionUser } from "../auth/session.js";
import { mapItemToEntry } from "../telegram/intake-mapper.js";
import {
  type IntakeClassifier,
  type IntakePersistence,
  type UploadedAudioTranscriptionInput,
  type UploadedAudioTranscriptionService
} from "../telegram/types.js";

const maxUploadedAudioDurationSec = 120;
const maxUploadedAudioSizeBytes = 20 * 1024 * 1024;
const appIntakeBodyLimitBytes = 28 * 1024 * 1024;

export type AppIntakeDependencies = {
  audioTranscriber: UploadedAudioTranscriptionService;
  classifier: IntakeClassifier;
  persistence: IntakePersistence;
};

export type AppIntakeRoutesOptions = {
  dependencies: AppIntakeDependencies;
  getSessionUser: (request: FastifyRequest) => SessionUser | null;
};

type AppIntakeBody =
  | {
      inputType: "text";
      text?: string;
    }
  | {
      audioBase64?: string;
      durationSec?: number;
      inputType: "voice";
      mimeType?: string;
    };

type AppIntakeRoute = {
  Body: AppIntakeBody;
};

type ResolvedAppInput =
  | {
      inputType: "text";
      rawText: string;
      text: string;
      transcribedText: null;
      voiceDurationSec: null;
    }
  | {
      inputType: "voice";
      rawText: null;
      text: string;
      transcribedText: string;
      voiceDurationSec: number;
    };

type AppInputResolution =
  | {
      ok: true;
      value: ResolvedAppInput;
    }
  | {
      error: string;
      ok: false;
    };

type UploadedAudioResolution =
  | {
      ok: true;
      value: UploadedAudioTranscriptionInput;
    }
  | {
      error: string;
      ok: false;
    };

export async function registerAppIntakeRoutes(
  app: FastifyInstance,
  options: AppIntakeRoutesOptions
): Promise<void> {
  app.post<AppIntakeRoute>(
    "/api/intake",
    {
      bodyLimit: appIntakeBodyLimitBytes
    },
    async (request, reply) => {
      const sessionUser = options.getSessionUser(request);

      if (!sessionUser) {
        return reply.code(401).send({
          error: "authentication is required"
        });
      }

      const resolvedInput = await resolveAppInput(
        request.body,
        options.dependencies.audioTranscriber
      );

      if (!resolvedInput.ok) {
        return reply.code(400).send({
          error: resolvedInput.error
        });
      }

      const classifierOutput = await options.dependencies.classifier.classify({
        defaultCurrency: DEFAULT_CURRENCY,
        language: undefined,
        text: resolvedInput.value.text,
        timezone: DEFAULT_TIMEZONE,
        userTelegramId: sessionUser.telegramId ?? sessionUser.id
      });
      const result =
        await options.dependencies.persistence.createRawMessageWithEntries({
          entries: classifierOutput.items.map(mapItemToEntry),
          rawMessage: {
            inputType: resolvedInput.value.inputType,
            rawText: resolvedInput.value.rawText,
            source: "app",
            transcribedText: resolvedInput.value.transcribedText,
            voiceDurationSec: resolvedInput.value.voiceDurationSec
          },
          user: {
            defaultCurrency: DEFAULT_CURRENCY,
            language: classifierOutput.language,
            timezone: DEFAULT_TIMEZONE,
            userId: sessionUser.id
          }
        });

      return reply.code(201).send({
        entries: result.entries,
        rawMessage: result.rawMessage
      });
    }
  );
}

async function resolveAppInput(
  body: AppIntakeBody,
  audioTranscriber: UploadedAudioTranscriptionService
): Promise<AppInputResolution> {
  if (body.inputType === "text") {
    const text = body.text?.trim() ?? "";

    if (!text) {
      return {
        error: "text is required",
        ok: false
      };
    }

    return {
      ok: true,
      value: {
        inputType: "text",
        rawText: text,
        text,
        transcribedText: null,
        voiceDurationSec: null
      }
    };
  }

  const audioValidation = parseUploadedAudio(body);

  if (!audioValidation.ok) {
    return audioValidation;
  }

  const transcription = await audioTranscriber.transcribeUploadedAudio(
    audioValidation.value
  );
  const text = transcription.text.trim();

  if (!text) {
    return {
      error: "audio transcription is empty",
      ok: false
    };
  }

  return {
    ok: true,
    value: {
      inputType: "voice",
      rawText: null,
      text,
      transcribedText: text,
      voiceDurationSec: audioValidation.value.durationSec
    }
  };
}

function parseUploadedAudio(
  body: Extract<AppIntakeBody, { inputType: "voice" }>
): UploadedAudioResolution {
  const audioBase64 = body.audioBase64?.trim() ?? "";
  const mimeType = body.mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
  const durationSec = body.durationSec;

  if (!audioBase64) {
    return {
      error: "audioBase64 is required",
      ok: false
    };
  }

  if (!mimeType.startsWith("audio/")) {
    return {
      error: "audio mimeType must be audio/*",
      ok: false
    };
  }

  if (
    typeof durationSec !== "number" ||
    !Number.isFinite(durationSec) ||
    durationSec <= 0 ||
    durationSec > maxUploadedAudioDurationSec
  ) {
    return {
      error: "audio duration is invalid",
      ok: false
    };
  }

  if (!isLikelyBase64(audioBase64)) {
    return {
      error: "audioBase64 is invalid",
      ok: false
    };
  }

  const bytes = Buffer.from(audioBase64, "base64");

  if (bytes.byteLength === 0 || bytes.byteLength > maxUploadedAudioSizeBytes) {
    return {
      error: "audio size is invalid",
      ok: false
    };
  }

  return {
    ok: true,
    value: {
      bytes,
      durationSec,
      mimeType
    }
  };
}

function isLikelyBase64(value: string): boolean {
  return value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}
