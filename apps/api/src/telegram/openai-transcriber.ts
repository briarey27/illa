import { basename } from "node:path";

import OpenAI, { toFile } from "openai";

import {
  type UploadedAudioTranscriptionInput,
  type UploadedAudioTranscriptionService,
  type VoiceTranscriptionInput,
  type VoiceTranscriptionResult,
  type VoiceTranscriptionService
} from "./types.js";

const defaultTranscriptionModel = "gpt-4o-mini-transcribe";
const defaultTelegramFileBaseUrl = "https://api.telegram.org/file";
const defaultTelegramBotApiBaseUrl = "https://api.telegram.org";
const defaultMaxFileSizeBytes = 20 * 1024 * 1024;

export type OpenAIAudioTranscriptionCreateInput = {
  file: File;
  model: string;
};

export type OpenAIAudioTranscriptionClient = {
  audio: {
    transcriptions: {
      create(
        input: OpenAIAudioTranscriptionCreateInput
      ): Promise<{ text: string } | string>;
    };
  };
};

export type OpenAITelegramVoiceTranscriptionServiceOptions = {
  client: OpenAIAudioTranscriptionClient;
  fetch?: typeof fetch;
  maxFileSizeBytes?: number;
  model: string;
  telegramBotApiBaseUrl?: string;
  telegramBotToken: string | undefined;
  telegramFileBaseUrl?: string;
};

export type ConfiguredVoiceTranscriptionServiceOptions = {
  env?: Record<string, string | undefined>;
};

type TelegramGetFileResponse = {
  ok?: boolean;
  result?: {
    file_path?: string;
    file_size?: number;
  };
};

type DownloadedTelegramFile = {
  bytes: Buffer;
  contentType: string;
  filename: string;
};

export class OpenAITelegramVoiceTranscriptionService
  implements VoiceTranscriptionService
{
  readonly model: string;

  private readonly client: OpenAIAudioTranscriptionClient;
  private readonly fetch: typeof fetch;
  private readonly maxFileSizeBytes: number;
  private readonly telegramBotApiBaseUrl: string;
  private readonly telegramBotToken: string | undefined;
  private readonly telegramFileBaseUrl: string;

  constructor(options: OpenAITelegramVoiceTranscriptionServiceOptions) {
    this.client = options.client;
    this.fetch = options.fetch ?? fetch;
    this.maxFileSizeBytes =
      options.maxFileSizeBytes ?? defaultMaxFileSizeBytes;
    this.model = options.model;
    this.telegramBotApiBaseUrl =
      options.telegramBotApiBaseUrl ?? defaultTelegramBotApiBaseUrl;
    this.telegramBotToken = options.telegramBotToken;
    this.telegramFileBaseUrl =
      options.telegramFileBaseUrl ?? defaultTelegramFileBaseUrl;
  }

  async transcribeVoice(
    input: VoiceTranscriptionInput
  ): Promise<VoiceTranscriptionResult> {
    if (!this.telegramBotToken) {
      throw new Error("TELEGRAM_BOT_TOKEN is not configured");
    }

    assertConfiguredFileSize(input.fileSizeBytes, this.maxFileSizeBytes);

    const filePath = await this.getTelegramFilePath(input.fileId);
    const audioFile: DownloadedTelegramFile = await this.downloadTelegramFile(
      filePath
    );

    try {
      const transcription = await this.client.audio.transcriptions.create({
        file: await toFile(audioFile.bytes, audioFile.filename, {
          type: audioFile.contentType
        }),
        model: this.model
      });
      const text =
        typeof transcription === "string" ? transcription : transcription.text;
      const trimmedText = text.trim();

      if (!trimmedText) {
        throw new Error("OpenAI transcription returned empty text");
      }

      return {
        text: trimmedText
      };
    } finally {
      audioFile.bytes.fill(0);
    }
  }

  private async getTelegramFilePath(fileId: string): Promise<string> {
    const response = await this.fetch(
      `${this.telegramBotApiBaseUrl}/bot${this.telegramBotToken}/getFile`,
      {
        body: JSON.stringify({
          file_id: fileId
        }),
        headers: {
          "content-type": "application/json"
        },
        method: "POST"
      }
    );

    if (!response.ok) {
      throw new Error(`Telegram getFile failed with status ${response.status}`);
    }

    const body = (await response.json()) as TelegramGetFileResponse;
    const fileSize = body.result?.file_size;
    const filePath = body.result?.file_path;

    if (!body.ok || typeof filePath !== "string" || filePath.length === 0) {
      throw new Error("Telegram getFile returned an invalid file response");
    }

    assertConfiguredFileSize(fileSize ?? null, this.maxFileSizeBytes);

    return filePath;
  }

  private async downloadTelegramFile(
    filePath: string
  ): Promise<DownloadedTelegramFile> {
    const response = await this.fetch(
      `${this.telegramFileBaseUrl}/bot${this.telegramBotToken}/${encodeTelegramFilePath(
        filePath
      )}`
    );

    if (!response.ok) {
      throw new Error(
        `Telegram file download failed with status ${response.status}`
      );
    }

    const contentLength = response.headers.get("content-length");

    if (contentLength) {
      assertConfiguredFileSize(
        Number.parseInt(contentLength, 10),
        this.maxFileSizeBytes
      );
    }

    const bytes = Buffer.from(await response.arrayBuffer());

    assertConfiguredFileSize(bytes.byteLength, this.maxFileSizeBytes);

    return {
      bytes,
      contentType:
        response.headers.get("content-type")?.split(";")[0]?.trim() ||
        "audio/ogg",
      filename: normalizeOpenAITranscriptionFilename(basename(filePath))
    };
  }
}

export class UnconfiguredVoiceTranscriptionService
  implements VoiceTranscriptionService
{
  async transcribeVoice(
    _input: VoiceTranscriptionInput
  ): Promise<VoiceTranscriptionResult> {
    throw new Error("Voice transcription service is not configured");
  }
}

export class OpenAIUploadedAudioTranscriptionService
  implements UploadedAudioTranscriptionService
{
  readonly model: string;

  constructor(
    private readonly client: OpenAIAudioTranscriptionClient,
    model: string
  ) {
    this.model = model;
  }

  async transcribeUploadedAudio(
    input: UploadedAudioTranscriptionInput
  ): Promise<VoiceTranscriptionResult> {
    try {
      const transcription = await this.client.audio.transcriptions.create({
        file: await toFile(input.bytes, createUploadedAudioFilename(input.mimeType), {
          type: input.mimeType
        }),
        model: this.model
      });
      const text =
        typeof transcription === "string" ? transcription : transcription.text;
      const trimmedText = text.trim();

      if (!trimmedText) {
        throw new Error("OpenAI transcription returned empty text");
      }

      return {
        text: trimmedText
      };
    } finally {
      input.bytes.fill(0);
    }
  }
}

export class UnconfiguredUploadedAudioTranscriptionService
  implements UploadedAudioTranscriptionService
{
  async transcribeUploadedAudio(
    _input: UploadedAudioTranscriptionInput
  ): Promise<VoiceTranscriptionResult> {
    throw new Error("Uploaded audio transcription service is not configured");
  }
}

export function createConfiguredVoiceTranscriptionService(
  options: ConfiguredVoiceTranscriptionServiceOptions = {}
): VoiceTranscriptionService {
  const env = options.env ?? process.env;
  const apiKey = env.OPENAI_API_KEY?.trim();
  const telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim();

  if (!apiKey || !telegramBotToken) {
    return new UnconfiguredVoiceTranscriptionService();
  }

  return new OpenAITelegramVoiceTranscriptionService({
    client: new OpenAI({
      apiKey
    }) as unknown as OpenAIAudioTranscriptionClient,
    model: env.OPENAI_TRANSCRIBE_MODEL?.trim() || defaultTranscriptionModel,
    telegramBotToken
  });
}

export function createConfiguredUploadedAudioTranscriptionService(
  options: ConfiguredVoiceTranscriptionServiceOptions = {}
): UploadedAudioTranscriptionService {
  const env = options.env ?? process.env;
  const apiKey = env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    return new UnconfiguredUploadedAudioTranscriptionService();
  }

  return new OpenAIUploadedAudioTranscriptionService(
    new OpenAI({
      apiKey
    }) as unknown as OpenAIAudioTranscriptionClient,
    env.OPENAI_TRANSCRIBE_MODEL?.trim() || defaultTranscriptionModel
  );
}

function assertConfiguredFileSize(
  fileSizeBytes: number | null,
  maxFileSizeBytes: number
): void {
  if (fileSizeBytes !== null && fileSizeBytes > maxFileSizeBytes) {
    throw new Error(
      "Telegram voice file exceeds the configured download limit"
    );
  }
}

function encodeTelegramFilePath(filePath: string): string {
  return filePath.split("/").map(encodeURIComponent).join("/");
}

function normalizeOpenAITranscriptionFilename(filename: string): string {
  const fallbackFilename = filename || "voice.ogg";

  return fallbackFilename.toLowerCase().endsWith(".oga")
    ? `${fallbackFilename.slice(0, -4)}.ogg`
    : fallbackFilename;
}

function createUploadedAudioFilename(mimeType: string): string {
  switch (mimeType) {
    case "audio/mp4":
    case "audio/m4a":
      return "web-intake.m4a";
    case "audio/mpeg":
      return "web-intake.mp3";
    case "audio/ogg":
      return "web-intake.ogg";
    case "audio/wav":
      return "web-intake.wav";
    default:
      return "web-intake.webm";
  }
}
