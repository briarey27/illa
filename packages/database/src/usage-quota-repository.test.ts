import { describe, expect, it } from "vitest";

import {
  PrismaUsageQuotaRepository,
  type AiUsageCreateInput,
  type UsageQuotaDatabaseClient,
  type UsageQuotaTransactionClient
} from "./usage-quota-repository.js";

type AiUsageTestRecord = {
  audioSeconds?: string | null;
  createdAt?: Date;
  estimatedCostUsd?: string | null;
  model: string;
  operation: AiUsageCreateInput["operation"];
  provider: string;
  userId: string;
};

function createFakeDatabase(): {
  aiUsages: AiUsageTestRecord[];
  database: UsageQuotaDatabaseClient;
  quotaUpdates: Array<{
    messagesUsed?: { increment: number };
    voiceSecondsUsed?: { increment: number };
  }>;
  quotas: Array<{
    id: string;
    messagesUsed: number;
    periodEnd: Date;
    periodStart: Date;
    userId: string;
    voiceSecondsUsed: number;
  }>;
  users: Array<{
    id: string;
    plan: "free" | "pro";
    telegramId: string | null;
  }>;
} {
  const users: Array<{
    id: string;
    plan: "free" | "pro";
    telegramId: string | null;
  }> = [];
  const quotas: Array<{
    id: string;
    messagesUsed: number;
    periodEnd: Date;
    periodStart: Date;
    userId: string;
    voiceSecondsUsed: number;
  }> = [];
  const quotaUpdates: Array<{
    messagesUsed?: { increment: number };
    voiceSecondsUsed?: { increment: number };
  }> = [];
  const aiUsages: AiUsageTestRecord[] = [];

  const transaction: UsageQuotaTransactionClient = {
    aiUsage: {
      async create(args) {
        aiUsages.push({
          ...args.data,
          createdAt: new Date("2026-05-18T12:00:00.000Z")
        });
        return args.data;
      },
      async findMany(args) {
        return aiUsages.filter(
          (usage) =>
            usage.userId === args.where.userId &&
            usage.createdAt &&
            usage.createdAt >= args.where.createdAt.gte &&
            usage.createdAt < args.where.createdAt.lt
        );
      }
    },
    user: {
      async findUnique(args) {
        return users.find((user) => user.telegramId === args.where.telegramId) ?? null;
      },
      async upsert(args) {
        const existingUser = users.find(
          (user) => user.telegramId === args.where.telegramId
        );

        if (existingUser) {
          return existingUser;
        }

        const user = {
          id: `user_${users.length + 1}`,
          plan: "free" as const,
          telegramId: args.create.telegramId
        };
        users.push(user);
        return user;
      }
    },
    userQuota: {
      async findUnique(args) {
        return (
          quotas.find(
            (quota) =>
              quota.userId === args.where.userId_periodStart_periodEnd.userId &&
              quota.periodStart.getTime() ===
                args.where.userId_periodStart_periodEnd.periodStart.getTime() &&
              quota.periodEnd.getTime() ===
                args.where.userId_periodStart_periodEnd.periodEnd.getTime()
          ) ?? null
        );
      },
      async upsert(args) {
        const existingQuota =
          quotas.find(
            (quota) =>
              quota.userId === args.where.userId_periodStart_periodEnd.userId &&
              quota.periodStart.getTime() ===
                args.where.userId_periodStart_periodEnd.periodStart.getTime() &&
              quota.periodEnd.getTime() ===
                args.where.userId_periodStart_periodEnd.periodEnd.getTime()
          ) ?? null;

        if (existingQuota) {
          return existingQuota;
        }

        const quota = {
          id: `quota_${quotas.length + 1}`,
          messagesUsed: args.create.messagesUsed,
          periodEnd: args.create.periodEnd,
          periodStart: args.create.periodStart,
          userId: args.create.userId,
          voiceSecondsUsed: args.create.voiceSecondsUsed
        };
        quotas.push(quota);
        return quota;
      },
      async update(args) {
        quotaUpdates.push(args.data);
        const quota = quotas.find((item) => item.id === args.where.id);

        if (!quota) {
          throw new Error("quota not found");
        }

        quota.messagesUsed += args.data.messagesUsed?.increment ?? 0;
        quota.voiceSecondsUsed += args.data.voiceSecondsUsed?.increment ?? 0;
        return quota;
      }
    }
  };

  return {
    aiUsages,
    database: {
      async $transaction(callback) {
        return callback(transaction);
      }
    },
    quotaUpdates,
    quotas,
    users
  };
}

describe("PrismaUsageQuotaRepository", () => {
  it("reserves monthly message and voice quota for a Telegram user", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaUsageQuotaRepository(fake.database, {
      free: {
        monthlyMessages: 2,
        monthlyVoiceSeconds: 60
      },
      pro: {
        monthlyMessages: 100,
        monthlyVoiceSeconds: 600
      }
    });

    const result = await repository.reserve({
      messageCount: 1,
      occurredAt: new Date("2026-05-18T12:00:00.000Z"),
      userTelegramId: "70001",
      voiceSeconds: 12
    });

    expect(result).toEqual({
      allowed: true
    });
    expect(fake.users).toHaveLength(1);
    expect(fake.quotas[0]).toMatchObject({
      messagesUsed: 1,
      userId: "user_1",
      voiceSecondsUsed: 12
    });
    expect(fake.quotaUpdates).toEqual([
      {
        messagesUsed: {
          increment: 1
        },
        voiceSecondsUsed: {
          increment: 12
        }
      }
    ]);
  });

  it("rejects reservation when monthly message quota would be exceeded", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaUsageQuotaRepository(fake.database, {
      free: {
        monthlyMessages: 1,
        monthlyVoiceSeconds: 60
      },
      pro: {
        monthlyMessages: 100,
        monthlyVoiceSeconds: 600
      }
    });

    await repository.reserve({
      messageCount: 1,
      occurredAt: new Date("2026-05-18T12:00:00.000Z"),
      userTelegramId: "70001",
      voiceSeconds: 0
    });
    const result = await repository.reserve({
      messageCount: 1,
      occurredAt: new Date("2026-05-18T12:01:00.000Z"),
      userTelegramId: "70001",
      voiceSeconds: 0
    });

    expect(result).toEqual({
      allowed: false,
      reason: "messages"
    });
    expect(fake.quotas[0]?.messagesUsed).toBe(1);
  });

  it("logs AI usage by Telegram user", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaUsageQuotaRepository(fake.database);

    await repository.logAiUsage({
      audioSeconds: 12,
      estimatedCostUsd: "0.000120",
      model: "gpt-4o-mini-transcribe",
      operation: "transcribe",
      provider: "openai",
      userTelegramId: "70001"
    });

    expect(fake.aiUsages).toEqual([
      {
        audioSeconds: "12",
        createdAt: new Date("2026-05-18T12:00:00.000Z"),
        estimatedCostUsd: "0.000120",
        model: "gpt-4o-mini-transcribe",
        operation: "transcribe",
        provider: "openai",
        userId: "user_1"
      }
    ]);
  });

  it("summarizes monthly quota and AI usage for a Telegram user", async () => {
    const fake = createFakeDatabase();
    const repository = new PrismaUsageQuotaRepository(fake.database);

    await repository.reserve({
      messageCount: 1,
      occurredAt: new Date("2026-05-18T12:00:00.000Z"),
      userTelegramId: "70001",
      voiceSeconds: 12
    });
    await repository.logAiUsage({
      audioSeconds: 12,
      estimatedCostUsd: "0.000120",
      model: "gpt-4o-mini-transcribe",
      operation: "transcribe",
      provider: "openai",
      userTelegramId: "70001"
    });
    await repository.logAiUsage({
      estimatedCostUsd: "0.000030",
      model: "unknown",
      operation: "classify",
      provider: "openai",
      userTelegramId: "70001"
    });

    await expect(
      repository.getMonthlyUsageSummary({
        occurredAt: new Date("2026-05-18T13:00:00.000Z"),
        userTelegramId: "70001"
      })
    ).resolves.toMatchObject({
      aiUsageCount: 2,
      estimatedCostUsd: "0.000150",
      messagesUsed: 1,
      operations: {
        classify: 1,
        correction: 0,
        transcribe: 1
      },
      voiceSecondsUsed: 12
    });
  });
});
