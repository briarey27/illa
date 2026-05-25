import { z } from "zod";

export const intakeSchemaVersion = "1.1";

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

export const intakeItemMetadataContentTypes = [
  "book",
  "article",
  "movie",
  "series",
  "video",
  "podcast",
  "place",
  "unknown"
] as const;

const intakeItemTypeSet = new Set<string>(intakeItemTypes);
const intakeItemStatusSet = new Set<string>(intakeItemStatuses);
const intakeItemMetadataContentTypeSet = new Set<string>(
  intakeItemMetadataContentTypes
);
const nullableStringSchema = z.string().nullable();
const nullableDateTimeSchema = z.string().datetime({ offset: true }).nullable();

export const intakeItemMetadataSchema = z.strictObject({
  content_type: z.enum(intakeItemMetadataContentTypes).nullable(),
  list_name: nullableStringSchema,
  quantity: nullableStringSchema,
  original_title: nullableStringSchema
});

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
  metadata: intakeItemMetadataSchema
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
export type IntakeItemMetadata = z.infer<typeof intakeItemMetadataSchema>;
export type IntakeItemMetadataContentType =
  (typeof intakeItemMetadataContentTypes)[number];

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

  const parsed = intakeOutputSchema.safeParse(normalizeDecodedOutput(decoded.value));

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

function normalizeDecodedOutput(value: unknown): unknown {
  if (!isRecord(value)) {
    return value;
  }

  const normalized = {
    ...value
  };

  normalized.language = normalizeNullableString(normalized.language) ?? "unknown";
  normalized.clarifying_question = normalizeNullableString(
    normalized.clarifying_question
  );

  if (Array.isArray(normalized.items)) {
    normalized.items = normalized.items.map((item, index) =>
      normalizeDecodedItem(item, index)
    );
  }

  return normalized;
}

function normalizeDecodedItem(value: unknown, index: number): unknown {
  if (!isRecord(value)) {
    return value;
  }

  const type = normalizeItemType(value.type);
  const isFinancial = type === "expense" || type === "income";
  const normalized = {
    ...value
  };

  normalized.type = type;
  normalized.client_item_id =
    typeof normalized.client_item_id === "string" &&
    normalized.client_item_id.trim().length > 0
      ? normalized.client_item_id
      : `item-${index + 1}`;
  normalized.description = normalizeNullableString(normalized.description);
  normalized.amount = isFinancial
    ? normalizeAmount(normalized.amount)
    : null;
  normalized.currency = isFinancial
    ? normalizeCurrency(normalized.currency)
    : null;
  normalized.category = normalizeNullableString(normalized.category);
  normalized.tags = normalizeTags(normalized.tags);
  normalized.occurred_at = normalizeNullableDateTime(normalized.occurred_at);
  normalized.timezone = normalizeNullableString(normalized.timezone);
  normalized.status = normalizeStatus(normalized.status);
  normalized.source_span = normalizeNullableString(normalized.source_span);
  normalized.metadata = normalizeMetadata(normalized.metadata);

  const dueAt = normalizeNullableDateTime(normalized.due_at);
  normalized.due_at = dueAt;

  if (value.due_at !== null && value.due_at !== undefined && dueAt === null) {
    normalized.needs_confirmation = true;
  }

  normalized.confidence = normalizeConfidence(normalized.confidence);
  normalized.needs_confirmation =
    typeof normalized.needs_confirmation === "boolean"
      ? normalized.needs_confirmation
      : true;

  return normalized;
}

function normalizeItemType(value: unknown): string {
  if (typeof value !== "string") {
    return "unknown";
  }

  const normalized = value.trim().toLowerCase();

  if (intakeItemTypeSet.has(normalized)) {
    return normalized;
  }

  return "unknown";
}

function normalizeNullableString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

function normalizeAmount(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return normalizeNullableString(value);
}

function normalizeCurrency(value: unknown): string | null {
  const normalized = normalizeNullableString(value);

  return normalized ? normalized.toUpperCase() : null;
}

function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function normalizeStatus(value: unknown): string | null {
  const normalized = normalizeNullableString(value)?.toLowerCase();

  return normalized && intakeItemStatusSet.has(normalized) ? normalized : null;
}

function normalizeMetadata(value: unknown): IntakeItemMetadata {
  const record = isRecord(value) ? value : {};

  return {
    content_type: normalizeMetadataContentType(record.content_type),
    list_name: normalizeNullableString(record.list_name),
    quantity: normalizeNullableString(record.quantity),
    original_title: normalizeNullableString(record.original_title)
  };
}

function normalizeMetadataContentType(
  value: unknown
): IntakeItemMetadataContentType | null {
  const normalized = normalizeNullableString(value)?.toLowerCase();

  if (!normalized) {
    return null;
  }

  return intakeItemMetadataContentTypeSet.has(normalized)
    ? (normalized as IntakeItemMetadataContentType)
    : "unknown";
}

function createEmptyMetadata(): IntakeItemMetadata {
  return {
    content_type: null,
    list_name: null,
    quantity: null,
    original_title: null
  };
}

function normalizeConfidence(value: unknown): number {
  const confidence =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseFloat(value)
        : 0;

  if (!Number.isFinite(confidence)) {
    return 0;
  }

  return Math.min(1, Math.max(0, confidence));
}

function normalizeNullableDateTime(value: unknown): string | null {
  const normalized = normalizeNullableString(value);

  if (!normalized) {
    return null;
  }

  const parsed = z.string().datetime({ offset: true }).safeParse(normalized);

  return parsed.success ? parsed.data : null;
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
        metadata: createEmptyMetadata()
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
