import { describe, expect, it } from "vitest";

import { buildApp, parseTelegramAllowedUserIds } from "./app.js";

describe("GET /health", () => {
  it("returns service health", async () => {
    const app = buildApp();

    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      service: "nuqora-api",
      status: "ok"
    });

    await app.close();
  });
});

describe("parseTelegramAllowedUserIds", () => {
  it("parses comma and whitespace separated Telegram user ids", () => {
    expect(
      Array.from(parseTelegramAllowedUserIds("70001, 70002\n70003", false) ?? [])
    ).toEqual(["70001", "70002", "70003"]);
  });

  it("allows all users in non-production when no allowlist is configured", () => {
    expect(parseTelegramAllowedUserIds(undefined, false)).toBeUndefined();
  });

  it("denies all users in production when no allowlist is configured", () => {
    expect(parseTelegramAllowedUserIds(undefined, true)).toEqual(new Set());
  });
});
