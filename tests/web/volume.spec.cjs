// Законы страницы 0.2.0 (уровень калькуляторов цен LLM и tiktokenizer): поток запросов в день и в месяц,
// Batch API -50 %, колонка «В месяц», «Копировать» и «Скачать CSV», номера токенов, всё переживает перезагрузку.
// Только headless. Мутации: node tools/ui-mutate.cjs (законы с подстрокой «0.2.0»).
const { test, expect } = require('@playwright/test');
const { png } = require('./png.cjs');

const SAMPLE = 'Review this function and find the bugs.\n\nfunction total(items) {\n  let sum = 0;\n  return sum;\n}';
const money = (s) => Number(String(s).replace(/[$\s ,]/g, ''));

async function open(page, lang = 'en') {
  await page.addInitScript((l) => {
    if (!sessionStorage.getItem('pw-init')) {
      localStorage.clear();
      localStorage.setItem('tokencalc-lang', l);
      sessionStorage.setItem('pw-init', '1');
    }
  }, lang);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  await page.fill('#text', SAMPLE);
  await page.setInputFiles('#pick-files', [{ name: 'shot.png', mimeType: 'image/png', buffer: png(1920, 1080) }]);
  await expect(page.locator('#items .item')).toHaveCount(1);
  await page.waitForTimeout(250);
  return errors;
}

test('0.2.0 volume: a day and a month appear above one request a day and match the request price', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#c-vol')).toBeHidden();
  await expect(page.locator('#compare th.col-month')).toBeHidden();
  await page.fill('#per-day', '2500');
  await expect(page.locator('#c-vol')).toBeVisible();
  const total = money(await page.textContent('#c-total'));
  const day = money(await page.textContent('#c-day'));
  const month = money(await page.textContent('#c-month'));
  expect(Math.abs(day - total * 2500)).toBeLessThanOrEqual(day * 0.01 + 0.01);
  expect(Math.abs(month - day * 30)).toBeLessThanOrEqual(month * 0.002 + 0.01);
  // колонка «В месяц» видна, у выбранной строки - то же число, что в карточке
  await expect(page.locator('#compare th.col-month')).toBeVisible();
  const selMonth = await page.locator('#compare tr.sel td.col-month').textContent();
  expect(selMonth).toBe(await page.textContent('#c-month'));
  await page.fill('#per-day', '1');
  await expect(page.locator('#c-vol')).toBeHidden();
  await expect(page.locator('#compare th.col-month')).toBeHidden();
  expect(errors).toEqual([]);
});

test('0.2.0 volume: a half-typed or broken number never resets or breaks the price', async ({ page }) => {
  await open(page);
  await page.fill('#per-day', '300');
  const month = await page.textContent('#c-month');
  await page.fill('#per-day', ''); // стёр, ещё набирает
  expect(await page.textContent('#c-month')).toBe(month);
  await page.fill('#per-day', '-40');
  await page.locator('#per-day').blur();
  await expect(page.locator('#per-day')).toHaveValue('1');
  await expect(page.locator('#c-vol')).toBeHidden();
  await page.fill('#per-day', '99999999999');
  await page.locator('#per-day').blur();
  await expect(page.locator('#per-day')).toHaveValue('10000000');
});

test('0.2.0 batch: the request costs exactly half, the note says why, the table follows', async ({ page }) => {
  await open(page);
  const full = money(await page.textContent('#c-total'));
  const rowFull = money(await page.locator('#compare tr.sel td').nth(2).textContent());
  await page.check('#batch');
  const half = money(await page.textContent('#c-total'));
  expect(Math.abs(half - full / 2)).toBeLessThanOrEqual(full * 0.01);
  await expect(page.locator('#m-note')).toContainText('Batch');
  const rowHalf = money(await page.locator('#compare tr.sel td').nth(2).textContent());
  expect(Math.abs(rowHalf - rowFull / 2)).toBeLessThanOrEqual(rowFull * 0.01);
});

test('0.2.0 persist: batch, requests a day and token ids survive a reload', async ({ page }) => {
  await open(page);
  await page.check('#batch');
  await page.fill('#per-day', '777');
  await page.click('#hl-box summary');
  await page.check('#hl-ids');
  await page.reload();
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  await expect(page.locator('#batch')).toBeChecked();
  await expect(page.locator('#per-day')).toHaveValue('777');
  await expect(page.locator('#hl-ids')).toBeChecked();
});

test('0.2.0 broken saved state: the page still opens with one request a day', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pw-init')) {
      localStorage.clear();
      localStorage.setItem('tokencalc-ui', JSON.stringify({ perDay: { x: 1 }, batch: 'yes', hlIds: [] }));
      sessionStorage.setItem('pw-init', '1');
    }
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  await expect(page.locator('#per-day')).toHaveValue('1');
  expect(errors).toEqual([]);
});

test('0.2.0 export: CSV downloads with a BOM, a head and one line per shown row in the shown order', async ({ page }) => {
  await open(page, 'ru');
  await page.click('#families button:has-text("Claude")');
  const names = await page.locator('#compare tbody tr td:first-child > span:first-child').allTextContents();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-csv')]);
  expect(dl.suggestedFilename()).toMatch(/^tokencalc-\d{4}-\d{2}-\d{2}\.csv$/);
  const buf = require('node:fs').readFileSync(await dl.path());
  expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = buf.toString('utf8').slice(1).trimEnd().split('\r\n');
  expect(lines[0].startsWith('Модель,Семейство,Токены')).toBe(true);
  expect(lines.slice(1).map((l) => l.split(',')[0])).toEqual(names);
});

test('0.2.0 export: Copy puts the shown table on the clipboard as tab-separated text and says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const rows = await page.locator('#compare tbody tr').count();
  await page.click('#btn-copy');
  await expect(page.locator('#table-msg')).toBeVisible();
  await expect(page.locator('#table-msg')).toContainText('Excel');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const lines = text.split('\n');
  expect(lines).toHaveLength(rows + 1);
  for (const l of lines) expect(l.split('\t')).toHaveLength(9);
});

test('0.2.0 token ids: one label per token piece, only with the switch on and only for an exact tokenizer', async ({ page }) => {
  await open(page);
  await page.click('#hl-box summary');
  await expect(page.locator('#hl .tk').first()).toBeVisible();
  await expect(page.locator('#hl .tk-id')).toHaveCount(0);
  await page.check('#hl-ids');
  const pieces = await page.locator('#hl .tk:not(.more)').count();
  await expect(page.locator('#hl .tk-id')).toHaveCount(pieces);
  const ids = await page.locator('#hl .tk-id').allTextContents();
  for (const s of ids) expect(s).toMatch(/^\d+( \d+)*$/);
  // счётчик открытой модели не скачан - кусочки грубые, номеров нет (нечего выдумывать)
  const openModel = await page.$eval('#hl-model', (s) => {
    const o = [...s.options].find((x) => x.value !== 'gpt' && x.value !== 'claude');
    s.value = o.value;
    s.dispatchEvent(new Event('change', { bubbles: true }));
    return o.value;
  });
  expect(openModel).toBeTruthy();
  await expect(page.locator('#hl .tk').first()).toBeVisible();
  await expect(page.locator('#hl .tk-id')).toHaveCount(0);
});
