import { Buffer } from "node:buffer";

import {
  type EntryStatus,
  type EntryType,
  type CreateRawMessageWithEntriesInput,
  type CreateRawMessageWithEntriesResult
} from "@nuqora/database";
import { type IntakeOutput } from "@nuqora/shared";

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
  video_note?: TelegramVideoNote;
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

export type TelegramVideoNote = {
  duration: number;
  file_id: string;
  file_unique_id?: string;
  file_size?: number;
  length: number;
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
  forcedType?: EntryType;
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

export type UserDeletionService = {
  deleteByTelegramId(telegramId: string): Promise<boolean>;
};

export type VoiceTranscriptionInput = {
  fileId: string;
  durationSec: number;
  fileSizeBytes: number | null;
  mediaKind?: "voice" | "video_note";
};

export type VoiceTranscriptionResult = {
  text: string;
};

export type VoiceTranscriptionService = {
  transcribeVoice(input: VoiceTranscriptionInput): Promise<VoiceTranscriptionResult>;
};

export type UploadedAudioTranscriptionInput = {
  bytes: Buffer;
  durationSec: number;
  mimeType: string;
};

export type UploadedAudioTranscriptionService = {
  readonly model?: string;
  transcribeUploadedAudio(
    input: UploadedAudioTranscriptionInput
  ): Promise<VoiceTranscriptionResult>;
};

export type UsageReservationInput = {
  userTelegramId: string;
  messageCount: number;
  voiceSeconds: number;
  occurredAt: Date;
};

export type UsageQuotaExceededReason = "messages" | "voice_seconds";

export type UsageReservationResult =
  | {
      allowed: true;
    }
  | {
      allowed: false;
      reason: UsageQuotaExceededReason;
    };

export type AiUsageOperation = "classify" | "transcribe" | "correction";

export type AiUsageLogInput = {
  userTelegramId: string;
  provider: string;
  model: string;
  operation: AiUsageOperation;
  inputTokens?: number | null;
  cachedInputTokens?: number | null;
  outputTokens?: number | null;
  audioSeconds?: number | null;
  estimatedCostUsd?: string | null;
};

export type UsageTracker = {
  reserve(input: UsageReservationInput): Promise<UsageReservationResult>;
  logAiUsage(input: AiUsageLogInput): Promise<void>;
};

export type RateLimitInput = {
  key: string;
  occurredAt: Date;
};

export type RateLimitResult =
  | {
      allowed: true;
    }
  | {
      allowed: false;
      retryAfterSec: number;
    };

export type RateLimiter = {
  check(input: RateLimitInput): Promise<RateLimitResult>;
};

export type IntakePersistence = {
  createRawMessageWithEntries(
    input: CreateRawMessageWithEntriesInput
  ): Promise<CreateRawMessageWithEntriesResult>;
};

export type IdempotencyStore = {
  claim(key: string): Promise<boolean>;
};
