// The page: inputs, counting, the result, the comparison table, exact counts, prices, history.
import { MODELS, FAMILIES, PRICES_DATE, withPrices } from './core/models.js';
import { compareModels, generalEstimate, sortRows, requestCost, contextShare, clampPerDay } from './core/calc.js';
import { toCsv, toTsv } from './core/export.js';
import { textStats } from './core/text.js';
import { imageTokens } from './core/images.js';
import { tips as makeTips } from './core/tips.js';
import { classify, isNoisy, looksBinary, heaviest, extOf, MAX_TEXT_BYTES } from './core/files.js';
import { loadHistory, addHistory, safeGet, safeSet, titleOf, HISTORY_KEY } from './core/history.js';
import { tokenPieces, roughPieces } from './core/pieces.js';
import { plausibleKey } from './core/api.js';
import { THEME_LIST, applyTheme, savedTheme, themeInfo, themeLabel, fxEnabled, setFxEnabled, fxClasses, fxClipPath, unionRects, pickLang, LANG_KEY } from './core/theme.js';
import { STR, tr, fmtInt, fmtCtx, fmtUsd, fmtPct } from './i18n.js';
import * as E from './engines.js';

const $ = (id) => document.getElementById(id);
const store = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
const session = (() => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
})();
const PRICES_KEY = 'tokencalc-prices';
const KEYS_KEY = 'tokencalc-keys';
const UI_KEY = 'tokencalc-ui';

const ui = safeGet(store, UI_KEY, {});
const S = {
  lang: pickLang(store, navigator.language),
  theme: savedTheme(store),
  items: [], // files: {id, kind, name, group, text, o200k, hf, w, h, pages, file, mime, error}
  typed: { id: 'typed', kind: 'text', name: '', text: '', o200k: null, hf: {} },
  model: MODELS.some((m) => m.id === ui.model) ? ui.model : 'claude-opus-5-5',
  out: Number.isFinite(ui.out) ? ui.out : 1000,
  cached: !!ui.cached,
  batch: !!ui.batch,
  perDay: clampPerDay(ui.perDay) || 1,
  hlIds: !!ui.hlIds,
  sort: ui.sort || 'tokens',
  dir: ui.dir === -1 ? -1 : 1,
  family: ui.family || 'all',
  hlModel: ui.hlModel || 'gpt',
  prices: safeGet(store, PRICES_KEY, {}),
  exact: {}, // modelId -> count from an API
  exactSig: '',
  history: loadHistory(store),
  folder: null, // {name, files, skipped}
  busy: 0,
};
let nextId = 1;
const t = (k, p) => tr(S.lang, k, p);

function saveUi() {
  safeSet(store, UI_KEY, { model: S.model, out: S.out, cached: S.cached, batch: S.batch, perDay: S.perDay, hlIds: S.hlIds, sort: S.sort, dir: S.dir, family: S.family, hlModel: S.hlModel });
}

// ---------- counting ----------
function textOf(it) {
  return it.text || '';
}

function recountItem(it) {
  if (it.kind !== 'text' && it.kind !== 'pdf') return;
  const s = textOf(it);
  it.o200k = E.o200kReady() ? E.countO200k(s) : null;
  it.hf = it.hf || {};
  for (const m of MODELS) if (m.text === 'hf' && E.hfReady(m.hf.repo)) it.hf[m.id] = E.countHf(m.hf.repo, s);
}

function allItems() {
  const list = S.items.filter((i) => !i.error);
  return S.typed.text ? [S.typed, ...list] : list;
}

function signature() {
  return JSON.stringify(allItems().map((i) => [i.id, i.kind, i.kind === 'text' ? (i.text || '').length : 0, i.w, i.h, i.pages && i.pages.length]))
    + '|' + (S.typed.text || '').slice(0, 2000);
}

function models() {
  return withPrices(S.prices);
}

// ---------- rendering ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function applyI18n() {
  document.documentElement.lang = S.lang;
  for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = t(n.dataset.i18n);
  for (const n of document.querySelectorAll('[data-i18n-placeholder]')) n.placeholder = t(n.dataset.i18nPlaceholder);
  for (const n of document.querySelectorAll('[data-i18n-title]')) n.title = t(n.dataset.i18nTitle);
  for (const n of document.querySelectorAll('[data-i18n-aria]')) n.setAttribute('aria-label', t(n.dataset.i18nAria));
  $('btn-lang').textContent = S.lang === 'ru' ? 'EN' : 'RU';
  $('theme-name').textContent = themeLabel(S.theme, S.lang).name;
  $('btn-theme').setAttribute('aria-label', `${t('theme')}: ${themeLabel(S.theme, S.lang).name}`);
  $('btn-theme').title = `${t('theme')}: ${themeLabel(S.theme, S.lang).name}`;
  $('prices-date').textContent = t('pricesDate', { date: PRICES_DATE.split('-').reverse().join('.') });
  buildThemeMenu();
  buildModelSelect();
  buildHlSelect();
  buildFamilies();
  buildPrices();
  buildHelp();
}

function buildThemeMenu() {
  const menu = $('theme-menu');
  menu.replaceChildren();
  // каждая тема - строка с образцом цвета (основа, текст, акцент), названием и пояснением; место под галочку постоянное
  for (const th of THEME_LIST) {
    const lab = themeLabel(th.id, S.lang);
    const b = el('button', 'menu-item');
    b.type = 'button';
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', String(th.id === S.theme));
    b.dataset.theme = th.id;
    const sw = el('span', 'sw');
    sw.setAttribute('aria-hidden', 'true');
    sw.style.background = `linear-gradient(135deg, ${th.sw[0]} 0 50%, ${th.sw[2]} 50% 100%)`;
    sw.style.borderColor = th.sw[1];
    const txt = el('span', 'mi-text');
    txt.append(el('span', 'mi-name', lab.name), el('span', 'mi-note', lab.note));
    b.append(el('span', 'mi-check', th.id === S.theme ? '✓' : ''), sw, txt);
    b.addEventListener('click', () => {
      S.theme = applyTheme(document.documentElement, th.id, store);
      closeThemeMenu();
      applyI18n();
      refreshFx();
      $('btn-theme').focus();
    });
    menu.append(b);
  }
  // выключатель эффектов (снег, иней, развёртка) - только у тем, где они есть
  if (themeInfo(S.theme).fx.length) {
    const on = fxEnabled(store);
    const fx = el('button', 'menu-item fx-toggle');
    fx.type = 'button';
    fx.id = 'fx-toggle';
    fx.setAttribute('role', 'menuitemcheckbox');
    fx.setAttribute('aria-checked', String(on));
    fx.append(el('span', 'mi-check', on ? '✓' : ''), el('span', 'sw sw-fx', '✦'), el('span', 'mi-text', t('effects')));
    fx.addEventListener('click', () => {
      setFxEnabled(store, !fxEnabled(store));
      refreshFx();
      buildThemeMenu();
      $('fx-toggle').focus();
    });
    menu.append(el('div', 'menu-sep'), fx);
  }
}

// Слой эффектов темы: первый ребёнок body, мышь проходит насквозь; над полем текста и подсветкой токенов - дыры
// (снег и развёртка меняют видимый цвет того, что читаешь и правишь). Снег ложится только на фон между панелями:
// хлопья поверх заголовка и надписей их не читать (закон читаемости, телефон, «Зимняя ночь»).
const FX_HOLES = ['#text', '#hl'];
const FX_SNOW_HOLES = ['.topbar', '.intro h1', '.intro .tagline', '.panel', '.foot > *'];
function refreshFx() {
  let layer = $('fx-layer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(layer, document.body.firstChild);
  }
  const on = fxEnabled(store);
  document.documentElement.classList.toggle('no-fx', !on);
  layer.className = fxClasses(S.theme, on).join(' ');
  if (!layer.className) {
    layer.style.clipPath = '';
    return;
  }
  const rects = [];
  const holes = themeInfo(S.theme).fx.includes('snow') ? FX_HOLES.concat(FX_SNOW_HOLES) : FX_HOLES;
  for (const sel of holes) {
    for (const n of document.querySelectorAll(sel)) {
      if (!n.getClientRects().length) continue;
      const b = n.getBoundingClientRect();
      // дыра обрезается рамкой слоя: часть за краем окна иначе выворачивает чётно-нечётное правило (снег «внутри» дыры)
      const r = { left: Math.max(0, b.left), top: Math.max(0, b.top), right: Math.min(window.innerWidth, b.right), bottom: Math.min(window.innerHeight, b.bottom) };
      if (r.right > r.left && r.bottom > r.top) rects.push(r);
    }
  }
  layer.style.clipPath = fxClipPath(window.innerWidth, window.innerHeight, unionRects(rects));
}

function closeThemeMenu() {
  $('theme-menu').hidden = true;
  $('btn-theme').setAttribute('aria-expanded', 'false');
}

function buildModelSelect() {
  const sel = $('model');
  sel.replaceChildren();
  for (const f of FAMILIES) {
    const g = document.createElement('optgroup');
    g.label = t('families')[f];
    for (const m of MODELS.filter((x) => x.family === f)) {
      const o = el('option', null, m.name);
      o.value = m.id;
      g.append(o);
    }
    sel.append(g);
  }
  sel.value = S.model;
}

function buildHlSelect() {
  const sel = $('hl-model');
  sel.replaceChildren();
  const opts = [['gpt', 'GPT (o200k)'], ['claude', 'Claude (≈ o200k)']];
  for (const m of MODELS.filter((x) => x.text === 'hf')) opts.push([m.id, m.name]);
  for (const [v, n] of opts) {
    const o = el('option', null, n);
    o.value = v;
    sel.append(o);
  }
  sel.value = opts.some((o) => o[0] === S.hlModel) ? S.hlModel : 'gpt';
}

function buildFamilies() {
  const box = $('families');
  box.replaceChildren();
  for (const f of ['all', ...FAMILIES]) {
    const b = el('button', 'chip small' + (S.family === f ? ' on' : ''), t('families')[f]);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(S.family === f));
    b.addEventListener('click', () => {
      S.family = f;
      saveUi();
      buildFamilies();
      render();
    });
    box.append(b);
  }
}

const PRICE_ORDER = ['claude', 'gemini', 'openai', ...FAMILIES.filter((f) => !['claude', 'gemini', 'openai'].includes(f))];

function buildPrices() {
  const box = $('prices');
  box.replaceChildren();
  // по семействам: у каждой группы своя шапка «семейство · вход · ответ» - числа подписаны в любой колонке.
  // Колонки текут сверху вниз (CSS columns): Claude и Gemini короче OpenAI и вместе встают в одну колонку,
  // без дыры под короткой группой, как было в сетке
  for (const fam of PRICE_ORDER) {
    const list = models().filter((x) => x.price && x.family === fam);
    if (!list.length) continue;
    const group = el('div', 'price-group');
    const head = el('div', 'price-row price-head');
    head.append(el('span', 'price-fam', t('families')[fam]), el('span', null, t('priceIn')), el('span', null, t('priceOut')));
    group.append(head);
    for (const m of list) {
      const row = el('div', 'price-row');
      row.append(el('span', 'price-name', m.name));
      for (const k of ['in', 'out']) {
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0';
        inp.step = '0.01';
        inp.value = String(m.price[k]);
        inp.setAttribute('aria-label', `${m.name} ${k === 'in' ? t('costIn') : t('costOut')}`);
        inp.addEventListener('change', () => {
          S.prices[m.id] = { ...(S.prices[m.id] || {}), [k]: inp.value };
          safeSet(store, PRICES_KEY, S.prices);
          render();
        });
        row.append(inp);
      }
      group.append(row);
    }
    box.append(group);
  }
}

function buildHelp() {
  const body = $('help-body');
  body.replaceChildren();
  for (const [title, paras] of t('helpSections')) {
    const sec = el('section', 'help-sec');
    sec.append(el('h3', null, title));
    for (const p of paras) sec.append(el('p', null, p));
    body.append(sec);
  }
}

function badgeOf(row) {
  if (row.fromApi) return [t('badgeApi'), 'ok'];
  if (row.missingTokenizer) return [t('badgeNeedsTokenizer'), 'warn'];
  if (row.rough) return [t('badgeRough'), 'warn'];
  if (row.exact) return [t('badgeExact'), 'ok'];
  return [t('badgeEstimate', { p: Math.round(row.spread * 100) }), 'est'];
}

function renderItems() {
  const list = $('items');
  list.replaceChildren();
  const m = models().find((x) => x.id === S.model);
  const groups = new Map();
  for (const it of S.items) {
    if (it.group) {
      if (!groups.has(it.group)) groups.set(it.group, []);
      groups.get(it.group).push(it);
      continue;
    }
    list.append(itemRow(it, m));
  }
  for (const [g, items] of groups) {
    const li = el('li', 'item');
    const tok = items.reduce((s, it) => s + itemTokens(it, m), 0);
    li.append(el('span', 'tag', '📁'), el('span', 'item-name', `${g} (${items.length})`), el('span', 'item-tok', fmtInt(S.lang, tok)));
    li.append(removeBtn(() => {
      S.items = S.items.filter((x) => x.group !== g);
      S.folder = null;
      changed();
    }));
    list.append(li);
  }
  renderFolder(m);
}

function itemTokens(it, m) {
  if (it.error) return 0;
  const r = compareModels([m], [it])[0];
  return r.tokens;
}

function removeBtn(fn) {
  const b = el('button', 'x', '✕');
  b.type = 'button';
  b.title = t('remove');
  b.setAttribute('aria-label', t('remove'));
  b.addEventListener('click', fn);
  return b;
}

function itemRow(it, m) {
  const li = el('li', 'item' + (it.error ? ' bad' : ''));
  li.append(el('span', 'tag', t('kinds')[it.sub || it.kind] || it.kind));
  const name = el('span', 'item-name', it.name);
  name.title = it.name;
  li.append(name);
  let info = '';
  if (it.kind === 'image') {
    const r = imageTokens(m, it.w, it.h);
    info = `${it.w}×${it.h}` + (r && r.resized ? ` → ${r.size[0]}×${r.size[1]}` : '');
  } else if (it.kind === 'pdf') info = `${it.pages.length} ${S.lang === 'ru' ? 'стр.' : 'p.'}`;
  if (info) li.append(el('span', 'item-info', info));
  li.append(el('span', 'item-tok', it.error ? t('skipped') : fmtInt(S.lang, itemTokens(it, m))));
  if (it.error) li.title = t('readError', { name: it.name, err: it.error });
  li.append(removeBtn(() => {
    S.items = S.items.filter((x) => x !== it);
    changed();
  }));
  return li;
}

function renderFolder(m) {
  const box = $('folder');
  if (!S.folder) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.replaceChildren();
  const files = S.items.filter((i) => i.group === S.folder.name && !i.error);
  box.append(el('p', null, t('folder', { files: files.length, skipped: S.folder.skipped })));
  const ol = el('ol', 'heavy');
  for (const h of heaviest(files.map((f) => ({ name: f.name, tokens: itemTokens(f, m), path: f.name })), 10)) {
    const li = el('li');
    li.append(el('span', 'item-name', h.name), el('span', 'item-tok', fmtInt(S.lang, h.tokens)));
    if (isNoisy(h.name)) li.append(el('span', 'hint', ` - ${t('noisy')}`));
    ol.append(li);
  }
  box.append(ol);
}

function renderResult(rows, items) {
  const general = generalEstimate(rows);
  // open models waiting for their tokenizer do not make the general number rough
  const anyRough = rows.some((r) => r.rough && !r.missingTokenizer);
  $('general').textContent = fmtInt(S.lang, general);
  // пустое состояние: пока ничего не введено - подсказка, что делать, вместо нулей
  const empty = !items.length;
  $('empty').hidden = !empty;
  document.body.classList.toggle('is-empty', empty);
  $('general-note').textContent = anyRough ? t('generalRough') : t('generalNote');

  const ms = models();
  const m = ms.find((x) => x.id === S.model);
  const row = rows.find((r) => r.id === S.model);
  $('m-tokens').textContent = fmtInt(S.lang, row.tokens);
  const [btxt, bcls] = badgeOf(row);
  const badge = $('m-badge');
  badge.textContent = btxt;
  badge.className = 'badge ' + bcls;
  $('m-parts').textContent = t('parts', { text: fmtInt(S.lang, row.parts.text), images: fmtInt(S.lang, row.parts.images), pdf: fmtInt(S.lang, row.parts.pdf) });
  const pct = row.context.percent;
  $('m-fill').style.width = Math.min(100, pct) + '%';
  $('m-fill').className = 'fill' + (row.context.fits ? (pct > 80 ? ' hot' : '') : ' over');
  $('m-bar').setAttribute('aria-valuenow', String(Math.min(100, Math.round(pct))));
  $('m-window').textContent = row.context.fits
    ? t('window', { p: fmtPct(S.lang, pct), ctx: fmtCtx(S.lang, m.ctx) })
    : t('notFits', { ctx: fmtCtx(S.lang, m.ctx), over: fmtInt(S.lang, row.tokens + S.out - m.ctx) });
  $('c-in').textContent = row.cost ? fmtUsd(S.lang, row.cost.input) : '-';
  $('c-out').textContent = row.cost ? fmtUsd(S.lang, row.cost.output) : '-';
  $('c-total').textContent = row.cost ? fmtUsd(S.lang, row.cost.total) : '-';
  // поток запросов: строки «в день / в месяц» только когда запросов больше одного
  const vol = S.perDay > 1 && row.volume;
  $('c-vol').hidden = !vol;
  $('c-day').textContent = vol ? fmtUsd(S.lang, row.volume.day) : '-';
  $('c-month').textContent = vol ? fmtUsd(S.lang, row.volume.month) : '-';
  const notes = [];
  if (!m.price) notes.push(t('noPrice'));
  if (row.cost && row.cost.long) notes.push(t('longRate', { n: fmtInt(S.lang, m.price.longFrom) }));
  if (row.cost && row.cost.batch) notes.push(t('batchNote'));
  if (m.note === 'price-jan') notes.push(t('priceJan'));
  if (m.note === 'legacy') notes.push(t('legacy'));
  if (m.note === 'image' && items.some((i) => i.kind === 'image')) notes.push(t('imageNote'));
  if (row.unsupported) notes.push(t('unsupported', { n: row.unsupported }));
  if (m.image && m.image.rule === 'patch' && items.some((i) => i.kind === 'image' && imageTokens(m, i.w, i.h).tooMany)) notes.push(t('tooMany'));
  $('m-note').textContent = notes.join(' ');

  renderStats(items);
  renderTips(items);
  renderSub(rows);
  renderTable(rows);
}

function renderStats(items) {
  const text = items.filter((i) => i.kind === 'text' || i.kind === 'pdf').map(textOf).join('\n');
  const st = textStats(text);
  const o = items.reduce((s, i) => s + (Number.isFinite(i.o200k) ? i.o200k : 0), 0);
  const L = t('stats');
  const rows = [
    [L.chars, fmtInt(S.lang, st.chars)],
    [L.words, fmtInt(S.lang, st.words)],
    [L.lines, fmtInt(S.lang, st.lines)],
    [L.perToken, o ? (st.chars / o).toFixed(2).replace('.', S.lang === 'ru' ? ',' : '.') : '-'],
    [L.latin, fmtPct(S.lang, st.share.latin * 100) + ' %'],
    [L.cyrillic, fmtPct(S.lang, st.share.cyrillic * 100) + ' %'],
    [L.other, fmtPct(S.lang, st.share.other * 100) + ' %'],
  ];
  const box = $('stats');
  box.replaceChildren();
  for (const [k, v] of rows) {
    const d = el('div', 'stat');
    d.append(el('span', 'stat-k', k), el('b', 'stat-v', v));
    box.append(d);
  }
}

function renderTips(items) {
  const ref = MODELS.find((m) => m.id === 'claude-opus-5-5');
  const list = makeTips(items, E.o200kReady() ? E.countO200k : null, ref);
  const ul = $('tips');
  ul.replaceChildren();
  if (!list.length) {
    ul.append(el('li', 'hint', t('noTips')));
    return;
  }
  for (const tip of list) ul.append(el('li', null, t('tip.' + tip.code, { ...tip, save: fmtInt(S.lang, tip.save) })));
}

function renderSub(rows) {
  const box = $('sub');
  box.replaceChildren();
  const m = MODELS.find((x) => x.id === 'claude-opus-5-5');
  const r = rows.find((x) => x.id === m.id);
  const tok = Math.max(1, r.tokens);
  const share = contextShare(m.ctx, r.tokens);
  box.append(el('p', null, t('sub.ctx', { model: m.name, ctx: fmtCtx(S.lang, m.ctx), p: fmtPct(S.lang, share.percent), n: fmtInt(S.lang, Math.floor(m.ctx / tok)) })));
  const price = models().find((x) => x.id === m.id).price;
  box.append(el('p', null, t('sub.cost', { model: m.name, cost: fmtUsd(S.lang, requestCost(price, r.tokens, S.out).total) })));
  box.append(el('p', 'hint', t('sub.note')));
}

function renderTable(rows) {
  const body = document.querySelector('#compare tbody');
  body.replaceChildren();
  $('compare').classList.toggle('with-month', S.perDay > 1);
  const shown = sortRows(rows.filter((r) => S.family === 'all' || r.family === S.family), S.sort, S.dir);
  for (const r of shown) {
    const tr2 = el('tr', r.id === S.model ? 'sel' : '');
    tr2.tabIndex = 0;
    const name = el('td');
    name.append(el('span', null, r.name));
    const [btxt, bcls] = badgeOf(r);
    name.append(el('span', 'badge mini ' + bcls, btxt));
    const tok = el('td', 'num', fmtInt(S.lang, r.tokens));
    const cost = el('td', 'num', r.cost ? fmtUsd(S.lang, r.cost.total) : '-');
    const month = el('td', 'num col-month', r.volume ? fmtUsd(S.lang, r.volume.month) : '-');
    const win = el('td', 'num');
    const bar = el('div', 'mini-bar');
    const fill = el('div', 'fill' + (r.context.fits ? (r.context.percent > 80 ? ' hot' : '') : ' over'));
    fill.style.width = Math.min(100, r.context.percent) + '%';
    bar.append(fill);
    win.append(el('span', null, r.context.fits ? fmtPct(S.lang, r.context.percent) + ' %' : '✕ ' + fmtCtx(S.lang, r.ctx)), bar);
    tr2.append(name, tok, cost, month, win);
    const pick = () => {
      S.model = r.id;
      $('model').value = r.id;
      saveUi();
      render();
    };
    tr2.addEventListener('click', pick);
    tr2.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
    body.append(tr2);
  }
  for (const b of document.querySelectorAll('#compare th button')) {
    const on = b.dataset.sort === S.sort;
    b.parentElement.setAttribute('aria-sort', on ? (S.dir > 0 ? 'ascending' : 'descending') : 'none');
    b.classList.toggle('on', on);
  }
}

function renderHighlight() {
  const box = $('hl');
  const note = $('hl-note');
  box.replaceChildren();
  if (!$('hl-box').open) return;
  const text = S.typed.text;
  if (!text) {
    note.textContent = t('hlEmpty');
    return;
  }
  let res = null;
  const hm = MODELS.find((m) => m.id === S.hlModel);
  if (S.hlModel === 'gpt' || S.hlModel === 'claude') {
    if (E.o200kReady()) res = tokenPieces(E.encodeO200k(text), E.decodeO200k);
  } else if (hm && E.hfReady(hm.hf.repo)) {
    res = tokenPieces(E.encodeHf(hm.hf.repo, text), (ids) => E.decodeHf(hm.hf.repo, ids));
  }
  let rough = false;
  if (!res) {
    res = roughPieces(text);
    rough = true;
  }
  const frag = document.createDocumentFragment();
  const ids = S.hlIds && !rough ? res.ids : null;
  res.pieces.forEach((p, i) => {
    const sp = el('span', 'tk c' + (i % 5), p);
    if (ids && ids[i]) sp.append(el('sub', 'tk-id', ids[i].join(' ')));
    frag.append(sp);
  });
  if (res.more) frag.append(el('span', 'tk more', ` … +${fmtInt(S.lang, res.more)}`));
  box.append(frag);
  const total = res.pieces.length + res.more;
  const parts = [t('hlNote', { shown: fmtInt(S.lang, res.pieces.length), total: fmtInt(S.lang, total) })];
  if (S.hlModel === 'claude') parts.push(t('hlClaude'));
  if (rough && hm) parts.push(t('hlNeed'));
  note.textContent = parts.join(' ');
}

let historyTimer = 0;
let lastRows = [];
let flashTimer = 0;
// короткое сообщение под таблицей (скопировано / не вышло), потом снова дата цен
function flashTable(msg) {
  const p = $('table-msg');
  p.textContent = msg;
  p.hidden = false;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { p.hidden = true; }, 3500);
}
function render() {
  const items = allItems();
  const sig = signature();
  if (sig !== S.exactSig && Object.keys(S.exact).length) {
    S.exact = {};
    $('exact-status').textContent = t('exactStale');
  }
  const rows = compareModels(models(), items, { outputTokens: S.out, cached: S.cached, batch: S.batch, perDay: S.perDay, exactTotals: S.exact });
  lastRows = rows;
  renderItems();
  renderResult(rows, items);
  renderHighlight();
  $('out-val').textContent = fmtInt(S.lang, S.out);
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => remember(rows), 2500);
}

function remember(rows) {
  const items = allItems();
  if (!items.length || S.busy) return;
  const title = titleOf(S.typed.text, S.items.map((i) => i.name));
  if (!title) return;
  S.history = addHistory(S.history, {
    title,
    tokens: generalEstimate(rows),
    at: Date.now(),
    text: (S.typed.text || '').slice(0, 20000),
    files: S.items.slice(0, 50).map((i) => i.name),
  });
  safeSet(store, HISTORY_KEY, S.history);
  renderHistory();
}

function renderHistory() {
  const ul = $('history');
  ul.replaceChildren();
  $('btn-history-clear').hidden = !S.history.length; // чистить нечего - кнопки нет
  if (!S.history.length) {
    ul.append(el('li', 'hint', t('historyEmpty')));
    return;
  }
  for (const h of S.history) {
    const li = el('li', 'hist');
    const b = el('button', 'hist-btn');
    b.type = 'button';
    b.append(el('span', 'item-name', h.title), el('span', 'item-tok', fmtInt(S.lang, h.tokens)));
    const when = new Date(h.at);
    b.title = when.toLocaleString(S.lang === 'ru' ? 'ru-RU' : 'en-US') + (h.files && h.files.length ? '\n' + h.files.join('\n') : '');
    b.addEventListener('click', () => {
      $('text').value = h.text || '';
      onText();
    });
    li.append(b);
    ul.append(li);
  }
}

// ---------- reading inputs ----------
function setBusy(delta, name) {
  S.busy = Math.max(0, S.busy + delta);
  const b = $('busy');
  b.hidden = S.busy === 0;
  if (name) b.textContent = name;
}

let pdfjs = null;
async function loadPdfJs() {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return pdfjs;
}

let mammothP = null;
function loadMammoth() {
  if (!mammothP) {
    mammothP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = new URL('../vendor/mammoth.browser.min.js', import.meta.url).href;
      s.onload = () => res(window.mammoth);
      s.onerror = () => {
        mammothP = null;
        rej(new Error('mammoth'));
      };
      document.head.append(s);
    });
  }
  return mammothP;
}

async function imageSize(file) {
  if (window.createImageBitmap) {
    try {
      const bmp = await createImageBitmap(file);
      const r = [bmp.width, bmp.height];
      bmp.close();
      return r;
    } catch {
      /* fall back to <img> */
    }
  }
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      res([img.naturalWidth, img.naturalHeight]);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('not an image'));
    };
    img.src = url;
  });
}

async function readOne(file, path, group) {
  const kind = classify(path);
  const it = { id: 'f' + nextId++, name: path, group, file, mime: file.type || '', hf: {} };
  try {
    if (kind === 'image') {
      [it.w, it.h] = await imageSize(file);
      it.kind = 'image';
    } else if (kind === 'pdf') {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      const pages = [];
      let text = '';
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        pages.push({ w: vp.width, h: vp.height });
        const tc = await page.getTextContent();
        text += tc.items.map((x) => x.str || '').join(' ') + '\n';
      }
      await doc.destroy();
      Object.assign(it, { kind: 'pdf', pages, text, mime: 'application/pdf' });
    } else if (kind === 'docx') {
      const mammoth = await loadMammoth();
      const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      Object.assign(it, { kind: 'text', sub: 'docx', text: r.value });
    } else if (kind === 'text') {
      if (file.size > MAX_TEXT_BYTES) throw new Error('> 5 MB');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (looksBinary(bytes)) {
        if (group) return null; // silently skipped inside a folder
        throw new Error('binary');
      }
      Object.assign(it, { kind: 'text', sub: 'file', text: new TextDecoder('utf-8').decode(bytes) });
    } else {
      if (group) return null;
      throw new Error(extOf(path) || '?');
    }
    recountItem(it);
  } catch (e) {
    it.kind = it.kind || 'text';
    it.error = String((e && e.message) || e).slice(0, 120);
  }
  return it;
}

async function addFiles(files, group) {
  const list = [...files];
  let skipped = 0;
  for (const f of list) {
    const path = (group && (f.relPath || f.webkitRelativePath)) || f.name;
    if (group && classify(path) === 'skip') {
      skipped++;
      continue;
    }
    setBusy(1, t('busy', { name: path }));
    try {
      const it = await readOne(f, path, group || null);
      if (it) S.items.push(it);
      else skipped++;
    } finally {
      setBusy(-1);
    }
  }
  if (group) S.folder = { name: group, skipped: (S.folder && S.folder.name === group ? S.folder.skipped : 0) + skipped };
  changed();
}

// a dropped folder: walk the entries
function readEntries(dirReader) {
  return new Promise((res) => dirReader.readEntries(res, () => res([])));
}
async function walk(entry, prefix, out, skippedRef) {
  if (entry.isFile) {
    const path = prefix + entry.name;
    if (classify(path) === 'skip') {
      skippedRef.n++;
      return;
    }
    const file = await new Promise((res) => entry.file(res, () => res(null)));
    if (file) {
      file.relPath = path;
      out.push(file);
    }
  } else if (entry.isDirectory) {
    const path = prefix + entry.name + '/';
    if (classify(path + 'x.txt') === 'skip') {
      skippedRef.n++;
      return;
    }
    const reader = entry.createReader();
    for (;;) {
      const batch = await readEntries(reader);
      if (!batch.length) break;
      for (const e of batch) await walk(e, path, out, skippedRef);
    }
  }
}

async function onDrop(e) {
  e.preventDefault();
  $('drop').classList.remove('over');
  const dt = e.dataTransfer;
  if (!dt) return;
  const entries = [...(dt.items || [])].map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);
  const dirs = entries.filter((x) => x.isDirectory);
  if (dirs.length) {
    for (const d of dirs) {
      const out = [];
      const sk = { n: 0 };
      await walk(d, '', out, sk);
      S.folder = { name: d.name, skipped: sk.n };
      await addFiles(out, d.name);
    }
    const plain = entries.filter((x) => x.isFile);
    if (plain.length) {
      const files = await Promise.all(plain.map((x) => new Promise((res) => x.file(res, () => res(null)))));
      await addFiles(files.filter(Boolean));
    }
  } else if (dt.files && dt.files.length) {
    await addFiles(dt.files);
  }
}

// ---------- exact counts ----------
function readKeys() {
  const remembered = safeGet(store, KEYS_KEY, null);
  const k = remembered || safeGet(session, KEYS_KEY, {}) || {};
  $('key-anthropic').value = k.anthropic || '';
  $('key-gemini').value = k.gemini || '';
  $('remember-keys').checked = !!remembered;
}
function saveKeys() {
  const k = { anthropic: $('key-anthropic').value.trim(), gemini: $('key-gemini').value.trim() };
  if ($('remember-keys').checked) safeSet(store, KEYS_KEY, k);
  else {
    try {
      store && store.removeItem(KEYS_KEY);
    } catch {
      /* nothing to remove */
    }
    safeSet(session, KEYS_KEY, k);
  }
}

function toBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] || '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

async function apiItems() {
  const out = [];
  for (const it of allItems()) {
    if (it.kind === 'image' && it.file) {
      const mime = it.mime || 'image/png';
      if (!/^image\/(png|jpeg|gif|webp)$/.test(mime)) continue;
      out.push({ kind: 'image', mime, data: await toBase64(it.file) });
    } else if (it.kind === 'pdf' && it.file) out.push({ kind: 'pdf', data: await toBase64(it.file) });
    else if (it.kind === 'text') out.push({ kind: 'text', text: it.text });
  }
  return out;
}

async function countExact() {
  saveKeys();
  const ka = $('key-anthropic').value.trim();
  const kg = $('key-gemini').value.trim();
  const st = $('exact-status');
  if (!ka && !kg) {
    st.textContent = t('exactNeedKey');
    return;
  }
  if (ka && !plausibleKey('anthropic', ka)) {
    st.textContent = t('exactBadKey', { p: 'Anthropic' });
    return;
  }
  if (kg && !plausibleKey('gemini', kg)) {
    st.textContent = t('exactBadKey', { p: 'Gemini' });
    return;
  }
  st.textContent = t('exactRunning');
  const items = await apiItems();
  const done = [];
  const errors = [];
  const jobs = [];
  if (ka) for (const m of MODELS.filter((x) => x.family === 'claude')) jobs.push(['Anthropic', m, () => E.anthropicCount(ka, m.id, items)]);
  if (kg) for (const m of MODELS.filter((x) => x.family === 'gemini')) jobs.push(['Gemini', m, () => E.geminiCount(kg, m.id, items)]);
  const exact = {};
  for (const [p, m, run] of jobs) {
    try {
      exact[m.id] = await run();
      done.push(`${m.name} ${fmtInt(S.lang, exact[m.id])}`);
    } catch (e) {
      errors.push(t('exactFail', { p: `${p} ${m.name}`, err: (e && e.message) || e }));
    }
  }
  S.exact = exact;
  S.exactSig = signature();
  st.textContent = [done.length ? t('exactDone', { list: done.join(', ') }) : '', ...errors].filter(Boolean).join(' ');
  render();
}

async function loadOpen() {
  const st = $('exact-status');
  for (const m of MODELS.filter((x) => x.text === 'hf')) {
    st.textContent = t('hfLoading', { name: m.name, mb: m.hf.mb });
    try {
      await E.loadHf(m.hf.repo);
    } catch (e) {
      st.textContent = t('hfFail', { name: m.name, err: (e && e.message) || e });
      return;
    }
  }
  for (const it of [S.typed, ...S.items]) recountItem(it);
  st.textContent = t('hfDone');
  render();
}

// ---------- events ----------
let textTimer = 0;
function onText() {
  S.typed.text = $('text').value;
  clearTimeout(textTimer);
  const n = S.typed.text.length;
  textTimer = setTimeout(() => {
    recountItem(S.typed);
    render();
  }, n > 200_000 ? 400 : 120);
}

function changed() {
  render();
}

function wire() {
  $('text').addEventListener('input', onText);
  $('text').addEventListener('paste', (e) => {
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      const named = files.map((f, i) => new File([f], f.name && f.name !== 'image.png' ? f.name : `clipboard-${Date.now()}-${i}.${(f.type.split('/')[1] || 'png')}`, { type: f.type }));
      addFiles(named);
    }
  });
  $('pick-files').addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });
  $('pick-images').addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });
  $('pick-folder').addEventListener('change', (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const group = (files[0].webkitRelativePath || '').split('/')[0] || 'folder';
    S.folder = { name: group, skipped: 0 };
    addFiles(files, group);
  });
  $('btn-clear').addEventListener('click', () => {
    $('text').value = '';
    S.typed.text = '';
    recountItem(S.typed);
    S.items = [];
    S.folder = null;
    S.exact = {};
    changed();
  });
  const drop = $('drop');
  for (const target of [drop, document.body]) {
    target.addEventListener('dragover', (e) => {
      e.preventDefault();
      drop.classList.add('over');
    });
  }
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  document.body.addEventListener('drop', onDrop);

  $('model').addEventListener('change', (e) => {
    S.model = e.target.value;
    saveUi();
    render();
  });
  $('out').value = String(S.out);
  $('out').addEventListener('input', (e) => {
    S.out = Number(e.target.value) || 0;
    saveUi();
    render();
  });
  $('batch').checked = S.batch;
  $('batch').addEventListener('change', (e) => {
    S.batch = e.target.checked;
    saveUi();
    render();
  });
  $('per-day').value = String(S.perDay);
  $('per-day').addEventListener('input', (e) => {
    const n = clampPerDay(e.target.value);
    if (n < 1) return; // пустое поле посреди набора - не сбрасывать
    S.perDay = n;
    saveUi();
    render();
  });
  $('per-day').addEventListener('change', (e) => {
    S.perDay = clampPerDay(e.target.value) || 1;
    e.target.value = String(S.perDay);
    saveUi();
    render();
  });
  $('btn-csv').addEventListener('click', () => {
    const rows = sortRows(lastRows.filter((r) => S.family === 'all' || r.family === S.family), S.sort, S.dir);
    const blob = new Blob(['\ufeff' + toCsv(rows, S.lang)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tokencalc-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  $('btn-copy').addEventListener('click', async () => {
    const rows = sortRows(lastRows.filter((r) => S.family === 'all' || r.family === S.family), S.sort, S.dir);
    let ok = true;
    try {
      await navigator.clipboard.writeText(toTsv(rows, S.lang));
    } catch {
      ok = false;
    }
    flashTable(ok ? t('copied') : t('copyFail'));
  });
  $('cached').checked = S.cached;
  $('cached').addEventListener('change', (e) => {
    S.cached = e.target.checked;
    saveUi();
    render();
  });
  for (const b of document.querySelectorAll('#compare th button')) {
    b.addEventListener('click', () => {
      if (S.sort === b.dataset.sort) S.dir = -S.dir;
      else {
        S.sort = b.dataset.sort;
        S.dir = 1;
      }
      saveUi();
      render();
    });
  }
  $('hl-box').addEventListener('toggle', renderHighlight);
  $('hl-ids').checked = S.hlIds;
  $('hl-ids').addEventListener('change', (e) => {
    S.hlIds = e.target.checked;
    saveUi();
    renderHighlight();
  });
  $('hl-model').addEventListener('change', (e) => {
    S.hlModel = e.target.value;
    saveUi();
    renderHighlight();
  });
  $('btn-lang').addEventListener('click', () => {
    S.lang = S.lang === 'ru' ? 'en' : 'ru';
    safeSet(store, LANG_KEY, S.lang);
    try {
      store && store.setItem(LANG_KEY, S.lang);
    } catch {
      /* fine */
    }
    applyI18n();
    render();
    renderHistory();
  });
  $('btn-theme').addEventListener('click', (e) => {
    e.stopPropagation();
    const menu = $('theme-menu');
    menu.hidden = !menu.hidden;
    $('btn-theme').setAttribute('aria-expanded', String(!menu.hidden));
    if (!menu.hidden) menu.querySelector('[aria-checked="true"]')?.focus();
  });
  document.addEventListener('click', (e) => {
    if (!$('theme-menu').hidden && !e.target.closest('.menu-wrap')) closeThemeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('theme-menu').hidden) {
      closeThemeMenu();
      $('btn-theme').focus();
    }
  });
  $('btn-help').addEventListener('click', () => $('help').showModal());
  // «Пример»: первое открытие - сразу видно, как выглядит подсчёт (поле не пустое - не трогаем написанное)
  $('btn-sample').addEventListener('click', () => {
    const box = $('text');
    if (box.value.trim() && !confirm(t('sampleReplace'))) return;
    box.value = t('sampleText');
    onText();
    box.focus();
  });
  // клавиши: F1 - справка, Ctrl+O - файлы, Ctrl+Shift+L - язык; Esc закрывает справку сам (dialog)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F1') {
      e.preventDefault();
      if (!$('help').open) $('help').showModal();
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'o' || e.key === 'O' || e.key === 'щ' || e.key === 'Щ')) {
      e.preventDefault();
      $('pick-files').click();
    }
  });
  wireNav();
  const fxLater = () => {
    if (fxQueued) return;
    fxQueued = true;
    requestAnimationFrame(() => {
      fxQueued = false;
      refreshFx();
    });
  };
  window.addEventListener('scroll', fxLater, { passive: true });
  window.addEventListener('resize', fxLater);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fxLater).observe(document.body);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fxLater).observe($('text'));
  $('hl-box').addEventListener('toggle', fxLater);
  $('help-close').addEventListener('click', () => $('help').close());
  $('btn-exact').addEventListener('click', countExact);
  $('btn-hf').addEventListener('click', loadOpen);
  $('remember-keys').addEventListener('change', saveKeys);
  $('key-anthropic').addEventListener('change', saveKeys);
  $('key-gemini').addEventListener('change', saveKeys);
  $('btn-prices-reset').addEventListener('click', () => {
    S.prices = {};
    safeSet(store, PRICES_KEY, S.prices);
    buildPrices();
    render();
  });
  $('btn-history-clear').addEventListener('click', () => {
    S.history = [];
    safeSet(store, HISTORY_KEY, S.history);
    renderHistory();
  });
}

let fxQueued = false;

// Навигация шапки: ссылка текущего раздела помечена aria-current (по тому, какой раздел под шапкой).
function wireNav() {
  const links = [...document.querySelectorAll('#nav a')];
  const secs = links.map((a) => document.querySelector(a.getAttribute('href')));
  // раздел, на который нажали в шапке: у конца страницы разделы стоят рядами (API и История слева, Цены справа),
  // и «последний видимый» отметил бы Историю вместо нажатых Цен
  let clicked = -1;
  const mark = () => {
    const top = $('topbar').getBoundingClientRect().bottom + 24;
    let cur = 0;
    secs.forEach((sec, i) => {
      if (sec && sec.getBoundingClientRect().top <= top) cur = i;
    });
    // долистали до конца - последний раздел, даже если он короче экрана
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      const vis = secs.map((sec, i) => [sec, i]).filter(([sec]) => sec && sec.getBoundingClientRect().top < window.innerHeight);
      const c = clicked >= 0 && secs[clicked] && secs[clicked].getBoundingClientRect();
      if (c && c.top >= 0 && c.top < window.innerHeight) cur = clicked;
      // страница целиком на экране и не прокручена (высокий монитор): её читают сверху - отмечен первый раздел
      else if (window.scrollY > 0 && vis.length) cur = Math.max(cur, vis[vis.length - 1][1]);
    }
    links.forEach((a, i) => (i === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };
  window.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('resize', mark);
  links.forEach((a, i) => a.addEventListener('click', () => { clicked = i; setTimeout(mark, 0); }));
  // своя прокрутка колесом или клавишами - нажатие больше не в счёт
  for (const ev of ['wheel', 'keydown', 'touchmove']) window.addEventListener(ev, () => { clicked = -1; }, { passive: true });
  mark();
}

// ---------- start ----------
S.theme = applyTheme(document.documentElement, S.theme, store); // перенесённое старое имя сразу пересохраняется
applyI18n();
wire();
refreshFx();
readKeys();
renderHistory();
render();
setBusy(1, t('loadingO200k'));
E.loadO200k()
  .then(() => {
    for (const it of [S.typed, ...S.items]) recountItem(it);
  })
  .catch(() => {})
  .finally(() => {
    setBusy(-1);
    render();
  });

// for the page tests
window.__tokencalc = { S, render, ready: () => E.o200kReady(), STR };
