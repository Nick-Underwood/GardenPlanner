import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Use a separate in-memory DB for each test file
    env: {
      DATABASE_PATH: ':memory:',
      NODE_ENV: 'test',
    },
    // Run in the main thread so native bindings (better-sqlite3) are accessible
    pool: 'vmForks',
    // Only run tests in src/, not compiled dist/
    include: ['src/**/*.test.ts'],
    server: {
      deps: {
        // Treat native modules as external so they use the real loader
        external: ['better-sqlite3', 'bindings'],
      },
    },
  },
});
