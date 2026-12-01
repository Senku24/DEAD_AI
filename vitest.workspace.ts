// Vitest 4+ removed standalone workspace files; vitest.config.ts consumes this list via test.projects.
const project = (name: string, root: string, extra: Record<string, unknown> = {}) => ({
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
  project('web', './apps/web'),
];
