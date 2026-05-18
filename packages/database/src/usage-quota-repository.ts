export type UsagePlan = "free" | "pro";

export type UsageQuotaLimits = {
  monthlyMessages: number;
  monthlyVoiceSeconds: number;
};

export type UsageQuotaConfig = Record<UsagePlan, UsageQuotaLimits>;

export const defaultUsageQuotaConfig: UsageQuotaConfig = {
  free: {
    monthlyMessages: 500,
    monthlyVoiceSeconds: 600
  },
  pro: {
    monthlyMessages: 10_000,
    monthlyVoiceSeconds: 36_000
  }
};

export type UsageReservationInput = {
  userTelegramId: string;
  messageCount: number;
  voiceSeconds: number;
  occurredAt: Date;
};

export type UsageReservationResult =
  | {
      allowed: true;
    }
  | {
      allowed: false;
      reason: "messages" | "voice_seconds";
    };

export type AiUsageCreateInput = {
  userTelegramId: string;
  provider: string;
  model: string;
  operation: "classify" | "transcribe" | "correction";
  inputTokens?: number | null;
  cachedInputTokens?: number | null;
  outputTokens?: number | null;
  audioSeconds?: number | null;
  estimatedCostUsd?: string | null;
};

export type MonthlyUsageSummaryInput = {
  userTelegramId: string;
  occurredAt: Date;
};

export type MonthlyUsageSummary = {
  periodStart: Date;
  periodEnd: Date;
  messagesUsed: number;
  voiceSecondsUsed: number;
  aiUsageCount: number;
  audioSeconds: string;
  estimatedCostUsd: string;
  operations: Record<AiUsageCreateInput["operation"], number>;
};

type UsageUser = {
  id: string;
  plan: UsagePlan;
  telegramId: string | null;
};

type UsageQuotaRecord = {
  id: string;
  userId: string;
  periodStart: Date;
  periodEnd: Date;
  messagesUsed: number;
  voiceSecondsUsed: number;
};

type AiUsageRecord = {
  operation: AiUsageCreateInput["operation"];
  audioSeconds?: string | { toString(): string } | null;
  estimatedCostUsd?: string | { toString(): string } | null;
};

type UserTelegramWhere = {
  telegramId: string;
};

type UserQuotaUniqueWhere = {
  userId_periodStart_periodEnd: {
    userId: string;
    periodStart: Date;
    periodEnd: Date;
  };
};

type UserQuotaUpdateData = {
  messagesUsed?: {
    increment: number;
  };
  voiceSecondsUsed?: {
    increment: number;
  };
};

export type UsageQuotaTransactionClient = {
  user: {
    findUnique(args: {
      where: UserTelegramWhere;
    }): Promise<UsageUser | null>;
    upsert(args: {
      where: UserTelegramWhere;
      create: {
        telegramId: string;
        timezone: string;
        defaultCurrency: string;
        language: string;
      };
      update: Record<string, never>;
    }): Promise<UsageUser>;
  };
  userQuota: {
    findUnique(args: {
      where: UserQuotaUniqueWhere;
    }): Promise<UsageQuotaRecord | null>;
    upsert(args: {
      where: UserQuotaUniqueWhere;
      create: {
        userId: string;
        periodStart: Date;
        periodEnd: Date;
        messagesUsed: number;
        voiceSecondsUsed: number;
      };
      update: Record<string, never>;
    }): Promise<UsageQuotaRecord>;
    update(args: {
      where: {
        id: string;
      };
      data: UserQuotaUpdateData;
    }): Promise<UsageQuotaRecord>;
  };
  aiUsage: {
    create(args: {
      data: {
        userId: string;
        provider: string;
        model: string;
        operation: "classify" | "transcribe" | "correction";
        inputTokens?: number | null;
        cachedInputTokens?: number | null;
        outputTokens?: number | null;
        audioSeconds?: string | null;
        estimatedCostUsd?: string | null;
      };
    }): Promise<unknown>;
    findMany(args: {
      where: {
        userId: string;
        createdAt: {
          gte: Date;
          lt: Date;
        };
      };
      select: {
        operation: true;
        audioSeconds: true;
        estimatedCostUsd: true;
      };
    }): Promise<AiUsageRecord[]>;
  };
};

export type UsageQuotaDatabaseClient = {
  $transaction<T>(
    callback: (transaction: UsageQuotaTransactionClient) => Promise<T>
  ): Promise<T>;
};

export class PrismaUsageQuotaRepository {
  constructor(
    private readonly database: UsageQuotaDatabaseClient,
    private readonly config: UsageQuotaConfig = defaultUsageQuotaConfig
  ) {}

  async reserve(input: UsageReservationInput): Promise<UsageReservationResult> {
    return this.database.$transaction(async (transaction) => {
      const user = await this.ensureUser(transaction, input.userTelegramId);
      const period = getMonthlyPeriod(input.occurredAt);
      const quota = await transaction.userQuota.upsert({
        where: {
          userId_periodStart_periodEnd: {
            userId: user.id,
            periodStart: period.start,
            periodEnd: period.end
          }
        },
        create: {
          userId: user.id,
          periodStart: period.start,
          periodEnd: period.end,
          messagesUsed: 0,
          voiceSecondsUsed: 0
        },
        update: {}
      });
      const limits = this.config[user.plan] ?? this.config.free;

      if (quota.messagesUsed + input.messageCount > limits.monthlyMessages) {
        return {
          allowed: false,
          reason: "messages"
        };
      }

      if (
        quota.voiceSecondsUsed + input.voiceSeconds >
        limits.monthlyVoiceSeconds
      ) {
        return {
          allowed: false,
          reason: "voice_seconds"
        };
      }

      await transaction.userQuota.update({
        where: {
          id: quota.id
        },
        data: {
          messagesUsed: {
            increment: input.messageCount
          },
          voiceSecondsUsed: {
            increment: input.voiceSeconds
          }
        }
      });

      return {
        allowed: true
      };
    });
  }

  async logAiUsage(input: AiUsageCreateInput): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      const user = await this.ensureUser(transaction, input.userTelegramId);

      await transaction.aiUsage.create({
        data: {
          userId: user.id,
          provider: input.provider,
          model: input.model,
          operation: input.operation,
          inputTokens: input.inputTokens,
          cachedInputTokens: input.cachedInputTokens,
          outputTokens: input.outputTokens,
          audioSeconds:
            typeof input.audioSeconds === "number"
              ? String(input.audioSeconds)
              : input.audioSeconds,
          estimatedCostUsd: input.estimatedCostUsd
        }
      });
    });
  }

  async getMonthlyUsageSummary(
    input: MonthlyUsageSummaryInput
  ): Promise<MonthlyUsageSummary> {
    return this.database.$transaction(async (transaction) => {
      const user = await this.ensureUser(transaction, input.userTelegramId);
      const period = getMonthlyPeriod(input.occurredAt);
      const quota = await transaction.userQuota.findUnique({
        where: {
          userId_periodStart_periodEnd: {
            userId: user.id,
            periodStart: period.start,
            periodEnd: period.end
          }
        }
      });
      const aiUsages = await transaction.aiUsage.findMany({
        where: {
          userId: user.id,
          createdAt: {
            gte: period.start,
            lt: period.end
          }
        },
        select: {
          operation: true,
          audioSeconds: true,
          estimatedCostUsd: true
        }
      });
      const operations: MonthlyUsageSummary["operations"] = {
        classify: 0,
        correction: 0,
        transcribe: 0
      };
      let audioSeconds = 0;
      let estimatedCostUsd = 0;

      for (const usage of aiUsages) {
        operations[usage.operation] += 1;
        audioSeconds += Number.parseFloat(
          usage.audioSeconds?.toString() ?? "0"
        );
        estimatedCostUsd += Number.parseFloat(
          usage.estimatedCostUsd?.toString() ?? "0"
        );
      }

      return {
        periodStart: period.start,
        periodEnd: period.end,
        messagesUsed: quota?.messagesUsed ?? 0,
        voiceSecondsUsed: quota?.voiceSecondsUsed ?? 0,
        aiUsageCount: aiUsages.length,
        audioSeconds: audioSeconds.toFixed(3),
        estimatedCostUsd: estimatedCostUsd.toFixed(6),
        operations
      };
    });
  }

  private async ensureUser(
    transaction: UsageQuotaTransactionClient,
    telegramId: string
  ): Promise<UsageUser> {
    const existingUser = await transaction.user.findUnique({
      where: {
        telegramId
      }
    });

    if (existingUser) {
      return existingUser;
    }

    return transaction.user.upsert({
      where: {
        telegramId
      },
      create: {
        telegramId,
        timezone: "Europe/Amsterdam",
        defaultCurrency: "EUR",
        language: "en"
      },
      update: {}
    });
  }
}

export function getMonthlyPeriod(date: Date): {
  start: Date;
  end: Date;
} {
  const start = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0)
  );
  const end = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );

  return {
    start,
    end
  };
}
