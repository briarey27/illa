import { createHmac, timingSafeEqual } from "node:crypto";

export type SessionUser = {
  authProvider?: string | null;
  firstName: string | null;
  id: string;
  telegramId: string | null;
};

export type SessionPayload = {
  expiresAt: number;
  issuedAt: number;
  user: SessionUser;
};

export const sessionCookieName = "nuqora_session";

export class SessionManager {
  constructor(
    private readonly secret: string,
    private readonly maxAgeSec = 60 * 60 * 24 * 30
  ) {}

  createCookie(user: SessionUser, now = new Date()): string {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const payload: SessionPayload = {
      expiresAt: issuedAt + this.maxAgeSec,
      issuedAt,
      user
    };
    const token = this.signPayload(payload);

    return [
      `${sessionCookieName}=${token}`,
      `Max-Age=${this.maxAgeSec}`,
      "Path=/",
      "HttpOnly",
      "Secure",
      "SameSite=Lax"
    ].join("; ");
  }

  clearCookie(): string {
    return [
      `${sessionCookieName}=`,
      "Max-Age=0",
      "Path=/",
      "HttpOnly",
      "Secure",
      "SameSite=Lax"
    ].join("; ");
  }

  readCookie(cookieHeader: string | undefined, now = new Date()): SessionUser | null {
    const token = parseCookie(cookieHeader)[sessionCookieName];

    if (!token) {
      return null;
    }

    return this.verifyToken(token, now)?.user ?? null;
  }

  private signPayload(payload: SessionPayload): string {
    const encodedPayload = encodeBase64Url(JSON.stringify(payload));
    const signature = this.sign(encodedPayload);

    return `${encodedPayload}.${signature}`;
  }

  private verifyToken(token: string, now: Date): SessionPayload | null {
    const [encodedPayload, signature] = token.split(".");

    if (!encodedPayload || !signature || !safeEqual(signature, this.sign(encodedPayload))) {
      return null;
    }

    const payload = decodePayload(encodedPayload);

    if (!payload || payload.expiresAt < Math.floor(now.getTime() / 1000)) {
      return null;
    }

    return payload;
  }

  private sign(value: string): string {
    return createHmac("sha256", this.secret).update(value).digest("base64url");
  }
}

export function createSessionManager(
  secret: string | undefined,
  nodeEnv = process.env.NODE_ENV
): SessionManager | null {
  if (secret) {
    return new SessionManager(secret);
  }

  if (nodeEnv === "production") {
    return null;
  }

  return new SessionManager("dev-only-session-secret");
}

function encodeBase64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decodePayload(value: string): SessionPayload | null {
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as
      | SessionPayload
      | null;

    if (
      !decoded ||
      typeof decoded.expiresAt !== "number" ||
      typeof decoded.issuedAt !== "number" ||
      typeof decoded.user?.id !== "string" ||
      (
        typeof decoded.user.authProvider !== "string" &&
        typeof decoded.user.authProvider !== "undefined" &&
        decoded.user.authProvider !== null
      ) ||
      (typeof decoded.user.telegramId !== "string" && decoded.user.telegramId !== null)
    ) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}

function parseCookie(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};

  for (const part of cookieHeader?.split(";") ?? []) {
    const [rawName, ...rawValue] = part.trim().split("=");

    if (rawName && rawValue.length > 0) {
      cookies[rawName] = rawValue.join("=");
    }
  }

  return cookies;
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}
