import { defineConfig } from 'vitest/config';

// Standalone config for the real word-sign validation harness (WLASL).
// Separate from vitest.config.ts so `npm test` never picks it up: it
// needs the external dataset in ~/workspace/echohands-realdata-words/.
// Run with: npx vitest run --config vitest.realdata-words.config.ts
export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/realdata-words/**/*.test.ts'],
    testTimeout: 900_000,
    hookTimeout: 900_000,
  },
});
