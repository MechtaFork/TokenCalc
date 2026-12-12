// Page laws in headless Chromium (never a visible window). The page is served by tools/serve.js.
const { defineConfig } = require('@playwright/test');
// TC_PORT - свой порт (мутанты вида: у каждой копии свой сервер, чужой не переиспользуется)
const PORT = process.env.TC_PORT || 4181;

module.exports = defineConfig({
  testDir: 'tests/web',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}/`, headless: true, viewport: { width: 1280, height: 900 } },
  webServer: { command: `node tools/serve.js ${PORT}`, url: `http://127.0.0.1:${PORT}/`, reuseExistingServer: true, timeout: 30_000 },
});
