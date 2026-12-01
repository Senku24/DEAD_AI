// Vitest 4+ removed standalone workspace files; vitest.config.ts consumes this list via test.projects.
const project = (name: string, root: string) => ({
  test: {
    name,
    root,
    environment: 'node' as const,
    passWithNoTests: true,
  },
});

export default [
  project('shared', './packages/shared'),
  project('api', './apps/api'),
  project('web', './apps/web'),
];
