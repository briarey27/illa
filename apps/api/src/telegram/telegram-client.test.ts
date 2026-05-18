import { afterEach, describe, expect, it, vi } from "vitest";

import { TelegramBotClient } from "./telegram-client.js";

describe("TelegramBotClient", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns sent Telegram message id", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        json: async () => ({
          ok: true,
          result: {
            message_id: 777
          }
        }),
        ok: true
      }))
    );
    const client = new TelegramBotClient("token");

    await expect(
      client.sendMessage({
        chatId: "70001",
        text: "Напоминание: позвонить врачу"
      })
    ).resolves.toEqual({
      messageId: "777"
    });
  });
});
