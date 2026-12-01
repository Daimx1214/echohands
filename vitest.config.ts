import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Tests run in Node: all recognition/language logic is pure and DOM-free by
// design (steering rule), so no browser environment is needed.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
