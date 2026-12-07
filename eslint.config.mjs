// @ts-check
import eslint from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import architecture from './eslint.architecture.mjs';

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'src/generated/', 'node_modules/'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
  {
    // PRD RNF-01: the tax engine is pure TypeScript. No framework, database, network or disk.
    files: ['src/tax-engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@nestjs/*', 'nestjs-*'],
              message: 'The tax engine must not depend on NestJS.',
            },
            {
              group: ['@prisma/*', '**/generated/**', '**/prisma/**'],
              message: 'The tax engine must not access the database.',
            },
            {
              group: ['node:*', 'fs', 'http', 'https', 'net', 'child_process'],
              message: 'The tax engine must not perform I/O.',
            },
            { group: ['pino', 'pino-*'], message: 'The tax engine must not log.' },
            {
              group: ['../*', '!../tax-engine/*'],
              message: 'The tax engine must not import other application modules.',
            },
          ],
        },
      ],
    },
  },
  ...architecture,
  {
    files: ['**/*.test.ts', 'test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  {
    files: ['**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  prettier,
);
