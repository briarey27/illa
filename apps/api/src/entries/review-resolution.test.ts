import { describe, expect, it } from "vitest";

import {
  AiReviewResolutionService,
  type EntriesReviewRepository
} from "./review-resolution.js";
import { type IntakeClassifier } from "../telegram/types.js";

function createRepository(): {
  patch: unknown;
  repository: EntriesReviewRepository;
} {
  const state: {
    patch: unknown;
  } = {
    patch: null
  };
  const repository: EntriesReviewRepository = {
    async findEntryForReview(input) {
      if (input.entryId === "foreign_entry") {
        return null;
      }

      return {
        amount: null,
        confidence: 0.42,
        createdAt: new Date("2026-05-18T06:45:00.000Z"),
        currency: null,
        description: null,
        dueAt: null,
        id: input.entryId,
        metadata: null,
        needsConfirmation: true,
        occurredAt: null,
        rawText: "такси 38",
        status: "open",
        title: "уточнить: такси 38",
        transcribedText: null,
        type: "unknown",
        user: {
          defaultCurrency: "EUR",
          language: "ru",
          timezone: "Europe/Amsterdam"
        }
      };
    },
    async resolveEntry(input) {
      state.patch = input.patch;

      return {
        after: {
          amount: input.patch.amount ?? null,
          createdAt: new Date("2026-05-18T06:45:00.000Z"),
          currency: input.patch.currency ?? null,
          dueAt: input.patch.dueAt ?? null,
          id: input.entryId,
          needsConfirmation: input.patch.needsConfirmation,
          status: input.patch.status ?? "open",
          title: input.patch.title,
          type: input.patch.type
        },
        before: {
          amount: null,
          createdAt: new Date("2026-05-18T06:45:00.000Z"),
          currency: null,
          dueAt: null,
          id: input.entryId,
          needsConfirmation: true,
          status: "open",
          title: "уточнить: такси 38",
          type: "unknown"
        },
        correction: {
          id: "correction_1"
        }
      };
    }
  };

  return {
    get patch() {
      return state.patch;
    },
    repository
  };
}

describe("AiReviewResolutionService", () => {
  it("uses forced classifier type to resolve a review entry", async () => {
    const classifier: IntakeClassifier = {
      async classify(input) {
        expect(input).toMatchObject({
          defaultCurrency: "EUR",
          forcedType: "expense",
          text: "такси 38",
          timezone: "Europe/Amsterdam",
          userTelegramId: "70001"
        });

        return {
          clarifying_question: null,
          items: [
            {
              amount: "38.00",
              category: "transport",
              client_item_id: "item-1",
              confidence: 0.93,
              currency: "EUR",
              description: null,
              due_at: null,
              metadata: {
                content_type: null,
                list_name: null,
                original_title: null,
                quantity: null
              },
              needs_confirmation: false,
              occurred_at: "2026-05-18T06:45:00.000Z",
              source_span: "такси 38",
              status: "done",
              tags: [],
              timezone: "Europe/Amsterdam",
              title: "такси",
              type: "expense"
            }
          ],
          language: "ru",
          schema_version: "1.1"
        };
      }
    };
    const fake = createRepository();
    const service = new AiReviewResolutionService(fake.repository, classifier);

    const result = await service.resolveEntry({
      entryId: "entry_1",
      targetType: "expense",
      telegramId: "70001"
    });

    expect(result).toMatchObject({
      entry: {
        amount: "38.00",
        currency: "EUR",
        needsConfirmation: false,
        title: "такси",
        type: "expense"
      },
      source: "ai"
    });
    expect(fake.patch).toMatchObject({
      amount: "38.00",
      currency: "EUR",
      metadata: {
        category: "transport",
        review_resolution: {
          previous_type: "unknown",
          source: "openai",
          target_type: "expense"
        }
      },
      needsConfirmation: false,
      title: "такси",
      type: "expense"
    });
  });

  it("falls back to a manual type move when AI does not return the selected type", async () => {
    const classifier: IntakeClassifier = {
      async classify() {
        return {
          clarifying_question: null,
          items: [
            {
              amount: null,
              category: null,
              client_item_id: "item-1",
              confidence: 0.2,
              currency: null,
              description: null,
              due_at: null,
              metadata: {
                content_type: null,
                list_name: null,
                original_title: null,
                quantity: null
              },
              needs_confirmation: true,
              occurred_at: null,
              source_span: "такси 38",
              status: "open",
              tags: [],
              timezone: null,
              title: "такси 38",
              type: "unknown"
            }
          ],
          language: "ru",
          schema_version: "1.1"
        };
      }
    };
    const fake = createRepository();
    const service = new AiReviewResolutionService(fake.repository, classifier);

    const result = await service.resolveEntry({
      entryId: "entry_1",
      targetType: "note",
      telegramId: "70001"
    });

    expect(result).toMatchObject({
      entry: {
        needsConfirmation: false,
        title: "такси 38",
        type: "note"
      },
      source: "manual_fallback"
    });
    expect(fake.patch).toMatchObject({
      metadata: {
        review_resolution: {
          source: "manual_fallback",
          target_type: "note"
        }
      },
      title: "такси 38",
      type: "note"
    });
  });
});
