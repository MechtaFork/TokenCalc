// Laws of the page in headless Chromium.
const { test, expect } = require('@playwright/test');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { png } = require('./png.cjs');

const FIX = path.join(__dirname, 'fixtures');

async function open(page, { lang = 'ru', theme = null } = {}) {
  await page.addInitScript(([l, th]) => {
    try {
      if (!sessionStorage.getItem('pw-init')) {
        localStorage.clear();
        localStorage.setItem('tokencalc-lang', l);
        if (th) localStorage.setItem('tokencalc-theme', th);
        sessionStorage.setItem('pw-init', '1');
      }
    } catch (e) { /* ignore */ }
  }, [lang, theme]);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/');
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  return errors;
}

async function typeText(page, s) {
  await page.fill('#text', s);
  await page.waitForTimeout(400);
}

const rowText = (page, name) => page.locator('#compare tbody tr', { hasText: name }).first().innerText();
const num = (s) => Number(String(s).replace(/[^\d]/g, ''));

test('loads without errors and counts typed text; GPT is exact, Claude is the measured estimate', async ({ page }) => {
  const errors = await open(page);
  await typeText(page, 'Hello world');
  // o200k_base: "Hello world" = 2 tokens
  expect(num((await rowText(page, 'GPT-6 Astra')).split('\n')[1] || await rowText(page, 'GPT-6 Astra'))).toBeGreaterThan(0);
  const gpt = await page.evaluate(() => {
    const r = [...document.querySelectorAll('#compare tbody tr')].find((x) => x.innerText.startsWith('GPT-6 Astra'));
    return r.children[1].textContent;
  });
  expect(num(gpt)).toBe(2);
  await page.selectOption('#model', 'claude-opus-5-5');
  expect(num(await page.textContent('#m-tokens'))).toBe(Math.ceil(2 * 1.44));
  await expect(page.locator('#m-badge')).toContainText('±6');
  expect(errors).toEqual([]);
});

test('nothing goes to the network until a button asks for it', async ({ page }) => {
  const outside = [];
  page.on('request', (r) => { if (!r.url().startsWith(`http://127.0.0.1:${process.env.TC_PORT || 4181}/`)) outside.push(r.url()); });
  await open(page);
  await typeText(page, 'Секретный текст, который никуда не уходит. '.repeat(20));
  await page.setInputFiles('#pick-images', { name: 'a.png', mimeType: 'image/png', buffer: png(64, 48) });
  await page.waitForTimeout(500);
  expect(outside).toEqual([]);
});

test('pictures: Claude size and tokens follow the published rule', async ({ page }) => {
  await open(page);
  await page.setInputFiles('#pick-images', [
    { name: 'fullhd.png', mimeType: 'image/png', buffer: png(1920, 1080) },
    { name: 'small.png', mimeType: 'image/png', buffer: png(200, 200) },
  ]);
  await expect(page.locator('#items .item')).toHaveCount(2);
  await page.selectOption('#model', 'claude-opus-5-5');
  // high tier: 1920x1080 is not resized, 69*39 = 2691; 200x200 = 64
  await expect(page.locator('#m-tokens')).toHaveText(/2\s?755/);
  await page.selectOption('#model', 'claude-haiku-4-5');
  // standard tier: 1456x819 -> 1560, plus 64
  await expect(page.locator('#m-tokens')).toHaveText(/1\s?624/);
  await expect(page.locator('#items .item').first()).toContainText('1456×819');
  // the "smaller" tip appears for the big picture only on the high tier reference
  await expect(page.locator('#tips')).toContainText('fullhd.png');
});

test('pasting a picture from the clipboard adds it', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 300; c.height = 100;
    c.getContext('2d').fillRect(0, 0, 300, 100);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    document.getElementById('text').dispatchEvent(ev);
  });
  await expect(page.locator('#items .item')).toHaveCount(1);
  await expect(page.locator('#items .item')).toContainText('300×100');
});

test('PDF: text plus every page as a picture; Gemini a fixed price per page', async ({ page }) => {
  await open(page);
  await page.setInputFiles('#pick-files', path.join(FIX, 'two-pages.pdf'));
  await expect(page.locator('#items .item')).toHaveCount(1);
  await expect(page.locator('#items .item')).toContainText('2 стр.');
  await page.selectOption('#model', 'gemini-4-hydrogen');
  await expect(page.locator('#m-tokens')).toHaveText(/1\s?120/);
  await page.selectOption('#model', 'claude-opus-5-5');
  // portrait A4 page 1240x1754 -> 45*63 = 2835, landscape 1754x1240 -> 63*45 = 2835, plus the text
  const n = num(await page.textContent('#m-tokens'));
  expect(n).toBeGreaterThan(2 * 2835);
  expect(n).toBeLessThan(2 * 2835 + 100);
});

test('Word .docx and a text file are read as text; a broken file does not stop the page', async ({ page }) => {
  const errors = await open(page);
  await page.setInputFiles('#pick-files', [
    { name: 'sample.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: fs.readFileSync(path.join(FIX, 'sample.docx')) },
    { name: 'code.py', mimeType: 'text/x-python', buffer: Buffer.from('def f(x):\n    return x * 2\n') },
    { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf at all') },
    { name: 'blob.bin.txt', mimeType: 'text/plain', buffer: Buffer.from([65, 0, 66, 0]) },
  ]);
  await expect(page.locator('#items .item')).toHaveCount(4);
  await expect(page.locator('#items .item.bad')).toHaveCount(2);
  const docx = page.locator('#items .item', { hasText: 'sample.docx' });
  expect(num(await docx.locator('.item-tok').textContent())).toBeGreaterThan(5);
  expect(errors.filter((e) => !/pdf|Invalid PDF|InvalidPDF/i.test(e))).toEqual([]);
});

test('a folder: service folders and binary files are skipped, the heaviest files are listed', async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-folder-'));
  const proj = path.join(dir, 'proj');
  fs.mkdirSync(path.join(proj, 'src'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'node_modules', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'src', 'main.js'), 'export const x = 1;\n'.repeat(200));
  fs.writeFileSync(path.join(proj, 'README.md'), '# Project\n\nSome words here.\n');
  fs.writeFileSync(path.join(proj, 'node_modules', 'lib', 'index.js'), 'big'.repeat(10000));
  fs.writeFileSync(path.join(proj, 'tool.exe'), Buffer.from([77, 90, 0, 0]));
  await open(page);
  await page.setInputFiles('#pick-folder', proj);
  await expect(page.locator('#items .item')).toHaveCount(1); // one folder row
  await expect(page.locator('#items .item')).toContainText('proj (2)');
  await expect(page.locator('#folder')).toContainText('main.js');
  await expect(page.locator('#folder')).not.toContainText('index.js');
});

test('the table sorts by every column and filters by family; a click picks the model', async ({ page }) => {
  await open(page);
  await typeText(page, 'Some text to count. '.repeat(30));
  for (const key of ['tokens', 'cost', 'context', 'name']) {
    const th = page.locator(`#compare th:has(button[data-sort="${key}"])`);
    await page.click(`#compare th button[data-sort="${key}"]`);
    const a = await th.getAttribute('aria-sort');
    await page.click(`#compare th button[data-sort="${key}"]`);
    const b = await th.getAttribute('aria-sort');
    expect([a, b].sort()).toEqual(['ascending', 'descending']);
  }
  await page.click('#families button:has-text("Gemini")');
  const names = await page.locator('#compare tbody tr').allInnerTexts();
  expect(names.length).toBe(5);
  for (const n of names) expect(n).toContain('Gemini');
  await page.locator('#compare tbody tr').first().click();
  expect(await page.inputValue('#model')).toMatch(/^gemini/);
});

test('highlight shows token pieces that join back into the text', async ({ page }) => {
  await open(page);
  const s = 'Токены: hello, world! 12345 漢字';
  await typeText(page, s);
  await page.click('#hl-box summary');
  await expect(page.locator('#hl .tk').first()).toBeVisible();
  const joined = await page.locator('#hl .tk:not(.more)').evaluateAll((els) => els.map((e) => e.textContent).join(''));
  expect(joined).toBe(s);
  expect(await page.locator('#hl .tk').count()).toBeGreaterThan(5);
});

test('exact counting asks for a key and sends nothing without one', async ({ page }) => {
  const outside = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) outside.push(r.url()); });
  await open(page);
  await page.click('#btn-exact');
  await expect(page.locator('#exact-status')).toContainText('Нужен ключ');
  await page.fill('#key-anthropic', 'not a key');
  await page.click('#btn-exact');
  await expect(page.locator('#exact-status')).toContainText('не похож');
  expect(outside).toEqual([]);
});

test('exact counts from the API replace the estimate (mocked servers)', async ({ page }) => {
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    expect(req.headers()['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(req.url()).not.toContain('sk-ant');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ input_tokens: 4242 }) });
  });
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    expect(route.request().url()).not.toContain('key=');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ totalTokens: 777 }) });
  });
  await open(page);
  await typeText(page, 'hello');
  await page.fill('#key-anthropic', 'sk-ant-api03-' + 'x'.repeat(30));
  await page.fill('#key-gemini', 'AIza' + 'y'.repeat(30));
  await page.click('#btn-exact');
  await expect(page.locator('#exact-status')).toContainText('Готово');
  await page.selectOption('#model', 'claude-opus-5-5');
  await expect(page.locator('#m-tokens')).toHaveText(/4\s?242/);
  await expect(page.locator('#m-badge')).toContainText('API');
  await page.selectOption('#model', 'gemini-3.8-flash');
  await expect(page.locator('#m-tokens')).toHaveText('777');
  // the key is not remembered without the tick
  expect(await page.evaluate(() => localStorage.getItem('tokencalc-keys'))).toBeNull();
  // a change of input resets the exact numbers
  await typeText(page, 'hello again');
  await expect(page.locator('#exact-status')).toContainText('сброшены');
});

test('themes: ten themes, the choice survives a reload, main text is readable on the base of every theme', async ({ page }) => {
  await open(page);
  await expect(page.locator('#theme-menu [data-theme]')).toHaveCount(10);
  for (const id of ['sunset', 'ocean-glass', 'cotton', 'brand-dark', 'winter-night', 'oled', 'term-amber', 'mac84', 'retro95', 'emerald-glass']) {
    await page.click('#btn-theme');
    await page.click(`#theme-menu [data-theme="${id}"]`);
    const ratio = await page.evaluate(() => {
      const parse = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const cs = getComputedStyle(document.documentElement);
      const tmp = document.createElement('div');
      document.body.append(tmp);
      tmp.style.color = cs.getPropertyValue('--text');
      const fg = parse(getComputedStyle(tmp).color);
      tmp.style.color = cs.getPropertyValue('--app-base');
      const bg = parse(getComputedStyle(tmp).color);
      tmp.remove();
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    expect(ratio).toBeGreaterThan(7);
  }
  await page.click('#btn-theme');
  await page.click('#theme-menu [data-theme="cotton"]');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cotton');
});

test('languages: every labelled element has text in both languages', async ({ page }) => {
  await open(page);
  for (const lang of ['ru', 'en']) {
    const empty = await page.evaluate(() => [...document.querySelectorAll('[data-i18n]')].filter((e) => !e.textContent.trim()).map((e) => e.dataset.i18n));
    expect(empty).toEqual([]);
    if (lang === 'ru') await page.click('#btn-lang');
  }
  await expect(page.locator('h2#h-input')).toHaveText('What to count');
});

test('help opens, covers every part of the page, closes with Esc', async ({ page }) => {
  await open(page);
  await page.click('#btn-help');
  await expect(page.locator('#help')).toBeVisible();
  const text = await page.locator('#help-body').innerText();
  for (const word of ['Картинк', 'PDF', 'папк', 'Ctrl+V', 'ключ', 'Hugging Face', 'Цены', 'История', 'Подписка', 'Тема']) expect(text).toContain(word);
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toBeHidden();
});

test('broken saved data does not break the page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('tokencalc-history', '{broken');
    localStorage.setItem('tokencalc-prices', '[1,2');
    localStorage.setItem('tokencalc-ui', '"x"');
    localStorage.setItem('tokencalc-theme', 'pink');
    localStorage.setItem('tokencalc-keys', '42');
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  await page.fill('#text', 'still works');
  await page.waitForTimeout(300);
  expect(num(await page.textContent('#general'))).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('history keeps counts and brings the text back', async ({ page }) => {
  await open(page);
  await typeText(page, 'first text for history');
  await page.waitForTimeout(2800);
  await typeText(page, '');
  await expect(page.locator('#history .hist-btn')).toHaveCount(1);
  await page.click('#history .hist-btn');
  await expect(page.locator('#text')).toHaveValue('first text for history');
});

test('price edits change the cost and survive a reload; reset brings them back', async ({ page }) => {
  await open(page);
  await typeText(page, 'x '.repeat(500));
  await page.selectOption('#model', 'claude-opus-5-5');
  await page.fill('#out', '0');
  await page.dispatchEvent('#out', 'input');
  const before = await page.textContent('#c-in');
  const inp = page.locator('.price-row', { hasText: 'Claude Opus 5.5' }).locator('input').first();
  await inp.fill('8');
  await inp.dispatchEvent('change');
  const after = await page.textContent('#c-in');
  expect(after).not.toBe(before);
  await page.reload();
  await expect(page.locator('.price-row', { hasText: 'Claude Opus 5.5' }).locator('input').first()).toHaveValue('8');
  await page.click('#btn-prices-reset');
  await expect(page.locator('.price-row', { hasText: 'Claude Opus 5.5' }).locator('input').first()).toHaveValue('4');
});

for (const [w, h] of [[360, 740], [768, 1024], [1920, 1080]]) {
  test(`no horizontal scroll and no overlaps at ${w}x${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await typeText(page, 'A fairly long line of text to fill the box with something to count. '.repeat(10));
    await page.setInputFiles('#pick-images', { name: 'a-very-long-picture-name-that-should-be-cut-with-an-ellipsis.png', mimeType: 'image/png', buffer: png(3000, 2000) });
    await expect(page.locator('#items .item')).toHaveCount(1);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    // buttons in one row never overlap each other
    const boxes = await page.locator('.row-buttons').first().locator('.btn').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]; const b = boxes[j];
      const inter = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      expect(inter).toBe(0);
    }
    // the model table fits its panel: no column hidden behind a sideways scroll (19.11: at 360 «Window» was cut off)
    const cut = await page.evaluate(() => { const t = document.querySelector('.table-wrap'); return t.scrollWidth - t.clientWidth; });
    expect(cut).toBeLessThanOrEqual(0);
    // the answer slider and its number share one row, the number at the right end (19.11: at 360 it fell under the slider)
    const sl = await page.locator('#out').boundingBox();
    const ov = await page.locator('#out-val').boundingBox();
    expect(Math.abs((sl.y + sl.height / 2) - (ov.y + ov.height / 2))).toBeLessThan(6);
    expect(ov.x).toBeGreaterThan(sl.x + sl.width);
    // the header buttons stay inside the window
    for (const id of ['#btn-lang', '#btn-theme', '#btn-help']) {
      const r = await page.locator(id).boundingBox();
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(w);
    }
  });
}

test('arrows have air: list chevrons 10+ px from the edge and the text, number fields without spinners', async ({ page }) => {
  await open(page);
  await page.click('#hl-box summary');
  for (const id of ['#model', '#hl-model']) {
    const m = await page.evaluate((sel) => {
      const s = document.querySelector(sel);
      const wrap = s.parentElement;
      const after = getComputedStyle(wrap, '::after');
      const r = s.getBoundingClientRect();
      const w = wrap.getBoundingClientRect();
      const right = parseFloat(after.right);
      const arrowLeft = w.right - right - parseFloat(after.width) * 1.42; // rotated 45 degrees
      return { appearance: getComputedStyle(s).appearance, padRight: parseFloat(getComputedStyle(s).paddingRight), right, textEnd: r.right - parseFloat(getComputedStyle(s).paddingRight), arrowLeft, wrapClass: wrap.className };
    }, id);
    expect(m.wrapClass).toBe('sel-wrap');
    expect(m.appearance).toBe('none');
    // Алексей 12.12: 20 px «слишком далеко, надо золотую середину» (П-696) - точная мера в ui.spec (13-15 px до края уголка)
    expect(m.right).toBeGreaterThanOrEqual(12);
    expect(m.right).toBeLessThanOrEqual(17);
    expect(m.arrowLeft - m.textEnd).toBeGreaterThanOrEqual(8);
  }
  const spin = await page.locator('input[type="number"]').evaluateAll((els) => els.map((e) => getComputedStyle(e).appearance));
  expect(spin.length).toBeGreaterThan(10);
  for (const a of spin) expect(a).toBe('textfield');
});

test('20 rounds of adding and clearing inputs do not grow the page memory', async ({ page }) => {
  await open(page);
  const heap = () => page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : 0));
  const round = async () => {
    await page.fill('#text', 'memory test '.repeat(2000));
    await page.setInputFiles('#pick-images', { name: 'm.png', mimeType: 'image/png', buffer: png(800, 600) });
    await expect(page.locator('#items .item')).toHaveCount(1);
    await page.click('#btn-clear');
    await expect(page.locator('#items .item')).toHaveCount(0);
  };
  for (let i = 0; i < 3; i++) await round();
  const client = await page.context().newCDPSession(page);
  await client.send('HeapProfiler.collectGarbage');
  const start = await heap();
  for (let i = 0; i < 20; i++) await round();
  await client.send('HeapProfiler.collectGarbage');
  const end = await heap();
  expect(end - start).toBeLessThan(8 * 1024 * 1024);
});
