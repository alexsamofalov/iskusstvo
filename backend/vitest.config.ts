import { defineConfig } from 'vitest/config';

/**
 * Three test layers, one config (coverage is merged across them):
 *   unit         src/**\/*.spec.ts            no services, runs anywhere (pnpm test)
 *   integration  test/integration/*.int-spec  real Postgres/Redis/S3 (make test-int)
 *   e2e          test/e2e/*.e2e-spec          GraphQL API + worker in-process (make test-e2e)
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts'],
          testTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/integration/**/*.int-spec.ts'],
          globalSetup: ['test/helpers/global-setup.ts'],
          fileParallelism: false, // shared test database / Redis db / bucket
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          include: ['test/e2e/**/*.e2e-spec.ts'],
          globalSetup: ['test/helpers/global-setup.ts'],
          fileParallelism: false,
          testTimeout: 60_000,
          hookTimeout: 60_000,
          env: {
            GRAPHQL_SCHEMA_FILE: '/tmp/iskusstvo-test-schema.gql',
            IMAGE_IMPORT_BACKOFF_MS: '200',
            // Every e2e download goes to the same local test server.
            IMAGE_HOST_RATE_PER_SEC: '50',
            OUTBOX_POLL_MS: '200',
            IMPORT_RATE_LIMIT_PER_MIN: '1000',
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      // A subfolder: /app/coverage is a bind mount (can't be deleted), its contents can.
      reportsDirectory: 'coverage/report',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        // Bootstrap/wiring only; exercised by running the processes, not by tests.
        'src/main.ts',
        'src/worker.ts',
        'src/cli.ts',
        'src/db/migrate.ts',
        'src/db/seed.ts', // a data script, run by hand (make seed)
        'src/otel.ts',
      ],
      reporter: ['text', 'html', 'json-summary'],
      thresholds: {
        lines: 85,
        branches: 85,
        functions: 85,
        statements: 85,
        'src/images/**': { lines: 90, branches: 90 },
        'src/storage/**': { lines: 90, branches: 90 },
        'src/config/**': { lines: 90, branches: 90 },
      },
    },
  },
});
