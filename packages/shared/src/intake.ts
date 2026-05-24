import { z } from "zod";

export const intakeSchemaVersion = "1.0";

export const intakeOutputPropertyKeys = [
  "schema_version",
  "language",
  "items",
  "clarifying_question"
] as const;

export const intakeItemPropertyKeys = [
  "client_item_id",
  "type",
  "title",
  "description",
  "amount",
  "currency",
  "category",
  "tags",
  "occurred_at",
  "due_at",
  "timezone",
  "status",
  "source_span",
  "confidence",
  "needs_confirmation",
  "metadata"
] as const;

export const intakeItemTypes = [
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

export const intakeItemStatuses = [
  "open",
  "done",
  "scheduled",
  "archived"
] as const;

const nullableStringSchema = z.string().nullable();
const nullableDateTimeSchema = z.string().datetime().nullable();

export const intakeItemSchema = z.strictObject({
  client_item_id: z.string(),
  type: z.enum(intakeItemTypes),
  title: z.string(),
  description: nullableStringSchema,
  amount: nullableStringSchema,
  currency: nullableStringSchema,
  category: nullableStringSchema,
  tags: z.array(z.string()),
  occurred_at: nullableDateTimeSchema,
  due_at: nullableDateTimeSchema,
  timezone: nullableStringSchema,
  status: z.enum(intakeItemStatuses).nullable(),
  source_span: nullableStringSchema,
  confidence: z.number().min(0).max(1),
  needs_confirmation: z.boolean(),
  metadata: z.strictObject({})
});

export const intakeOutputSchema = z.strictObject({
  schema_version: z.literal(intakeSchemaVersion),
  language: z.string(),
  items: z.array(intakeItemSchema).min(1),
  clarifying_question: nullableStringSchema
});

export type IntakeItem = z.infer<typeof intakeItemSchema>;
export type IntakeOutput = z.infer<typeof intakeOutputSchema>;
export type IntakeItemType = IntakeItem["type"];
export type IntakeItemStatus = NonNullable<IntakeItem["status"]>;

export type IntakeParseSuccess = {
  ok: true;
  output: IntakeOutput;
  fallback: null;
  errors: [];
};

export type IntakeParseFailure = {
  ok: false;
  output: null;
  fallback: IntakeOutput;
  errors: string[];
};

export type IntakeParseResult = IntakeParseSuccess | IntakeParseFailure;

export type IntakeFallbackOptions = {
  language?: string;
  clientItemId?: string;
  clarifyingQuestion?: string;
};

export type StructuredOutputTextFormat = {
  type: "json_schema";
  name: "nuqora_intake_output";
  strict: true;
  schema: unknown;
};

export function buildIntakeStructuredOutputTextFormat(
  schema: unknown
): StructuredOutputTextFormat {
  return {
    type: "json_schema",
    name: "nuqora_intake_output",
    strict: true,
    schema
  };
}

export function parseIntakeModelOutput(
  modelOutput: string | unknown,
  fallbackOptions: IntakeFallbackOptions = {}
): IntakeParseResult {
  const decoded = decodeModelOutput(modelOutput);

  if (!decoded.ok) {
    return {
      ok: false,
      output: null,
      fallback: createFallbackIntakeOutput(fallbackOptions),
      errors: [decoded.error]
    };
  }

  const parsed = intakeOutputSchema.safeParse(decoded.value);

  if (parsed.success) {
    return {
      ok: true,
      output: parsed.data,
      fallback: null,
      errors: []
    };
  }

  return {
    ok: false,
    output: null,
    fallback: createFallbackIntakeOutput(fallbackOptions),
    errors: parsed.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "root";
      return `${path}: ${issue.message}`;
    })
  };
}

export function createFallbackIntakeOutput(
  options: IntakeFallbackOptions = {}
): IntakeOutput {
  return {
    schema_version: intakeSchemaVersion,
    language: options.language ?? "unknown",
    items: [
      {
        client_item_id: options.clientItemId ?? "fallback-1",
        type: "unknown",
        title: "Needs manual review",
        description: null,
        amount: null,
        currency: null,
        category: null,
        tags: [],
        occurred_at: null,
        due_at: null,
        timezone: null,
        status: null,
        source_span: null,
        confidence: 0,
        needs_confirmation: true,
        metadata: {}
      }
    ],
    clarifying_question:
      options.clarifyingQuestion ??
      "I could not parse this safely. Please confirm or rephrase."
  };
}

function decodeModelOutput(
  modelOutput: string | unknown
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof modelOutput !== "string") {
    return {
      ok: true,
      value: modelOutput
    };
  }

  try {
    return {
      ok: true,
      value: JSON.parse(modelOutput)
    };
  } catch {
    return {
      ok: false,
      error: "model output is not valid JSON"
    };
  }
}
