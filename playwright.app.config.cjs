// Tests of the real Electron app. TC_TEST=1: the window is never shown and cannot take focus.
const os = require('os');
const path = require('path');
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/app',
  workers: 1,
  fullyParallel: false,
  timeout: 120000,
  reporter: [['list']],
  outputDir: path.join(os.tmpdir(), 'tokencalc-playwright-app'),
});
