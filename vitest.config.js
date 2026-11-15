import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/core/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['web/js/core/**/*.js'],
      reporter: ['text', 'json-summary'],
      thresholds: { branches: 90, lines: 90, functions: 90, statements: 90 },
    },
  },
});
