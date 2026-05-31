import { describe, expect, it } from "vitest";

import {
  type EntriesCorrectionDatabaseClient,
  PrismaEntriesCorrectionRepository
} from "./entries-correction-repository.js";
import { type EntryStatus, type EntryType } from "./types.js";

type FakeEntry = {
  id: string;
  rawMessageId: string;
  userId: string;
  type: EntryType;
  title: string;
  status: EntryStatus;
  needsConfirmation: boolean;
  user: {
    telegramId: string;
  };
};

function createDatabase(entry: FakeEntry): {
  corrections: unknown[];
  deletions: unknown[];
  database: EntriesCorrectionDatabaseClient;
} {
  const corrections: unknown[] = [];
  const deletions: unknown[] = [];

  const database: EntriesCorrectionDatabaseClient = {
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
          async deleteMany(args) {
            deletions.push(args);

            if (
              args.where.id === entry.id &&
              (args.where.userId === entry.userId ||
                args.where.user?.telegramId === entry.user.telegramId)
            ) {
              return {
                count: 1
              };
            }

            return {
              count: 0
            };
          },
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
    deletions,
    database
  };
}

describe("PrismaEntriesCorrectionRepository", () => {
  it("updates an owned entry and records before/after correction", async () => {
    const entry: FakeEntry = {
      id: "entry_1",
      needsConfirmation: false,
      rawMessageId: "raw_1",
      status: "done",
      title: "продукты",
      type: "expense",
      user: {
        telegramId: "70001"
      },
      userId: "user_1"
    };
    const fake = createDatabase(entry);
    const repository = new PrismaEntriesCorrectionRepository(fake.database);

    const result = await repository.updateEntry({
      correctionText: "нет, это доход",
      entryId: "entry_1",
      patch: {
        needsConfirmation: false,
        type: "income"
      },
      telegramId: "70001"
    });

    expect(result).toEqual({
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
    });
    expect(fake.corrections).toEqual([
      {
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
        correctionText: "нет, это доход",
        entryId: "entry_1",
        rawMessageId: "raw_1",
        userId: "user_1"
      }
    ]);
  });

  it("returns null when the entry is not owned by the Telegram user", async () => {
    const fake = createDatabase({
      id: "entry_1",
      needsConfirmation: false,
      rawMessageId: "raw_1",
      status: "done",
      title: "продукты",
      type: "expense",
      user: {
        telegramId: "another-user"
      },
      userId: "user_1"
    });
    const repository = new PrismaEntriesCorrectionRepository(fake.database);

    await expect(
      repository.updateEntry({
        correctionText: "нет, это доход",
        entryId: "entry_1",
        patch: {
          type: "income"
        },
        telegramId: "70001"
      })
    ).resolves.toBeNull();
    expect(fake.corrections).toEqual([]);
  });

  it("updates an owned entry by session user id", async () => {
    const entry: FakeEntry = {
      id: "entry_1",
      needsConfirmation: false,
      rawMessageId: "raw_1",
      status: "done",
      title: "продукты",
      type: "expense",
      user: {
        telegramId: "70001"
      },
      userId: "user_1"
    };
    const fake = createDatabase(entry);
    const repository = new PrismaEntriesCorrectionRepository(fake.database);

    await expect(
      repository.updateEntry({
        correctionText: "нет, это доход",
        entryId: "entry_1",
        patch: {
          type: "income"
        },
        userId: "user_1"
      })
    ).resolves.toMatchObject({
      after: {
        type: "income"
      }
    });
  });

  it("deletes an owned entry", async () => {
    const fake = createDatabase({
      id: "entry_1",
      needsConfirmation: false,
      rawMessageId: "raw_1",
      status: "done",
      title: "продукты",
      type: "expense",
      user: {
        telegramId: "70001"
      },
      userId: "user_1"
    });
    const repository = new PrismaEntriesCorrectionRepository(fake.database);

    await expect(
      repository.deleteEntry({
        entryId: "entry_1",
        telegramId: "70001"
      })
    ).resolves.toBe(true);

    expect(fake.deletions).toEqual([
      {
        where: {
          id: "entry_1",
          user: {
            telegramId: "70001"
          }
        }
      }
    ]);
  });

  it("deletes an owned entry by session user id", async () => {
    const fake = createDatabase({
      id: "entry_1",
      needsConfirmation: false,
      rawMessageId: "raw_1",
      status: "done",
      title: "продукты",
      type: "expense",
      user: {
        telegramId: "70001"
      },
      userId: "user_1"
    });
    const repository = new PrismaEntriesCorrectionRepository(fake.database);

    await expect(
      repository.deleteEntry({
        entryId: "entry_1",
        userId: "user_1"
      })
    ).resolves.toBe(true);

    expect(fake.deletions.at(-1)).toEqual({
      where: {
        id: "entry_1",
        userId: "user_1"
      }
    });
  });

  it("does not delete an entry owned by another Telegram user", async () => {
    const fake = createDatabase({
      id: "entry_1",
      needsConfirmation: false,
      rawMessageId: "raw_1",
      status: "done",
      title: "продукты",
      type: "expense",
      user: {
        telegramId: "another-user"
      },
      userId: "user_1"
    });
    const repository = new PrismaEntriesCorrectionRepository(fake.database);

    await expect(
      repository.deleteEntry({
        entryId: "entry_1",
        telegramId: "70001"
      })
    ).resolves.toBe(false);
  });
});
