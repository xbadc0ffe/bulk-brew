import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'core',
    include: ['test/**/*.test.ts'],
    // Tests that label every fixture card take 1 to 2 s here and pass 5 s on shared CI runners.
    testTimeout: 30000,
  },
});
