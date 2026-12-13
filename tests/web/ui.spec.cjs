// Законы вида и удобства TokenCalc (задание 79, П-613; Алексей 12.12: «прокачать ui и ux всех наших прог, чтобы они
// тянули на сайт средне статистический»). Образцы направления - сервисы-калькуляторы (OpenAI Tokenizer, tiktokenizer,
// калькуляторы цен LLM): шапка-панель с разделами, заголовок страницы, поле ввода главное, итог рядом, пустое состояние
// с действием, подписанные таблицы цен. Проверяется: читаемость КАЖДОЙ надписи во всех 10 темах (themes-audit.cjs, как
// в программах Хаба), галочка списков в 20 px от края, шапка без наложений и обрезки от 1280 до 320 px, главное на
// первом экране, разделы шапки, клавиши, видимый фокус, пустое состояние и «пример», без пустот в панелях, эффекты тем
// (дыра над полем, выключатель не двигает раскладку), «меньше движения», перенос старой темы.
// Мутации: node tools/ui-mutate.cjs
const { test, expect } = require('@playwright/test');
const { textAudit, selectArrowAudit } = require('./themes-audit.cjs');
const { png } = require('./png.cjs');

const THEMES = ['emerald-glass', 'sunset', 'ocean-glass', 'cotton', 'brand-dark', 'winter-night', 'oled', 'term-amber', 'mac84', 'retro95'];
const SAMPLE = 'Сделай обзор этого кода и найди ошибки.\n\nfunction total(items) {\n  let sum = 0;\n  return sum;\n}';

async function open(page, { w = 1280, h = 900, theme = null, lang = 'ru', storage = {}, motion = 'reduce' } = {}) {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ reducedMotion: motion });
  await page.addInitScript(([l, th, extra]) => {
    try {
      if (!sessionStorage.getItem('pw-init')) {
        localStorage.clear();
        localStorage.setItem('tokencalc-lang', l);
        if (th) localStorage.setItem('tokencalc-theme', th);
        for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
        sessionStorage.setItem('pw-init', '1');
      }
    } catch (e) { /* ignore */ }
  }, [lang, theme, storage]);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  return errors;
}
async function fill(page) {
  await page.fill('#text', SAMPLE);
  await page.setInputFiles('#pick-files', [{ name: 'скриншот.png', mimeType: 'image/png', buffer: png(1920, 1080) }]);
  await expect(page.locator('#items .item')).toHaveCount(1);
  await page.waitForTimeout(300);
}
const setTheme = async (page, id) => {
  await page.click('#btn-theme');
  await page.click(`#theme-menu [data-theme="${id}"]`);
  await page.waitForTimeout(80);
};
const audit = (page) => page.evaluate(`(${textAudit.toString()})({ shell: 'body' })`);

// Наложения и обрезка в шапке: бренд, ссылки разделов, кнопки - внутри окна, друг на друга не лезут, текст кнопок
// не срезан. Ссылки разделов могут уходить вбок только внутри своей прокручиваемой полосы.
const topbarAudit = () => {
  const bad = [];
  const W = window.innerWidth;
  const box = (e) => e.getBoundingClientRect();
  const items = [document.querySelector('.brand'), ...document.querySelectorAll('.top-actions > *')];
  const nav = document.querySelector('#nav');
  for (const e of items) {
    const r = box(e);
    if (r.left < -0.5 || r.right > W + 0.5) bad.push(`${e.id || e.className}: за краем окна (${r.left.toFixed(0)}..${r.right.toFixed(0)})`);
  }
  for (const b of document.querySelectorAll('.top-actions .chip')) {
    if (b.scrollWidth > b.clientWidth + 1) bad.push(`${b.id}: текст срезан`);
    const name = b.querySelector('#theme-name');
    if (name && name.scrollWidth > name.clientWidth + 1 && !b.title) bad.push('#theme-name: срезано без подсказки');
  }
  const all = [...items, nav];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = box(all[i]), b = box(all[j]);
    const x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (x > 0.5 && y > 0.5) bad.push(`наложение: ${all[i].className || all[i].id} и ${all[j].className || all[j].id}`);
  }
  // бренд и кнопки - одной строкой (на телефоне подпись справки прячется, иначе кнопки съезжают третьей строкой)
  const br = box(items[0]);
  for (const e of items.slice(1)) {
    const r = box(e), mid = (r.top + r.bottom) / 2;
    if (mid < br.top || mid > br.bottom) bad.push(`${e.id || e.className}: не в строке бренда`);
  }
  const nr = box(nav);
  if (nr.right > W + 0.5 || nr.left < -0.5) bad.push('полоса разделов за краем окна');
  if (nav.scrollWidth > nav.clientWidth + 1 && getComputedStyle(nav).overflowX !== 'auto') bad.push('разделы не помещаются и не прокручиваются');
  for (const a of nav.querySelectorAll('a')) if (a.scrollWidth > a.clientWidth + 1) bad.push(`раздел «${a.textContent}» срезан`);
  return bad;
};

// Пустота в панели: от последнего видимого ребёнка до низа панели - не больше доли высоты (было: история и «Точно»
// стояли рядом с длинными ценами на 3/4 пустыми, поле ввода кончалось на середине колонки).
const emptyAudit = ({ sel, share }) => {
  const out = [];
  for (const p of document.querySelectorAll(sel)) {
    const r = p.getBoundingClientRect();
    const kids = [...p.children].filter((c) => c.getClientRects().length);
    const last = Math.max(...kids.map((c) => c.getBoundingClientRect().bottom));
    const gap = r.bottom - parseFloat(getComputedStyle(p).paddingBottom) - last;
    if (gap > Math.max(24, r.height * share)) out.push(`${p.id || p.getAttribute('aria-labelledby')}: пусто ${gap.toFixed(0)} из ${r.height.toFixed(0)} px`);
  }
  return out;
};

test('every label is readable in all 10 themes: top of the page, models, lower panels, theme menu', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await open(page);
  await fill(page);
  for (const th of THEMES) {
    await setTheme(page, th);
    for (const y of [0, 'sec-models', 'sec-prices']) {
      await page.evaluate((y) => { if (y) document.getElementById(y).scrollIntoView({ block: 'start', behavior: 'instant' }); else window.scrollTo(0, 0); }, y);
      await page.waitForTimeout(60);
      expect(await audit(page), `${th} ${y || 'верх'}`).toEqual([]);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#btn-theme');
    await page.waitForTimeout(60);
    expect(await audit(page), `${th} меню`).toEqual([]);
    await page.keyboard.press('Escape');
  }
  expect(errors).toEqual([]);
});

test('phone 360: every label readable in all 10 themes, the empty state too', async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, { w: 360, h: 740 });
  for (const th of THEMES) {
    await setTheme(page, th);
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await audit(page), `${th} пусто`).toEqual([]);
  }
  await fill(page);
  for (const th of THEMES) {
    await setTheme(page, th);
    for (const y of [0, 'sec-models', 'sec-exact']) {
      await page.evaluate((y) => { if (y) document.getElementById(y).scrollIntoView({ block: 'start', behavior: 'instant' }); else window.scrollTo(0, 0); }, y);
      await page.waitForTimeout(40);
      expect(await audit(page), `${th} ${y || 'верх'}`).toEqual([]);
    }
  }
});

test('list chevrons are our own, 13-15 px from the edge and 8+ px from the text, in every theme', async ({ page }) => {
  await open(page);
  await page.click('#hl-box summary');
  for (const th of THEMES) {
    await setTheme(page, th);
    expect(await page.evaluate(`(${selectArrowAudit.toString()})({ min: 13, max: 15, air: 8 })`), th).toEqual([]);
  }
});

for (const w of [1280, 1024, 820, 700, 600, 560, 520, 400, 360, 320]) {
  test(`top bar at ${w} px: nothing overlaps, nothing is cut, no sideways scroll of the page`, async ({ page }) => {
    await open(page, { w, h: 800 });
    for (const th of ['brand-dark', 'emerald-glass', 'term-amber', 'retro95']) {
      await setTheme(page, th);
      expect(await page.evaluate(topbarAudit), `${th} ${w}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${th} ${w}`).toBeLessThanOrEqual(0);
    }
    for (const lang of ['en']) {
      await page.click('#btn-lang');
      expect(await page.evaluate(topbarAudit), `${lang} ${w}`).toEqual([]);
    }
  });
}

test('the main thing is on the first screen: the text box (and the result on a desktop) without scrolling', async ({ page }) => {
  await open(page, { w: 1280, h: 720 });
  const t = await page.locator('#text').boundingBox();
  expect(t.y + 120).toBeLessThan(720);
  const sizes = () => page.evaluate(() => ({ h1: parseFloat(getComputedStyle(document.querySelector('.intro h1')).fontSize), brand: parseFloat(getComputedStyle(document.querySelector('.brand-name')).fontSize), h2: parseFloat(getComputedStyle(document.querySelector('.panel h2')).fontSize) }));
  // заголовок страницы - самый крупный текст первого экрана, и на компьютере, и на телефоне
  const desk = await sizes();
  expect(desk.h1).toBeGreaterThan(desk.brand * 1.4);
  expect(desk.h1).toBeGreaterThan(desk.h2 * 1.5);
  const e = await page.locator('#empty').boundingBox();
  expect(e.y + e.height).toBeLessThan(720);
  await page.setViewportSize({ width: 360, height: 740 });
  const t2 = await page.locator('#text').boundingBox();
  expect(t2.y + 100).toBeLessThan(740);
  const phone = await sizes();
  expect(phone.h1).toBeGreaterThan(phone.brand);
  expect(phone.h1).toBeGreaterThan(phone.h2 * 1.5);
});

test('top bar sections lead to their part of the page and mark it; the bar stays on top while scrolling', async ({ page }) => {
  await open(page, { w: 1280, h: 800 });
  await fill(page);
  for (const [link, sec] of [['#nav a[href="#sec-models"]', '#sec-models'], ['#nav a[href="#sec-prices"]', '#sec-prices'], ['#nav a[href="#sec-count"]', '#sec-count']]) {
    await page.click(link);
    await page.waitForTimeout(250);
    const r = await page.evaluate((s) => ({ top: document.querySelector(s).getBoundingClientRect().top, bar: document.querySelector('#topbar').getBoundingClientRect().bottom }), sec);
    expect(r.top, sec).toBeGreaterThanOrEqual(r.bar - 1);
    expect(r.top - r.bar, sec).toBeLessThan(60);
    await expect(page.locator(link)).toHaveAttribute('aria-current', 'true');
    expect(await page.locator('#nav a[aria-current="true"]').count()).toBe(1);
  }
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(100);
  expect((await page.locator('#topbar').boundingBox()).y).toBe(0);
});

// Высокий монитор (или кадр во всю страницу): страница целиком на экране и не прокручена - её читают сверху,
// отмечен первый раздел, а не последний (кадры README показывали «Историю» на верху страницы).
// Нажатый раздел отмечается и здесь; на обычном экране, долистав колесом до конца, - последний видимый.
test('whole page on a tall screen: the bar marks the first section until scrolled; a click marks its own', async ({ page }) => {
  await open(page, { w: 1280, h: 4200 });
  await fill(page);
  const cur = () => page.evaluate(() => [...document.querySelectorAll('#nav a[aria-current="true"]')].map((a) => a.getAttribute('href')));
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  expect(await cur()).toEqual(['#sec-count']);
  await page.click('#nav a[href="#sec-prices"]');
  await page.waitForTimeout(150);
  expect(await cur()).toEqual(['#sec-prices']);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.mouse.move(640, 400);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)).toBe(true);
  const last = await cur();
  expect(last).toHaveLength(1);
  expect(last[0]).not.toBe('#sec-count');
});

test('keys: F1 opens the help, Esc closes it; Ctrl+O opens the file picker; Tab shows where the focus is', async ({ page }) => {
  await open(page);
  await page.keyboard.press('F1');
  await expect(page.locator('#help')).toHaveJSProperty('open', true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toHaveJSProperty('open', false);
  const chooser = page.waitForEvent('filechooser', { timeout: 3000 });
  await page.keyboard.press('Control+o');
  expect((await chooser).isMultiple()).toBe(true);
  // первая остановка Tab - «К полю текста», дальше бренд и разделы; у каждой - видимая рамка фокуса
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.mouse.click(5, 300);
  const seen = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => {
      const e = document.activeElement;
      const cs = getComputedStyle(e);
      const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || /\d+px \d+px 0px [1-9]/.test(cs.boxShadow);
      const r = e.getBoundingClientRect();
      return { id: e.id || e.className || e.tagName, ring, inView: r.top >= 0 && r.bottom <= window.innerHeight };
    }));
  }
  expect(seen[0].id).toBe('skip');
  for (const s of seen) expect(s.ring, s.id).toBe(true);
  for (const s of seen.slice(1)) expect(s.inView, s.id).toBe(true);
  expect(seen.map((s) => s.id)).toContain('btn-theme');
});

test('empty state says what to do; "Paste an example" fills the box and counts; it never silently replaces typed text', async ({ page }) => {
  await open(page);
  await expect(page.locator('#empty')).toBeVisible();
  await expect(page.locator('.hero')).toBeHidden();
  await expect(page.locator('#btn-history-clear')).toBeHidden();
  await page.click('#btn-sample');
  await expect(page.locator('#empty')).toBeHidden();
  await expect(page.locator('.hero')).toBeVisible();
  await expect.poll(() => page.evaluate(() => Number(document.querySelector('#general').textContent.replace(/\D/g, '')))).toBeGreaterThan(20);
  await page.fill('#text', 'моё');
  page.once('dialog', (d) => d.dismiss());
  await page.click('#btn-sample');
  await expect(page.locator('#text')).toHaveValue('моё');
  page.once('dialog', (d) => d.accept());
  await page.click('#btn-sample');
  await expect(page.locator('#text')).not.toHaveValue('моё');
  await page.fill('#text', '');
  await expect(page.locator('#empty')).toBeVisible();
});

test('no panel is mostly empty: the text box fills its column, history and keys sit stacked next to the prices', async ({ page }) => {
  await open(page, { w: 1280, h: 900 });
  await fill(page);
  expect(await page.evaluate(emptyAudit, { sel: '.grid:not(.lower) > .panel', share: 0.08 })).toEqual([]);
  expect(await page.evaluate(emptyAudit, { sel: '.grid.lower .panel', share: 0.2 })).toEqual([]);
  // нижний ряд: колонка «Точно + История» и «Цены» не расходятся по высоте больше чем на треть
  const h = await page.evaluate(() => [...document.querySelectorAll('.grid.lower > *')].map((e) => e.getBoundingClientRect().height));
  expect(h).toHaveLength(2);
  expect(Math.max(...h) / Math.min(...h)).toBeLessThan(1.5);
  // нижний ряд занят до правого края (нет пустой колонки), цены шире колонки ключа: в них две таблицы рядом
  const row = await page.evaluate(() => {
    const g = document.querySelector('.grid.lower').getBoundingClientRect();
    const k = [...document.querySelectorAll('.grid.lower > *')].map((e) => e.getBoundingClientRect());
    return { gap: g.right - Math.max(...k.map((r) => r.right)), left: k[0].width, prices: k[1].width };
  });
  expect(row.gap).toBeLessThan(2);
  expect(row.prices).toBeGreaterThan(row.left * 1.2);
  // у каждой группы цен своя шапка «семейство · вход · ответ»
  const heads = await page.locator('.price-group').evaluateAll((gs) => gs.map((g) => g.querySelector('.price-head') && g.querySelector('.price-head').textContent));
  expect(heads.length).toBe(3);
  for (const t of heads) expect(t).toMatch(/входответ$/);
});

test('effects: snow is not over the text box, the switch keeps the layout, survives a reload; reduced motion stops the snow', async ({ page }) => {
  await open(page, { theme: 'winter-night', motion: 'no-preference' });
  await fill(page);
  const layer = page.locator('#fx-layer');
  await expect(layer).toHaveClass(/fx-snow/);
  const holeOverText = () => page.evaluate(() => {
    const t = document.querySelector('#text').getBoundingClientRect();
    const poly = document.querySelector('#fx-layer').style.clipPath.replace(/^polygon\(evenodd,\s*/, '').replace(/\)$/, '').split(',').map((p) => p.trim().split(/\s+/).map(parseFloat));
    const inside = (x, y) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
    return [[t.left + 4, t.top + 4], [t.right - 4, t.bottom - 4], [(t.left + t.right) / 2, (t.top + t.bottom) / 2]].map(([x, y]) => inside(x, y));
  });
  expect(await holeOverText()).toEqual([false, false, false]);
  await page.evaluate(() => window.scrollTo(0, 200));
  await page.waitForTimeout(150);
  expect(await holeOverText()).toEqual([false, false, false]);
  // развёртка «Терминала» не прячется под панели, как снег: над полем текста у неё своя дыра, а по краю панели
  // развёртка идёт (у «Зимней ночи» поле внутри дыры панели - без этой проверки дыра поля не видна)
  await page.evaluate(() => window.scrollTo(0, 0));
  await setTheme(page, 'term-amber');
  await page.keyboard.press('Escape');
  await expect(layer).toHaveClass(/fx-scan/);
  await page.waitForTimeout(150);
  expect(await holeOverText()).toEqual([false, false, false]);
  const panelEdge = await page.evaluate(() => {
    const p = document.querySelector('.input-panel').getBoundingClientRect();
    const poly = document.querySelector('#fx-layer').style.clipPath.replace(/^polygon\(evenodd,\s*/, '').replace(/\)$/, '').split(',').map((q) => q.trim().split(/\s+/).map(parseFloat));
    const x = p.left + 6, y = p.top + 6;
    let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; }
    return c;
  });
  expect(panelEdge).toBe(true);
  await setTheme(page, 'winter-night');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.scrollTo(0, 200));
  await page.waitForTimeout(150);
  const rects = () => page.evaluate(() => [...document.querySelectorAll('.app *')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + window.scrollY, r.width, r.height].map(Math.round).join(','); }));
  const moved = (a, b) => a.map((x, i) => (x === b[i] ? null : i + ': ' + x + ' -> ' + b[i])).filter(Boolean).slice(0, 5);
  const before = await rects();
  await page.click('#btn-theme');
  await page.click('#fx-toggle');
  await expect(page.locator('html')).toHaveClass(/no-fx/);
  expect(await layer.evaluate((e) => getComputedStyle(e).display)).toBe('none');
  // выключено - двумя замками: у слоя нет классов эффектов, и даже с классом его прячет html.no-fx
  expect(await layer.getAttribute('class')).toBe('');
  expect(await layer.evaluate((e) => { e.classList.add('fx-snow'); const d = getComputedStyle(e).display; e.classList.remove('fx-snow'); return d; })).toBe('none');
  await page.keyboard.press('Escape');
  expect(moved(before, await rects())).toEqual([]);
  await page.reload();
  await page.waitForFunction(() => window.__tokencalc && window.__tokencalc.ready());
  await expect(page.locator('html')).toHaveClass(/no-fx/);
  await page.click('#btn-theme');
  await expect(page.locator('#fx-toggle')).toHaveAttribute('aria-checked', 'false');
  await page.click('#fx-toggle');
  await expect(page.locator('html')).not.toHaveClass(/no-fx/);
  // у темы без эффектов пункта нет
  await page.click('#btn-theme');
  await page.click('#theme-menu [data-theme="oled"]');
  await page.click('#btn-theme');
  await expect(page.locator('#fx-toggle')).toHaveCount(0);
  await page.keyboard.press('Escape');
  // меньше движения: снег стоит, переходы выключены
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setTheme(page, 'winter-night');
  expect(await layer.evaluate((e) => getComputedStyle(e, '::before').animationName)).toBe('none');
  expect(await page.locator('#btn-help').evaluate((e) => getComputedStyle(e).transitionDuration)).toBe('0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const d = await page.locator('#btn-help').evaluate((e) => getComputedStyle(e).transitionDuration.split(',').map(parseFloat));
  for (const v of d) { expect(v).toBeGreaterThanOrEqual(0.1); expect(v).toBeLessThanOrEqual(0.25); }
});

test('an old saved theme moves to the nearest new one at once and is saved; the menu shows 10 themes with swatches and notes', async ({ page }) => {
  await open(page, { theme: 'warm' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'sunset');
  await expect(page.locator('html')).toHaveAttribute('data-style', 'modern');
  expect(await page.evaluate(() => localStorage.getItem('tokencalc-theme'))).toBe('sunset');
  await page.click('#btn-theme');
  const rows = await page.locator('#theme-menu [data-theme]').evaluateAll((bs) => bs.map((b) => ({ sw: !!b.querySelector('.sw'), name: b.querySelector('.mi-name').textContent, note: b.querySelector('.mi-note').textContent, checked: b.getAttribute('aria-checked') })));
  expect(rows).toHaveLength(10);
  for (const r of rows) { expect(r.sw).toBe(true); expect(r.name.length).toBeGreaterThan(2); expect(r.note.length).toBeGreaterThan(8); }
  expect(rows.filter((r) => r.checked === 'true').map((r) => r.name)).toEqual(['Закат']);
  // текст пунктов меню начинается с одной линии (место под галочку постоянное)
  const xs = await page.locator('#theme-menu .mi-name').evaluateAll((ns) => [...new Set(ns.map((n) => Math.round(n.getBoundingClientRect().left)))]);
  expect(xs).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('#theme-menu')).toBeHidden();
  await expect(page.locator('#btn-theme')).toBeFocused();
  await expect(page.locator('#theme-name')).toHaveText('Закат');
});

// Свой выпадающий список (П-697, Алексей 12.12: системная простыня Chromium некрасивая; компонент - копия Хаба web/ui/select-ui.*):
// открытый список моделей читается во всех 10 темах, группы - подписями, текущая с ✓, панель внутри окна; клавиатура
// (стрелка открывает, End, Enter - значение и change, Esc закрывает), мышью - пункт ставит модель; на телефоне 360 - внутри окна.
test('our own dropdown: readable in every theme, keyboard and mouse, stays inside the window (П-697)', async ({ page }) => {
  await open(page);
  const bad = [];
  for (const th of THEMES) {
    await setTheme(page, th);
    await page.click('#model');
    await page.waitForTimeout(200);
    const info = await page.evaluate(() => {
      const p = document.querySelector('.sel-pop');
      if (!p) return null;
      const r = p.getBoundingClientRect();
      return { in: r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
        n: p.querySelectorAll('.sel-opt').length, groups: p.querySelectorAll('.sel-group').length,
        checks: [...p.querySelectorAll('.sel-check')].filter((c) => c.textContent === '✓').length,
        opts: document.querySelectorAll('#model option').length };
    });
    if (!info) { bad.push(th + ': список не открылся'); continue; }
    if (!info.in) bad.push(th + ': панель за окном');
    if (info.n !== info.opts) bad.push(`${th}: пунктов ${info.n} из ${info.opts}`);
    if (info.checks !== 1) bad.push(`${th}: отметок ${info.checks}`);
    for (const b of await audit(page)) bad.push(`${th}: ${b}`);
    await page.keyboard.press('Escape');
    if (await page.locator('.sel-pop').count()) bad.push(th + ': Esc не закрыл');
  }
  expect(bad).toEqual([]);
  // клавиатура
  await page.evaluate(() => { const m = document.getElementById('model'); m.selectedIndex = 0; window.__changed = null; m.addEventListener('change', () => { window.__changed = m.value; }); });
  await page.focus('#model');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.sel-pop')).toHaveCount(1);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  const last = await page.evaluate(() => { const o = [...document.getElementById('model').options].filter((x) => !x.disabled); return o[o.length - 1].value; });
  expect(await page.evaluate(() => window.__changed)).toBe(last);
  await expect(page.locator('.sel-pop')).toHaveCount(0);
  // мышью и на телефоне
  await page.setViewportSize({ width: 360, height: 740 });
  await page.click('#model');
  const r = await page.evaluate(() => { const p = document.querySelector('.sel-pop').getBoundingClientRect(); return [p.left, p.right, p.top, p.bottom, innerWidth, innerHeight]; });
  expect(r[0]).toBeGreaterThanOrEqual(-0.5);
  expect(r[1]).toBeLessThanOrEqual(r[4] + 0.5);
  expect(r[3]).toBeLessThanOrEqual(r[5] + 0.5);
  await page.locator('.sel-pop .sel-opt').first().click();
  expect(await page.inputValue('#model')).toBe(await page.evaluate(() => [...document.getElementById('model').options].find((x) => !x.disabled).value));
});
