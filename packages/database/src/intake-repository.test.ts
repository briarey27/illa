import { describe, expect, it } from "vitest";

import {
  type IntakeDatabaseClient,
  type IntakeTransactionClient,
  PrismaIntakeRepository
} from "./intake-repository.js";
import {
  type PersistedEntry,
  type PersistedRawMessage,
  type PersistedUser
} from "./types.js";

function createFakeDatabase(): {
  database: IntakeDatabaseClient;
  entries: PersistedEntry[];
  rawMessages: PersistedRawMessage[];
  users: PersistedUser[];
} {
  const users: PersistedUser[] = [];
  const rawMessages: PersistedRawMessage[] = [];
  const entries: PersistedEntry[] = [];

  const transaction: IntakeTransactionClient = {
    user: {
      async upsert(args) {
        const existingUser = users.find(
          (user) => user.telegramId === args.where.telegramId
        );

        if (existingUser) {
          return existingUser;
        }

        const user = {
          id: `user_${users.length + 1}`,
          telegramId: args.create.telegramId
        };
        users.push(user);
        return user;
      }
    },
    rawMessage: {
      async create(args) {
        const rawMessage = {
          id: `raw_${rawMessages.length + 1}`,
          userId: args.data.userId
        };
        rawMessages.push(rawMessage);
        return rawMessage;
      }
    },
    entry: {
      async create(args) {
        const entry = {
          id: `entry_${entries.length + 1}`,
          rawMessageId: args.data.rawMessageId,
          title: args.data.title,
          type: args.data.type,
          userId: args.data.userId
        };
        entries.push(entry);
        return entry;
      }
    }
  };

  return {
    database: {
      async $transaction(callback) {
        return callback(transaction);
      }
    },
    entries,
    rawMessages,
    users
  };
}

describe("PrismaIntakeRepository", () => {
  it("creates one RawMessage and several Entries in one intake operation", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaIntakeRepository(fake.database);

    const result = await repository.createRawMessageWithEntries({
      user: {
        telegramId: "123456",
        timezone: "Europe/Amsterdam",
        defaultCurrency: "EUR",
        language: "ru"
      },
      rawMessage: {
        source: "telegram",
        telegramUpdateId: "9001",
        telegramMessageId: "42",
        inputType: "text",
        rawText:
          "Потратил 38 евро на продукты, завтра в 11 позвонить врачу и посмотреть Arrival"
      },
      entries: [
        {
          amount: "38.00",
          confidence: 0.94,
          currency: "EUR",
          needsConfirmation: false,
          title: "продукты",
          type: "expense"
        },
        {
          confidence: 0.86,
          dueAt: new Date("2026-05-19T09:00:00.000Z"),
          needsConfirmation: false,
          status: "scheduled",
          title: "позвонить врачу",
          type: "reminder"
        },
        {
          confidence: 0.9,
          needsConfirmation: false,
          title: "Arrival",
          type: "watchlist"
        }
      ]
    });

    expect(result.rawMessage.userId).toBe(result.user.id);
    expect(result.entries).toHaveLength(3);
    expect(fake.rawMessages).toHaveLength(1);
    expect(fake.entries.map((entry) => entry.rawMessageId)).toEqual([
      result.rawMessage.id,
      result.rawMessage.id,
      result.rawMessage.id
    ]);
    expect(fake.entries.map((entry) => entry.type)).toEqual([
      "expense",
      "reminder",
      "watchlist"
    ]);
  });

  it("rejects empty entry batches", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaIntakeRepository(fake.database);

    await expect(
      repository.createRawMessageWithEntries({
        user: {
          telegramId: "123456"
        },
        rawMessage: {
          source: "telegram",
          inputType: "text",
          rawText: "empty"
        },
        entries: []
      })
    ).rejects.toThrow("At least one entry is required");
  });
});
