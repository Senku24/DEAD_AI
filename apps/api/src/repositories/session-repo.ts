import type { GamePhase, Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

export function createSessionRepo(db: Db) {
  return {
    create: (data: Prisma.GameSessionUncheckedCreateInput) => db.gameSession.create({ data }),
    findById: (id: string) => db.gameSession.findUnique({ where: { id } }),
    findByTokenHash: (publicTokenHash: string) =>
      db.gameSession.findUnique({ where: { publicTokenHash } }),
    countCreatedSince: (ipHash: string, since: Date) =>
      db.gameSession.count({ where: { ipHash, createdAt: { gte: since } } }),
    /** Marks a still-ACTIVE session abandoned; returns the number of rows changed. */
    abandonActive: async (id: string) =>
      (
        await db.gameSession.updateMany({
          where: { id, status: 'ACTIVE' },
          data: { status: 'ABANDONED' },
        })
      ).count,
    /** Sets the clock fields exactly once: a second start matches no row. */
    markStarted: async (
      id: string,
      data: { startedAt: Date; phaseStartedAt: Date; phaseEndsAt: Date; deadlineAt: Date },
    ) =>
      (
        await db.gameSession.updateMany({
          where: { id, startedAt: null },
          data: { ...data, phase: 'INTERROGATION' },
        })
      ).count,
    setPhase: (
      id: string,
      phase: GamePhase,
      phaseStartedAt: Date | null,
      phaseEndsAt: Date | null,
    ) => db.gameSession.update({ where: { id }, data: { phase, phaseStartedAt, phaseEndsAt } }),
    /** Loss-by-timeout, applied only if the player has not already accused. */
    expire: async (id: string, deadlineAt: Date) =>
      (
        await db.gameSession.updateMany({
          where: { id, accusedAt: null, status: 'ACTIVE' },
          data: {
            status: 'EXPIRED',
            phase: 'EXPIRED',
            accusedAt: deadlineAt,
            accusedSuspectId: null,
            isCorrect: false,
          },
        })
      ).count,
    delete: (id: string) => db.gameSession.delete({ where: { id } }),
  };
}

export type SessionRepo = ReturnType<typeof createSessionRepo>;
