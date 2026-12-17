import { defineConfig } from 'vitest/config';

// Pure logic only (API client, forms): screens are checked by the type checker and on devices.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'] },
});
