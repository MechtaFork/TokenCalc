// Screenshots for the README and for checking the look: node tools/screens.cjs (needs tools/serve.js on 4182).
// Headless Chromium only, CSS transitions off so no frame catches a colour change half-way.
const { chromium } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { png } = require('../tests/web/png.cjs');

const OUT = process.env.SHOTS_OUT || path.join(__dirname, '..', 'docs', 'screens');
const FIX = path.join(__dirname, '..', 'tests', 'web', 'fixtures');
const SAMPLE_RU = `Сделай обзор этого кода и найди ошибки.

function total(items) {
  let sum = 0;
  for (const it of items) sum += it.price * it.qty;
  return sum;
}

Ответь по-русски, коротко, списком.`;
const SAMPLE_EN = 'Review this function and find the bugs.\n\nfunction total(items) {\n  let sum = 0;\n  for (const it of items) sum += it.price * it.qty;\n  return sum;\n}\n\nAnswer briefly, as a list.';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.js'), '4182'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const browser = await chromium.launch({ headless: true });
  const shots = [
    { name: 'main-ru', lang: 'ru', theme: 'brand-dark', w: 1280, h: 1500 },
    { name: 'main-en', lang: 'en', theme: 'brand-dark', w: 1280, h: 1500 },
    { name: 'empty', lang: 'ru', theme: 'brand-dark', w: 1280, h: 800, empty: true },
    ...['sunset', 'ocean-glass', 'cotton', 'brand-dark', 'winter-night', 'oled', 'term-amber', 'mac84', 'retro95']
      .map((th) => ({ name: 'theme-' + th, lang: 'ru', theme: th, w: 1280, h: 1500 })),
    { name: 'phone', lang: 'ru', theme: 'brand-dark', w: 360, h: 2400 },
    { name: 'phone-empty', lang: 'ru', theme: 'brand-dark', w: 360, h: 740, empty: true },
    { name: 'tablet', lang: 'en', theme: 'cotton', w: 820, h: 1200 },
    { name: 'highlight', lang: 'ru', theme: 'brand-dark', w: 1280, h: 1100, highlight: true },
    { name: 'volume', lang: 'ru', theme: 'brand-dark', w: 1280, h: 1500, volume: true },
    { name: 'token-ids', lang: 'en', theme: 'cotton', w: 1280, h: 1100, highlight: true, ids: true },
    { name: 'menu', lang: 'ru', theme: 'winter-night', w: 1280, h: 800, menu: true },
    { name: 'help', lang: 'ru', theme: 'brand-dark', w: 1280, h: 900, help: true },
  ];
  for (const s of shots) {
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.addInitScript(([l, th]) => {
      localStorage.clear();
      localStorage.setItem('tokencalc-lang', l);
      localStorage.setItem('tokencalc-theme', th);
    }, [s.lang, s.theme]);
    await page.goto('http://127.0.0.1:4182/');
    await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
    await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
    if (s.empty) {
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, s.name + '.png') });
      await ctx.close();
      console.log(s.name);
      continue;
    }
    await page.fill('#text', s.lang === 'ru' ? SAMPLE_RU : SAMPLE_EN);
    // на телефоне поле ниже текста: после ввода оно прокручено к концу и кадр начинался с середины фразы
    await page.evaluate(() => { const t = document.getElementById('text'); t.setSelectionRange(0, 0); t.scrollTop = 0; });
    await page.setInputFiles('#pick-files', [
      { name: s.lang === 'ru' ? 'скриншот.png' : 'screenshot.png', mimeType: 'image/png', buffer: png(1920, 1080) },
      { name: 'photo.png', mimeType: 'image/png', buffer: png(4032, 3024, [200, 120, 80]) },
    ]);
    await page.setInputFiles('#pick-files', path.join(FIX, 'two-pages.pdf'));
    await page.waitForTimeout(800);
    if (s.volume) {
      await page.fill('#per-day', '2500');
      await page.check('#batch');
      await page.waitForTimeout(200);
    }
    if (s.highlight) {
      await page.click('#hl-box summary');
      await page.waitForTimeout(200);
      if (s.ids) {
        await page.check('#hl-ids');
        await page.waitForTimeout(200);
      }
    }
    if (s.menu) {
      await page.click('#btn-theme');
      await page.waitForTimeout(200);
    }
    if (s.help) {
      await page.click('#btn-help');
      await page.waitForTimeout(200);
    }
    if (!s.help && !s.highlight && !s.menu) {
      // grow the window to the whole page: a fixed background then covers it all (fullPage would cut it)
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: s.w, height: h });
      await page.waitForTimeout(150);
    }
    await page.screenshot({ path: path.join(OUT, s.name + '.png') });
    await ctx.close();
    console.log('docs/screens/' + s.name + '.png');
  }
  await browser.close();
  server.kill();
})();
