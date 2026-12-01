import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

export function createClueRepo(db: Db) {
  return {
    listDiscovered: (sessionId: string) =>
      db.sessionClue.findMany({ where: { sessionId }, orderBy: { discoveredAt: 'asc' } }),
    /** Idempotent: clues already discovered in this session are left untouched. */
    insertMany: (rows: Prisma.SessionClueCreateManyInput[]) =>
      db.sessionClue.createMany({ data: rows, skipDuplicates: true }),
  };
}

export type ClueRepo = ReturnType<typeof createClueRepo>;
