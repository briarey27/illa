import { describe, expect, it } from "vitest";

import {
  type EntriesReadRepository,
  type EntriesWriteRepository
} from "../entries/entries-routes.js";
import {
  looksLikeTelegramCorrection,
  RuleBasedTelegramCorrectionService
} from "./correction-service.js";

describe("RuleBasedTelegramCorrectionService", () => {
  it("changes the latest expense to income for a Russian correction phrase", async () => {
    const updates: Array<{ entryId: string; type: string | undefined }> = [];
    const readRepository = {
      async listEntries() {
        return [
          {
            amount: "38.00",
            createdAt: new Date("2026-05-18T10:00:00.000Z"),
            currency: "EUR",
            dueAt: null,
            id: "entry_1",
            needsConfirmation: false,
            status: "done",
            title: "продукты",
            type: "expense"
          }
        ];
      },
      async summarizeFinance() {
        throw new Error("not used");
      }
    } satisfies EntriesReadRepository;
    const writeRepository = {
      async deleteEntry() {
        throw new Error("not used");
      },
      async updateEntry(input) {
        updates.push({
          entryId: input.entryId,
          type: input.patch.type
        });

        return {
          after: {
            id: input.entryId,
            needsConfirmation: false,
            status: "done",
            title: "продукты",
            type: "income"
          },
          before: {
            id: input.entryId,
            needsConfirmation: false,
            status: "done",
            title: "продукты",
            type: "expense"
          },
          correction: {
            id: "correction_1"
          }
        };
      }
    } satisfies EntriesWriteRepository;
    const service = new RuleBasedTelegramCorrectionService(
      readRepository,
      writeRepository
    );

    const result = await service.applyCorrection({
      text: "нет, это не расход, это доход",
      userTelegramId: "70001"
    });

    expect(result?.after.type).toBe("income");
    expect(updates).toEqual([
      {
        entryId: "entry_1",
        type: "income"
      }
    ]);
  });

  it("does not treat regular intake text as a correction", () => {
    expect(looksLikeTelegramCorrection("потратил 38 евро на продукты")).toBe(
      false
    );
  });
});
