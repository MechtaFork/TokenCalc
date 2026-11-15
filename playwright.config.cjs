// Page laws in headless Chromium (never a visible window). The page is served by tools/serve.js.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/web',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4181/', headless: true, viewport: { width: 1280, height: 900 } },
  webServer: { command: 'node tools/serve.js 4181', url: 'http://127.0.0.1:4181/', reuseExistingServer: true, timeout: 30_000 },
});
