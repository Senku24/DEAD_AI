import { createPrisma, type PrismaClient } from '../db/client';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/deadair_test';

let client: PrismaClient | undefined;

function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to truncate "${name}": test database names must end with "_test"`);
  }
}

/** Returns a shared client on the test database with every table truncated. */
export async function resetTestDb(): Promise<PrismaClient> {
  assertTestDatabase(TEST_DATABASE_URL);
  client ??= createPrisma(TEST_DATABASE_URL);
  // Every other table references GameSession, so CASCADE clears them all.
  await client.$executeRawUnsafe('TRUNCATE "GameSession" CASCADE');
  return client;
}
