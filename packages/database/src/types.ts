export const inputSources = ["telegram", "app"] as const;
export type InputSource = (typeof inputSources)[number];

export const rawMessageInputTypes = ["text", "voice"] as const;
export type RawMessageInputType = (typeof rawMessageInputTypes)[number];

export const entryTypes = [
  "reminder",
  "task",
  "expense",
  "income",
  "note",
  "idea",
  "watchlist",
  "shopping_item",
  "link",
  "unknown"
] as const;
export type EntryType = (typeof entryTypes)[number];

export const entryStatuses = ["open", "done", "scheduled", "archived"] as const;
export type EntryStatus = (typeof entryStatuses)[number];

export const reminderDeliveryStatuses = [
  "pending",
  "sent",
  "failed",
  "cancelled"
] as const;
export type ReminderDeliveryStatus = (typeof reminderDeliveryStatuses)[number];

export type JsonObject = Record<string, unknown>;

export type IntakeUserInput = {
  userId?: string;
  telegramId?: string;
  timezone?: string;
  defaultCurrency?: string;
  language?: string;
};

export type RawMessageCreateInput = {
  source: InputSource;
  telegramUpdateId?: string | null;
  telegramMessageId?: string | null;
  inputType: RawMessageInputType;
  rawText?: string | null;
  transcribedText?: string | null;
  voiceDurationSec?: number | null;
};

export type EntryCreateInput = {
  type: EntryType;
  title: string;
  description?: string | null;
  status?: EntryStatus;
  occurredAt?: Date | null;
  dueAt?: Date | null;
  amount?: string | null;
  currency?: string | null;
  categoryId?: string | null;
  confidence: number;
  needsConfirmation: boolean;
  metadata?: JsonObject | null;
};

export type PersistedUser = {
  id: string;
  telegramId: string | null;
};

export type PersistedRawMessage = {
  createdById: string;
  id: string;
  userId: string;
  workspaceId: string;
};

export type PersistedEntry = {
  createdById: string;
  id: string;
  userId: string;
  rawMessageId: string;
  workspaceId: string;
  type: EntryType;
  title: string;
};

export type CreateRawMessageWithEntriesInput = {
  user: IntakeUserInput;
  rawMessage: RawMessageCreateInput;
  entries: EntryCreateInput[];
};

export type CreateRawMessageWithEntriesResult = {
  user: PersistedUser;
  rawMessage: PersistedRawMessage;
  entries: PersistedEntry[];
};

export type ReminderDeliveryCreateInput = {
  entryId: string;
  recipientUserId: string;
  userId: string;
  status: ReminderDeliveryStatus;
  dueAt: Date;
};

export type ReminderDeliveryRecord = {
  id: string;
  entryId: string;
  recipientUserId: string;
  userId: string;
  status: ReminderDeliveryStatus;
  dueAt: Date;
  deliveredAt?: Date | null;
  telegramMessageId?: string | null;
  error?: string | null;
  entry: {
    id: string;
    title: string;
  };
  recipientUser: {
    id: string;
    telegramId: string | null;
  };
  user: {
    id: string;
    telegramId: string | null;
  };
};
