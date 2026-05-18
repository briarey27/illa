import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as typeof globalThis & {
  illaPrisma?: PrismaClient;
};

export const prisma = globalForPrisma.illaPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.illaPrisma = prisma;
}
