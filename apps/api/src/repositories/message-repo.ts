import { ClueIdSchema, type ConversationMessage } from '@dead-air/shared';
import type { CharacterMessage, Prisma, PrismaClient } from '../../generated/prisma/client.js';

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

/** Maps a stored row to the public transcript shape (USER rows carry any evidence presented with them). */
export function toConversationMessage(row: CharacterMessage): ConversationMessage {
  const meta = row.metadata;
  const raw =
    row.role === 'USER' && meta !== null && typeof meta === 'object' && !Array.isArray(meta)
      ? (meta as Record<string, unknown>).presentedClueIds
      : undefined;
  const presented = Array.isArray(raw)
    ? raw.flatMap((id) => {
        const parsed = ClueIdSchema.safeParse(id);
        return parsed.success ? [parsed.data] : [];
      })
    : [];
  return {
    id: row.id,
    role: row.role === 'USER' ? 'USER' : 'CHARACTER',
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    mode: row.interactionMode,
    ...(presented.length > 0 ? { presentedClueIds: presented } : {}),
  };
}
