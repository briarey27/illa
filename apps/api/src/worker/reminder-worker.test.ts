import { describe, expect, it } from "vitest";

import {
  type ReminderRepository,
  runReminderTick
} from "./reminder-worker.js";
import { type TelegramClient } from "../telegram/types.js";

function createReminderRepository(): {
  failed: Array<{ id: string; error: string }>;
  repository: ReminderRepository;
  sent: Array<{ id: string; deliveredAt: Date; telegramMessageId: string | null }>;
} {
  const sent: Array<{ id: string; deliveredAt: Date; telegramMessageId: string | null }> = [];
  const failed: Array<{ id: string; error: string }> = [];

  return {
    failed,
    repository: {
      async findDuePending() {
        return [];
      },
      async markFailed(id, error) {
        failed.push({ id, error });
      },
      async markSent(id, input) {
        sent.push({ id, ...input });
      }
    },
    sent
  };
}

describe("runReminderTick", () => {
  it("sends due reminders and marks them as sent", async () => {
    const now = new Date("2026-05-18T10:00:00.000Z");
    const fake = createReminderRepository();
    fake.repository.findDuePending = async () => [
      {
        dueAt: new Date("2026-05-18T09:59:00.000Z"),
        entry: {
          id: "entry_1",
          title: "позвонить врачу"
        },
        entryId: "entry_1",
        id: "delivery_1",
        recipientUser: {
          id: "user_1",
          telegramId: "70001"
        },
        recipientUserId: "user_1",
        status: "pending",
        user: {
          id: "user_1",
          telegramId: "70001"
        },
        userId: "user_1"
      }
    ];
    const sentMessages: Array<{ chatId: number | string; text: string }> = [];
    const telegramClient = {
      async sendMessage(input) {
        sentMessages.push(input);

        return {
          messageId: "telegram_777"
        };
      }
    } satisfies TelegramClient;

    const result = await runReminderTick({
      batchSize: 10,
      now,
      repository: fake.repository,
      telegramClient
    });

    expect(result).toEqual({
      failed: 0,
      sent: 1,
      skipped: 0
    });
    expect(sentMessages).toEqual([
      {
        chatId: "70001",
        text: "Напоминание: позвонить врачу"
      }
    ]);
    expect(fake.sent).toEqual([
      {
        deliveredAt: now,
        id: "delivery_1",
        telegramMessageId: "telegram_777"
      }
    ]);
    expect(fake.failed).toEqual([]);
  });

  it("sends due reminders to the recipient user", async () => {
    const now = new Date("2026-05-18T10:00:00.000Z");
    const fake = createReminderRepository();
    fake.repository.findDuePending = async () => [
      {
        dueAt: new Date("2026-05-18T09:59:00.000Z"),
        entry: {
          id: "entry_1",
          title: "позвонить врачу"
        },
        entryId: "entry_1",
        id: "delivery_1",
        recipientUser: {
          id: "recipient_1",
          telegramId: "recipient-telegram"
        },
        recipientUserId: "recipient_1",
        status: "pending",
        user: {
          id: "creator_1",
          telegramId: "creator-telegram"
        },
        userId: "creator_1"
      }
    ];
    const sentMessages: Array<{ chatId: number | string; text: string }> = [];
    const telegramClient = {
      async sendMessage(input) {
        sentMessages.push(input);

        return {
          messageId: "telegram_777"
        };
      }
    } satisfies TelegramClient;

    await runReminderTick({
      batchSize: 10,
      now,
      repository: fake.repository,
      telegramClient
    });

    expect(sentMessages).toEqual([
      {
        chatId: "recipient-telegram",
        text: "Напоминание: позвонить врачу"
      }
    ]);
  });

  it("does not send reminders that are not returned by repository", async () => {
    const fake = createReminderRepository();
    const sentMessages: Array<{ chatId: number | string; text: string }> = [];
    const telegramClient = {
      async sendMessage(input) {
        sentMessages.push(input);
      }
    } satisfies TelegramClient;

    const result = await runReminderTick({
      batchSize: 10,
      now: new Date("2026-05-18T10:00:00.000Z"),
      repository: fake.repository,
      telegramClient
    });

    expect(result).toEqual({
      failed: 0,
      sent: 0,
      skipped: 0
    });
    expect(sentMessages).toEqual([]);
    expect(fake.sent).toEqual([]);
    expect(fake.failed).toEqual([]);
  });

  it("marks reminders as failed when Telegram send fails", async () => {
    const fake = createReminderRepository();
    fake.repository.findDuePending = async () => [
      {
        dueAt: new Date("2026-05-18T09:59:00.000Z"),
        entry: {
          id: "entry_1",
          title: "позвонить врачу"
        },
        entryId: "entry_1",
        id: "delivery_1",
        recipientUser: {
          id: "user_1",
          telegramId: "70001"
        },
        recipientUserId: "user_1",
        status: "pending",
        user: {
          id: "user_1",
          telegramId: "70001"
        },
        userId: "user_1"
      }
    ];
    const telegramClient = {
      async sendMessage() {
        throw new Error("Telegram unavailable");
      }
    } satisfies TelegramClient;

    const result = await runReminderTick({
      batchSize: 10,
      now: new Date("2026-05-18T10:00:00.000Z"),
      repository: fake.repository,
      telegramClient
    });

    expect(result).toEqual({
      failed: 1,
      sent: 0,
      skipped: 0
    });
    expect(fake.sent).toEqual([]);
    expect(fake.failed).toEqual([
      {
        error: "Telegram unavailable",
        id: "delivery_1"
      }
    ]);
  });

  it("marks reminders without Telegram user id as failed without sending", async () => {
    const fake = createReminderRepository();
    fake.repository.findDuePending = async () => [
      {
        dueAt: new Date("2026-05-18T09:59:00.000Z"),
        entry: {
          id: "entry_1",
          title: "позвонить врачу"
        },
        entryId: "entry_1",
        id: "delivery_1",
        recipientUser: {
          id: "user_1",
          telegramId: null
        },
        recipientUserId: "user_1",
        status: "pending",
        user: {
          id: "user_1",
          telegramId: null
        },
        userId: "user_1"
      }
    ];
    const sentMessages: Array<{ chatId: number | string; text: string }> = [];
    const telegramClient = {
      async sendMessage(input) {
        sentMessages.push(input);
      }
    } satisfies TelegramClient;

    const result = await runReminderTick({
      batchSize: 10,
      now: new Date("2026-05-18T10:00:00.000Z"),
      repository: fake.repository,
      telegramClient
    });

    expect(result).toEqual({
      failed: 0,
      sent: 0,
      skipped: 1
    });
    expect(sentMessages).toEqual([]);
    expect(fake.failed).toEqual([
      {
        error: "Reminder recipient has no Telegram id",
        id: "delivery_1"
      }
    ]);
  });
});
