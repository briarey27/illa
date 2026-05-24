import { type ReminderDeliveryRecord } from "@nuqora/database";

import { type TelegramClient } from "../telegram/types.js";

export type ReminderRepository = {
  findDuePending(now: Date, limit: number): Promise<ReminderDeliveryRecord[]>;
  markSent(
    id: string,
    input: { deliveredAt: Date; telegramMessageId: string | null }
  ): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
};

export type RunReminderTickInput = {
  batchSize: number;
  now: Date;
  repository: ReminderRepository;
  telegramClient: TelegramClient;
};

export type StartReminderWorkerInput = {
  batchSize: number;
  intervalMs: number;
  repository: ReminderRepository;
  telegramClient: TelegramClient;
  onError?: (error: unknown) => void;
  onTick?: (result: RunReminderTickResult) => void;
};

export type RunReminderTickResult = {
  failed: number;
  sent: number;
  skipped: number;
};

export async function runReminderTick(
  input: RunReminderTickInput
): Promise<RunReminderTickResult> {
  const dueDeliveries = await input.repository.findDuePending(
    input.now,
    input.batchSize
  );
  const result: RunReminderTickResult = {
    failed: 0,
    sent: 0,
    skipped: 0
  };

  for (const delivery of dueDeliveries) {
    if (!delivery.recipientUser.telegramId) {
      await input.repository.markFailed(
        delivery.id,
        "Reminder recipient has no Telegram id"
      );
      result.skipped += 1;
      continue;
    }

    try {
      const sendResult = await input.telegramClient.sendMessage({
        chatId: delivery.recipientUser.telegramId,
        text: `Напоминание: ${delivery.entry.title}`
      });

      await input.repository.markSent(delivery.id, {
        deliveredAt: input.now,
        telegramMessageId: sendResult?.messageId ?? null
      });
      result.sent += 1;
    } catch (error: unknown) {
      await input.repository.markFailed(delivery.id, getErrorMessage(error));
      result.failed += 1;
    }
  }

  return result;
}

export function startReminderWorker(input: StartReminderWorkerInput): NodeJS.Timeout {
  return setInterval(() => {
    void runReminderTick({
      batchSize: input.batchSize,
      now: new Date(),
      repository: input.repository,
      telegramClient: input.telegramClient
    })
      .then((result) => {
        input.onTick?.(result);
      })
      .catch((error: unknown) => {
        input.onError?.(error);
      });
  }, input.intervalMs);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unknown reminder delivery error";
}
