import { type FastifyInstance, type FastifyReply } from "fastify";

import {
  type EntryStatus,
  type EntryType,
  entryStatuses,
  entryTypes
} from "@illa/database";

export type EntryListItem = {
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

export type FinanceSummary = {
  currency: string;
  expense: string;
  income: string;
  net: string;
};

export type ListEntriesInput = {
  telegramId: string;
  type?: EntryType;
  status?: EntryStatus;
  limit: number;
};

export type FinanceSummaryInput = {
  telegramId: string;
  from: Date;
  to: Date;
};

export type EntriesReadRepository = {
  listEntries(input: ListEntriesInput): Promise<EntryListItem[]>;
  summarizeFinance(input: FinanceSummaryInput): Promise<FinanceSummary>;
};

export type EntriesRoutesOptions = {
  repository: EntriesReadRepository;
};

type EntriesQuery = {
  telegramId?: string;
  type?: string;
  status?: string;
};

type FinanceSummaryQuery = {
  telegramId?: string;
  month?: string;
};

export async function registerEntriesRoutes(
  app: FastifyInstance,
  options: EntriesRoutesOptions
): Promise<void> {
  app.get<{ Querystring: EntriesQuery }>("/api/entries", async (request, reply) => {
    const telegramId = requireTelegramId(request.query.telegramId, reply);

    if (!telegramId.ok) {
      return telegramId.response;
    }

    const type = parseOptionalEnum(request.query.type, entryTypes);
    const status = parseOptionalEnum(request.query.status, entryStatuses);
    const entries = await options.repository.listEntries({
      limit: 50,
      status,
      telegramId: telegramId.value,
      type
    });

    return {
      entries: entries.map(serializeEntry)
    };
  });

  app.get<{ Querystring: FinanceSummaryQuery }>(
    "/api/finance/summary",
    async (request, reply) => {
      const telegramId = requireTelegramId(request.query.telegramId, reply);

      if (!telegramId.ok) {
        return telegramId.response;
      }

      const period = parseMonth(request.query.month);
      const summary = await options.repository.summarizeFinance({
        from: period.from,
        telegramId: telegramId.value,
        to: period.to
      });

      return {
        ...summary,
        period: {
          from: period.from.toISOString(),
          to: period.to.toISOString()
        }
      };
    }
  );
}

function serializeEntry(entry: EntryListItem) {
  return {
    ...entry,
    createdAt: entry.createdAt.toISOString(),
    dueAt: entry.dueAt?.toISOString() ?? null
  };
}

function requireTelegramId(
  telegramId: string | undefined,
  reply: FastifyReply
):
  | { ok: true; value: string }
  | { ok: false; response: ReturnType<FastifyReply["send"]> } {
  if (!telegramId) {
    return {
      ok: false,
      response: reply.code(400).send({
        error: "telegramId query parameter is required in dev mode"
      })
    };
  }

  return {
    ok: true,
    value: telegramId
  };
}

function parseOptionalEnum<T extends string>(
  value: string | undefined,
  allowed: readonly T[]
): T | undefined {
  if (!value) {
    return undefined;
  }

  return allowed.includes(value as T) ? (value as T) : undefined;
}

function parseMonth(month: string | undefined): { from: Date; to: Date } {
  const normalized = month && /^\d{4}-\d{2}$/.test(month) ? month : "2026-05";
  const [year, monthNumber] = normalized.split("-").map(Number);
  const from = new Date(Date.UTC(year, monthNumber - 1, 1));
  const to = new Date(Date.UTC(year, monthNumber, 1));

  return {
    from,
    to
  };
}
