import {
  type EntriesReadRepository,
  type EntriesWriteRepository,
  type EntryPatch
} from "../entries/entries-routes.js";
import {
  type TelegramCorrectionInput,
  type TelegramCorrectionResult,
  type TelegramCorrectionService
} from "./types.js";

export class RuleBasedTelegramCorrectionService
  implements TelegramCorrectionService
{
  constructor(
    private readonly readRepository: EntriesReadRepository,
    private readonly writeRepository: EntriesWriteRepository
  ) {}

  async applyCorrection(
    input: TelegramCorrectionInput
  ): Promise<TelegramCorrectionResult> {
    const patch = inferPatch(input.text);

    if (!patch) {
      return null;
    }

    const recentEntries = await this.readRepository.listEntries({
      limit: 10,
      telegramId: input.userTelegramId
    });
    const entry =
      recentEntries.find((item) => item.type === patch.fromType) ??
      recentEntries[0];

    if (!entry) {
      return null;
    }

    return this.writeRepository.updateEntry({
      correctionText: input.text,
      entryId: entry.id,
      patch: {
        needsConfirmation: false,
        type: patch.toType
      },
      telegramId: input.userTelegramId
    });
  }
}

export function looksLikeTelegramCorrection(text: string): boolean {
  const normalized = normalize(text);

  return (
    normalized.includes("нет") ||
    normalized.includes("не расход") ||
    normalized.includes("не доход") ||
    normalized.includes("отметь последнее")
  );
}

function inferPatch(text: string): (EntryPatch & { fromType?: EntryPatch["type"]; toType: NonNullable<EntryPatch["type"]> }) | null {
  const normalized = normalize(text);

  if (normalized.includes("не расход") && normalized.includes("доход")) {
    return {
      fromType: "expense",
      toType: "income"
    };
  }

  if (normalized.includes("не доход") && normalized.includes("расход")) {
    return {
      fromType: "income",
      toType: "expense"
    };
  }

  if (normalized.includes("не задача") && normalized.includes("напомин")) {
    return {
      fromType: "task",
      toType: "reminder"
    };
  }

  if (normalized.includes("последнее") && normalized.includes("доход")) {
    return {
      toType: "income"
    };
  }

  return null;
}

function normalize(text: string): string {
  return text.trim().toLocaleLowerCase("ru-RU");
}
