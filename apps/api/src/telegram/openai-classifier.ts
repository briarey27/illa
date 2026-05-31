import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import OpenAI from "openai";

import {
  applyClassificationSanityRules,
  buildIntakeStructuredOutputTextFormat,
  parseIntakeModelOutput,
  type IntakeOutput,
  type IntakeParseResult,
  type StructuredOutputTextFormat
} from "@nuqora/shared";

import { FallbackIntakeClassifier } from "./classifier.js";
import {
  type IntakeClassifier,
  type IntakeClassifierInput
} from "./types.js";

export type OpenAIIntakeDiagnostic =
  | {
      event: "openai_intake_parse_failed";
      model: string;
      outputSource: "output_parsed" | "output_text" | "empty";
      rawTextLogged: false;
      validationErrors: string[];
    }
  | {
      event: "openai_intake_unknown_items";
      itemCount: number;
      itemTypes: string[];
      model: string;
      rawTextLogged: false;
      unknownCount: number;
    };

type OpenAIResponseCreateParams = {
  input: string;
  instructions: string;
  model: string;
  store: false;
  text: {
    format: StructuredOutputTextFormat;
  };
};

type OpenAIResponseResult = {
  output_parsed?: unknown;
  output_text?: string;
};

export type OpenAIResponsesClient = {
  responses: {
    create(input: OpenAIResponseCreateParams): Promise<OpenAIResponseResult>;
  };
};

export type OpenAIIntakeClassifierOptions = {
  client: OpenAIResponsesClient;
  model: string;
  fallbackModel?: string | null;
  fallbackConfidenceThreshold?: number;
  onDiagnostic?: (diagnostic: OpenAIIntakeDiagnostic) => void;
  schema: unknown;
  systemPrompt: string;
  now?: () => Date;
};

export type ConfiguredIntakeClassifierOptions = {
  env?: Record<string, string | undefined>;
  onDiagnostic?: (diagnostic: OpenAIIntakeDiagnostic) => void;
  promptPath?: string;
  schemaPath?: string;
};

const defaultClassifierModel = "gpt-5-nano";
const defaultFallbackClassifierModel = "gpt-5-mini";
const defaultFallbackConfidenceThreshold = 0.75;
const unsupportedStrictSchemaKeywords = new Set([
  "format",
  "maximum",
  "maxItems",
  "maxLength",
  "minimum",
  "minItems",
  "minLength",
  "pattern"
]);

export class OpenAIIntakeClassifier implements IntakeClassifier {
  readonly model: string;

  private readonly client: OpenAIResponsesClient;
  private readonly fallbackConfidenceThreshold: number;
  private readonly fallbackModel: string | null;
  private readonly format: StructuredOutputTextFormat;
  private readonly now: () => Date;
  private readonly onDiagnostic: ((diagnostic: OpenAIIntakeDiagnostic) => void) | null;
  private readonly systemPrompt: string;

  constructor(options: OpenAIIntakeClassifierOptions) {
    this.client = options.client;
    this.fallbackModel = options.fallbackModel ?? null;
    this.fallbackConfidenceThreshold =
      options.fallbackConfidenceThreshold ?? defaultFallbackConfidenceThreshold;
    this.format = createOpenAIStructuredOutputTextFormat(options.schema);
    this.model = options.model;
    this.now = options.now ?? (() => new Date());
    this.onDiagnostic = options.onDiagnostic ?? null;
    this.systemPrompt = options.systemPrompt;
  }

  async classify(input: IntakeClassifierInput): Promise<IntakeOutput> {
    const primary = await this.createAndParse(input, this.model);

    if (primary.parsed.ok) {
      const output = applyClassificationSanityRules(input.text, primary.parsed.output);
      const fallbackModel = this.fallbackModel;

      if (fallbackModel && this.shouldUseFallbackModel(output)) {
        const fallback = await this.createAndParse(input, fallbackModel);

        if (fallback.parsed.ok) {
          const fallbackOutput = applyClassificationSanityRules(
            input.text,
            fallback.parsed.output
          );

          this.emitUnknownItemsDiagnostic(fallbackOutput);

          return fallbackOutput;
        }
      }

      this.emitUnknownItemsDiagnostic(output);

      return output;
    }

    if (this.fallbackModel) {
      const fallback = await this.createAndParse(input, this.fallbackModel);

      if (fallback.parsed.ok) {
        const fallbackOutput = applyClassificationSanityRules(
          input.text,
          fallback.parsed.output
        );

        this.emitUnknownItemsDiagnostic(fallbackOutput);

        return fallbackOutput;
      }
    }

    this.onDiagnostic?.({
      event: "openai_intake_parse_failed",
      model: this.model,
      outputSource: primary.outputSource,
      rawTextLogged: false,
      validationErrors: primary.parsed.errors
    });

    return primary.parsed.fallback;
  }

  private async createAndParse(
    input: IntakeClassifierInput,
    model: string
  ): Promise<{
    outputSource: "output_parsed" | "output_text" | "empty";
    parsed: IntakeParseResult;
  }> {
    const response = await this.client.responses.create({
      input: buildClassifierInput(input, this.now()),
      instructions: buildClassifierInstructions(this.systemPrompt, input),
      model,
      store: false,
      text: {
        format: this.format
      }
    });
    const outputSource = getOutputSource(response);
    const parsed = parseIntakeModelOutput(
      response.output_parsed ?? response.output_text ?? "",
      {
        language: input.language
      }
    );

    return {
      outputSource,
      parsed
    };
  }

  private shouldUseFallbackModel(output: IntakeOutput): boolean {
    if (!this.fallbackModel || this.fallbackModel === this.model) {
      return false;
    }

    return output.items.some(
      (item) =>
        item.type === "unknown" ||
        item.needs_confirmation ||
        item.confidence < this.fallbackConfidenceThreshold
    );
  }

  private emitUnknownItemsDiagnostic(output: IntakeOutput): void {
    const itemTypes = output.items.map((item) => item.type);
    const unknownCount = itemTypes.filter((type) => type === "unknown").length;

    if (unknownCount === 0) {
      return;
    }

    this.onDiagnostic?.({
      event: "openai_intake_unknown_items",
      itemCount: output.items.length,
      itemTypes,
      model: this.model,
      rawTextLogged: false,
      unknownCount
    });
  }
}

export function createConfiguredIntakeClassifier(
  options: ConfiguredIntakeClassifierOptions = {}
): IntakeClassifier {
  const env = options.env ?? process.env;
  const apiKey = env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    return new FallbackIntakeClassifier();
  }

  return new OpenAIIntakeClassifier({
    client: new OpenAI({
      apiKey
    }) as unknown as OpenAIResponsesClient,
    fallbackConfidenceThreshold: parseFallbackConfidenceThreshold(
      env.OPENAI_CLASSIFIER_FALLBACK_CONFIDENCE_THRESHOLD
    ),
    fallbackModel: parseFallbackModel(env.OPENAI_CLASSIFIER_FALLBACK_MODEL),
    model: env.OPENAI_CLASSIFIER_MODEL?.trim() || defaultClassifierModel,
    onDiagnostic: options.onDiagnostic,
    schema: readJson(options.schemaPath ?? defaultSchemaPath()),
    systemPrompt: readFileSync(options.promptPath ?? defaultPromptPath(), "utf8")
  });
}

function parseFallbackModel(value: string | undefined): string | null {
  const normalized = value?.trim();

  if (normalized === undefined || normalized.length === 0) {
    return defaultFallbackClassifierModel;
  }

  return /^(?:off|false|none|disabled)$/iu.test(normalized) ? null : normalized;
}

function parseFallbackConfidenceThreshold(value: string | undefined): number {
  const parsed = value === undefined ? NaN : Number.parseFloat(value);

  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1
    ? parsed
    : defaultFallbackConfidenceThreshold;
}

export function createOpenAIStructuredOutputTextFormat(
  schema: unknown
): StructuredOutputTextFormat {
  return buildIntakeStructuredOutputTextFormat(normalizeSchemaForOpenAI(schema));
}

function buildClassifierInput(input: IntakeClassifierInput, now: Date): string {
  return JSON.stringify({
    current_datetime: now.toISOString(),
    default_currency: input.defaultCurrency,
    forced_type: input.forcedType ?? null,
    language: input.language ?? null,
    text: input.text,
    timezone: input.timezone
  });
}

function buildClassifierInstructions(
  systemPrompt: string,
  input: IntakeClassifierInput
): string {
  if (!input.forcedType) {
    return systemPrompt;
  }

  return `${systemPrompt}

Review resolution mode:
- The user selected the target rubric "${input.forcedType}" for this previously unrecognized entry.
- Return exactly one item.
- Set items[0].type to "${input.forcedType}".
- Parse the text into that rubric's structured fields.
- Do not return "unknown".`;
}

function defaultPromptPath(): string {
  return resolve(projectRoot(), "prompts/intake-classifier.system.md");
}

function defaultSchemaPath(): string {
  return resolve(projectRoot(), "contracts/intake-output.schema.json");
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function getOutputSource(
  response: OpenAIResponseResult
): "output_parsed" | "output_text" | "empty" {
  if (response.output_parsed !== undefined) {
    return "output_parsed";
  }

  return response.output_text !== undefined ? "output_text" : "empty";
}

function normalizeSchemaForOpenAI(
  value: unknown,
  inPropertiesMap = false
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeSchemaForOpenAI(item));
  }

  if (!isRecord(value)) {
    return value;
  }

  const normalized: Record<string, unknown> = {};

  for (const [key, childValue] of Object.entries(value)) {
    if (inPropertiesMap) {
      normalized[key] = normalizeSchemaForOpenAI(childValue);
      continue;
    }

    if (shouldDropSchemaKeyword(key)) {
      continue;
    }

    normalized[key === "const" ? "enum" : key] =
      key === "const"
        ? [childValue]
        : normalizeSchemaForOpenAI(childValue, key === "properties");
  }

  const rawType = normalized.type;

  if (Array.isArray(rawType)) {
    const schemaTypes = rawType.filter(
      (item): item is string => typeof item === "string"
    );

    if (schemaTypes.length > 1) {
      delete normalized.type;
      const rawEnum = Array.isArray(normalized.enum) ? normalized.enum : null;

      if (rawEnum) {
        delete normalized.enum;
      }

      normalized.anyOf = schemaTypes.map((schemaType) => {
        const variant: Record<string, unknown> = {
          type: schemaType
        };

        if (rawEnum) {
          const enumValues = rawEnum.filter((item) =>
            enumValueMatchesType(item, schemaType)
          );

          if (enumValues.length > 0) {
            variant.enum = enumValues;
          }
        }

        return variant;
      });
    }
  }

  if (normalized.type === "object" && normalized.additionalProperties === false) {
    const properties = isRecord(normalized.properties) ? normalized.properties : {};

    normalized.properties = properties;
    normalized.required = Array.isArray(normalized.required)
      ? normalized.required.filter(
          (item): item is string =>
            typeof item === "string" && Object.hasOwn(properties, item)
        )
      : Object.keys(properties);
  }

  return normalized;
}

function shouldDropSchemaKeyword(key: string): boolean {
  return (
    key === "$schema" ||
    key === "$id" ||
    key === "title" ||
    unsupportedStrictSchemaKeywords.has(key)
  );
}

function enumValueMatchesType(value: unknown, schemaType: string): boolean {
  if (schemaType === "null") {
    return value === null;
  }

  return typeof value === schemaType;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function projectRoot(start = process.cwd()): string {
  let current = start;

  while (!existsSync(resolve(current, "contracts/intake-output.schema.json"))) {
    const parent = dirname(current);

    if (parent === current) {
      return start;
    }

    current = parent;
  }

  return current;
}
