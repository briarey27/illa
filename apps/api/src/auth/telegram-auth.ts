import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { type FastifyInstance, type FastifyReply } from "fastify";

import { type SessionManager, type SessionUser } from "./session.js";

export type TelegramAuthPayload = {
  auth_date?: number | string;
  first_name?: string;
  hash?: string;
  id?: number | string;
  last_name?: string;
  photo_url?: string;
  username?: string;
};

export type TelegramAuthUserInput = {
  firstName: string | null;
  telegramId: string;
};

export type GoogleAuthPayload = {
  credential?: string;
};

export type VerifiedGoogleUser = {
  email: string | null;
  emailVerified: boolean;
  firstName: string | null;
  googleSubject: string;
};

export type GoogleAuthUserInput = VerifiedGoogleUser & {
  linkedUserId?: string;
};

export type GoogleTokenVerifier = {
  verifyIdToken(idToken: string): Promise<VerifiedGoogleUser | null>;
};

export type AuthIdentitySummary = {
  provider: string;
  providerUserId: string;
};

export type AuthUser = SessionUser;

export type AuthRepository = {
  listAuthIdentities(userId: string): Promise<AuthIdentitySummary[]>;
  upsertGoogleUser(input: GoogleAuthUserInput): Promise<AuthUser>;
  upsertTelegramUser(input: TelegramAuthUserInput): Promise<AuthUser>;
};

export type AuthRoutesOptions = {
  googleTokenVerifier?: GoogleTokenVerifier;
  repository: AuthRepository;
  sessionManager: SessionManager | null;
  telegramBotToken: string | undefined;
};

const telegramAuthMaxAgeSec = 60 * 60 * 24;

export async function registerAuthRoutes(
  app: FastifyInstance,
  options: AuthRoutesOptions
): Promise<void> {
  app.post<{ Body: TelegramAuthPayload }>(
    "/api/auth/telegram",
    async (request, reply) => {
      if (!options.sessionManager || !options.telegramBotToken) {
        return reply.code(503).send({
          error: "auth is not configured"
        });
      }

      const verified = verifyTelegramAuthPayload(
        request.body,
        options.telegramBotToken
      );

      if (!verified.ok) {
        return reply.code(401).send({
          error: "invalid Telegram auth payload"
        });
      }

      const user = await options.repository.upsertTelegramUser(verified.user);
      const authIdentities = await options.repository.listAuthIdentities(user.id);

      return reply
        .header("set-cookie", options.sessionManager.createCookie(user))
        .send({
          authIdentities,
          user
        });
    }
  );

  app.post<{ Body: GoogleAuthPayload }>("/api/auth/google", async (request, reply) => {
    if (!options.sessionManager || !options.googleTokenVerifier) {
      return reply.code(503).send({
        error: "Google auth is not configured"
      });
    }

    if (!request.body.credential) {
      return reply.code(401).send({
        error: "invalid Google auth payload"
      });
    }

    const verified = await options.googleTokenVerifier.verifyIdToken(
      request.body.credential
    );

    if (!verified) {
      return reply.code(401).send({
        error: "invalid Google auth payload"
      });
    }

    const sessionUser = options.sessionManager.readCookie(request.headers.cookie);
    const user = await upsertGoogleUserOrReplyConflict(
      options.repository,
      {
        ...verified,
        linkedUserId: sessionUser?.id
      },
      reply
    );

    if (!user) {
      return reply;
    }

    const authIdentities = await options.repository.listAuthIdentities(user.id);

    return reply
      .header("set-cookie", options.sessionManager.createCookie(user))
      .send({
        authIdentities,
        user
      });
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = options.sessionManager?.readCookie(request.headers.cookie);

    if (!user) {
      return reply.code(401).send({
        error: "authentication required"
      });
    }

    const authIdentities = await options.repository.listAuthIdentities(user.id);

    return {
      authIdentities,
      user
    };
  });

  app.post("/api/auth/logout", async (_request, reply) =>
    reply
      .header(
        "set-cookie",
        options.sessionManager?.clearCookie() ??
          "nuqora_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax"
      )
      .send({
        ok: true
      })
  );
}

async function upsertGoogleUserOrReplyConflict(
  repository: AuthRepository,
  input: GoogleAuthUserInput,
  reply: FastifyReply
): Promise<AuthUser | null> {
  try {
    return await repository.upsertGoogleUser(input);
  } catch (error) {
    if (error instanceof Error && error.name === "AuthIdentityConflictError") {
      reply.code(409).send({
        error: error.message
      });

      return null;
    }

    throw error;
  }
}

export function verifyTelegramAuthPayload(
  payload: TelegramAuthPayload,
  botToken: string,
  now = new Date()
):
  | {
      ok: true;
      user: TelegramAuthUserInput;
    }
  | {
      ok: false;
    } {
  if (!payload.id || !payload.auth_date || !payload.hash) {
    return {
      ok: false
    };
  }

  const authDate = Number.parseInt(String(payload.auth_date), 10);

  if (
    !Number.isFinite(authDate) ||
    Math.floor(now.getTime() / 1000) - authDate > telegramAuthMaxAgeSec
  ) {
    return {
      ok: false
    };
  }

  const dataCheckString = Object.entries(payload)
    .filter(([key, value]) => key !== "hash" && typeof value !== "undefined")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHash("sha256").update(botToken).digest();
  const expectedHash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  if (!safeEqual(payload.hash, expectedHash)) {
    return {
      ok: false
    };
  }

  return {
    ok: true,
    user: {
      firstName: payload.first_name ?? null,
      telegramId: String(payload.id)
    }
  };
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}
