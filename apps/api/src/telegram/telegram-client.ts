import { type TelegramClient, type TelegramSendMessageInput } from "./types.js";

export class TelegramBotClient implements TelegramClient {
  constructor(private readonly token: string | undefined) {}

  async sendMessage(input: TelegramSendMessageInput): Promise<void> {
    if (!this.token) {
      throw new Error("TELEGRAM_BOT_TOKEN is not configured");
    }

    const response = await fetch(
      `https://api.telegram.org/bot${this.token}/sendMessage`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          chat_id: input.chatId,
          text: input.text
        })
      }
    );

    if (!response.ok) {
      throw new Error(`Telegram sendMessage failed with ${response.status}`);
    }
  }
}
