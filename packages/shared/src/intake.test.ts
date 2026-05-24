import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  buildIntakeStructuredOutputTextFormat,
  intakeItemPropertyKeys,
  intakeItemTypes,
  intakeOutputPropertyKeys,
  intakeOutputSchema,
  parseIntakeModelOutput
} from "./intake.js";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const contractPath = `${repoRoot}/contracts/intake-output.schema.json`;
const fixturesPath = `${repoRoot}/tests/classifier.fixtures.json`;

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
      "category_correction"
    ]);

    for (const fixture of fixtures) {
      expect(fixture.input.length).toBeGreaterThan(0);
      expect(intakeOutputSchema.parse(fixture.output).schema_version).toBe("1.0");
    }
  });

  it("parses valid model JSON strings", () => {
    const fixtures = readJson<ClassifierFixture[]>(fixturesPath);
    const result = parseIntakeModelOutput(JSON.stringify(fixtures[0]?.output));

    expect(result.ok).toBe(true);
    expect(result.output?.items).toHaveLength(3);
  });

  it("returns a confirmation fallback for invalid model output", () => {
    const result = parseIntakeModelOutput(
      {
        schema_version: "1.0",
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
