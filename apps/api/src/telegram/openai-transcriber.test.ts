import { describe, expect, it, vi } from "vitest";

import {
  OpenAITelegramVoiceTranscriptionService,
  type OpenAIAudioTranscriptionClient
} from "./openai-transcriber.js";

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json"
    },
    status
  });
}

describe("OpenAITelegramVoiceTranscriptionService", () => {
  it("downloads Telegram voice bytes and transcribes them with OpenAI without writing audio to storage", async () => {
    const downloadedAudio = new ArrayBuffer(4);

    new Uint8Array(downloadedAudio).set([1, 2, 3, 4]);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({
          ok: true,
          result: {
            file_path: "voice/file_123.oga",
            file_size: 4
          }
        })
      )
      .mockResolvedValueOnce({
        arrayBuffer: async () => downloadedAudio,
        headers: new Headers({
          "content-type": "audio/ogg"
        }),
        ok: true
      } as Response);
    const transcriptionCreate = vi.fn(async (input) => {
      const file = input.file as { name?: string; type?: string };

      expect(file.name).toBe("file_123.ogg");
      expect(file.type).toBe("audio/ogg");
      expect(input.model).toBe("gpt-4o-mini-transcribe");

      return {
        text: "Купить молоко"
      };
    });
    const openAIClient = {
      audio: {
        transcriptions: {
          create: transcriptionCreate
        }
      }
    } satisfies OpenAIAudioTranscriptionClient;
    const service = new OpenAITelegramVoiceTranscriptionService({
      client: openAIClient,
      fetch: fetchMock,
      model: "gpt-4o-mini-transcribe",
      telegramBotToken: "telegram-token"
    });

    await expect(
      service.transcribeVoice({
        durationSec: 12,
        fileId: "telegram-file-id",
        fileSizeBytes: 4
      })
    ).resolves.toEqual({
      text: "Купить молоко"
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://api.telegram.org/bottelegram-token/getFile",
      {
        body: JSON.stringify({
          file_id: "telegram-file-id"
        }),
        headers: {
          "content-type": "application/json"
        },
        method: "POST"
      }
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.telegram.org/file/bottelegram-token/voice/file_123.oga"
    );
    expect(transcriptionCreate).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array(downloadedAudio))).toEqual([0, 0, 0, 0]);
  });

  it("rejects Telegram files above the configured download limit before calling OpenAI", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      createJsonResponse({
        ok: true,
        result: {
          file_path: "voice/large.oga",
          file_size: 21
        }
      })
    );
    const transcriptionCreate = vi.fn();
    const openAIClient = {
      audio: {
        transcriptions: {
          create: transcriptionCreate
        }
      }
    } satisfies OpenAIAudioTranscriptionClient;
    const service = new OpenAITelegramVoiceTranscriptionService({
      client: openAIClient,
      fetch: fetchMock,
      maxFileSizeBytes: 20,
      model: "gpt-4o-mini-transcribe",
      telegramBotToken: "telegram-token"
    });

    await expect(
      service.transcribeVoice({
        durationSec: 12,
        fileId: "telegram-file-id",
        fileSizeBytes: null
      })
    ).rejects.toThrow("Telegram voice file exceeds the configured download limit");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(transcriptionCreate).not.toHaveBeenCalled();
  });

  it("passes Telegram video note mp4 downloads to OpenAI without converting media", async () => {
    const downloadedVideo = new ArrayBuffer(4);

    new Uint8Array(downloadedVideo).set([5, 6, 7, 8]);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        createJsonResponse({
          ok: true,
          result: {
            file_path: "video_notes/file_456.mp4",
            file_size: 4
          }
        })
      )
      .mockResolvedValueOnce({
        arrayBuffer: async () => downloadedVideo,
        headers: new Headers({
          "content-type": "video/mp4"
        }),
        ok: true
      } as Response);
    const transcriptionCreate = vi.fn(async (input) => {
      const file = input.file as { name?: string; type?: string };

      expect(file.name).toBe("file_456.mp4");
      expect(file.type).toBe("video/mp4");

      return {
        text: "Напомни завтра оплатить счёт"
      };
    });
    const openAIClient = {
      audio: {
        transcriptions: {
          create: transcriptionCreate
        }
      }
    } satisfies OpenAIAudioTranscriptionClient;
    const service = new OpenAITelegramVoiceTranscriptionService({
      client: openAIClient,
      fetch: fetchMock,
      model: "gpt-4o-mini-transcribe",
      telegramBotToken: "telegram-token"
    });

    await expect(
      service.transcribeVoice({
        durationSec: 9,
        fileId: "video-note-file-id",
        fileSizeBytes: 4,
        mediaKind: "video_note"
      })
    ).resolves.toEqual({
      text: "Напомни завтра оплатить счёт"
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.telegram.org/file/bottelegram-token/video_notes/file_456.mp4"
    );
    expect(transcriptionCreate).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array(downloadedVideo))).toEqual([0, 0, 0, 0]);
  });
});
