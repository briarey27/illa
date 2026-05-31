import {
  type EntryCreateInput,
  type EntryStatus,
  type EntryType,
  type JsonObject
} from "./types.js";

export type EntryReviewListItem = {
  id: string;
  type: EntryType;
  title: string;
  status: EntryStatus;
  dueAt: Date | null;
  amount: string | null;
  currency: string | null;
  needsConfirmation: boolean;
  createdAt: Date;
};

export type EntryReviewSource = EntryReviewListItem & {
  description: string | null;
  occurredAt: Date | null;
  confidence: number;
  metadata: JsonObject | null;
  rawText: string | null;
  transcribedText: string | null;
  user: {
    defaultCurrency: string;
    language: string;
    timezone: string;
  };
};

export type EntryReviewResolutionPatch = EntryCreateInput & {
  type: Exclude<EntryType, "unknown">;
};

export type FindEntryForReviewInput = {
  entryId: string;
  telegramId?: string;
  userId?: string;
};

export type ResolveEntryReviewInput = FindEntryForReviewInput & {
  correctionText: string;
  patch: EntryReviewResolutionPatch;
};

export type ResolveEntryReviewResult = {
  before: EntryReviewListItem;
  after: EntryReviewListItem;
  correction: {
    id: string;
  };
} | null;

type EntryAmountValue = string | { toString(): string } | null;

type ReviewEntryRecord = Omit<EntryReviewSource, "amount" | "rawText" | "transcribedText"> & {
  amount: EntryAmountValue;
  rawMessageId: string;
  userId: string;
  rawMessage: {
    rawText: string | null;
    transcribedText: string | null;
  } | null;
};

type EntryWhereOwnedArgs = {
  id: string;
  user?: {
    telegramId: string;
  };
  userId?: string;
};

type EntryFindFirstArgs = {
  where: EntryWhereOwnedArgs;
  select: ReturnType<typeof selectReviewEntryFields>;
};

type EntryUpdateArgs = {
  where: {
    id: string;
  };
  data: EntryReviewResolutionPatch;
  select: ReturnType<typeof selectReviewEntryFields>;
};

type CorrectionCreateArgs = {
  data: {
    userId: string;
    entryId: string;
    rawMessageId: string;
    correctionText: string;
    before: JsonObject;
    after: JsonObject;
  };
};

export type EntriesReviewTransactionClient = {
  entry: {
    findFirst(args: EntryFindFirstArgs): Promise<ReviewEntryRecord | null>;
    update(args: EntryUpdateArgs): Promise<ReviewEntryRecord>;
  };
  correction: {
    create(args: CorrectionCreateArgs): Promise<{ id: string }>;
  };
};

export type EntriesReviewDatabaseClient = {
  $transaction<T>(
    callback: (transaction: EntriesReviewTransactionClient) => Promise<T>
  ): Promise<T>;
};

export class PrismaEntriesReviewRepository {
  constructor(private readonly database: EntriesReviewDatabaseClient) {}

  async findEntryForReview(
    input: FindEntryForReviewInput
  ): Promise<EntryReviewSource | null> {
    return this.database.$transaction(async (transaction) => {
      const entry = await transaction.entry.findFirst({
        where: createOwnedEntryWhere(input),
        select: selectReviewEntryFields()
      });

      return entry ? normalizeReviewSource(entry) : null;
    });
  }

  async resolveEntry(
    input: ResolveEntryReviewInput
  ): Promise<ResolveEntryReviewResult> {
    return this.database.$transaction(async (transaction) => {
      const existingEntry = await transaction.entry.findFirst({
        where: createOwnedEntryWhere(input),
        select: selectReviewEntryFields()
      });

      if (!existingEntry) {
        return null;
      }

      const before = createListItem(existingEntry);
      const updatedEntry = await transaction.entry.update({
        where: {
          id: existingEntry.id
        },
        data: input.patch,
        select: selectReviewEntryFields()
      });
      const after = createListItem(updatedEntry);
      const correction = await transaction.correction.create({
        data: {
          after,
          before,
          correctionText: input.correctionText,
          entryId: existingEntry.id,
          rawMessageId: existingEntry.rawMessageId,
          userId: existingEntry.userId
        }
      });

      return {
        after,
        before,
        correction
      };
    });
  }
}

function createOwnedEntryWhere(input: FindEntryForReviewInput): EntryWhereOwnedArgs {
  if (input.userId) {
    return {
      id: input.entryId,
      userId: input.userId
    };
  }

  if (input.telegramId) {
    return {
      id: input.entryId,
      user: {
        telegramId: input.telegramId
      }
    };
  }

  throw new Error("Either userId or telegramId is required");
}

function selectReviewEntryFields() {
  return {
    amount: true,
    confidence: true,
    createdAt: true,
    currency: true,
    description: true,
    dueAt: true,
    id: true,
    metadata: true,
    needsConfirmation: true,
    occurredAt: true,
    rawMessage: {
      select: {
        rawText: true,
        transcribedText: true
      }
    },
    rawMessageId: true,
    status: true,
    title: true,
    type: true,
    user: {
      select: {
        defaultCurrency: true,
        language: true,
        timezone: true
      }
    },
    userId: true
  } as const;
}

function normalizeReviewSource(entry: ReviewEntryRecord): EntryReviewSource {
  return {
    ...entry,
    amount: normalizeAmount(entry.amount),
    rawText: entry.rawMessage?.rawText ?? null,
    transcribedText: entry.rawMessage?.transcribedText ?? null
  };
}

function createListItem(entry: ReviewEntryRecord): EntryReviewListItem {
  return {
    amount: normalizeAmount(entry.amount),
    createdAt: entry.createdAt,
    currency: entry.currency,
    dueAt: entry.dueAt,
    id: entry.id,
    needsConfirmation: entry.needsConfirmation,
    status: entry.status,
    title: entry.title,
    type: entry.type
  };
}

function normalizeAmount(amount: EntryAmountValue): string | null {
  return amount?.toString() ?? null;
}
