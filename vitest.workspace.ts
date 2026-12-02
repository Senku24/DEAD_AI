import { fileURLToPath } from 'node:url';

// Vitest 4+ removed standalone workspace files; vitest.config.ts consumes this list via test.projects.
const project = (
  name: string,
  root: string,
  extra: Record<string, unknown> = {},
  resolve?: { alias: Record<string, string> },
) => ({
  ...(resolve ? { resolve } : {}),
  test: {
    name,
    root,
    environment: 'node' as const,
    passWithNoTests: true,
    ...extra,
  },
});

export default [
  project('shared', './packages/shared'),
  project('api', './apps/api', {
    globalSetup: ['./src/test/global-setup.ts'],
    // DB-backed test files share one database, so they must not run in parallel.
    fileParallelism: false,
  }),
  project('web', './apps/web', {
    environment: 'jsdom',
    include: ['**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '.next/**'],
    setupFiles: ['./test/setup.ts'],
  }, { alias: { '@': fileURLToPath(new URL('./apps/web', import.meta.url)) } }),
];
