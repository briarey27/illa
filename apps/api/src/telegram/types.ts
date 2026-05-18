import {
  type CreateRawMessageWithEntriesInput,
  type CreateRawMessageWithEntriesResult
} from "@illa/database";
import { type IntakeOutput } from "@illa/shared";

export type TelegramChat = {
  id: number | string;
  type?: string;
};

export type TelegramUser = {
  id: number;
  is_bot?: boolean;
  first_name?: string;
  language_code?: string;
};

export type TelegramMessage = {
  message_id: number;
  date?: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
};

export type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
};

export type TelegramSendMessageInput = {
  chatId: number | string;
  text: string;
};

export type TelegramClient = {
  sendMessage(input: TelegramSendMessageInput): Promise<void>;
};

export type IntakeClassifierInput = {
  text: string;
  userTelegramId: string;
  language?: string;
  timezone: string;
  defaultCurrency: string;
};

export type IntakeClassifier = {
  classify(input: IntakeClassifierInput): Promise<IntakeOutput>;
};

export type IntakePersistence = {
  createRawMessageWithEntries(
    input: CreateRawMessageWithEntriesInput
  ): Promise<CreateRawMessageWithEntriesResult>;
};

export type IdempotencyStore = {
  has(key: string): Promise<boolean>;
  mark(key: string): Promise<void>;
};
