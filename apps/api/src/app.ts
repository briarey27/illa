import {
  PrismaIntakeRepository,
  getPrismaClient,
  type CreateRawMessageWithEntriesInput,
  type CreateRawMessageWithEntriesResult,
  type IntakeDatabaseClient
} from "@illa/database";
import fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

import { FallbackIntakeClassifier } from "./telegram/classifier.js";
import { InMemoryIdempotencyStore } from "./telegram/idempotency.js";
import {
  registerTelegramWebhook,
  type TelegramWebhookDependencies
} from "./telegram/telegram-webhook.js";
import { TelegramBotClient } from "./telegram/telegram-client.js";
import { type VoiceTranscriptionInput, type VoiceTranscriptionResult } from "./telegram/types.js";

export type BuildAppOptions = FastifyServerOptions & {
  telegram?: {
    awaitProcessing?: boolean;
    dependencies?: TelegramWebhookDependencies;
    secretToken?: string;
  };
};

class LazyPrismaIntakePersistence {
  private repository: PrismaIntakeRepository | null = null;

  async createRawMessageWithEntries(
    input: CreateRawMessageWithEntriesInput
  ): Promise<CreateRawMessageWithEntriesResult> {
    if (!this.repository) {
      this.repository = new PrismaIntakeRepository(
        (await getPrismaClient()) as IntakeDatabaseClient
      );
    }

    return this.repository.createRawMessageWithEntries(input);
  }
}

class UnconfiguredVoiceTranscriptionService {
  async transcribeVoice(_input: VoiceTranscriptionInput): Promise<VoiceTranscriptionResult> {
    throw new Error("Voice transcription service is not configured");
  }
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const { telegram, ...fastifyOptions } = options;
  const app = fastify(fastifyOptions);

  app.get("/health", async () => ({
    service: "illa-api",
    status: "ok"
  }));

  void registerTelegramWebhook(app, {
    awaitProcessing: telegram?.awaitProcessing,
    dependencies: telegram?.dependencies ?? createDefaultTelegramDependencies(),
    secretToken: telegram?.secretToken ?? process.env.TELEGRAM_WEBHOOK_SECRET
  });

  return app;
}

function createDefaultTelegramDependencies(): TelegramWebhookDependencies {
  return {
    classifier: new FallbackIntakeClassifier(),
    idempotencyStore: new InMemoryIdempotencyStore(),
    persistence: new LazyPrismaIntakePersistence(),
    telegramClient: new TelegramBotClient(process.env.TELEGRAM_BOT_TOKEN),
    transcriber: new UnconfiguredVoiceTranscriptionService()
  };
}
