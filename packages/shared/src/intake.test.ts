import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  buildIntakeStructuredOutputTextFormat,
  intakeItemMetadataContentTypes,
  intakeItemPropertyKeys,
  intakeItemTypes,
  intakeOutputPropertyKeys,
  intakeOutputSchema,
  parseIntakeModelOutput,
  type IntakeOutput
} from "./intake.js";
import { applyClassificationSanityRules } from "./intake-sanity-rules.js";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const contractPath = `${repoRoot}/contracts/intake-output.schema.json`;
const fixturesPath = `${repoRoot}/tests/classifier.fixtures.json`;
const goldenRuPath = `${repoRoot}/tests/intake-golden.ru.json`;

type JsonSchemaObject = {
  additionalProperties?: boolean;
  properties: Record<string, JsonSchemaObject>;
  required?: string[];
  enum?: unknown[];
  items?: JsonSchemaObject;
};

type ClassifierFixture = {
  name: string;
  input: string;
  output: unknown;
};

type GoldenFixture = {
  text: string;
  expected: {
    amount?: string;
    category?: string;
    currency?: string;
    metadata?: {
      content_type?: string | null;
      list_name?: string | null;
      original_title?: string | null;
      quantity?: string | null;
    };
    needs_confirmation?: boolean;
    tags_include?: string[];
    title?: string;
    title_contains?: string;
    type: string;
  };
};

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

describe("intake contract", () => {
  it("keeps JSON Schema in sync with the Zod contract shape", () => {
    const schema = readJson<JsonSchemaObject>(contractPath);
    const itemSchema = schema.properties.items.items;

    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual([...intakeOutputPropertyKeys]);
    expect(Object.keys(schema.properties)).toEqual([...intakeOutputPropertyKeys]);

    expect(itemSchema?.additionalProperties).toBe(false);
    expect(itemSchema?.required).toEqual([...intakeItemPropertyKeys]);
    expect(Object.keys(itemSchema?.properties ?? {})).toEqual([
      ...intakeItemPropertyKeys
    ]);
    expect(itemSchema?.properties.type.enum).toEqual([...intakeItemTypes]);
    expect(itemSchema?.properties.metadata.additionalProperties).toBe(false);
    expect(itemSchema?.properties.metadata.properties.content_type.enum).toEqual([
      ...intakeItemMetadataContentTypes,
      null
    ]);
    expect(itemSchema?.properties.metadata.required).toEqual([
      "content_type",
      "list_name",
      "quantity",
      "original_title"
    ]);
  });

  it("builds the Responses API strict json_schema text format", () => {
    const schema = readJson<unknown>(contractPath);

    expect(buildIntakeStructuredOutputTextFormat(schema)).toMatchObject({
      type: "json_schema",
      name: "nuqora_intake_output",
      strict: true,
      schema
    });
  });

  it("validates classifier fixtures without calling OpenAI", () => {
    const fixtures = readJson<ClassifierFixture[]>(fixturesPath);

    expect(fixtures.map((fixture) => fixture.name)).toEqual([
      "expense_reminder_watchlist",
      "note_only",
      "ambiguous_reminder",
      "category_correction",
      "call_work_tomorrow",
      "movie_watchlist_raven",
      "income_rub_prize"
    ]);

    for (const fixture of fixtures) {
      expect(fixture.input.length).toBeGreaterThan(0);
      expect(intakeOutputSchema.parse(fixture.output).schema_version).toBe("1.1");
    }
  });

  it("preserves normalized semantic metadata from model output", () => {
    const result = parseIntakeModelOutput({
      schema_version: "1.1",
      language: "ru",
      items: [
        {
          client_item_id: "item-1",
          type: "watchlist",
          title: "100 лет одиночества",
          description: null,
          amount: null,
          currency: null,
          category: "book",
          tags: ["reading"],
          occurred_at: null,
          due_at: null,
          timezone: "Europe/Amsterdam",
          status: "open",
          source_span: "Почитать \"100 лет одиночества\"",
          confidence: 0.95,
          needs_confirmation: false,
          metadata: {
            content_type: "book",
            list_name: "reading",
            quantity: "",
            original_title: " 100 лет одиночества "
          }
        }
      ],
      clarifying_question: null
    });

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error(result.errors.join("\n"));
    }

    expect(result.output.items[0]?.metadata).toEqual({
      content_type: "book",
      list_name: "reading",
      quantity: null,
      original_title: "100 лет одиночества"
    });
  });

  it("applies deterministic Russian sanity rules for golden examples", () => {
    const fixtures = readJson<GoldenFixture[]>(goldenRuPath);

    expect(fixtures).toHaveLength(30);

    for (const fixture of fixtures) {
      const output = applyClassificationSanityRules(
        fixture.text,
        createSingleTaskOutput(fixture.text)
      );
      const item = output.items[0];

      expect(item, fixture.text).toBeDefined();
      expect(item?.type, fixture.text).toBe(fixture.expected.type);

      if (fixture.expected.title !== undefined) {
        expect(item?.title, fixture.text).toBe(fixture.expected.title);
      }

      if (fixture.expected.title_contains !== undefined) {
        expect(item?.title, fixture.text).toContain(
          fixture.expected.title_contains
        );
      }

      if (fixture.expected.amount !== undefined) {
        expect(item?.amount, fixture.text).toBe(fixture.expected.amount);
      }

      if (fixture.expected.currency !== undefined) {
        expect(item?.currency, fixture.text).toBe(fixture.expected.currency);
      }

      if (fixture.expected.category !== undefined) {
        expect(item?.category, fixture.text).toBe(fixture.expected.category);
      }

      if (fixture.expected.needs_confirmation !== undefined) {
        expect(item?.needs_confirmation, fixture.text).toBe(
          fixture.expected.needs_confirmation
        );
      }

      for (const tag of fixture.expected.tags_include ?? []) {
        expect(item?.tags, fixture.text).toContain(tag);
      }

      if (fixture.expected.metadata !== undefined) {
        expect(item?.metadata, fixture.text).toMatchObject(
          fixture.expected.metadata
        );
      }
    }
  });

  it("collapses obvious single-intent reading phrases when the model over-splits output", () => {
    const output = applyClassificationSanityRules("Почитать \"100 лет одиночества\"", {
      ...createSingleTaskOutput("Почитать \"100 лет одиночества\""),
      items: [
        createTaskItem("Почитать \"100 лет одиночества\"", "item-1"),
        createTaskItem("Почитать книгу", "item-2"),
        createTaskItem("100 лет одиночества", "item-3"),
        createTaskItem("Гарсиа Маркес", "item-4")
      ]
    });

    expect(output.items).toHaveLength(1);
    expect(output.clarifying_question).toBeNull();
    expect(output.items[0]).toMatchObject({
      client_item_id: "item-1",
      type: "watchlist",
      title: "100 лет одиночества",
      category: "book",
      tags: ["reading"],
      metadata: {
        content_type: "book",
        list_name: "reading",
        original_title: "100 лет одиночества"
      },
      needs_confirmation: false
    });
  });

  it("parses valid model JSON strings", () => {
    const fixtures = readJson<ClassifierFixture[]>(fixturesPath);
    const result = parseIntakeModelOutput(JSON.stringify(fixtures[0]?.output));

    expect(result.ok).toBe(true);
    expect(result.output?.items).toHaveLength(3);
  });

  it("normalizes common model output drift before validation", () => {
    const result = parseIntakeModelOutput({
      schema_version: "1.1",
      language: "ru",
      items: [
        {
          client_item_id: "",
          type: "task",
          title: "созвониться завтра",
          description: "",
          amount: "",
          currency: "usd",
          category: "",
          tags: [],
          occurred_at: "",
          due_at: "tomorrow",
          timezone: "Europe/Amsterdam",
          status: "open",
          source_span: "",
          confidence: 1.4,
          needs_confirmation: false,
          metadata: {}
        }
      ],
      clarifying_question: ""
    });

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error(result.errors.join("\n"));
    }

    expect(result.output.items[0]).toMatchObject({
      amount: null,
      category: null,
      client_item_id: "item-1",
      confidence: 1,
      currency: null,
      description: null,
      due_at: null,
      needs_confirmation: true,
      source_span: null,
      title: "созвониться завтра",
      type: "task"
    });
    expect(result.output.clarifying_question).toBeNull();
  });

  it("normalizes non-semantic classifier drift before validation", () => {
    const result = parseIntakeModelOutput({
      schema_version: "1.1",
      language: "ru",
      items: [
        {
          client_item_id: "item-1",
          type: "income",
          title: "приз",
          description: null,
          amount: 71000000,
          currency: "rub",
          category: "prize",
          tags: null,
          occurred_at: null,
          due_at: null,
          timezone: "Europe/Amsterdam",
          status: "active",
          source_span: "Получил 71000000 рублей приз",
          confidence: "0.93",
          needs_confirmation: null,
          metadata: {
            source: "prize"
          }
        }
      ],
      clarifying_question: null
    });

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error(result.errors.join("\n"));
    }

    expect(result.output.items[0]).toMatchObject({
      amount: "71000000",
      confidence: 0.93,
      currency: "RUB",
      metadata: {
        content_type: null,
        list_name: null,
        quantity: null,
        original_title: null
      },
      needs_confirmation: true,
      status: null,
      tags: [],
      title: "приз",
      type: "income"
    });
  });

  it("accepts ISO datetimes with timezone offsets from the classifier", () => {
    const result = parseIntakeModelOutput({
      schema_version: "1.1",
      language: "ru",
      items: [
        {
          client_item_id: "item-1",
          type: "reminder",
          title: "позвонить врачу",
          description: null,
          amount: null,
          currency: null,
          category: null,
          tags: [],
          occurred_at: null,
          due_at: "2026-05-26T10:00:00+02:00",
          timezone: "Europe/Amsterdam",
          status: "scheduled",
          source_span: null,
          confidence: 0.91,
          needs_confirmation: false,
          metadata: {}
        }
      ],
      clarifying_question: null
    });

    expect(result.ok).toBe(true);
    expect(result.output?.items[0]?.due_at).toBe("2026-05-26T10:00:00+02:00");
  });

  it("returns a confirmation fallback for invalid model output", () => {
    const result = parseIntakeModelOutput(
      {
        schema_version: "1.1",
        language: "ru",
        items: []
      },
      {
        language: "ru"
      }
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected invalid model output to return fallback");
    }

    expect(result.output).toBeNull();
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.fallback.items).toEqual([
      expect.objectContaining({
        type: "unknown",
        confidence: 0,
        needs_confirmation: true,
        title: "Needs manual review"
      })
    ]);
  });
});

function createSingleTaskOutput(text: string): IntakeOutput {
  return {
    schema_version: "1.1",
    language: "ru",
    items: [
      {
        client_item_id: "item-1",
        type: "task",
        title: text,
        description: null,
        amount: null,
        currency: null,
        category: null,
        tags: [],
        occurred_at: null,
        due_at: null,
        timezone: "Europe/Amsterdam",
        status: "open",
        source_span: text,
        confidence: 0.55,
        needs_confirmation: true,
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
}

function createTaskItem(
  title: string,
  clientItemId: string
): IntakeOutput["items"][number] {
  return {
    client_item_id: clientItemId,
    type: "task",
    title,
    description: null,
    amount: null,
    currency: null,
    category: null,
    tags: [],
    occurred_at: null,
    due_at: null,
    timezone: "Europe/Amsterdam",
    status: "open",
    source_span: title,
    confidence: 0.7,
    needs_confirmation: true,
    metadata: {
      content_type: null,
      list_name: null,
      quantity: null,
      original_title: null
    }
  };
}
