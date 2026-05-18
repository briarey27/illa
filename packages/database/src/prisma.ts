import { type IntakeDatabaseClient } from "./intake-repository.js";

const globalForPrisma = globalThis as typeof globalThis & {
  illaPrisma?: IntakeDatabaseClient;
};

type PrismaClientModule = {
  PrismaClient: new () => IntakeDatabaseClient;
};

export async function getPrismaClient(): Promise<IntakeDatabaseClient> {
  if (!globalForPrisma.illaPrisma) {
    const prismaModule = (await import(
      "@prisma/client"
    )) as unknown as PrismaClientModule;

    globalForPrisma.illaPrisma = new prismaModule.PrismaClient();
  }

  return globalForPrisma.illaPrisma;
}
