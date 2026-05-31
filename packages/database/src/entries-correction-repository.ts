import {
  type EntryStatus,
  type EntryType,
  type JsonObject
} from "./types.js";

export type EntryPatchInput = {
  needsConfirmation?: boolean;
  status?: EntryStatus;
  title?: string;
  type?: EntryType;
};

type CorrectionEntryRecord = {
  id: string;
  rawMessageId: string;
  userId: string;
  type: EntryType;
  title: string;
  status: EntryStatus;
  needsConfirmation: boolean;
};

type EntryFindFirstArgs = {
  where: {
    id: string;
    user?: {
      telegramId: string;
    };
    userId?: string;
  };
  select: {
    id: true;
    rawMessageId: true;
    userId: true;
    type: true;
    title: true;
    status: true;
    needsConfirmation: true;
  };
};

type EntryUpdateArgs = {
  where: {
    id: string;
  };
  data: EntryPatchInput;
  select: EntryFindFirstArgs["select"];
};

type EntryDeleteManyArgs = {
  where: {
    id: string;
    user?: {
      telegramId: string;
    };
    userId?: string;
  };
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

export type EntriesCorrectionTransactionClient = {
  entry: {
    deleteMany(args: EntryDeleteManyArgs): Promise<{ count: number }>;
    findFirst(args: EntryFindFirstArgs): Promise<CorrectionEntryRecord | null>;
    update(args: EntryUpdateArgs): Promise<CorrectionEntryRecord>;
  };
  correction: {
    create(args: CorrectionCreateArgs): Promise<{ id: string }>;
  };
};

export type EntriesCorrectionDatabaseClient = {
  $transaction<T>(
    callback: (transaction: EntriesCorrectionTransactionClient) => Promise<T>
  ): Promise<T>;
};

export type UpdateEntryCorrectionInput = {
  correctionText: string;
  entryId: string;
  patch: EntryPatchInput;
  telegramId?: string;
  userId?: string;
};

export type DeleteEntryInput = {
  entryId: string;
  telegramId?: string;
  userId?: string;
};

export type EntryCorrectionSnapshot = {
  id: string;
  needsConfirmation: boolean;
  status: EntryStatus;
  title: string;
  type: EntryType;
};

export type UpdateEntryCorrectionResult = {
  before: EntryCorrectionSnapshot;
  after: EntryCorrectionSnapshot;
  correction: {
    id: string;
  };
} | null;

export class PrismaEntriesCorrectionRepository {
  constructor(private readonly database: EntriesCorrectionDatabaseClient) {}

  async deleteEntry(input: DeleteEntryInput): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const result = await transaction.entry.deleteMany({
        where: createOwnedEntryWhere(input)
      });

      return result.count > 0;
    });
  }

  async updateEntry(
    input: UpdateEntryCorrectionInput
  ): Promise<UpdateEntryCorrectionResult> {
    return this.database.$transaction(async (transaction) => {
      const existingEntry = await transaction.entry.findFirst({
        where: createOwnedEntryWhere(input),
        select: selectCorrectionEntryFields()
      });

      if (!existingEntry) {
        return null;
      }

      const before = createSnapshot(existingEntry);
      const updatedEntry = await transaction.entry.update({
        where: {
          id: existingEntry.id
        },
        data: input.patch,
        select: selectCorrectionEntryFields()
      });
      const after = createSnapshot(updatedEntry);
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

function createOwnedEntryWhere(input: {
  entryId: string;
  telegramId?: string;
  userId?: string;
}): EntryFindFirstArgs["where"] {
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

function selectCorrectionEntryFields(): EntryFindFirstArgs["select"] {
  return {
    id: true,
    needsConfirmation: true,
    rawMessageId: true,
    status: true,
    title: true,
    type: true,
    userId: true
  };
}

function createSnapshot(entry: CorrectionEntryRecord): EntryCorrectionSnapshot {
  return {
    id: entry.id,
    needsConfirmation: entry.needsConfirmation,
    status: entry.status,
    title: entry.title,
    type: entry.type
  };
}
