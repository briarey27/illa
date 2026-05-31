import { describe, expect, it } from "vitest";

import {
  type EntriesReadDatabaseClient,
  PrismaEntriesReadRepository
} from "./entries-read-repository.js";

function createDatabase(
  financeEntries: Awaited<
    ReturnType<EntriesReadDatabaseClient["entry"]["findMany"]>
  > | null = null
): { database: EntriesReadDatabaseClient; findManyCalls: unknown[] } {
  const findManyCalls: unknown[] = [];

  return {
    database: {
      entry: {
        async findMany(args) {
          findManyCalls.push(args);

          if (typeof args.where.type === "object") {
            return financeEntries ?? [
              {
                amount: "38.00",
                createdAt: new Date("2026-05-18T10:00:00.000Z"),
                currency: "EUR",
                dueAt: null,
                id: "expense_1",
                needsConfirmation: false,
                status: "done",
                title: "продукты",
                type: "expense"
              },
              {
                amount: "1200.00",
                createdAt: new Date("2026-05-18T11:00:00.000Z"),
                currency: "EUR",
                dueAt: null,
                id: "income_1",
                needsConfirmation: false,
                status: "done",
                title: "клиент",
                type: "income"
              }
            ];
          }

          return [
            {
              amount: null,
              createdAt: new Date("2026-05-18T10:00:00.000Z"),
              currency: null,
              dueAt: new Date("2026-05-18T12:00:00.000Z"),
              id: "entry_1",
              needsConfirmation: false,
              status: "scheduled",
              title: "позвонить врачу",
              type: "reminder"
            }
          ];
        }
      }
    },
    findManyCalls
  };
}

describe("PrismaEntriesReadRepository", () => {
  it("lists entries for a Telegram user", async () => {
    const fake = createDatabase();
    const repository = new PrismaEntriesReadRepository(fake.database);

    await expect(
      repository.listEntries({
        limit: 50,
        status: "scheduled",
        telegramId: "70001",
        type: "reminder"
      })
    ).resolves.toEqual([
      {
        amount: null,
        createdAt: new Date("2026-05-18T10:00:00.000Z"),
        currency: null,
        dueAt: new Date("2026-05-18T12:00:00.000Z"),
        id: "entry_1",
        needsConfirmation: false,
        status: "scheduled",
        title: "позвонить врачу",
        type: "reminder"
      }
    ]);
  });

  it("lists entries for a session user id without requiring Telegram", async () => {
    const fake = createDatabase();
    const repository = new PrismaEntriesReadRepository(fake.database);

    await repository.listEntries({
      limit: 50,
      status: "scheduled",
      type: "reminder",
      userId: "user_1"
    });

    expect(fake.findManyCalls[0]).toMatchObject({
      where: {
        status: "scheduled",
        type: "reminder",
        userId: "user_1"
      }
    });
  });

  it("summarizes monthly finance entries", async () => {
    const repository = new PrismaEntriesReadRepository(createDatabase().database);

    await expect(
      repository.summarizeFinance({
        from: new Date("2026-05-01T00:00:00.000Z"),
        telegramId: "70001",
        to: new Date("2026-06-01T00:00:00.000Z")
      })
    ).resolves.toEqual({
      currency: "EUR",
      expense: "38.00",
      income: "1200.00",
      net: "1162.00"
    });
  });

  it("keeps the finance summary in EUR and does not mix foreign currency amounts", async () => {
    const repository = new PrismaEntriesReadRepository(
      createDatabase([
        {
          amount: "5.00",
          createdAt: new Date("2026-05-18T12:00:00.000Z"),
          currency: "USD",
          dueAt: null,
          id: "expense_usd",
          needsConfirmation: false,
          status: "done",
          title: "coffee in dollars",
          type: "expense"
        },
        {
          amount: "38.00",
          createdAt: new Date("2026-05-18T10:00:00.000Z"),
          currency: "EUR",
          dueAt: null,
          id: "expense_eur",
          needsConfirmation: false,
          status: "done",
          title: "продукты",
          type: "expense"
        }
      ]).database
    );

    await expect(
      repository.summarizeFinance({
        from: new Date("2026-05-01T00:00:00.000Z"),
        telegramId: "70001",
        to: new Date("2026-06-01T00:00:00.000Z")
      })
    ).resolves.toEqual({
      currency: "EUR",
      expense: "38.00",
      income: "0.00",
      net: "-38.00"
    });
  });
});
