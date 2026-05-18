import { describe, expect, it } from "vitest";

import { buildSetWebhookRequest } from "./set-webhook.js";

describe("telegram set webhook script", () => {
  it("builds a Telegram setWebhook request with secret token and message updates", () => {
    expect(
      buildSetWebhookRequest({
        publicAppUrl: "https://api.example.com/",
        secretToken: "secret-token",
        telegramBotToken: "bot-token"
      })
    ).toEqual({
      body: {
        allowed_updates: ["message"],
        drop_pending_updates: false,
        secret_token: "secret-token",
        url: "https://api.example.com/webhooks/telegram"
      },
      url: "https://api.telegram.org/botbot-token/setWebhook"
    });
  });

  it("rejects non-HTTPS public app URLs", () => {
    expect(() =>
      buildSetWebhookRequest({
        publicAppUrl: "http://api.example.com",
        secretToken: "secret-token",
        telegramBotToken: "bot-token"
      })
    ).toThrow("PUBLIC_APP_URL must be an HTTPS URL");
  });
});
