import { defineConfig } from 'vitest/config';

// Standalone config for the real-data validation harness. Deliberately
// separate from vitest.config.ts so `npm test` (the shipped suite) never
// picks the harness up: it needs the external real-hand dataset in
// ~/workspace/echohands-realdata/, which is not part of the repo.
// Run with: npx vitest run --config vitest.realdata.config.ts
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/realdata/**/*.test.ts'],
    testTimeout: 900_000,
    hookTimeout: 900_000,
  },
});
