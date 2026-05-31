import { type AuthDatabaseClient } from "./auth-repository.js";
import { type EntriesCorrectionDatabaseClient } from "./entries-correction-repository.js";
import { type EntriesReadDatabaseClient } from "./entries-read-repository.js";
import { type EntriesReviewDatabaseClient } from "./entries-review-repository.js";
import { type IntakeDatabaseClient } from "./intake-repository.js";
import { type ReminderDatabaseClient } from "./reminder-repository.js";
import { type UsageQuotaDatabaseClient } from "./usage-quota-repository.js";
import { type UserDeletionDatabaseClient } from "./user-deletion-repository.js";

export type NuqoraDatabaseClient = AuthDatabaseClient &
  EntriesCorrectionDatabaseClient &
  EntriesReadDatabaseClient &
  EntriesReviewDatabaseClient &
  IntakeDatabaseClient &
  ReminderDatabaseClient &
  UsageQuotaDatabaseClient &
  UserDeletionDatabaseClient;

const globalForPrisma = globalThis as typeof globalThis & {
  nuqoraPrisma?: NuqoraDatabaseClient;
};

type PrismaClientModule = {
  PrismaClient: new () => NuqoraDatabaseClient;
};

export async function getPrismaClient(): Promise<NuqoraDatabaseClient> {
  if (!globalForPrisma.nuqoraPrisma) {
    const prismaModule = (await import(
      "@prisma/client"
    )) as unknown as PrismaClientModule;

    globalForPrisma.nuqoraPrisma = new prismaModule.PrismaClient();
  }

  return globalForPrisma.nuqoraPrisma;
}
