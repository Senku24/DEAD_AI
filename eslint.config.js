import js from '@eslint/js';
import nextVitals from 'eslint-config-next/core-web-vitals';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const webOnly = (configs) => configs.map((config) => ({ ...config, files: ['apps/web/**/*.{ts,tsx,js,jsx,mjs}'] }));

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/next-env.d.ts',
      '**/generated/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '.npm-cache/**',
      '.superpowers/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...webOnly(nextVitals),
  {
    files: ['apps/api/**', 'packages/**', 'scripts/**', 'prisma/**', '*.config.*'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/**'],
    languageOptions: { globals: globals.browser },
    settings: { next: { rootDir: 'apps/web' } },
  },
  {
    files: ['apps/web/next.config.ts', 'apps/web/app/api/**', 'apps/web/postcss.config.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
);
