import {
  PrismaEntriesCorrectionRepository,
  PrismaEntriesReadRepository,
  PrismaEntriesReviewRepository,
  PrismaAuthRepository,
  PrismaIntakeRepository,
  PrismaUsageQuotaRepository,
  PrismaUserDeletionRepository,
  getPrismaClient,
  type CreateRawMessageWithEntriesInput,
  type CreateRawMessageWithEntriesResult,
  type IntakeDatabaseClient
} from "@nuqora/database";
import fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

import {
  registerAppIntakeRoutes,
  type AppIntakeDependencies
} from "./app-intake/app-intake-routes.js";
import {
  registerAuthRoutes,
  type AuthIdentitySummary,
  type AuthRepository,
  type AuthUser,
  type GoogleAuthUserInput,
  type GoogleTokenVerifier,
  type TelegramAuthUserInput
} from "./auth/telegram-auth.js";
import { createGoogleTokenVerifier } from "./auth/google-token-verifier.js";
import { createSessionManager, type SessionManager } from "./auth/session.js";
import {
  registerEntriesRoutes,
  type EntriesReadRepository,
  type EntriesWriteRepository,
  type FinanceSummary,
  type FinanceSummaryInput,
  type ListEntriesInput,
  type EntryListItem
} from "./entries/entries-routes.js";
import {
  AiReviewResolutionService,
  type EntriesReviewResolver,
  type EntriesReviewRepository
} from "./entries/review-resolution.js";
import { RuleBasedTelegramCorrectionService } from "./telegram/correction-service.js";
import { InMemoryIdempotencyStore } from "./telegram/idempotency.js";
import { InMemoryRateLimiter } from "./telegram/rate-limiter.js";
import {
  createConfiguredIntakeClassifier,
  type OpenAIIntakeDiagnostic
} from "./telegram/openai-classifier.js";
import {
  createConfiguredUploadedAudioTranscriptionService,
  createConfiguredVoiceTranscriptionService
} from "./telegram/openai-transcriber.js";
import { createRedactedLoggerOptions } from "./security.js";
import {
  registerTelegramWebhook,
  type TelegramWebhookDependencies
} from "./telegram/telegram-webhook.js";
import { TelegramBotClient } from "./telegram/telegram-client.js";
import {
  type AiUsageLogInput,
  type UsageReservationInput,
  type UsageReservationResult
} from "./telegram/types.js";

export type BuildAppOptions = FastifyServerOptions & {
  appIntake?: {
    dependencies?: AppIntakeDependencies;
  };
  auth?: {
    googleTokenVerifier?: GoogleTokenVerifier;
    repository?: AuthRepository;
    sessionManager?: SessionManager | null;
    sessionSecret?: string;
    telegramBotToken?: string;
  };
  entries?: {
    allowDevAuth?: boolean;
    readRepository?: EntriesReadRepository;
    reviewResolver?: EntriesReviewResolver;
    writeRepository?: EntriesWriteRepository;
  };
  telegram?: {
    allowedUserIds?: ReadonlySet<string>;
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

class LazyPrismaEntriesReadRepository implements EntriesReadRepository {
  private repository: PrismaEntriesReadRepository | null = null;

  async listEntries(input: ListEntriesInput): Promise<EntryListItem[]> {
    return this.getRepository().then((repository) => repository.listEntries(input));
  }

  async summarizeFinance(input: FinanceSummaryInput): Promise<FinanceSummary> {
    return this.getRepository().then((repository) =>
      repository.summarizeFinance(input)
    );
  }

  private async getRepository(): Promise<PrismaEntriesReadRepository> {
    if (!this.repository) {
      this.repository = new PrismaEntriesReadRepository(await getPrismaClient());
    }

    return this.repository;
  }
}

class LazyPrismaEntriesReviewRepository implements EntriesReviewRepository {
  private repository: PrismaEntriesReviewRepository | null = null;

  async findEntryForReview(input: {
    entryId: string;
    telegramId?: string;
    userId?: string;
  }) {
    return this.getRepository().then((repository) =>
      repository.findEntryForReview(input)
    );
  }

  async resolveEntry(input: Parameters<EntriesReviewRepository["resolveEntry"]>[0]) {
    return this.getRepository().then((repository) => repository.resolveEntry(input));
  }

  private async getRepository(): Promise<PrismaEntriesReviewRepository> {
    if (!this.repository) {
      this.repository = new PrismaEntriesReviewRepository(await getPrismaClient());
    }

    return this.repository;
  }
}

class LazyPrismaUsageTracker {
  private repository: PrismaUsageQuotaRepository | null = null;

  async reserve(input: UsageReservationInput): Promise<UsageReservationResult> {
    return this.getRepository().then((repository) => repository.reserve(input));
  }

  async logAiUsage(input: AiUsageLogInput): Promise<void> {
    await this.getRepository().then((repository) => repository.logAiUsage(input));
  }

  private async getRepository(): Promise<PrismaUsageQuotaRepository> {
    if (!this.repository) {
      this.repository = new PrismaUsageQuotaRepository(await getPrismaClient());
    }

    return this.repository;
  }
}

class LazyPrismaUserDeletionService {
  private repository: PrismaUserDeletionRepository | null = null;

  async deleteByTelegramId(telegramId: string): Promise<boolean> {
    return this.getRepository().then((repository) =>
      repository.deleteByTelegramId(telegramId)
    );
  }

  private async getRepository(): Promise<PrismaUserDeletionRepository> {
    if (!this.repository) {
      this.repository = new PrismaUserDeletionRepository(await getPrismaClient());
    }

    return this.repository;
  }
}

class LazyPrismaAuthRepository implements AuthRepository {
  private repository: PrismaAuthRepository | null = null;

  async deleteAuthIdentity(input: {
    provider: string;
    userId: string;
  }): Promise<AuthIdentitySummary[]> {
    return this.getRepository().then((repository) =>
      repository.deleteAuthIdentity(input)
    );
  }

  async listAuthIdentities(userId: string): Promise<AuthIdentitySummary[]> {
    return this.getRepository().then((repository) =>
      repository.listAuthIdentities(userId)
    );
  }

  async upsertTelegramUser(input: TelegramAuthUserInput): Promise<AuthUser> {
    return this.getRepository().then((repository) =>
      repository.upsertTelegramUser(input)
    );
  }

  async upsertGoogleUser(input: GoogleAuthUserInput): Promise<AuthUser> {
    return this.getRepository().then((repository) =>
      repository.upsertGoogleUser(input)
    );
  }

  private async getRepository(): Promise<PrismaAuthRepository> {
    if (!this.repository) {
      this.repository = new PrismaAuthRepository(await getPrismaClient());
    }

    return this.repository;
  }
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const { appIntake, auth, entries, telegram, ...fastifyOptions } = options;
  const sessionManager =
    auth?.sessionManager ??
    createSessionManager(auth?.sessionSecret ?? process.env.SESSION_SECRET);
  const app = fastify({
    ...fastifyOptions,
    logger:
      fastifyOptions.logger === true
        ? createRedactedLoggerOptions()
        : fastifyOptions.logger
  });

  app.get("/health", async () => ({
    service: "nuqora-api",
    status: "ok"
  }));

  void registerAuthRoutes(app, {
    googleTokenVerifier:
      auth?.googleTokenVerifier ??
      createGoogleTokenVerifier(process.env.GOOGLE_CLIENT_ID),
    repository: auth?.repository ?? new LazyPrismaAuthRepository(),
    sessionManager,
    telegramBotToken: auth?.telegramBotToken ?? process.env.TELEGRAM_BOT_TOKEN
  });
  void registerTelegramWebhook(app, {
    allowedUserIds:
      telegram?.allowedUserIds ??
      parseTelegramAllowedUserIds(process.env.TELEGRAM_ALLOWED_USER_IDS),
    awaitProcessing: telegram?.awaitProcessing,
    dependencies: telegram?.dependencies ?? createDefaultTelegramDependencies(app),
    secretToken: telegram?.secretToken ?? process.env.TELEGRAM_WEBHOOK_SECRET
  });
  void registerAppIntakeRoutes(app, {
    dependencies:
      appIntake?.dependencies ?? createDefaultAppIntakeDependencies(app),
    getSessionUser: (request) =>
      sessionManager?.readCookie(request.headers.cookie) ?? null
  });
  void registerEntriesRoutes(app, {
    allowDevAuth: entries?.allowDevAuth ?? process.env.NODE_ENV !== "production",
    getSessionUser: (request) => sessionManager?.readCookie(request.headers.cookie) ?? null,
    readRepository: entries?.readRepository ?? createDefaultEntriesReadRepository(),
    reviewResolver:
      entries?.reviewResolver ?? createDefaultEntriesReviewResolver(app),
    writeRepository:
      entries?.writeRepository ?? createDefaultEntriesWriteRepository()
  });

  return app;
}

export function parseTelegramAllowedUserIds(
  value: string | undefined,
  requireAllowlist = process.env.NODE_ENV === "production"
): ReadonlySet<string> | undefined {
  const ids =
    value
      ?.split(/[,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean) ?? [];

  if (ids.length === 0) {
    return requireAllowlist ? new Set() : undefined;
  }

  return new Set(ids);
}

function createDefaultEntriesReadRepository(): EntriesReadRepository {
  return new LazyPrismaEntriesReadRepository();
}

function createDefaultEntriesWriteRepository(): EntriesWriteRepository {
  return {
    async deleteEntry(input) {
      const repository = new PrismaEntriesCorrectionRepository(
        await getPrismaClient()
      );

      return repository.deleteEntry(input);
    },
    async updateEntry(input) {
      const repository = new PrismaEntriesCorrectionRepository(
        await getPrismaClient()
      );

      return repository.updateEntry(input);
    }
  };
}

function createDefaultEntriesReviewResolver(
  app: FastifyInstance
): EntriesReviewResolver {
  return new AiReviewResolutionService(
    new LazyPrismaEntriesReviewRepository(),
    createConfiguredIntakeClassifier({
      onDiagnostic: (diagnostic) => logOpenAIIntakeDiagnostic(app, diagnostic)
    })
  );
}

function createDefaultTelegramDependencies(app: FastifyInstance): TelegramWebhookDependencies {
  const entriesReadRepository = createDefaultEntriesReadRepository();
  const entriesWriteRepository = createDefaultEntriesWriteRepository();

  return {
    classifier: createConfiguredIntakeClassifier({
      onDiagnostic: (diagnostic) => logOpenAIIntakeDiagnostic(app, diagnostic)
    }),
    correctionService: new RuleBasedTelegramCorrectionService(
      entriesReadRepository,
      entriesWriteRepository
    ),
    deletionService: new LazyPrismaUserDeletionService(),
    idempotencyStore: new InMemoryIdempotencyStore(),
    persistence: new LazyPrismaIntakePersistence(),
    rateLimiter: new InMemoryRateLimiter({
      limit: 30,
      windowMs: 60_000
    }),
    telegramClient: new TelegramBotClient(process.env.TELEGRAM_BOT_TOKEN),
    transcriber: createConfiguredVoiceTranscriptionService(),
    usageTracker: new LazyPrismaUsageTracker()
  };
}

function createDefaultAppIntakeDependencies(
  app: FastifyInstance
): AppIntakeDependencies {
  return {
    audioTranscriber: createConfiguredUploadedAudioTranscriptionService(),
    classifier: createConfiguredIntakeClassifier({
      onDiagnostic: (diagnostic) => logOpenAIIntakeDiagnostic(app, diagnostic)
    }),
    persistence: new LazyPrismaIntakePersistence()
  };
}

function logOpenAIIntakeDiagnostic(
  app: FastifyInstance,
  diagnostic: OpenAIIntakeDiagnostic
): void {
  app.log.warn(
    {
      diagnostic
    },
    "OpenAI intake classifier diagnostic"
  );
}
