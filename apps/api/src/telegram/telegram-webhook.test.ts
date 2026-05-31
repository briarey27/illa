import {
  type CreateRawMessageWithEntriesInput,
  type CreateRawMessageWithEntriesResult
} from "@nuqora/database";
import { type IntakeOutput } from "@nuqora/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../app.js";
import { InMemoryIdempotencyStore } from "./idempotency.js";
import {
  type IntakeClassifier,
  type IntakePersistence,
  type RateLimiter,
  type TelegramCorrectionService,
  type UsageTracker,
  type UserDeletionService,
  type VoiceTranscriptionService,
  type TelegramClient,
  type TelegramUpdate
} from "./types.js";

const secretToken = "test-secret";

function createClassifierOutput(): IntakeOutput {
  return {
    schema_version: "1.1",
    language: "ru",
    items: [
      {
        client_item_id: "item-1",
        type: "expense",
        title: "продукты",
        description: null,
        amount: "38.00",
        currency: "EUR",
        category: "groceries",
        tags: [],
        occurred_at: null,
        due_at: null,
        timezone: "Europe/Amsterdam",
        status: "done",
        source_span: "Потратил 38 евро на продукты",
        confidence: 0.94,
        needs_confirmation: false,
        metadata: createEmptyMetadata()
      },
      {
        client_item_id: "item-2",
        type: "reminder",
        title: "позвонить врачу",
        description: null,
        amount: null,
        currency: null,
        category: null,
        tags: [],
        occurred_at: null,
        due_at: "2026-05-19T09:00:00.000Z",
        timezone: "Europe/Amsterdam",
        status: "scheduled",
        source_span: "завтра в 11 позвонить врачу",
        confidence: 0.88,
        needs_confirmation: false,
        metadata: createEmptyMetadata()
      }
    ],
    clarifying_question: null
  };
}

function createEmptyMetadata(): IntakeOutput["items"][number]["metadata"] {
  return {
    content_type: null,
    list_name: null,
    quantity: null,
    original_title: null
  };
}

function createTelegramUpdate(): TelegramUpdate {
  return {
    update_id: 1001,
    message: {
      message_id: 501,
      chat: {
        id: 90001,
        type: "private"
      },
      from: {
        id: 70001,
        first_name: "Slava",
        language_code: "ru"
      },
      text: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу"
    }
  };
}

function createTelegramVoiceUpdate(overrides: Partial<NonNullable<TelegramUpdate["message"]>["voice"]> = {}): TelegramUpdate {
  return {
    update_id: 1003,
    message: {
      message_id: 503,
      chat: {
        id: 90001,
        type: "private"
      },
      from: {
        id: 70001,
        first_name: "Slava",
        language_code: "ru"
      },
      voice: {
        duration: 12,
        file_id: "voice-file-id",
        file_unique_id: "voice-file-unique-id",
        file_size: 128_000,
        ...overrides
      }
    }
  };
}

function createTelegramVideoNoteUpdate(
  overrides: Partial<{
    duration: number;
    file_id: string;
    file_size: number;
    file_unique_id: string;
    length: number;
  }> = {}
): TelegramUpdate {
  return {
    update_id: 1004,
    message: {
      message_id: 504,
      chat: {
        id: 90001,
        type: "private"
      },
      from: {
        id: 70001,
        first_name: "Slava",
        language_code: "ru"
      },
      video_note: {
        duration: 9,
        file_id: "video-note-file-id",
        file_unique_id: "video-note-file-unique-id",
        file_size: 256_000,
        length: 384,
        ...overrides
      }
    }
  };
}

function createTestDependencies(): {
  classifier: IntakeClassifier;
  classifierOutput: IntakeOutput;
  correctionApplications: Array<{
    text: string;
    userTelegramId: string;
  }>;
  correctionService: TelegramCorrectionService;
  deletedTelegramIds: string[];
  deletionService: UserDeletionService;
  persistedInputs: CreateRawMessageWithEntriesInput[];
  persistence: IntakePersistence;
  rateChecks: Array<{ key: string }>;
  rateLimiter: RateLimiter;
  telegramClient: TelegramClient;
  sentMessages: Array<{ chatId: number | string; text: string }>;
  transcriber: VoiceTranscriptionService;
  transcriptions: Array<{
    durationSec: number;
    fileId: string;
    fileSizeBytes: number | null;
    mediaKind?: "voice" | "video_note";
  }>;
  usageReservations: Array<{
    messageCount: number;
    userTelegramId: string;
    voiceSeconds: number;
  }>;
  usageLogs: Array<{
    audioSeconds?: number | null;
    operation: string;
    userTelegramId: string;
  }>;
  usageTracker: UsageTracker;
} {
  const classifierOutput = createClassifierOutput();
  const persistedInputs: CreateRawMessageWithEntriesInput[] = [];
  const correctionApplications: Array<{
    text: string;
    userTelegramId: string;
  }> = [];
  const sentMessages: Array<{ chatId: number | string; text: string }> = [];
  const transcriptions: Array<{
    durationSec: number;
    fileId: string;
    fileSizeBytes: number | null;
    mediaKind?: "voice" | "video_note";
  }> = [];
  const deletedTelegramIds: string[] = [];
  const rateChecks: Array<{ key: string }> = [];
  const usageReservations: Array<{
    messageCount: number;
    userTelegramId: string;
    voiceSeconds: number;
  }> = [];
  const usageLogs: Array<{
    audioSeconds?: number | null;
    operation: string;
    userTelegramId: string;
  }> = [];

  const classifier = {
    classify: vi.fn(async () => classifierOutput)
  } satisfies IntakeClassifier;

  const persistence = {
    async createRawMessageWithEntries(input) {
      persistedInputs.push(input);

      return {
        user: {
          id: "user_1",
          telegramId: input.user.telegramId ?? null
        },
        rawMessage: {
          createdById: "user_1",
          id: "raw_1",
          userId: "user_1",
          workspaceId: "workspace_1"
        },
        entries: input.entries.map((entry, index) => ({
          createdById: "user_1",
          id: `entry_${index + 1}`,
          rawMessageId: "raw_1",
          title: entry.title,
          type: entry.type,
          userId: "user_1",
          workspaceId: "workspace_1"
        }))
      } satisfies CreateRawMessageWithEntriesResult;
    }
  } satisfies IntakePersistence;

  const telegramClient = {
    async sendMessage(input) {
      sentMessages.push(input);
    }
  } satisfies TelegramClient;

  const transcriber = {
    async transcribeVoice(input) {
      transcriptions.push(input);

      return {
        text: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу"
      };
    }
  } satisfies VoiceTranscriptionService;

  const correctionService = {
    async applyCorrection(input) {
      correctionApplications.push(input);

      return {
        after: {
          id: "entry_1",
          needsConfirmation: false,
          status: "done",
          title: "продукты",
          type: "income"
        },
        before: {
          id: "entry_1",
          needsConfirmation: false,
          status: "done",
          title: "продукты",
          type: "expense"
        },
        correction: {
          id: "correction_1"
        }
      };
    }
  } satisfies TelegramCorrectionService;

  const usageTracker = {
    async reserve(input) {
      usageReservations.push({
        messageCount: input.messageCount,
        userTelegramId: input.userTelegramId,
        voiceSeconds: input.voiceSeconds
      });

      return {
        allowed: true
      };
    },
    async logAiUsage(input) {
      usageLogs.push({
        audioSeconds: input.audioSeconds,
        operation: input.operation,
        userTelegramId: input.userTelegramId
      });
    }
  } satisfies UsageTracker;

  const deletionService = {
    async deleteByTelegramId(telegramId) {
      deletedTelegramIds.push(telegramId);
      return true;
    }
  } satisfies UserDeletionService;

  const rateLimiter = {
    async check(input) {
      rateChecks.push({
        key: input.key
      });

      return {
        allowed: true
      };
    }
  } satisfies RateLimiter;

  return {
    classifier,
    classifierOutput,
    correctionApplications,
    correctionService,
    deletedTelegramIds,
    deletionService,
    persistedInputs,
    persistence,
    rateChecks,
    rateLimiter,
    sentMessages,
    telegramClient,
    transcriber,
    transcriptions,
    usageLogs,
    usageReservations,
    usageTracker
  };
}

describe("POST /webhooks/telegram", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects requests with an invalid secret token", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": "wrong"
      },
      payload: createTelegramUpdate()
    });

    expect(response.statusCode).toBe(401);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.sentMessages).toHaveLength(0);

    await app.close();
  });

  it("classifies text updates, persists RawMessage with Entries, and confirms", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      ok: true
    });
    expect(dependencies.classifier.classify).toHaveBeenCalledWith({
      text: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу",
      userTelegramId: "70001",
      language: "ru",
      timezone: "Europe/Amsterdam",
      defaultCurrency: "EUR"
    });
    expect(dependencies.persistedInputs).toHaveLength(1);
    expect(dependencies.persistedInputs[0]).toMatchObject({
      user: {
        telegramId: "70001",
        timezone: "Europe/Amsterdam",
        defaultCurrency: "EUR",
        language: "ru"
      },
      rawMessage: {
        source: "telegram",
        telegramUpdateId: "1001",
        telegramMessageId: "501",
        inputType: "text",
        rawText: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу"
      }
    });
    expect(dependencies.persistedInputs[0]?.entries).toHaveLength(2);
    expect(dependencies.persistedInputs[0]?.entries[0]).toMatchObject({
      amount: "38.00",
      currency: "EUR",
      needsConfirmation: false,
      title: "продукты",
      type: "expense"
    });
    expect(dependencies.persistedInputs[0]?.entries[1]).toMatchObject({
      dueAt: new Date("2026-05-19T09:00:00.000Z"),
      status: "scheduled",
      title: "позвонить врачу",
      type: "reminder"
    });
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Сохранил записей: 2."
      }
    ]);
    expect(dependencies.usageReservations).toEqual([
      {
        messageCount: 1,
        userTelegramId: "70001",
        voiceSeconds: 0
      }
    ]);
    expect(dependencies.usageLogs).toEqual([
      {
        audioSeconds: null,
        operation: "classify",
        userTelegramId: "70001"
      }
    ]);

    await app.close();
  });

  it("stops non-allowlisted Telegram users before rate limit, quota, AI, or persistence", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        allowedUserIds: new Set(["70002"]),
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          rateLimiter: dependencies.rateLimiter,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.rateChecks).toHaveLength(0);
    expect(dependencies.usageReservations).toHaveLength(0);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Nuqora beta пока доступна по приглашению."
      }
    ]);

    await app.close();
  });

  it("continues processing allowlisted Telegram users", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        allowedUserIds: new Set(["70001"]),
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          rateLimiter: dependencies.rateLimiter,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.rateChecks).toEqual([
      {
        key: "telegram-user:70001"
      }
    ]);
    expect(dependencies.classifier.classify).toHaveBeenCalledOnce();
    expect(dependencies.persistedInputs).toHaveLength(1);
    expect(dependencies.sentMessages.at(-1)).toEqual({
      chatId: 90001,
      text: "Сохранил записей: 2."
    });

    await app.close();
  });

  it("rejects text updates when monthly message quota is exceeded before classification", async () => {
    const dependencies = createTestDependencies();
    dependencies.usageTracker.reserve = vi.fn(async () => ({
      allowed: false as const,
      reason: "messages" as const
    }));
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.usageTracker.reserve).toHaveBeenCalledWith({
      messageCount: 1,
      occurredAt: expect.any(Date),
      userTelegramId: "70001",
      voiceSeconds: 0
    });
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Лимит сообщений на месяц исчерпан."
      }
    ]);

    await app.close();
  });

  it("does not process duplicate updates twice", async () => {
    const dependencies = createTestDependencies();
    const idempotencyStore = new InMemoryIdempotencyStore();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore,
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const request = {
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramUpdate()
    } as const;

    expect((await app.inject(request)).statusCode).toBe(202);
    expect((await app.inject(request)).statusCode).toBe(202);

    expect(dependencies.classifier.classify).toHaveBeenCalledTimes(1);
    expect(dependencies.persistedInputs).toHaveLength(1);
    expect(dependencies.sentMessages).toHaveLength(1);

    await app.close();
  });

  it("does not process the same update twice when duplicate webhook requests run concurrently", async () => {
    const dependencies = createTestDependencies();
    const idempotencyStore = new InMemoryIdempotencyStore();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore,
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });
    const request = {
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramVoiceUpdate()
    } as const;

    const [firstResponse, secondResponse] = await Promise.all([
      app.inject(request),
      app.inject(request)
    ]);

    expect(firstResponse.statusCode).toBe(202);
    expect(secondResponse.statusCode).toBe(202);
    expect(dependencies.transcriptions).toHaveLength(1);
    expect(dependencies.classifier.classify).toHaveBeenCalledTimes(1);
    expect(dependencies.persistedInputs).toHaveLength(1);
    expect(dependencies.sentMessages).toHaveLength(1);

    await app.close();
  });

  it("acknowledges non-text updates without processing", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: {
        update_id: 1002,
        message: {
          message_id: 502,
          chat: {
            id: 90001,
            type: "private"
          }
        }
      }
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({
      ok: true,
      ignored: true
    });
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.sentMessages).toHaveLength(0);

    await app.close();
  });

  it("applies a Telegram correction message without classifying it as new intake", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: {
        update_id: 1004,
        message: {
          message_id: 504,
          chat: {
            id: 90001,
            type: "private"
          },
          from: {
            id: 70001,
            first_name: "Slava",
            language_code: "ru"
          },
          text: "нет, это не расход, это доход"
        }
      }
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.correctionApplications).toEqual([
      {
        text: "нет, это не расход, это доход",
        userTelegramId: "70001"
      }
    ]);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Исправил: продукты теперь income."
      }
    ]);
    expect(dependencies.usageLogs).toEqual([
      {
        audioSeconds: null,
        operation: "correction",
        userTelegramId: "70001"
      }
    ]);

    await app.close();
  });

  it("asks for confirmation before deleting user data from Telegram", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          deletionService: dependencies.deletionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          rateLimiter: dependencies.rateLimiter,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: {
        update_id: 1005,
        message: {
          message_id: 505,
          chat: {
            id: 90001,
            type: "private"
          },
          from: {
            id: 70001,
            first_name: "Slava",
            language_code: "ru"
          },
          text: "/delete_me"
        }
      }
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.deletedTelegramIds).toHaveLength(0);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Это удалит все ваши данные Nuqora. Для подтверждения отправьте /delete_me confirm."
      }
    ]);

    await app.close();
  });

  it("hard deletes user data after explicit Telegram confirmation", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          deletionService: dependencies.deletionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          rateLimiter: dependencies.rateLimiter,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: {
        update_id: 1006,
        message: {
          message_id: 506,
          chat: {
            id: 90001,
            type: "private"
          },
          from: {
            id: 70001,
            first_name: "Slava",
            language_code: "ru"
          },
          text: "/delete_me confirm"
        }
      }
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.deletedTelegramIds).toEqual(["70001"]);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Данные удалены."
      }
    ]);

    await app.close();
  });

  it("rate limits Telegram users before AI or persistence work", async () => {
    const dependencies = createTestDependencies();
    dependencies.rateLimiter.check = vi.fn(async () => ({
      allowed: false as const,
      retryAfterSec: 30
    }));
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          deletionService: dependencies.deletionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          rateLimiter: dependencies.rateLimiter,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.rateLimiter.check).toHaveBeenCalledWith({
      key: "telegram-user:70001",
      occurredAt: expect.any(Date)
    });
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Слишком много сообщений. Попробуйте ещё раз через 30 секунд."
      }
    ]);

    await app.close();
  });

  it("transcribes voice updates, classifies transcript, persists transcript metadata, and confirms", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramVoiceUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.transcriptions).toEqual([
      {
        durationSec: 12,
        fileId: "voice-file-id",
        fileSizeBytes: 128_000,
        mediaKind: "voice"
      }
    ]);
    expect(dependencies.classifier.classify).toHaveBeenCalledWith({
      text: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу",
      userTelegramId: "70001",
      language: "ru",
      timezone: "Europe/Amsterdam",
      defaultCurrency: "EUR"
    });
    expect(dependencies.persistedInputs).toHaveLength(1);
    expect(dependencies.persistedInputs[0]).toMatchObject({
      rawMessage: {
        inputType: "voice",
        rawText: null,
        transcribedText: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу",
        voiceDurationSec: 12
      }
    });
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Сохранил записей: 2."
      }
    ]);
    expect(dependencies.usageReservations).toEqual([
      {
        messageCount: 1,
        userTelegramId: "70001",
        voiceSeconds: 12
      }
    ]);
    expect(dependencies.usageLogs).toEqual([
      {
        audioSeconds: 12,
        operation: "transcribe",
        userTelegramId: "70001"
      },
      {
        audioSeconds: null,
        operation: "classify",
        userTelegramId: "70001"
      }
    ]);

    await app.close();
  });

  it("transcribes video note updates through the same intake pipeline without storing media", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramVideoNoteUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.transcriptions).toEqual([
      {
        durationSec: 9,
        fileId: "video-note-file-id",
        fileSizeBytes: 256_000,
        mediaKind: "video_note"
      }
    ]);
    expect(dependencies.classifier.classify).toHaveBeenCalledWith({
      text: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу",
      userTelegramId: "70001",
      language: "ru",
      timezone: "Europe/Amsterdam",
      defaultCurrency: "EUR"
    });
    expect(dependencies.persistedInputs).toHaveLength(1);
    expect(dependencies.persistedInputs[0]).toMatchObject({
      rawMessage: {
        inputType: "voice",
        rawText: null,
        transcribedText: "Потратил 38 евро на продукты, завтра в 11 позвонить врачу",
        voiceDurationSec: 9
      }
    });
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Сохранил записей: 2."
      }
    ]);
    expect(dependencies.usageReservations).toEqual([
      {
        messageCount: 1,
        userTelegramId: "70001",
        voiceSeconds: 9
      }
    ]);

    await app.close();
  });

  it("rejects voice updates when monthly voice quota is exceeded before transcription", async () => {
    const dependencies = createTestDependencies();
    dependencies.usageTracker.reserve = vi.fn(async () => ({
      allowed: false as const,
      reason: "voice_seconds" as const
    }));
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramVoiceUpdate()
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.transcriptions).toHaveLength(0);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.usageTracker.reserve).toHaveBeenCalledWith({
      messageCount: 1,
      occurredAt: expect.any(Date),
      userTelegramId: "70001",
      voiceSeconds: 12
    });
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Лимит голосовых сообщений на месяц исчерпан."
      }
    ]);

    await app.close();
  });

  it("rejects voice updates that exceed MVP duration limit without transcribing", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramVoiceUpdate({
        duration: 121
      })
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.transcriptions).toHaveLength(0);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Голосовое слишком длинное. Сейчас лимит 120 секунд."
      }
    ]);

    await app.close();
  });

  it("rejects voice updates that exceed Telegram bot download size limit without transcribing", async () => {
    const dependencies = createTestDependencies();
    const app = buildApp({
      telegram: {
        awaitProcessing: true,
        dependencies: {
          classifier: dependencies.classifier,
          correctionService: dependencies.correctionService,
          idempotencyStore: new InMemoryIdempotencyStore(),
          persistence: dependencies.persistence,
          transcriber: dependencies.transcriber,
          telegramClient: dependencies.telegramClient,
          usageTracker: dependencies.usageTracker
        },
        secretToken
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/webhooks/telegram",
      headers: {
        "x-telegram-bot-api-secret-token": secretToken
      },
      payload: createTelegramVoiceUpdate({
        file_size: 20 * 1024 * 1024 + 1
      })
    });

    expect(response.statusCode).toBe(202);
    expect(dependencies.transcriptions).toHaveLength(0);
    expect(dependencies.classifier.classify).not.toHaveBeenCalled();
    expect(dependencies.persistedInputs).toHaveLength(0);
    expect(dependencies.sentMessages).toEqual([
      {
        chatId: 90001,
        text: "Голосовой файл слишком большой. Сейчас лимит 20 MB."
      }
    ]);

    await app.close();
  });
});
