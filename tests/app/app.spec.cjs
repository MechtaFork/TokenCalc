// Laws of the Electron app: the window is invisible in tests (TC_TEST=1), without focus and off screen.
// Run: npm run test:app (собранная: TC_EXE=dist/win-unpacked/TokenCalc.exe npm run test:app)
const { test, expect, _electron: electron } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FIX = path.join(__dirname, '..', 'web', 'fixtures');
const num = (s) => Number(String(s).replace(/[^\d]/g, ''));

async function launch(dataDir) {
  // TC_EXE=dist/win-unpacked/TokenCalc.exe - те же законы на собранной программе
  const exe = process.env.TC_EXE;
  const app = await electron.launch({
    executablePath: exe || require('electron'),
    args: [...(exe ? [] : [ROOT]), '--user-data-dir=' + dataDir],
    env: { ...process.env, TC_TEST: '1' },
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('pageerror', (e) => errors.push(String(e)));
  await win.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready(), null, { timeout: 90000 });
  return { app, win, errors };
}

test('окно невидимо и без фокуса; страница из app:// считает текст и PDF (модули и pdf.js грузятся)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokencalc-app-'));
  const { app, win, errors } = await launch(dir);
  try {
    const w = await app.evaluate(({ BrowserWindow }) => {
      const b = BrowserWindow.getAllWindows()[0];
      return { visible: b.isVisible(), focusable: b.isFocusable(), bounds: b.getBounds(), menu: b.isMenuBarVisible() };
    });
    expect(w.visible).toBe(false);
    expect(w.focusable).toBe(false);
    expect(w.bounds.x).toBeLessThan(-10000);
    expect(w.menu).toBe(false);
    expect(await win.title()).toBe('TokenCalc');
    expect(win.url()).toBe('app://tokencalc/index.html');
    await win.fill('#text', 'Hello world');
    await expect.poll(async () => num(await win.textContent('#general'))).toBeGreaterThan(0);
    await win.setInputFiles('#pick-files', path.join(FIX, 'two-pages.pdf'));
    await expect(win.locator('#items .item')).toHaveCount(1);
    await expect(win.locator('#items .item')).toContainText('two-pages.pdf');
    await expect.poll(async () => num(await win.locator('#items .item').innerText())).toBeGreaterThan(100);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('тема и язык переживают перезапуск приложения', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokencalc-app-'));
  const first = await launch(dir);
  await first.win.evaluate(() => { localStorage.setItem('tokencalc-theme', 'light'); localStorage.setItem('tokencalc-lang', 'en'); });
  await first.app.close();
  const second = await launch(dir);
  try {
    // старая «Светлая» переезжает в «Хлопок» (П-592) и пересохраняется
    expect(await second.win.evaluate(() => document.documentElement.dataset.theme)).toBe('cotton');
    expect(await second.win.evaluate(() => localStorage.getItem('tokencalc-theme'))).toBe('cotton');
    expect(await second.win.evaluate(() => document.documentElement.lang)).toBe('en');
  } finally {
    await second.app.close();
  }
});

test('ссылки и переходы не уводят со страницы, новых окон нет, чужие файлы мимо web/ не отдаются', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokencalc-app-'));
  const { app, win } = await launch(dir);
  try {
    const before = win.url();
    await win.evaluate(() => { location.href = 'https://example.com/'; });
    await win.waitForTimeout(500);
    expect(win.url()).toBe(before);
    expect(await win.evaluate(() => window.open('https://example.com/') === null)).toBe(true);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    const st = await win.evaluate(async () => (await fetch('app://tokencalc/..%2Fpackage.json')).status);
    expect(st).toBe(403);
  } finally {
    await app.close();
  }
});

test('20 запусков подряд: приложение открывается и закрывается, память процесса не растёт', async () => {
  test.setTimeout(900000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tokencalc-app-'));
  const mem = [];
  for (let i = 0; i < 20; i++) {
    const { app, win } = await launch(dir);
    await win.fill('#text', 'Hello world '.repeat(200));
    await expect.poll(async () => num(await win.textContent('#general'))).toBeGreaterThan(0);
    mem.push(await win.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : 0)));
    await app.close();
  }
  const first = mem.slice(2, 6).reduce((a, b) => a + b, 0) / 4;
  const last = mem.slice(-4).reduce((a, b) => a + b, 0) / 4;
  expect(last).toBeLessThan(first * 1.25 + 2e6);
});
