import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Tests that create their own PGlite database can pass 5 s when the whole suite runs at once.
    testTimeout: 30_000,
  },
});
