import {
  type EntryStatus,
  type EntryType,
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
  voice?: TelegramVoice;
};

export type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
};

export type TelegramVoice = {
  duration: number;
  file_id: string;
  file_unique_id?: string;
  mime_type?: string;
  file_size?: number;
};

export type TelegramSendMessageInput = {
  chatId: number | string;
  text: string;
};

export type TelegramSendMessageResult = {
  messageId: string | null;
};

export type TelegramClient = {
  sendMessage(input: TelegramSendMessageInput): Promise<TelegramSendMessageResult | void>;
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

export type TelegramCorrectionInput = {
  text: string;
  userTelegramId: string;
};

export type TelegramCorrectionSnapshot = {
  id: string;
  needsConfirmation: boolean;
  status: EntryStatus;
  title: string;
  type: EntryType;
};

export type TelegramCorrectionResult = {
  before: TelegramCorrectionSnapshot;
  after: TelegramCorrectionSnapshot;
  correction: {
    id: string;
  };
} | null;

export type TelegramCorrectionService = {
  applyCorrection(input: TelegramCorrectionInput): Promise<TelegramCorrectionResult>;
};

export type VoiceTranscriptionInput = {
  fileId: string;
  durationSec: number;
  fileSizeBytes: number | null;
};

export type VoiceTranscriptionResult = {
  text: string;
};

export type VoiceTranscriptionService = {
  transcribeVoice(input: VoiceTranscriptionInput): Promise<VoiceTranscriptionResult>;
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
