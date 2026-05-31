import { type EntryStatus, type EntryType } from "./types.js";

export type ReadEntryRecord = {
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

type DatabaseEntryRecord = Omit<ReadEntryRecord, "amount"> & {
  amount: string | { toString(): string } | null;
};

type EntryFindManyArgs = {
  where: {
    user?: {
      telegramId: string;
    };
    userId?: string;
    type?: EntryType | { in: EntryType[] };
    status?: EntryStatus;
    createdAt?: {
      gte: Date;
      lt: Date;
    };
  };
  orderBy: {
    createdAt: "desc";
  };
  take?: number;
  select: {
    id: true;
    type: true;
    title: true;
    status: true;
    dueAt: true;
    amount: true;
    currency: true;
    needsConfirmation: true;
    createdAt: true;
  };
};

export type EntriesReadDatabaseClient = {
  entry: {
    findMany(args: EntryFindManyArgs): Promise<DatabaseEntryRecord[]>;
  };
};

export type ListEntriesInput = {
  telegramId?: string;
  type?: EntryType;
  status?: EntryStatus;
  limit: number;
  userId?: string;
};

export type FinanceSummaryInput = {
  from: Date;
  telegramId?: string;
  to: Date;
  userId?: string;
};

export type FinanceSummary = {
  currency: string;
  expense: string;
  income: string;
  net: string;
};

const summaryCurrency = "EUR";

export class PrismaEntriesReadRepository {
  constructor(private readonly database: EntriesReadDatabaseClient) {}

  async listEntries(input: ListEntriesInput): Promise<ReadEntryRecord[]> {
    const entries = await this.database.entry.findMany({
      where: {
        status: input.status,
        type: input.type,
        ...createOwnerWhere(input)
      },
      orderBy: {
        createdAt: "desc"
      },
      take: input.limit,
      select: selectEntryFields()
    });

    return entries.map(normalizeEntry);
  }

  async summarizeFinance(input: FinanceSummaryInput): Promise<FinanceSummary> {
    const entries = (await this.database.entry.findMany({
      where: {
        createdAt: {
          gte: input.from,
          lt: input.to
        },
        type: {
          in: ["expense", "income"]
        },
        ...createOwnerWhere(input)
      },
      orderBy: {
        createdAt: "desc"
      },
      select: selectEntryFields()
    })).map(normalizeEntry);

    let expense = 0;
    let income = 0;
    for (const entry of entries) {
      if (entry.currency && entry.currency !== summaryCurrency) {
        continue;
      }

      const amount = Number.parseFloat(entry.amount?.toString() ?? "0");

      if (entry.type === "expense") {
        expense += amount;
      }

      if (entry.type === "income") {
        income += amount;
      }
    }

    return {
      currency: summaryCurrency,
      expense: formatMoney(expense),
      income: formatMoney(income),
      net: formatMoney(income - expense)
    };
  }
}

function createOwnerWhere(input: {
  telegramId?: string;
  userId?: string;
}): Pick<EntryFindManyArgs["where"], "user" | "userId"> {
  if (input.userId) {
    return {
      userId: input.userId
    };
  }

  if (input.telegramId) {
    return {
      user: {
        telegramId: input.telegramId
      }
    };
  }

  throw new Error("Either userId or telegramId is required");
}

function normalizeEntry(entry: DatabaseEntryRecord): ReadEntryRecord {
  return {
    ...entry,
    amount: entry.amount?.toString() ?? null
  };
}

function selectEntryFields(): EntryFindManyArgs["select"] {
  return {
    amount: true,
    createdAt: true,
    currency: true,
    dueAt: true,
    id: true,
    needsConfirmation: true,
    status: true,
    title: true,
    type: true
  };
}

function formatMoney(value: number): string {
  return value.toFixed(2);
}
