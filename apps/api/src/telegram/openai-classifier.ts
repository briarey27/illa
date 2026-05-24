import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import OpenAI from "openai";

import {
  buildIntakeStructuredOutputTextFormat,
  parseIntakeModelOutput,
  type IntakeOutput,
  type StructuredOutputTextFormat
} from "@nuqora/shared";

import { FallbackIntakeClassifier } from "./classifier.js";
import {
  type IntakeClassifier,
  type IntakeClassifierInput
} from "./types.js";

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
  schema: unknown;
  systemPrompt: string;
  now?: () => Date;
};

export type ConfiguredIntakeClassifierOptions = {
  env?: Record<string, string | undefined>;
  promptPath?: string;
  schemaPath?: string;
};

const defaultClassifierModel = "gpt-5-nano";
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
  private readonly format: StructuredOutputTextFormat;
  private readonly now: () => Date;
  private readonly systemPrompt: string;

  constructor(options: OpenAIIntakeClassifierOptions) {
    this.client = options.client;
    this.format = createOpenAIStructuredOutputTextFormat(options.schema);
    this.model = options.model;
    this.now = options.now ?? (() => new Date());
    this.systemPrompt = options.systemPrompt;
  }

  async classify(input: IntakeClassifierInput): Promise<IntakeOutput> {
    const response = await this.client.responses.create({
      input: buildClassifierInput(input, this.now()),
      instructions: this.systemPrompt,
      model: this.model,
      store: false,
      text: {
        format: this.format
      }
    });
    const parsed = parseIntakeModelOutput(
      response.output_parsed ?? response.output_text ?? "",
      {
        language: input.language
      }
    );

    return parsed.ok ? parsed.output : parsed.fallback;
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
    model: env.OPENAI_CLASSIFIER_MODEL?.trim() || defaultClassifierModel,
    schema: readJson(options.schemaPath ?? defaultSchemaPath()),
    systemPrompt: readFileSync(options.promptPath ?? defaultPromptPath(), "utf8")
  });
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
    language: input.language ?? null,
    text: input.text,
    timezone: input.timezone
  });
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
