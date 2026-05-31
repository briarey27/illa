import { createHash, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { buildApp } from "../app.js";

type AuthUser = {
  firstName: string | null;
  id: string;
  telegramId: string | null;
};

type TelegramAuthUserInput = {
  firstName: string | null;
  telegramId: string;
};

type AuthIdentitySummary = {
  provider: string;
  providerUserId: string;
};

type AuthRepository = {
  upsertTelegramUser(input: TelegramAuthUserInput): Promise<AuthUser>;
  listAuthIdentities(userId: string): Promise<AuthIdentitySummary[]>;
};

const botToken = "123456:telegram-bot-token";
const sessionSecret = "test-session-secret-with-enough-entropy";

function createAuthPayload(overrides: Record<string, string> = {}) {
  const payload = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    first_name: "Slava",
    id: "70001",
    username: "slava",
    ...overrides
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

function createAuthRepository(): {
  repository: AuthRepository;
  upserts: TelegramAuthUserInput[];
} {
  const upserts: TelegramAuthUserInput[] = [];

  return {
    repository: {
      async upsertTelegramUser(input) {
        upserts.push(input);
        return {
          ...input,
          id: "user_1"
        };
      },
      async listAuthIdentities() {
        return [
          {
            provider: "telegram",
            providerUserId: "70001"
          }
        ];
      }
    },
    upserts
  };
}

describe("Telegram auth API", () => {
  it("verifies Telegram login payload, upserts the user, and issues a session cookie", async () => {
    const auth = createAuthRepository();
    const app = buildApp({
      auth: {
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: createAuthPayload(),
      url: "/api/auth/telegram"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      user: {
        firstName: "Slava",
        id: "user_1",
        telegramId: "70001"
      },
      authIdentities: [
        {
          provider: "telegram",
          providerUserId: "70001"
        }
      ]
    });
    expect(auth.upserts).toEqual([
      {
        firstName: "Slava",
        telegramId: "70001"
      }
    ]);
    expect(response.headers["set-cookie"]).toContain("nuqora_session=");
    expect(response.headers["set-cookie"]).toContain("HttpOnly");
    expect(response.headers["set-cookie"]).toContain("Secure");
    expect(response.headers["set-cookie"]).toContain("SameSite=Lax");

    await app.close();
  });

  it("rejects a Telegram login payload with an invalid hash", async () => {
    const auth = createAuthRepository();
    const app = buildApp({
      auth: {
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        ...createAuthPayload(),
        hash: "wrong"
      },
      url: "/api/auth/telegram"
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: "invalid Telegram auth payload"
    });
    expect(auth.upserts).toHaveLength(0);

    await app.close();
  });

  it("rejects a stale Telegram login payload", async () => {
    const auth = createAuthRepository();
    const app = buildApp({
      auth: {
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: createAuthPayload({
        auth_date: String(Math.floor(Date.now() / 1000) - 60 * 60 * 25)
      }),
      url: "/api/auth/telegram"
    });

    expect(response.statusCode).toBe(401);
    expect(auth.upserts).toHaveLength(0);

    await app.close();
  });

  it("returns the current session user and clears it on logout", async () => {
    const auth = createAuthRepository();
    const app = buildApp({
      auth: {
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const loginResponse = await app.inject({
      method: "POST",
      payload: createAuthPayload(),
      url: "/api/auth/telegram"
    });
    const cookie = String(loginResponse.headers["set-cookie"]).split(";")[0];
    const meResponse = await app.inject({
      headers: {
        cookie
      },
      method: "GET",
      url: "/api/auth/me"
    });

    expect(meResponse.statusCode).toBe(200);
    expect(meResponse.json()).toEqual({
      user: {
        firstName: "Slava",
        id: "user_1",
        telegramId: "70001"
      },
      authIdentities: [
        {
          provider: "telegram",
          providerUserId: "70001"
        }
      ]
    });

    const logoutResponse = await app.inject({
      headers: {
        cookie
      },
      method: "POST",
      url: "/api/auth/logout"
    });

    expect(logoutResponse.statusCode).toBe(200);
    expect(logoutResponse.headers["set-cookie"]).toContain("Max-Age=0");

    await app.close();
  });
});
