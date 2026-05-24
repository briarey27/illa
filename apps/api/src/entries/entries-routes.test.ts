import { createHash, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { buildApp } from "../app.js";
import {
  type EntriesReadRepository,
  type EntriesWriteRepository
} from "./entries-routes.js";

const botToken = "123456:telegram-bot-token";
const sessionSecret = "test-session-secret-with-enough-entropy";

function createAuthPayload() {
  const payload = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    first_name: "Slava",
    id: "70001"
  };
  const dataCheckString = Object.entries(payload)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHash("sha256").update(botToken).digest();
  const hash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  return {
    ...payload,
    hash
  };
}

function createRepositories(): {
  readRepository: EntriesReadRepository;
  writeRepository: EntriesWriteRepository;
  updates: Array<{
    entryId: string;
    telegramId: string;
    patch: {
      needsConfirmation?: boolean;
      status?: "open" | "done" | "scheduled" | "archived";
      title?: string;
      type?: "reminder" | "task" | "expense" | "income" | "note" | "idea" | "watchlist" | "shopping_item" | "link" | "unknown";
    };
  }>;
} {
  const updates: Array<{
    entryId: string;
    telegramId: string;
    patch: {
      needsConfirmation?: boolean;
      status?: "open" | "done" | "scheduled" | "archived";
      title?: string;
      type?: "reminder" | "task" | "expense" | "income" | "note" | "idea" | "watchlist" | "shopping_item" | "link" | "unknown";
    };
  }> = [];

  const readRepository = {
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
  } satisfies EntriesReadRepository;

  const writeRepository = {
    async updateEntry(input) {
      updates.push({
        entryId: input.entryId,
        patch: input.patch,
        telegramId: input.telegramId
      });

      if (input.entryId === "foreign_entry") {
        return null;
      }

      return {
        after: {
          id: input.entryId,
          needsConfirmation: false,
          status: "done",
          title: "продукты",
          type: "income"
        },
        before: {
          id: input.entryId,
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
  } satisfies EntriesWriteRepository;

  return {
    readRepository,
    updates,
    writeRepository
  };
}

describe("entries API", () => {
  it("returns filtered entries for a dev Telegram user", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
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
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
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

  it("rejects unauthenticated entries requests in production mode", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        allowDevAuth: false,
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/entries?telegramId=70001"
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: "authentication required"
    });

    await app.close();
  });

  it("returns entries for an authenticated production session without telegramId query", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      auth: {
        repository: {
          async upsertTelegramUser(input) {
            return input;
          }
        },
        sessionSecret,
        telegramBotToken: botToken
      },
      entries: {
        allowDevAuth: false,
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });
    const loginResponse = await app.inject({
      method: "POST",
      payload: createAuthPayload(),
      url: "/api/auth/telegram"
    });
    const session = String(loginResponse.headers["set-cookie"]).split(";")[0];

    const response = await app.inject({
      headers: {
        cookie: session
      },
      method: "GET",
      url: "/api/entries?type=reminder&status=scheduled"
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

  it("returns finance summary for an authenticated production session without telegramId query", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      auth: {
        repository: {
          async upsertTelegramUser(input) {
            return input;
          }
        },
        sessionSecret,
        telegramBotToken: botToken
      },
      entries: {
        allowDevAuth: false,
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });
    const loginResponse = await app.inject({
      method: "POST",
      payload: createAuthPayload(),
      url: "/api/auth/telegram"
    });
    const session = String(loginResponse.headers["set-cookie"]).split(";")[0];

    const response = await app.inject({
      headers: {
        cookie: session
      },
      method: "GET",
      url: "/api/finance/summary?month=2026-05"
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

  it("returns monthly finance summary", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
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

  it("updates an entry and records correction metadata", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "PATCH",
      url: "/api/entries/entry_1?telegramId=70001",
      payload: {
        correctionText: "нет, это доход",
        needsConfirmation: false,
        type: "income"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      correction: {
        id: "correction_1"
      },
      entry: {
        id: "entry_1",
        needsConfirmation: false,
        status: "done",
        title: "продукты",
        type: "income"
      },
      previous: {
        id: "entry_1",
        needsConfirmation: false,
        status: "done",
        title: "продукты",
        type: "expense"
      }
    });
    expect(repositories.updates).toEqual([
      {
        entryId: "entry_1",
        patch: {
          needsConfirmation: false,
          type: "income"
        },
        telegramId: "70001"
      }
    ]);

    await app.close();
  });

  it("does not update an entry owned by another Telegram user", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "PATCH",
      url: "/api/entries/foreign_entry?telegramId=70001",
      payload: {
        correctionText: "нет, это доход",
        type: "income"
      }
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "entry not found"
    });

    await app.close();
  });
});
