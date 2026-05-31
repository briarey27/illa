import { createHash, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { buildApp } from "../app.js";
import {
  type EntriesReadRepository,
  type EntriesWriteRepository
} from "./entries-routes.js";
import { type EntriesReviewResolver } from "./review-resolution.js";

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
  reviewResolver: EntriesReviewResolver;
  writeRepository: EntriesWriteRepository;
  updates: Array<{
    entryId: string;
    telegramId?: string;
    userId?: string;
    patch: {
      needsConfirmation?: boolean;
      status?: "open" | "done" | "scheduled" | "archived";
      title?: string;
      type?: "reminder" | "task" | "expense" | "income" | "note" | "idea" | "watchlist" | "shopping_item" | "link" | "unknown";
    };
  }>;
  deletions: Array<{
    entryId: string;
    telegramId?: string;
    userId?: string;
  }>;
  resolutions: Array<{
    entryId: string;
    targetType: string;
    telegramId?: string;
    userId?: string;
  }>;
} {
  const deletions: Array<{
    entryId: string;
    telegramId?: string;
    userId?: string;
  }> = [];
  const updates: Array<{
    entryId: string;
    telegramId?: string;
    userId?: string;
    patch: {
      needsConfirmation?: boolean;
      status?: "open" | "done" | "scheduled" | "archived";
      title?: string;
      type?: "reminder" | "task" | "expense" | "income" | "note" | "idea" | "watchlist" | "shopping_item" | "link" | "unknown";
    };
  }> = [];
  const resolutions: Array<{
    entryId: string;
    targetType: string;
    telegramId?: string;
    userId?: string;
  }> = [];

  const readRepository = {
    async listEntries(input) {
      expect(input).toMatchObject({
        limit: 50,
        status: "scheduled",
        type: "reminder"
      });
      expect(input.telegramId ?? input.userId).toBeTruthy();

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
      expect(input).toMatchObject({
        from: new Date("2026-05-01T00:00:00.000Z"),
        to: new Date("2026-06-01T00:00:00.000Z")
      });
      expect(input.telegramId ?? input.userId).toBeTruthy();

      return {
        currency: "EUR",
        expense: "38.00",
        income: "1200.00",
        net: "1162.00"
      };
    }
  } satisfies EntriesReadRepository;

  const writeRepository = {
    async deleteEntry(input) {
      deletions.push(input);

      return input.entryId !== "foreign_entry";
    },
    async updateEntry(input) {
      updates.push({
        entryId: input.entryId,
        patch: input.patch,
        ...createOwnerSnapshot(input)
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
  const reviewResolver = {
    async resolveEntry(input) {
      resolutions.push(input);

      if (input.entryId === "foreign_entry") {
        return null;
      }

      return {
        correction: {
          id: "correction_2"
        },
        entry: {
          amount: "38.00",
          createdAt: new Date("2026-05-18T06:45:00.000Z"),
          currency: "EUR",
          dueAt: null,
          id: input.entryId,
          needsConfirmation: false,
          status: "done",
          title: "такси",
          type: input.targetType
        },
        previous: {
          amount: null,
          createdAt: new Date("2026-05-18T06:45:00.000Z"),
          currency: null,
          dueAt: null,
          id: input.entryId,
          needsConfirmation: true,
          status: "open",
          title: "уточнить: такси 38",
          type: "unknown"
        },
        source: "ai"
      };
    }
  } satisfies EntriesReviewResolver;

  return {
    deletions,
    readRepository,
    resolutions,
    reviewResolver,
    updates,
    writeRepository
  };
}

function createOwnerSnapshot(input: {
  telegramId?: string;
  userId?: string;
}): { telegramId?: string; userId?: string } {
  return input.userId
    ? {
        userId: input.userId
      }
    : {
        telegramId: input.telegramId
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
          async deleteAuthIdentity() {
            return [
              {
                provider: "telegram",
                providerUserId: "70001"
              }
            ];
          },
          async listAuthIdentities() {
            return [
              {
                provider: "telegram",
                providerUserId: "70001"
              }
            ];
          },
          async upsertTelegramUser(input) {
            return {
              ...input,
              id: "user_1"
            };
          },
          async upsertGoogleUser(input) {
            return {
              firstName: input.firstName,
              id: input.linkedUserId ?? "google_user_1",
              telegramId: null
            };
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
          async deleteAuthIdentity() {
            return [
              {
                provider: "telegram",
                providerUserId: "70001"
              }
            ];
          },
          async listAuthIdentities() {
            return [
              {
                provider: "telegram",
                providerUserId: "70001"
              }
            ];
          },
          async upsertTelegramUser(input) {
            return {
              ...input,
              id: "user_1"
            };
          },
          async upsertGoogleUser(input) {
            return {
              firstName: input.firstName,
              id: input.linkedUserId ?? "google_user_1",
              telegramId: null
            };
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

  it("resolves a review entry into a selected rubric", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        reviewResolver: repositories.reviewResolver,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        targetType: "expense"
      },
      url: "/api/entries/entry_1/resolve?telegramId=70001"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      correction: {
        id: "correction_2"
      },
      entry: {
        amount: "38.00",
        createdAt: "2026-05-18T06:45:00.000Z",
        currency: "EUR",
        dueAt: null,
        id: "entry_1",
        needsConfirmation: false,
        status: "done",
        title: "такси",
        type: "expense"
      },
      previous: {
        amount: null,
        createdAt: "2026-05-18T06:45:00.000Z",
        currency: null,
        dueAt: null,
        id: "entry_1",
        needsConfirmation: true,
        status: "open",
        title: "уточнить: такси 38",
        type: "unknown"
      },
      source: "ai"
    });
    expect(repositories.resolutions).toEqual([
      {
        entryId: "entry_1",
        targetType: "expense",
        telegramId: "70001"
      }
    ]);

    await app.close();
  });

  it("rejects unsupported review target types", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        reviewResolver: repositories.reviewResolver,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        targetType: "unknown"
      },
      url: "/api/entries/entry_1/resolve?telegramId=70001"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "targetType must be a supported review target type"
    });
    expect(repositories.resolutions).toEqual([]);

    await app.close();
  });

  it("does not resolve a review entry owned by another Telegram user", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        reviewResolver: repositories.reviewResolver,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        targetType: "expense"
      },
      url: "/api/entries/foreign_entry/resolve?telegramId=70001"
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "entry not found"
    });

    await app.close();
  });

  it("deletes an entry owned by the Telegram user", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "DELETE",
      url: "/api/entries/entry_1?telegramId=70001"
    });

    expect(response.statusCode).toBe(204);
    expect(repositories.deletions).toEqual([
      {
        entryId: "entry_1",
        telegramId: "70001"
      }
    ]);

    await app.close();
  });

  it("does not delete an entry owned by another Telegram user", async () => {
    const repositories = createRepositories();
    const app = buildApp({
      entries: {
        readRepository: repositories.readRepository,
        writeRepository: repositories.writeRepository
      }
    });

    const response = await app.inject({
      method: "DELETE",
      url: "/api/entries/foreign_entry?telegramId=70001"
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "entry not found"
    });

    await app.close();
  });
});
