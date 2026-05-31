import {
  type CreateRawMessageWithEntriesInput,
  type EntryCreateInput
} from "@nuqora/database";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, type IntakeOutput } from "@nuqora/shared";

import { type TelegramMessage, type TelegramUpdate } from "./types.js";

export type IntakePersistenceInputOptions = {
  inputType?: "text" | "voice";
  text?: string | null;
  transcribedText?: string | null;
  voiceDurationSec?: number | null;
};

export function createIntakePersistenceInput(
  update: TelegramUpdate,
  message: TelegramMessage,
  classifierOutput: IntakeOutput,
  options: IntakePersistenceInputOptions = {}
): CreateRawMessageWithEntriesInput {
  const userTelegramId = getUserTelegramId(message);
  const inputType = options.inputType ?? "text";

  return {
    user: {
      telegramId: userTelegramId,
      timezone: DEFAULT_TIMEZONE,
      defaultCurrency: DEFAULT_CURRENCY,
      language: message.from?.language_code ?? classifierOutput.language
    },
    rawMessage: {
      source: "telegram",
      telegramUpdateId: String(update.update_id),
      telegramMessageId: String(message.message_id),
      inputType,
      rawText: options.text ?? message.text ?? null,
      transcribedText: options.transcribedText ?? null,
      voiceDurationSec: options.voiceDurationSec ?? null
    },
    entries: classifierOutput.items.map(mapItemToEntry)
  };
}

export function getUserTelegramId(message: TelegramMessage): string {
  return String(message.from?.id ?? message.chat.id);
}

export function mapItemToEntry(
  item: IntakeOutput["items"][number]
): EntryCreateInput {
  return {
    type: item.type,
    title: item.title,
    description: item.description,
    status: item.status ?? "open",
    occurredAt: item.occurred_at ? new Date(item.occurred_at) : null,
    dueAt: item.due_at ? new Date(item.due_at) : null,
    amount: item.amount,
    currency: item.currency,
    confidence: item.confidence,
    needsConfirmation: item.needs_confirmation,
    metadata: {
      ...item.metadata,
      category: item.category,
      client_item_id: item.client_item_id,
      source_span: item.source_span,
      tags: item.tags,
      timezone: item.timezone
    }
  };
}
