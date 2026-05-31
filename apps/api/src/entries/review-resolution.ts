import {
  entryTypes,
  type EntryCreateInput,
  type EntryReviewListItem,
  type EntryReviewResolutionPatch,
  type EntryReviewSource,
  type EntryType,
  type JsonObject,
  type ResolveEntryReviewResult
} from "@nuqora/database";

import { type IntakeOutput } from "@nuqora/shared";

import { mapItemToEntry } from "../telegram/intake-mapper.js";
import { type IntakeClassifier } from "../telegram/types.js";

export type ReviewTargetType = Exclude<EntryType, "unknown">;

export const reviewTargetTypes = entryTypes.filter(
  (type): type is ReviewTargetType => type !== "unknown"
);

export type ResolveReviewEntryInput = {
  entryId: string;
  targetType: ReviewTargetType;
  telegramId?: string;
  userId?: string;
};

export type ReviewResolutionSource = "ai" | "manual_fallback";

export type ResolveReviewEntryResult = {
  correction: {
    id: string;
  };
  entry: EntryReviewListItem;
  previous: EntryReviewListItem;
  source: ReviewResolutionSource;
} | null;

export type EntriesReviewResolver = {
  resolveEntry(
    input: ResolveReviewEntryInput
  ): Promise<ResolveReviewEntryResult>;
};

export type EntriesReviewRepository = {
  findEntryForReview(input: {
    entryId: string;
    telegramId?: string;
    userId?: string;
  }): Promise<EntryReviewSource | null>;
  resolveEntry(input: {
    correctionText: string;
    entryId: string;
    patch: EntryReviewResolutionPatch;
    telegramId?: string;
    userId?: string;
  }): Promise<ResolveEntryReviewResult>;
};

export class AiReviewResolutionService implements EntriesReviewResolver {
  constructor(
    private readonly repository: EntriesReviewRepository,
    private readonly classifier: IntakeClassifier
  ) {}

  async resolveEntry(
    input: ResolveReviewEntryInput
  ): Promise<ResolveReviewEntryResult> {
    const entry = await this.repository.findEntryForReview(input);

    if (!entry) {
      return null;
    }

    const aiPatch = await this.createAiPatch(entry, input);
    const source: ReviewResolutionSource = aiPatch ? "ai" : "manual_fallback";
    const patch =
      aiPatch ?? createManualFallbackPatch(entry, input.targetType);
    const result = await this.repository.resolveEntry({
      correctionText: `Resolved review entry as ${input.targetType} via ${source}`,
      entryId: input.entryId,
      patch,
      telegramId: input.telegramId,
      userId: input.userId
    });

    if (!result) {
      return null;
    }

    return {
      correction: result.correction,
      entry: result.after,
      previous: result.before,
      source
    };
  }

  private async createAiPatch(
    entry: EntryReviewSource,
    input: ResolveReviewEntryInput
  ): Promise<EntryReviewResolutionPatch | null> {
    const output = await this.classifier.classify({
      defaultCurrency: entry.user.defaultCurrency,
      forcedType: input.targetType,
      language: entry.user.language,
      text: getEntrySourceText(entry),
      timezone: entry.user.timezone,
      userTelegramId: input.telegramId ?? input.userId ?? "unknown"
    });
    const item = selectTargetItem(output, input.targetType);

    return item
      ? createPatchFromEntryInput(
          mapItemToEntry(item),
          entry,
          input.targetType,
          "openai"
        )
      : null;
  }
}

function selectTargetItem(
  output: IntakeOutput,
  targetType: ReviewTargetType
): IntakeOutput["items"][number] | null {
  return output.items.find((item) => item.type === targetType) ?? null;
}

function createPatchFromEntryInput(
  entryInput: EntryCreateInput,
  sourceEntry: EntryReviewSource,
  targetType: ReviewTargetType,
  resolutionSource: "openai" | "manual_fallback"
): EntryReviewResolutionPatch {
  return {
    amount: isFinanceType(targetType) ? entryInput.amount ?? null : null,
    confidence: entryInput.confidence,
    currency: isFinanceType(targetType)
      ? entryInput.currency ?? sourceEntry.user.defaultCurrency
      : null,
    description: entryInput.description ?? null,
    dueAt: entryInput.dueAt ?? null,
    metadata: createResolutionMetadata(
      entryInput.metadata,
      sourceEntry,
      targetType,
      resolutionSource
    ),
    needsConfirmation: false,
    occurredAt: entryInput.occurredAt ?? null,
    status: entryInput.status ?? defaultStatusForTarget(targetType),
    title: entryInput.title.trim() || createFallbackTitle(sourceEntry.title),
    type: targetType
  };
}

function createManualFallbackPatch(
  entry: EntryReviewSource,
  targetType: ReviewTargetType
): EntryReviewResolutionPatch {
  return createPatchFromEntryInput(
    {
      amount: null,
      confidence: Math.max(entry.confidence, 0.5),
      currency: null,
      description: entry.description,
      dueAt: entry.dueAt,
      metadata: entry.metadata,
      needsConfirmation: false,
      occurredAt: entry.occurredAt,
      status: defaultStatusForTarget(targetType),
      title: createFallbackTitle(entry.title),
      type: targetType
    },
    entry,
    targetType,
    "manual_fallback"
  );
}

function createResolutionMetadata(
  metadata: JsonObject | null | undefined,
  entry: EntryReviewSource,
  targetType: ReviewTargetType,
  source: "openai" | "manual_fallback"
): JsonObject {
  return {
    ...(metadata ?? {}),
    review_resolution: {
      previous_type: entry.type,
      source,
      target_type: targetType
    }
  };
}

function getEntrySourceText(entry: EntryReviewSource): string {
  return (
    entry.rawText?.trim() ||
    entry.transcribedText?.trim() ||
    entry.description?.trim() ||
    entry.title
  );
}

function createFallbackTitle(title: string): string {
  return title.replace(/^уточнить:\s*/iu, "").trim() || title;
}

function defaultStatusForTarget(targetType: ReviewTargetType) {
  if (targetType === "reminder") {
    return "scheduled";
  }

  if (targetType === "expense" || targetType === "income") {
    return "done";
  }

  return "open";
}

function isFinanceType(type: ReviewTargetType): boolean {
  return type === "expense" || type === "income";
}
