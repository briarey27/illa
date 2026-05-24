import {
  getPrismaClient,
  PrismaReminderRepository
} from "@nuqora/database";

import { TelegramBotClient } from "./telegram/telegram-client.js";
import { startReminderWorker } from "./worker/reminder-worker.js";

const intervalMs = Number.parseInt(
  process.env.REMINDER_WORKER_INTERVAL_MS ?? "60000",
  10
);
const batchSize = Number.parseInt(
  process.env.REMINDER_WORKER_BATCH_SIZE ?? "25",
  10
);

const repository = new PrismaReminderRepository(await getPrismaClient());
const telegramClient = new TelegramBotClient(process.env.TELEGRAM_BOT_TOKEN);

startReminderWorker({
  batchSize,
  intervalMs,
  onError(error) {
    console.error("Reminder worker tick failed", error);
  },
  onTick(result) {
    if (result.sent > 0 || result.failed > 0 || result.skipped > 0) {
      console.info("Reminder worker tick", result);
    }
  },
  repository,
  telegramClient
});

console.info("Reminder worker started", {
  batchSize,
  intervalMs
});
