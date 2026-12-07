// @ts-check
/**
 * Clean architecture boundaries (docs/plano-reescrita.md). Dependencies point
 * inwards: presentation and infrastructure → application → domain. A module
 * reaches another one only through its application layer.
 */

/** @param {string} layer */
const layerFiles = (layer) => [`src/shared/${layer}/**/*.ts`, `src/modules/*/${layer}/**/*.ts`];

const crossModule = [
  {
    group: ['../../*/domain/**', '../../*/infrastructure/**', '../../*/presentation/**'],
    message: 'Reach another module only through its application layer (use cases and ports).',
  },
];

const noInfrastructure = {
  group: ['**/infrastructure/**', '@prisma/*', '**/generated/**'],
  message: 'Depend on a port from the application layer, not on the database or an adapter.',
};

const noPresentation = {
  group: ['**/presentation/**'],
  message: 'Inner layers must not know the HTTP layer.',
};

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    files: layerFiles('domain'),
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@nestjs/*', 'nestjs-*', 'zod', 'pino', 'pino-*'],
              message: 'The domain is pure TypeScript: no framework, validation library or logger.',
            },
            {
              group: ['node:*', 'fs', 'http', 'https', 'net', 'child_process'],
              message: 'The domain must not perform I/O.',
            },
            {
              group: ['**/application/**', ...noInfrastructure.group, ...noPresentation.group],
              message: 'The domain depends on nothing outside the domain.',
            },
            ...crossModule,
          ],
        },
      ],
    },
  },
  {
    files: layerFiles('application'),
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@nestjs/common',
              allowImportNames: ['Injectable', 'Inject'],
              message:
                'Use cases only use Injectable and Inject; throw a DomainError instead of an HTTP exception.',
            },
          ],
          patterns: [
            {
              group: ['@nestjs/*', '!@nestjs/common', 'nestjs-*', 'zod'],
              message: 'Use cases do not depend on the framework or on request validation.',
            },
            noInfrastructure,
            noPresentation,
            ...crossModule,
          ],
        },
      ],
    },
  },
  {
    files: layerFiles('presentation'),
    rules: {
      'no-restricted-imports': ['error', { patterns: [noInfrastructure, ...crossModule] }],
    },
  },
  {
    files: layerFiles('infrastructure'),
    rules: {
      'no-restricted-imports': ['error', { patterns: [noPresentation, ...crossModule] }],
    },
  },
];
