import { Buffer } from "node:buffer";

import { type CreateRawMessageWithEntriesInput } from "@nuqora/database";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE, type IntakeOutput } from "@nuqora/shared";
import { describe, expect, it } from "vitest";

import { buildApp } from "../app.js";
import { SessionManager } from "../auth/session.js";
import { type IntakeClassifierInput } from "../telegram/types.js";

const sessionSecret = "test-session-secret-with-enough-entropy";

type UploadedAudioTranscriptionInput = {
  bytes: Buffer;
  durationSec: number;
  mimeType: string;
};

function createSessionCookie() {
  return new SessionManager(sessionSecret)
    .createCookie({
      authProvider: "google",
      firstName: "Slava",
      id: "user_google",
      telegramId: null
    })
    .split(";")[0];
}

function createClassifierOutput(title: string): IntakeOutput {
  return {
    clarifying_question: null,
    language: "ru",
    schema_version: "1.1",
    items: [
      {
        amount: null,
        category: null,
        client_item_id: "item_1",
        confidence: 0.92,
        currency: null,
        description: null,
        due_at: null,
        metadata: {
          content_type: null,
          list_name: null,
          original_title: null,
          quantity: null
        },
        needs_confirmation: false,
        occurred_at: null,
        source_span: title,
        status: "open",
        tags: [],
        timezone: DEFAULT_TIMEZONE,
        title,
        type: title.includes("идею") ? "idea" : "shopping_item"
      }
    ]
  };
}

function createDependencies() {
  const classifierInputs: IntakeClassifierInput[] = [];
  const persistedInputs: CreateRawMessageWithEntriesInput[] = [];
  const transcriberInputs: UploadedAudioTranscriptionInput[] = [];

  return {
    classifierInputs,
    dependencies: {
      audioTranscriber: {
        async transcribeUploadedAudio(input: UploadedAudioTranscriptionInput) {
          transcriberInputs.push(input);

          return {
            text: "сохранить идею про pwa"
          };
        }
      },
      classifier: {
        async classify(input: IntakeClassifierInput) {
          classifierInputs.push(input);

          return createClassifierOutput(input.text);
        }
      },
      persistence: {
        async createRawMessageWithEntries(input: CreateRawMessageWithEntriesInput) {
          persistedInputs.push(input);

          return {
            entries: input.entries.map((entry, index) => ({
              createdById: input.user.userId ?? "user_from_telegram",
              id: `entry_${index + 1}`,
              rawMessageId: "raw_1",
              title: entry.title,
              type: entry.type,
              userId: input.user.userId ?? "user_from_telegram",
              workspaceId: "workspace_1"
            })),
            rawMessage: {
              createdById: input.user.userId ?? "user_from_telegram",
              id: "raw_1",
              userId: input.user.userId ?? "user_from_telegram",
              workspaceId: "workspace_1"
            },
            user: {
              id: input.user.userId ?? "user_from_telegram",
              telegramId: null
            }
          };
        }
      }
    },
    persistedInputs,
    transcriberInputs
  };
}

describe("app intake API", () => {
  it("creates entries from authenticated Web App text input", async () => {
    const fake = createDependencies();
    const app = buildApp({
      appIntake: {
        dependencies: fake.dependencies
      },
      auth: {
        sessionSecret
      }
    });

    const response = await app.inject({
      headers: {
        cookie: createSessionCookie()
      },
      method: "POST",
      payload: {
        inputType: "text",
        text: "купить молоко"
      },
      url: "/api/intake"
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({
      entries: [
        {
          createdById: "user_google",
          id: "entry_1",
          rawMessageId: "raw_1",
          title: "купить молоко",
          type: "shopping_item",
          userId: "user_google",
          workspaceId: "workspace_1"
        }
      ],
      rawMessage: {
        createdById: "user_google",
        id: "raw_1",
        userId: "user_google",
        workspaceId: "workspace_1"
      }
    });
    expect(fake.classifierInputs).toEqual([
      {
        defaultCurrency: DEFAULT_CURRENCY,
        text: "купить молоко",
        timezone: DEFAULT_TIMEZONE,
        userTelegramId: "user_google"
      }
    ]);
    expect(fake.persistedInputs).toEqual([
      {
        entries: [
          expect.objectContaining({
            title: "купить молоко",
            type: "shopping_item"
          })
        ],
        rawMessage: {
          inputType: "text",
          rawText: "купить молоко",
          source: "app",
          transcribedText: null,
          voiceDurationSec: null
        },
        user: {
          defaultCurrency: DEFAULT_CURRENCY,
          language: "ru",
          timezone: DEFAULT_TIMEZONE,
          userId: "user_google"
        }
      }
    ]);

    await app.close();
  });

  it("transcribes uploaded Web App audio before classification", async () => {
    const fake = createDependencies();
    const app = buildApp({
      appIntake: {
        dependencies: fake.dependencies
      },
      auth: {
        sessionSecret
      }
    });
    const audioBytes = Buffer.from("webm-bytes");

    const response = await app.inject({
      headers: {
        cookie: createSessionCookie()
      },
      method: "POST",
      payload: {
        audioBase64: audioBytes.toString("base64"),
        durationSec: 4,
        inputType: "voice",
        mimeType: "audio/webm"
      },
      url: "/api/intake"
    });

    expect(response.statusCode).toBe(201);
    expect(fake.transcriberInputs).toEqual([
      {
        bytes: audioBytes,
        durationSec: 4,
        mimeType: "audio/webm"
      }
    ]);
    expect(fake.classifierInputs[0]).toMatchObject({
      text: "сохранить идею про pwa",
      userTelegramId: "user_google"
    });
    expect(fake.persistedInputs[0]?.rawMessage).toEqual({
      inputType: "voice",
      rawText: null,
      source: "app",
      transcribedText: "сохранить идею про pwa",
      voiceDurationSec: 4
    });

    await app.close();
  });

  it("requires a web session", async () => {
    const fake = createDependencies();
    const app = buildApp({
      appIntake: {
        dependencies: fake.dependencies
      },
      auth: {
        sessionSecret
      }
    });

    const response = await app.inject({
      method: "POST",
      payload: {
        inputType: "text",
        text: "купить молоко"
      },
      url: "/api/intake"
    });

    expect(response.statusCode).toBe(401);
    expect(fake.persistedInputs).toEqual([]);

    await app.close();
  });
});
