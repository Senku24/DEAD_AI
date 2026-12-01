import { createPrisma, type PrismaClient } from '../db/client';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/deadair_test';

const TABLES = ['GameSession', 'CharacterMemory', 'CharacterMessage', 'SessionClue', 'GameEvent'];

let client: PrismaClient | undefined;

/** Returns a shared client on the test database with every table truncated. */
export async function resetTestDb(): Promise<PrismaClient> {
  client ??= createPrisma(TEST_DATABASE_URL);
  const list = TABLES.map((t) => `"public"."${t}"`).join(', ');
  await client.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  return client;
}
