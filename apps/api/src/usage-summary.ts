import { PrismaUsageQuotaRepository, getPrismaClient } from "@nuqora/database";

const telegramId = process.argv[2] ?? process.env.TELEGRAM_ID;

if (!telegramId) {
  console.error("Usage: pnpm usage:summary <telegramId>");
  process.exitCode = 1;
} else {
  const repository = new PrismaUsageQuotaRepository(await getPrismaClient());
  const summary = await repository.getMonthlyUsageSummary({
    occurredAt: new Date(),
    userTelegramId: telegramId
  });

  console.log(
    JSON.stringify(
      {
        telegramId,
        periodStart: summary.periodStart.toISOString(),
        periodEnd: summary.periodEnd.toISOString(),
        messagesUsed: summary.messagesUsed,
        voiceSecondsUsed: summary.voiceSecondsUsed,
        aiUsageCount: summary.aiUsageCount,
        audioSeconds: summary.audioSeconds,
        estimatedCostUsd: summary.estimatedCostUsd,
        operations: summary.operations
      },
      null,
      2
    )
  );
}
