import { createHash, createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { buildApp } from "../app.js";

type AuthUser = {
  authProvider?: string | null;
  firstName: string | null;
  id: string;
  telegramId: string | null;
};

type TelegramAuthUserInput = {
  firstName: string | null;
  telegramId: string;
};

type GoogleAuthUserInput = {
  email: string | null;
  emailVerified: boolean;
  googleSubject: string;
  firstName: string | null;
  linkedUserId?: string;
};

type AuthIdentitySummary = {
  provider: string;
  providerUserId: string;
};

type AuthRepository = {
  deleteAuthIdentity(input: {
    provider: string;
    userId: string;
  }): Promise<AuthIdentitySummary[]>;
  upsertTelegramUser(input: TelegramAuthUserInput): Promise<AuthUser>;
  upsertGoogleUser(input: GoogleAuthUserInput): Promise<AuthUser>;
  listAuthIdentities(userId: string): Promise<AuthIdentitySummary[]>;
};

type VerifiedGoogleUser = Omit<GoogleAuthUserInput, "linkedUserId">;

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
  googleUpserts: GoogleAuthUserInput[];
  upserts: TelegramAuthUserInput[];
} {
  const upserts: TelegramAuthUserInput[] = [];
  const googleUpserts: GoogleAuthUserInput[] = [];
  const authIdentitiesByUserId = new Map<string, AuthIdentitySummary[]>();

  function addAuthIdentity(userId: string, identity: AuthIdentitySummary) {
    const identities = authIdentitiesByUserId.get(userId) ?? [];

    authIdentitiesByUserId.set(userId, [...identities, identity]);
  }

  return {
    repository: {
      async upsertTelegramUser(input) {
        upserts.push(input);
        addAuthIdentity("user_1", {
          provider: "telegram",
          providerUserId: input.telegramId
        });

        return {
          ...input,
          id: "user_1"
        };
      },
      async listAuthIdentities(userId) {
        return authIdentitiesByUserId.get(userId) ?? [];
      },
      async deleteAuthIdentity(input) {
        const identities = authIdentitiesByUserId.get(input.userId) ?? [];
        authIdentitiesByUserId.set(
          input.userId,
          identities.filter((identity) => identity.provider !== input.provider)
        );

        return authIdentitiesByUserId.get(input.userId) ?? [];
      },
      async upsertGoogleUser(input) {
        googleUpserts.push(input);
        addAuthIdentity(input.linkedUserId ?? "google_user_1", {
          provider: "google",
          providerUserId: input.googleSubject
        });

        return {
          firstName: input.firstName,
          id: input.linkedUserId ?? "google_user_1",
          telegramId: input.linkedUserId ? "70001" : null
        };
      }
    },
    googleUpserts,
    upserts
  };
}

function createGoogleVerifier(user: VerifiedGoogleUser | null) {
  const verifiedTokens: string[] = [];

  return {
    verifier: {
      async verifyIdToken(idToken: string) {
        verifiedTokens.push(idToken);
        return user;
      }
    },
    verifiedTokens
  };
}

describe("Google auth API", () => {
  it("verifies a Google ID token, upserts Google identity, and issues a session cookie", async () => {
    const auth = createAuthRepository();
    const google = createGoogleVerifier({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123"
    });
    const app = buildApp({
      auth: {
        googleTokenVerifier: google.verifier,
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        credential: "valid-google-id-token"
      },
      url: "/api/auth/google"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      user: {
        authProvider: "google",
        firstName: "Slava",
        id: "google_user_1",
        telegramId: null
      },
      authIdentities: [
        {
          provider: "google",
          providerUserId: "google_123"
        }
      ]
    });
    expect(google.verifiedTokens).toEqual(["valid-google-id-token"]);
    expect(auth.googleUpserts).toEqual([
      {
        email: "slava@example.com",
        emailVerified: true,
        firstName: "Slava",
        googleSubject: "google_123"
      }
    ]);
    expect(response.headers["set-cookie"]).toContain("nuqora_session=");

    await app.close();
  });

  it("links Google identity to the current session user", async () => {
    const auth = createAuthRepository();
    const google = createGoogleVerifier({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123"
    });
    const app = buildApp({
      auth: {
        googleTokenVerifier: google.verifier,
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const telegramLogin = await app.inject({
      method: "POST",
      payload: createAuthPayload(),
      url: "/api/auth/telegram"
    });
    const cookie = String(telegramLogin.headers["set-cookie"]).split(";")[0];
    const response = await app.inject({
      headers: {
        cookie
      },
      method: "POST",
      payload: {
        credential: "valid-google-id-token"
      },
      url: "/api/auth/google"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      user: {
        authProvider: "google",
        id: "user_1",
        telegramId: "70001"
      },
      authIdentities: [
        {
          provider: "telegram",
          providerUserId: "70001"
        },
        {
          provider: "google",
          providerUserId: "google_123"
        }
      ]
    });
    expect(auth.googleUpserts).toEqual([
      {
        email: "slava@example.com",
        emailVerified: true,
        firstName: "Slava",
        googleSubject: "google_123",
        linkedUserId: "user_1"
      }
    ]);

    await app.close();
  });

  it("returns 409 when Google identity is already linked elsewhere", async () => {
    const auth = createAuthRepository();
    const google = createGoogleVerifier({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123"
    });
    const conflict = new Error("auth identity is already linked");
    conflict.name = "AuthIdentityConflictError";
    const app = buildApp({
      auth: {
        googleTokenVerifier: google.verifier,
        repository: {
          ...auth.repository,
          async upsertGoogleUser() {
            throw conflict;
          }
        },
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        credential: "valid-google-id-token"
      },
      url: "/api/auth/google"
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: "auth identity is already linked"
    });

    await app.close();
  });

  it("unlinks Google identity from the current session user", async () => {
    const auth = createAuthRepository();
    const google = createGoogleVerifier({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123"
    });
    const app = buildApp({
      auth: {
        googleTokenVerifier: google.verifier,
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const telegramLogin = await app.inject({
      method: "POST",
      payload: createAuthPayload(),
      url: "/api/auth/telegram"
    });
    const telegramCookie = String(telegramLogin.headers["set-cookie"]).split(";")[0];
    const googleLink = await app.inject({
      headers: {
        cookie: telegramCookie
      },
      method: "POST",
      payload: {
        credential: "valid-google-id-token"
      },
      url: "/api/auth/google"
    });
    const linkedCookie = String(googleLink.headers["set-cookie"]).split(";")[0];

    const response = await app.inject({
      headers: {
        cookie: linkedCookie
      },
      method: "DELETE",
      url: "/api/auth/identities/google"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      authIdentities: [
        {
          provider: "telegram",
          providerUserId: "70001"
        }
      ],
      user: {
        authProvider: "telegram",
        firstName: "Slava",
        id: "user_1",
        telegramId: "70001"
      }
    });
    expect(response.headers["set-cookie"]).toContain("nuqora_session=");

    await app.close();
  });

  it("rejects unlinking the last auth identity", async () => {
    const auth = createAuthRepository();
    const google = createGoogleVerifier({
      email: "slava@example.com",
      emailVerified: true,
      firstName: "Slava",
      googleSubject: "google_123"
    });
    const app = buildApp({
      auth: {
        googleTokenVerifier: google.verifier,
        repository: {
          ...auth.repository,
          async deleteAuthIdentity() {
            const error = new Error("cannot unlink the last auth identity");
            error.name = "AuthIdentityRemovalError";
            throw error;
          }
        },
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const googleLogin = await app.inject({
      method: "POST",
      payload: {
        credential: "valid-google-id-token"
      },
      url: "/api/auth/google"
    });
    const cookie = String(googleLogin.headers["set-cookie"]).split(";")[0];
    const response = await app.inject({
      headers: {
        cookie
      },
      method: "DELETE",
      url: "/api/auth/identities/google"
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: "cannot unlink the last auth identity"
    });

    await app.close();
  });

  it("rejects an invalid Google ID token", async () => {
    const auth = createAuthRepository();
    const google = createGoogleVerifier(null);
    const app = buildApp({
      auth: {
        googleTokenVerifier: google.verifier,
        repository: auth.repository,
        sessionSecret,
        telegramBotToken: botToken
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        credential: "invalid-google-id-token"
      },
      url: "/api/auth/google"
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      error: "invalid Google auth payload"
    });
    expect(auth.googleUpserts).toEqual([]);

    await app.close();
  });

  it("returns 503 when Google auth is not configured", async () => {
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
        credential: "valid-google-id-token"
      },
      url: "/api/auth/google"
    });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: "Google auth is not configured"
    });

    await app.close();
  });
});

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
        authProvider: "telegram",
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
        authProvider: "telegram",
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
