import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { TEST_DATABASE_URL } from './setup-db';

const repoRoot = resolve(import.meta.dirname, '../../../..');

/** Applies committed migrations to the test database once per vitest run. */
export default function globalSetup(): void {
  execFileSync('bunx', ['prisma', 'migrate', 'deploy'], {
    cwd: repoRoot,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
