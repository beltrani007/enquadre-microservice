import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // SWC emits the decorator metadata that NestJS dependency injection relies on.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    setupFiles: ['test/setup-env.ts'],
    globalSetup: ['test/global-setup.ts'],
    environment: 'node',
    // No CI, também gera JUnit para o resumo de testes do GitHub Actions.
    reporters: process.env['CI'] ? ['default', 'junit'] : ['default'],
    outputFile: { junit: 'reports/junit.xml' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'scripts/**/*.mts'],
      exclude: ['src/main.ts', 'src/generated/**', 'src/**/*.test.ts', 'scripts/deploy/cli.mts'],
      reporter: ['text-summary', 'html', 'lcov', 'json-summary'],
      reportsDirectory: 'coverage',
      // Piso geral, e um piso mais alto para o motor fiscal: um erro nele custa
      // 9,5 pontos de alíquota (docs/plano-implementacao.md, seção Testes).
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 70,
        statements: 80,
        'src/tax-engine/**': {
          lines: 95,
          functions: 100,
          branches: 85,
          statements: 95,
        },
      },
    },
  },
});
