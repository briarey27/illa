import {
  type CreateRawMessageWithEntriesInput,
  type EntryCreateInput
} from "@illa/database";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, type IntakeOutput } from "@illa/shared";

import { type TelegramMessage, type TelegramUpdate } from "./types.js";

export function createIntakePersistenceInput(
  update: TelegramUpdate,
  message: TelegramMessage,
  classifierOutput: IntakeOutput
): CreateRawMessageWithEntriesInput {
  const userTelegramId = getUserTelegramId(message);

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
      inputType: "text",
      rawText: message.text ?? null
    },
    entries: classifierOutput.items.map(mapItemToEntry)
  };
}

export function getUserTelegramId(message: TelegramMessage): string {
  return String(message.from?.id ?? message.chat.id);
}

function mapItemToEntry(item: IntakeOutput["items"][number]): EntryCreateInput {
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
      category: item.category,
      client_item_id: item.client_item_id,
      source_span: item.source_span,
      tags: item.tags,
      timezone: item.timezone
    }
  };
}
