import { PrismaClient } from "@prisma/client";

// Единственный экземпляр клиента: в dev-режиме Next.js перезагружает модули,
// и без кэша в globalThis каждый HMR порождал бы новый пул соединений.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}