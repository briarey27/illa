import { type EntriesCorrectionDatabaseClient } from "./entries-correction-repository.js";
import { type EntriesReadDatabaseClient } from "./entries-read-repository.js";
import { type IntakeDatabaseClient } from "./intake-repository.js";
import { type ReminderDatabaseClient } from "./reminder-repository.js";

export type IllaDatabaseClient = EntriesCorrectionDatabaseClient &
  EntriesReadDatabaseClient &
  IntakeDatabaseClient &
  ReminderDatabaseClient;

const globalForPrisma = globalThis as typeof globalThis & {
  illaPrisma?: IllaDatabaseClient;
};

type PrismaClientModule = {
  PrismaClient: new () => IllaDatabaseClient;
};

export async function getPrismaClient(): Promise<IllaDatabaseClient> {
  if (!globalForPrisma.illaPrisma) {
    const prismaModule = (await import(
      "@prisma/client"
    )) as unknown as PrismaClientModule;

    globalForPrisma.illaPrisma = new prismaModule.PrismaClient();
  }

  return globalForPrisma.illaPrisma;
}
