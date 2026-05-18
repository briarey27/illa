import { describe, expect, it } from "vitest";

import {
  PrismaUserDeletionRepository,
  type UserDeletionDatabaseClient,
  type UserDeletionTransactionClient
} from "./user-deletion-repository.js";

function createFakeDatabase(): {
  database: UserDeletionDatabaseClient;
  deletedUserIds: string[];
  users: Array<{ id: string; telegramId: string | null }>;
} {
  const users: Array<{ id: string; telegramId: string | null }> = [
    {
      id: "user_1",
      telegramId: "70001"
    }
  ];
  const deletedUserIds: string[] = [];
  const transaction: UserDeletionTransactionClient = {
    user: {
      async findUnique(args) {
        return users.find((user) => user.telegramId === args.where.telegramId) ?? null;
      },
      async delete(args) {
        deletedUserIds.push(args.where.id);
        return {
          id: args.where.id
        };
      }
    }
  };

  return {
    database: {
      async $transaction(callback) {
        return callback(transaction);
      }
    },
    deletedUserIds,
    users
  };
}

describe("PrismaUserDeletionRepository", () => {
  it("hard deletes a Telegram user and relies on cascade relations for owned data", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaUserDeletionRepository(fake.database);

    await expect(repository.deleteByTelegramId("70001")).resolves.toBe(true);
    expect(fake.deletedUserIds).toEqual(["user_1"]);
  });

  it("returns false when Telegram user does not exist", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaUserDeletionRepository(fake.database);

    await expect(repository.deleteByTelegramId("missing")).resolves.toBe(false);
    expect(fake.deletedUserIds).toHaveLength(0);
  });
});
