import { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

import {
  type EntryStatus,
  type EntryType,
  entryStatuses,
  entryTypes
} from "@nuqora/database";
import { type SessionUser } from "../auth/session.js";
import {
  type EntriesReviewResolver,
  reviewTargetTypes
} from "./review-resolution.js";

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

export type EntryPatch = {
  needsConfirmation?: boolean;
  status?: EntryStatus;
  title?: string;
  type?: EntryType;
};

export type EntryCorrectionSnapshot = {
  id: string;
  needsConfirmation: boolean;
  status: EntryStatus;
  title: string;
  type: EntryType;
};

export type UpdateEntryInput = {
  correctionText: string;
  entryId: string;
  patch: EntryPatch;
  telegramId: string;
};

export type UpdateEntryResult = {
  before: EntryCorrectionSnapshot;
  after: EntryCorrectionSnapshot;
  correction: {
    id: string;
  };
} | null;

export type EntriesWriteRepository = {
  deleteEntry(input: {
    entryId: string;
    telegramId: string;
  }): Promise<boolean>;
  updateEntry(input: UpdateEntryInput): Promise<UpdateEntryResult>;
};

export type EntriesRoutesOptions = {
  allowDevAuth: boolean;
  getSessionUser?: (request: FastifyRequest) => SessionUser | null;
  readRepository: EntriesReadRepository;
  reviewResolver?: EntriesReviewResolver;
  writeRepository: EntriesWriteRepository;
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

type EntryParams = {
  id: string;
};

type EntryPatchQuery = {
  telegramId?: string;
};

type EntryPatchBody = {
  correctionText?: string;
  needsConfirmation?: boolean;
  status?: string;
  title?: string;
  type?: string;
};

type EntryResolveBody = {
  targetType?: string;
};

export async function registerEntriesRoutes(
  app: FastifyInstance,
  options: EntriesRoutesOptions
): Promise<void> {
  app.get<{ Querystring: EntriesQuery }>("/api/entries", async (request, reply) => {
    const telegramId = requireTelegramId(
      request.query.telegramId,
      request,
      reply,
      options
    );

    if (!telegramId.ok) {
      return telegramId.response;
    }

    const type = parseOptionalEnum(request.query.type, entryTypes);
    const status = parseOptionalEnum(request.query.status, entryStatuses);
    const entries = await options.readRepository.listEntries({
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
      const telegramId = requireTelegramId(
        request.query.telegramId,
        request,
        reply,
        options
      );

      if (!telegramId.ok) {
        return telegramId.response;
      }

      const period = parseMonth(request.query.month);
      const summary = await options.readRepository.summarizeFinance({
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

  app.patch<{
    Body: EntryPatchBody;
    Params: EntryParams;
    Querystring: EntryPatchQuery;
  }>("/api/entries/:id", async (request, reply) => {
    const telegramId = requireTelegramId(
      request.query.telegramId,
      request,
      reply,
      options
    );

    if (!telegramId.ok) {
      return telegramId.response;
    }

    const patch = createEntryPatch(request.body);

    if (Object.keys(patch).length === 0) {
      return reply.code(400).send({
        error: "entry patch is empty"
      });
    }

    const result = await options.writeRepository.updateEntry({
      correctionText: request.body.correctionText ?? "manual edit",
      entryId: request.params.id,
      patch,
      telegramId: telegramId.value
    });

    if (!result) {
      return reply.code(404).send({
        error: "entry not found"
      });
    }

    return {
      correction: result.correction,
      entry: result.after,
      previous: result.before
    };
  });

  app.post<{
    Body: EntryResolveBody;
    Params: EntryParams;
    Querystring: EntryPatchQuery;
  }>("/api/entries/:id/resolve", async (request, reply) => {
    const telegramId = requireTelegramId(
      request.query.telegramId,
      request,
      reply,
      options
    );

    if (!telegramId.ok) {
      return telegramId.response;
    }

    const targetType = parseOptionalEnum(
      request.body.targetType,
      reviewTargetTypes
    );

    if (!targetType) {
      return reply.code(400).send({
        error: "targetType must be a supported review target type"
      });
    }

    if (!options.reviewResolver) {
      return reply.code(503).send({
        error: "review resolver is not configured"
      });
    }

    const result = await options.reviewResolver.resolveEntry({
      entryId: request.params.id,
      targetType,
      telegramId: telegramId.value
    });

    if (!result) {
      return reply.code(404).send({
        error: "entry not found"
      });
    }

    return {
      correction: result.correction,
      entry: serializeEntry(result.entry),
      previous: serializeEntry(result.previous),
      source: result.source
    };
  });

  app.delete<{
    Params: EntryParams;
    Querystring: EntryPatchQuery;
  }>("/api/entries/:id", async (request, reply) => {
    const telegramId = requireTelegramId(
      request.query.telegramId,
      request,
      reply,
      options
    );

    if (!telegramId.ok) {
      return telegramId.response;
    }

    const deleted = await options.writeRepository.deleteEntry({
      entryId: request.params.id,
      telegramId: telegramId.value
    });

    if (!deleted) {
      return reply.code(404).send({
        error: "entry not found"
      });
    }

    return reply.code(204).send();
  });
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
  request: FastifyRequest,
  reply: FastifyReply,
  options: EntriesRoutesOptions
):
  | { ok: true; value: string }
  | { ok: false; response: ReturnType<FastifyReply["send"]> } {
  const sessionUser = options.getSessionUser?.(request);

  if (sessionUser) {
    return {
      ok: true,
      value: sessionUser.telegramId
    };
  }

  if (!options.allowDevAuth) {
    return {
      ok: false,
      response: reply.code(401).send({
        error: "authentication required"
      })
    };
  }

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

function createEntryPatch(body: EntryPatchBody): EntryPatch {
  const patch: EntryPatch = {};
  const type = parseOptionalEnum(body.type, entryTypes);
  const status = parseOptionalEnum(body.status, entryStatuses);

  if (type) {
    patch.type = type;
  }

  if (status) {
    patch.status = status;
  }

  if (typeof body.title === "string" && body.title.trim().length > 0) {
    patch.title = body.title.trim();
  }

  if (typeof body.needsConfirmation === "boolean") {
    patch.needsConfirmation = body.needsConfirmation;
  }

  return patch;
}
