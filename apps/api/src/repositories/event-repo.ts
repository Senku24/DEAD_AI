import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

export function createEventRepo(db: Db) {
  return {
    append: (sessionId: string, type: string, payload: Prisma.InputJsonValue = {}) =>
      db.gameEvent.create({ data: { sessionId, type, payload } }),
  };
}

export type EventRepo = ReturnType<typeof createEventRepo>;
