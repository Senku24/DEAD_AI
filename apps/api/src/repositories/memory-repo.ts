import type { CharacterMemory, Prisma, PrismaClient } from '../../generated/prisma/client.js';
import type { CharacterMemoryRow } from '../services/characters/context-builder';

type Db = PrismaClient | Prisma.TransactionClient;

const stringArray = (value: Prisma.JsonValue): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

export function toMemoryRow(record: CharacterMemory): CharacterMemoryRow {
  return {
    sessionId: record.sessionId,
    characterId: record.characterId,
    turnCount: record.turnCount,
    emotionalState: record.emotionalState,
    currentStance: record.currentStance,
    recentSummary: record.recentSummary,
    playerClaims: stringArray(record.playerClaims),
    presentedClueIds: stringArray(record.presentedClueIds),
    revealedSecretIds: stringArray(record.revealedSecretIds),
  };
}

export function createMemoryRepo(db: Db) {
  return {
    /** One row per (session, character); created with defaults on first use. */
    getOrCreate: async (sessionId: string, characterId: string): Promise<CharacterMemoryRow> =>
      toMemoryRow(
        await db.characterMemory.upsert({
          where: { sessionId_characterId: { sessionId, characterId } },
          create: { sessionId, characterId },
          update: {},
        }),
      ),
    save: async (row: CharacterMemoryRow): Promise<CharacterMemoryRow> => {
      const data = {
        turnCount: row.turnCount,
        emotionalState: row.emotionalState,
        currentStance: row.currentStance,
        recentSummary: row.recentSummary,
        playerClaims: row.playerClaims,
        presentedClueIds: row.presentedClueIds,
        revealedSecretIds: row.revealedSecretIds,
      };
      return toMemoryRow(
        await db.characterMemory.upsert({
          where: {
            sessionId_characterId: { sessionId: row.sessionId, characterId: row.characterId },
          },
          create: { sessionId: row.sessionId, characterId: row.characterId, ...data },
          update: data,
        }),
      );
    },
  };
}

export type MemoryRepo = ReturnType<typeof createMemoryRepo>;
