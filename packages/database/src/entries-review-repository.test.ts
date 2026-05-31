import { describe, expect, it } from "vitest";

import {
  type EntriesReviewDatabaseClient,
  PrismaEntriesReviewRepository
} from "./entries-review-repository.js";
import { type EntryStatus, type EntryType, type JsonObject } from "./types.js";

type FakeEntry = {
  id: string;
  type: EntryType;
  title: string;
  description: string | null;
  status: EntryStatus;
  occurredAt: Date | null;
  dueAt: Date | null;
  amount: string | null;
  currency: string | null;
  confidence: number;
  needsConfirmation: boolean;
  metadata: JsonObject | null;
  createdAt: Date;
  rawMessageId: string;
  userId: string;
  rawMessage: {
    rawText: string | null;
    transcribedText: string | null;
  } | null;
  user: {
    defaultCurrency: string;
    language: string;
    telegramId: string;
    timezone: string;
  };
};

function createDatabase(entry: FakeEntry): {
  corrections: unknown[];
  database: EntriesReviewDatabaseClient;
} {
  const corrections: unknown[] = [];
  const database: EntriesReviewDatabaseClient = {
    async $transaction(callback) {
      return callback({
        correction: {
          async create(args) {
            corrections.push(args.data);

            return {
              id: "correction_1"
            };
          }
        },
        entry: {
          async findFirst(args) {
            if (
              args.where.id !== entry.id ||
              (args.where.userId !== entry.userId &&
                args.where.user?.telegramId !== entry.user.telegramId)
            ) {
              return null;
            }

            return entry;
          },
          async update(args) {
            Object.assign(entry, args.data);

            return entry;
          }
        }
      });
    }
  };

  return {
    corrections,
    database
  };
}

describe("PrismaEntriesReviewRepository", () => {
  it("loads full entry context for review resolution", async () => {
    const fake = createDatabase(createReviewEntry());
    const repository = new PrismaEntriesReviewRepository(fake.database);

    await expect(
      repository.findEntryForReview({
        entryId: "entry_1",
        telegramId: "70001"
      })
    ).resolves.toMatchObject({
      amount: null,
      id: "entry_1",
      rawText: "такси 38",
      title: "уточнить: такси 38",
      type: "unknown",
      user: {
        defaultCurrency: "EUR",
        language: "ru",
        timezone: "Europe/Amsterdam"
      }
    });
  });

  it("loads full entry context by session user id", async () => {
    const fake = createDatabase(createReviewEntry());
    const repository = new PrismaEntriesReviewRepository(fake.database);

    await expect(
      repository.findEntryForReview({
        entryId: "entry_1",
        userId: "user_1"
      })
    ).resolves.toMatchObject({
      id: "entry_1",
      title: "уточнить: такси 38"
    });
  });

  it("resolves an owned review entry and records correction metadata", async () => {
    const fake = createDatabase(createReviewEntry());
    const repository = new PrismaEntriesReviewRepository(fake.database);

    const result = await repository.resolveEntry({
      correctionText: "Resolved review entry as expense via ai",
      entryId: "entry_1",
      patch: {
        amount: "38.00",
        confidence: 0.91,
        currency: "EUR",
        description: null,
        dueAt: null,
        metadata: {
          category: "transport",
          review_resolution: {
            previous_type: "unknown",
            source: "openai",
            target_type: "expense"
          }
        },
        needsConfirmation: false,
        occurredAt: new Date("2026-05-18T06:45:00.000Z"),
        status: "done",
        title: "такси",
        type: "expense"
      },
      telegramId: "70001"
    });

    expect(result).toEqual({
      after: {
        amount: "38.00",
        createdAt: new Date("2026-05-18T06:45:00.000Z"),
        currency: "EUR",
        dueAt: null,
        id: "entry_1",
        needsConfirmation: false,
        status: "done",
        title: "такси",
        type: "expense"
      },
      before: {
        amount: null,
        createdAt: new Date("2026-05-18T06:45:00.000Z"),
        currency: null,
        dueAt: null,
        id: "entry_1",
        needsConfirmation: true,
        status: "open",
        title: "уточнить: такси 38",
        type: "unknown"
      },
      correction: {
        id: "correction_1"
      }
    });
    expect(fake.corrections).toEqual([
      {
        after: result?.after,
        before: result?.before,
        correctionText: "Resolved review entry as expense via ai",
        entryId: "entry_1",
        rawMessageId: "raw_1",
        userId: "user_1"
      }
    ]);
  });

  it("returns null when the entry belongs to another Telegram user", async () => {
    const fake = createDatabase(createReviewEntry());
    const repository = new PrismaEntriesReviewRepository(fake.database);

    await expect(
      repository.resolveEntry({
        correctionText: "Resolved review entry as expense via ai",
        entryId: "entry_1",
        patch: {
          amount: "38.00",
          confidence: 0.91,
          currency: "EUR",
          description: null,
          dueAt: null,
          metadata: null,
          needsConfirmation: false,
          occurredAt: null,
          status: "done",
          title: "такси",
          type: "expense"
        },
        telegramId: "another-user"
      })
    ).resolves.toBeNull();
    expect(fake.corrections).toEqual([]);
  });
});

function createReviewEntry(): FakeEntry {
  return {
    amount: null,
    confidence: 0.4,
    createdAt: new Date("2026-05-18T06:45:00.000Z"),
    currency: null,
    description: null,
    dueAt: null,
    id: "entry_1",
    metadata: null,
    needsConfirmation: true,
    occurredAt: null,
    rawMessage: {
      rawText: "такси 38",
      transcribedText: null
    },
    rawMessageId: "raw_1",
    status: "open",
    title: "уточнить: такси 38",
    type: "unknown",
    user: {
      defaultCurrency: "EUR",
      language: "ru",
      telegramId: "70001",
      timezone: "Europe/Amsterdam"
    },
    userId: "user_1"
  };
}
