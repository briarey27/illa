import { describe, expect, it } from "vitest";

import { createRedactedLoggerOptions } from "./security.js";

describe("security defaults", () => {
  it("redacts secrets and private message payloads from logger output", () => {
    expect(createRedactedLoggerOptions()).toEqual({
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "req.headers[\"x-telegram-bot-api-secret-token\"]",
          "req.body.message.text",
          "req.body.message.voice",
          "body.message.text",
          "body.message.voice",
          "TELEGRAM_BOT_TOKEN",
          "TELEGRAM_WEBHOOK_SECRET",
          "OPENAI_API_KEY",
          "DATABASE_URL"
        ],
        censor: "[Redacted]"
      }
    });
  });
});
