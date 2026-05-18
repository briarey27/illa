import { describe, expect, it } from "vitest";

import { buildApp } from "../app.js";
import { type EntriesReadRepository } from "./entries-routes.js";

function createRepository(): EntriesReadRepository {
  return {
    async listEntries(input) {
      expect(input).toEqual({
        limit: 50,
        status: "scheduled",
        telegramId: "70001",
        type: "reminder"
      });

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
    },
    async summarizeFinance(input) {
      expect(input).toEqual({
        from: new Date("2026-05-01T00:00:00.000Z"),
        telegramId: "70001",
        to: new Date("2026-06-01T00:00:00.000Z")
      });

      return {
        currency: "EUR",
        expense: "38.00",
        income: "1200.00",
        net: "1162.00"
      };
    }
  };
}

describe("entries API", () => {
  it("returns filtered entries for a dev Telegram user", async () => {
    const app = buildApp({
      entries: {
        repository: createRepository()
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/entries?telegramId=70001&type=reminder&status=scheduled"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      entries: [
        {
          amount: null,
          createdAt: "2026-05-18T10:00:00.000Z",
          currency: null,
          dueAt: "2026-05-18T12:00:00.000Z",
          id: "entry_1",
          needsConfirmation: false,
          status: "scheduled",
          title: "позвонить врачу",
          type: "reminder"
        }
      ]
    });

    await app.close();
  });

  it("rejects entries requests without dev Telegram id", async () => {
    const app = buildApp({
      entries: {
        repository: createRepository()
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/entries"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "telegramId query parameter is required in dev mode"
    });

    await app.close();
  });

  it("returns monthly finance summary", async () => {
    const app = buildApp({
      entries: {
        repository: createRepository()
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/finance/summary?telegramId=70001&month=2026-05"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      currency: "EUR",
      expense: "38.00",
      income: "1200.00",
      net: "1162.00",
      period: {
        from: "2026-05-01T00:00:00.000Z",
        to: "2026-06-01T00:00:00.000Z"
      }
    });

    await app.close();
  });
});
