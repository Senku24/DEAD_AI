import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../db/client';
import { resetTestDb } from '../test/setup-db';
import { createMemoryRepo } from './memory-repo';

let prisma: PrismaClient;
let sessionId: string;

beforeEach(async () => {
  prisma = await resetTestDb();
  const session = await prisma.gameSession.create({
    data: {
      publicTokenHash: 'memory-repo-test',
      scenarioId: 'dead-air-case-001',
      scenarioVersion: '1.0.0',
    },
  });
  sessionId = session.id;
});

afterAll(async () => {
  await prisma?.$disconnect();
});

describe('memory repo', () => {
  it('creates a default row once per session and character', async () => {
    const repo = createMemoryRepo(prisma);
    const first = await repo.getOrCreate(sessionId, 'soren');
    expect(first).toEqual({
      sessionId,
      characterId: 'soren',
      turnCount: 0,
      emotionalState: 0,
      currentStance: '',
      recentSummary: '',
      playerClaims: [],
      presentedClueIds: [],
      revealedSecretIds: [],
    });
    await repo.getOrCreate(sessionId, 'soren');
    await repo.getOrCreate(sessionId, 'mara');
    expect(await prisma.characterMemory.count({ where: { sessionId } })).toBe(2);
  });

  it('round-trips a saved row and keeps characters isolated', async () => {
    const repo = createMemoryRepo(prisma);
    const row = {
      ...(await repo.getOrCreate(sessionId, 'evelyn')),
      turnCount: 2,
      emotionalState: -0.25,
      currentStance: 'defensive',
      recentSummary: 'calm | defensive',
      playerClaims: ['Detective claimed: Mara did it'],
      presentedClueIds: ['clue_study_entry'],
      revealedSecretIds: ['secret_evelyn_letter'],
    };
    expect(await repo.save(row)).toEqual(row);
    expect(await repo.getOrCreate(sessionId, 'evelyn')).toEqual(row);
    expect((await repo.getOrCreate(sessionId, 'jonah')).playerClaims).toEqual([]);
  });

  it('save creates the row when it does not exist yet', async () => {
    const repo = createMemoryRepo(prisma);
    const saved = await repo.save({
      sessionId,
      characterId: 'celia',
      turnCount: 1,
      emotionalState: 0.5,
      currentStance: 'curious',
      recentSummary: 'curious',
      playerClaims: [],
      presentedClueIds: [],
      revealedSecretIds: [],
    });
    expect(saved.turnCount).toBe(1);
    expect(await prisma.characterMemory.count({ where: { sessionId } })).toBe(1);
  });
});
