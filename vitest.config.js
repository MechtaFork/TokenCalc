import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/core/**/*.test.js'],
    coverage: {
      provider: 'v8',
      // the core and every module that runs without a window (app.js and engines.js need the
      // browser: they are covered by the page laws in tests/web)
      include: ['web/js/core/**/*.js', 'web/js/i18n.js'],
      reporter: ['text', 'json-summary'],
      thresholds: { branches: 90, lines: 90, functions: 90, statements: 90 },
    },
  },
});
