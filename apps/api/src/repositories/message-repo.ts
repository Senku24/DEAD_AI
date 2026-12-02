import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

type Db = PrismaClient | Prisma.TransactionClient;

export function createMessageRepo(db: Db) {
  return {
    /** One character's transcript, oldest first, without SYSTEM rows. */
    listForCharacter: (sessionId: string, characterId: string) =>
      db.characterMessage.findMany({
        where: { sessionId, characterId, role: { in: ['USER', 'CHARACTER'] } },
        orderBy: { createdAt: 'asc' },
      }),
    /** Distinct characters the player has spoken to at least once. */
    interrogatedCharacterIds: async (sessionId: string) =>
      (
        await db.characterMessage.groupBy({
          by: ['characterId'],
          where: { sessionId, role: 'USER' },
        })
      ).map((row) => row.characterId),
    /** All USER and CHARACTER messages across a session, oldest first. */
    listAllForSession: (sessionId: string) =>
      db.characterMessage.findMany({
        where: { sessionId, role: { in: ['USER', 'CHARACTER'] } },
        orderBy: { createdAt: 'asc' },
      }),
    countUserTurns: (sessionId: string) =>
      db.characterMessage.count({ where: { sessionId, role: 'USER' } }),
    countVoiceTurns: (sessionId: string) =>
      db.characterMessage.count({ where: { sessionId, role: 'USER', interactionMode: 'VOICE' } }),
    /** A CHARACTER line by id, only if it belongs to this session and character. */
    findCharacterLine: (sessionId: string, characterId: string, id: string) =>
      db.characterMessage.findFirst({ where: { id, sessionId, characterId, role: 'CHARACTER' } }),
    insert: (data: Prisma.CharacterMessageUncheckedCreateInput) => db.characterMessage.create({ data }),
  };
}

export type MessageRepo = ReturnType<typeof createMessageRepo>;
