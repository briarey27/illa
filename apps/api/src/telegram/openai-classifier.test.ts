import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import {
  OpenAIIntakeClassifier,
  createConfiguredIntakeClassifier,
  createOpenAIStructuredOutputTextFormat
} from "./openai-classifier.js";

const repoRoot = fileURLToPath(new URL("../../../..", import.meta.url));
const contractPath = `${repoRoot}/contracts/intake-output.schema.json`;
const promptPath = `${repoRoot}/prompts/intake-classifier.system.md`;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

const expenseOutput = {
  schema_version: "1.1",
  language: "ru",
  items: [
    {
      client_item_id: "item-1",
      type: "expense",
      title: "кофе",
      description: null,
      amount: "12",
      currency: "EUR",
      category: "coffee",
      tags: [],
      occurred_at: null,
      due_at: null,
      timezone: "Europe/Amsterdam",
      status: "done",
      source_span: "Потратил 12 евро на кофе",
      confidence: 0.94,
      needs_confirmation: false,
      metadata: {
        content_type: null,
        list_name: null,
        quantity: null,
        original_title: null
      }
    }
  ],
  clarifying_question: null
};

describe("OpenAIIntakeClassifier", () => {
  it("calls Responses API with the Nuqora strict schema and parses output_text", async () => {
    const create = vi.fn(async () => ({
      output_text: JSON.stringify(expenseOutput)
    }));
    const classifier = new OpenAIIntakeClassifier({
      client: {
        responses: {
          create
        }
      },
      model: "gpt-5-nano",
      schema: readJson<unknown>(contractPath),
      systemPrompt: readFileSync(promptPath, "utf8"),
      now: () => new Date("2026-05-24T12:00:00.000Z")
    });

    const output = await classifier.classify({
      defaultCurrency: "EUR",
      language: "ru",
      text: "Потратил 12 евро на кофе",
      timezone: "Europe/Amsterdam",
      userTelegramId: "70001"
    });

    expect(output.items[0]).toMatchObject({
      amount: "12",
      currency: "EUR",
      needs_confirmation: false,
      title: "кофе",
      type: "expense"
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        input: expect.stringContaining("Потратил 12 евро на кофе"),
        instructions: expect.stringContaining("Nuqora intake classifier"),
        model: "gpt-5-nano",
        store: false,
        text: {
          format: expect.objectContaining({
            name: "nuqora_intake_output",
            strict: true,
            type: "json_schema"
          })
        }
      })
    );
    const request = create.mock.calls.at(0)?.at(0);

    expect(JSON.stringify(request)).not.toContain("70001");
  });

  it("returns manual-review fallback and emits sanitized diagnostics when model output is invalid", async () => {
    const onDiagnostic = vi.fn();
    const classifier = new OpenAIIntakeClassifier({
      client: {
        responses: {
          create: vi.fn(async () => ({
            output_text: "{\"items\":[]}"
          }))
        }
      },
      model: "gpt-5-nano",
      onDiagnostic,
      schema: readJson<unknown>(contractPath),
      systemPrompt: readFileSync(promptPath, "utf8")
    });

    const output = await classifier.classify({
      defaultCurrency: "EUR",
      language: "ru",
      text: "что-то непонятное",
      timezone: "Europe/Amsterdam",
      userTelegramId: "70001"
    });

    expect(output.items).toEqual([
      expect.objectContaining({
        needs_confirmation: true,
        title: "Needs manual review",
        type: "unknown"
      })
    ]);
    expect(onDiagnostic).toHaveBeenCalledWith({
      event: "openai_intake_parse_failed",
      model: "gpt-5-nano",
      outputSource: "output_text",
      rawTextLogged: false,
      validationErrors: expect.arrayContaining([expect.any(String)])
    });
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain("что-то непонятное");
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain("70001");
  });

  it("applies deterministic sanity rules before considering fallback model escalation", async () => {
    const create = vi.fn(async () => ({
      output_text: JSON.stringify({
        schema_version: "1.1",
        language: "ru",
        items: [
          {
            client_item_id: "item-1",
            type: "task",
            title: "Почитать \"100 лет одиночества\"",
            description: null,
            amount: null,
            currency: null,
            category: null,
            tags: [],
            occurred_at: null,
            due_at: null,
            timezone: "Europe/Amsterdam",
            status: "open",
            source_span: "Почитать \"100 лет одиночества\"",
            confidence: 0.62,
            needs_confirmation: true,
            metadata: {
              content_type: null,
              list_name: null,
              quantity: null,
              original_title: null
            }
          }
        ],
        clarifying_question: "Это задача?"
      })
    }));
    const classifier = new OpenAIIntakeClassifier({
      client: {
        responses: {
          create
        }
      },
      fallbackModel: "gpt-5-mini",
      model: "gpt-5-nano",
      schema: readJson<unknown>(contractPath),
      systemPrompt: readFileSync(promptPath, "utf8")
    });

    const output = await classifier.classify({
      defaultCurrency: "EUR",
      language: "ru",
      text: "Почитать \"100 лет одиночества\"",
      timezone: "Europe/Amsterdam",
      userTelegramId: "70001"
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(output.clarifying_question).toBeNull();
    expect(output.items[0]).toMatchObject({
      category: "book",
      confidence: 0.95,
      metadata: {
        content_type: "book",
        list_name: "reading",
        original_title: "100 лет одиночества"
      },
      needs_confirmation: false,
      tags: ["reading"],
      title: "100 лет одиночества",
      type: "watchlist"
    });
  });

  it("uses the fallback model when the primary model remains uncertain", async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({
        output_text: JSON.stringify({
          schema_version: "1.1",
          language: "ru",
          items: [
            {
              client_item_id: "item-1",
              type: "unknown",
              title: "Needs manual review",
              description: null,
              amount: null,
              currency: null,
              category: null,
              tags: [],
              occurred_at: null,
              due_at: null,
              timezone: "Europe/Amsterdam",
              status: "open",
              source_span: null,
              confidence: 0.3,
              needs_confirmation: true,
              metadata: {
                content_type: null,
                list_name: null,
                quantity: null,
                original_title: null
              }
            }
          ],
          clarifying_question: "Что сохранить?"
        })
      })
      .mockResolvedValueOnce({
        output_text: JSON.stringify({
          schema_version: "1.1",
          language: "ru",
          items: [
            {
              client_item_id: "item-1",
              type: "note",
              title: "завтра договор",
              description: null,
              amount: null,
              currency: null,
              category: null,
              tags: [],
              occurred_at: null,
              due_at: null,
              timezone: "Europe/Amsterdam",
              status: "open",
              source_span: "завтра договор",
              confidence: 0.82,
              needs_confirmation: false,
              metadata: {
                content_type: null,
                list_name: null,
                quantity: null,
                original_title: null
              }
            }
          ],
          clarifying_question: null
        })
      });
    const classifier = new OpenAIIntakeClassifier({
      client: {
        responses: {
          create
        }
      },
      fallbackModel: "gpt-5-mini",
      model: "gpt-5-nano",
      schema: readJson<unknown>(contractPath),
      systemPrompt: readFileSync(promptPath, "utf8")
    });

    const output = await classifier.classify({
      defaultCurrency: "EUR",
      language: "ru",
      text: "завтра договор",
      timezone: "Europe/Amsterdam",
      userTelegramId: "70001"
    });

    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls.map((call) => call[0].model)).toEqual([
      "gpt-5-nano",
      "gpt-5-mini"
    ]);
    expect(output.items[0]).toMatchObject({
      confidence: 0.84,
      title: "завтра договор",
      type: "task"
    });
  });

  it("emits sanitized diagnostics when the model returns valid unknown items", async () => {
    const onDiagnostic = vi.fn();
    const create = vi.fn(async () => ({
      output_text: JSON.stringify({
        schema_version: "1.1",
        language: "ru",
        items: [
          {
            client_item_id: "item-1",
            type: "unknown",
            title: "Needs manual review",
            description: null,
            amount: null,
            currency: null,
            category: null,
            tags: [],
            occurred_at: null,
            due_at: null,
            timezone: "Europe/Amsterdam",
            status: "open",
            source_span: null,
            confidence: 0.2,
            needs_confirmation: true,
            metadata: {
              content_type: null,
              list_name: null,
              quantity: null,
              original_title: null
            }
          }
        ],
        clarifying_question: "Что сохранить?"
      })
    }));
    const classifier = new OpenAIIntakeClassifier({
      client: {
        responses: {
          create
        }
      },
      model: "gpt-5-nano",
      onDiagnostic,
      schema: readJson<unknown>(contractPath),
      systemPrompt: readFileSync(promptPath, "utf8")
    });

    const output = await classifier.classify({
      defaultCurrency: "EUR",
      language: "ru",
      text: "секретный пользовательский текст",
      timezone: "Europe/Amsterdam",
      userTelegramId: "70001"
    });

    expect(output.items[0]?.type).toBe("unknown");
    expect(onDiagnostic).toHaveBeenCalledWith({
      event: "openai_intake_unknown_items",
      itemCount: 1,
      itemTypes: ["unknown"],
      model: "gpt-5-nano",
      rawTextLogged: false,
      unknownCount: 1
    });
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain(
      "секретный пользовательский текст"
    );
    expect(JSON.stringify(onDiagnostic.mock.calls)).not.toContain("70001");
  });

  it("normalizes nullable JSON Schema types for OpenAI strict structured outputs", () => {
    const format = createOpenAIStructuredOutputTextFormat(
      readJson<unknown>(contractPath)
    );
    const schema = format.schema as {
      properties: {
        items: {
          items: {
            properties: Record<string, unknown>;
            required: string[];
          };
        };
      };
    };
    const schemaText = JSON.stringify(format.schema);

    expect(format.strict).toBe(true);
    expect(schema.properties.items.items.properties.title).toEqual({
      type: "string"
    });
    expect(schema.properties.items.items.properties.metadata).toMatchObject({
      additionalProperties: false,
      properties: {
        content_type: expect.objectContaining({
          anyOf: expect.any(Array)
        }),
        list_name: expect.any(Object),
        original_title: expect.any(Object),
        quantity: expect.any(Object)
      },
      required: ["content_type", "list_name", "quantity", "original_title"],
      type: "object"
    });
    expect(schema.properties.items.items.required).toContain("title");
    expect(schema.properties.items.items.required).toContain("metadata");
    expect(schemaText).not.toContain("\"type\":[");
    expect(schemaText).not.toContain("\"format\"");
    expect(schemaText).not.toContain("\"minimum\"");
    expect(schemaText).not.toContain("\"minItems\"");
    expect(schemaText).toContain("\"anyOf\"");
  });
});

describe("createConfiguredIntakeClassifier", () => {
  it("uses fallback when OpenAI API key is not configured", () => {
    const classifier = createConfiguredIntakeClassifier({
      env: {}
    });

    expect(classifier.constructor.name).toBe("FallbackIntakeClassifier");
  });

  it("uses OpenAI when an API key is configured", () => {
    const classifier = createConfiguredIntakeClassifier({
      env: {
        OPENAI_API_KEY: "test-key",
        OPENAI_CLASSIFIER_MODEL: "gpt-5-nano"
      }
    });

    expect(classifier.constructor.name).toBe("OpenAIIntakeClassifier");
  });
});
