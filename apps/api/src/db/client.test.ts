import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../generated/prisma/client';
import { resetTestDb } from '../test/setup-db';

let prisma: PrismaClient;

beforeEach(async () => {
  prisma = await resetTestDb();
});

afterAll(async () => {
  await prisma?.$disconnect();
});

const newSession = () =>
  prisma.gameSession.create({
    data: {
      publicTokenHash: crypto.randomUUID(),
      scenarioId: 'dead-air-case-001',
      scenarioVersion: '1.0.0',
    },
  });

describe('prisma client', () => {
  it('creates a session with defaults and the new accusedAt/ipHash columns', async () => {
    const session = await newSession();
    expect(session.status).toBe('ACTIVE');
    expect(session.phase).toBe('BRIEFING');
    expect(session.accusedAt).toBeNull();
    expect(session.ipHash).toBeNull();
  });

  it('rejects a duplicate (sessionId, characterId) memory', async () => {
    const session = await newSession();
    await prisma.characterMemory.create({ data: { sessionId: session.id, characterId: 'evelyn' } });
    await expect(
      prisma.characterMemory.create({ data: { sessionId: session.id, characterId: 'evelyn' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('cascades memory deletion when the session is deleted', async () => {
    const session = await newSession();
    await prisma.characterMemory.create({ data: { sessionId: session.id, characterId: 'mara' } });
    await prisma.gameSession.delete({ where: { id: session.id } });
    expect(await prisma.characterMemory.count()).toBe(0);
  });

  it('truncates tables between tests', async () => {
    expect(await prisma.gameSession.count()).toBe(0);
  });
});
