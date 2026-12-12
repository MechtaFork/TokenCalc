import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { encode, decode } from '../../web/vendor/o200k.js';
import { tokenPieces, roughPieces } from '../../web/js/core/pieces.js';
import { anthropicBody, anthropicHeaders, geminiBody, geminiHeaders, parseCount, plausibleKey, GEMINI_URL, ANTHROPIC_URL } from '../../web/js/core/api.js';
import { THEME_IDS, THEME_LIST, MIGRATE, normalizeTheme, applyTheme, savedTheme, themeLabel, fxEnabled, setFxEnabled, fxClasses, fxClipPath, unionRects, pickLang, THEME_KEY, FX_KEY, LANG_KEY } from '../../web/js/core/theme.js';
import { STR, tr, fmtInt, fmtCtx, fmtUsd, fmtPct } from '../../web/js/i18n.js';

const enc = (s) => encode(s, { disallowedSpecial: new Set() });

describe('token pieces', () => {
  it('the pieces join back into the text (any Unicode, emoji, special-looking tokens)', () => {
    fc.assert(fc.property(fc.string({ unit: 'grapheme', maxLength: 80 }), (s) => {
      const { pieces, more } = tokenPieces(enc(s), decode, 10_000);
      expect(more).toBe(0);
      expect(pieces.join('')).toBe(s);
    }), { numRuns: 300, seed: 12 });
    expect(tokenPieces(enc('a <|endoftext|> b'), decode).pieces.join('')).toBe('a <|endoftext|> b');
  });
  it('the limit cuts the list and reports the rest', () => {
    const ids = enc('one two three four five six seven');
    const r = tokenPieces(ids, decode, 3);
    expect(r.pieces.length).toBe(3);
    expect(r.more).toBe(ids.length - 3);
  });
  it('a token that is half a character joins the next one', () => {
    const ids = enc('🦊🦊🦊');
    const r = tokenPieces(ids, decode);
    expect(r.pieces.join('')).toBe('🦊🦊🦊');
    for (const p of r.pieces) expect(p).not.toContain('�');
  });
  it('an unfinished character at the end is still shown', () => {
    const ids = enc('🦊');
    const r = tokenPieces(ids.slice(0, 1), decode);
    expect(r.pieces.length).toBe(1);
  });
  it('rough pieces join back and respect the limit', () => {
    fc.assert(fc.property(fc.string({ maxLength: 100 }), (s) => {
      expect(roughPieces(s, 100000).pieces.join('')).toBe(s);
    }), { seed: 13 });
    expect(roughPieces('a b c d', 2)).toEqual({ pieces: ['a', ' '], more: 5 });
    expect(roughPieces(null).pieces).toEqual([]);
  });
});

describe('API requests', () => {
  const items = [{ kind: 'text', text: 'hi' }, { kind: 'image', mime: 'image/png', data: 'QUJD' }, { kind: 'pdf', data: 'UERG' }, { kind: 'image' }, { kind: 'text', text: '' }];
  it('Anthropic: text, image and document blocks in one user message', () => {
    const b = anthropicBody('claude-opus-5-5', items);
    expect(b.model).toBe('claude-opus-5-5');
    expect(b.messages[0].content.map((c) => c.type)).toEqual(['text', 'image', 'document']);
    expect(anthropicBody('m', []).messages[0].content).toEqual([{ type: 'text', text: ' ' }]);
    const h = anthropicHeaders('sk-ant-x');
    expect(h['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(h['x-api-key']).toBe('sk-ant-x');
    expect(ANTHROPIC_URL).not.toMatch(/key/);
  });
  it('Gemini: parts, the key in a header, never in the URL', () => {
    const b = geminiBody(items);
    expect(b.contents[0].parts.length).toBe(3);
    expect(geminiBody([]).contents[0].parts).toEqual([{ text: ' ' }]);
    expect(geminiHeaders('AIzaX')['x-goog-api-key']).toBe('AIzaX');
    expect(GEMINI_URL('gemini-4-hydrogen')).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:countTokens');
    expect(GEMINI_URL('a/b')).toContain('a%2Fb');
  });
  it('answers: counts, errors with the server message, a missing count', () => {
    expect(parseCount('anthropic', 200, { input_tokens: 12 })).toBe(12);
    expect(parseCount('gemini', 200, { totalTokens: 7 })).toBe(7);
    expect(() => parseCount('gemini', 200, {})).toThrow('no count');
    expect(() => parseCount('anthropic', 401, { error: { message: 'invalid x-api-key' } })).toThrow('invalid x-api-key');
    expect(() => parseCount('anthropic', 429, { error: { type: 'rate_limit' } })).toThrow('rate_limit');
    expect(() => parseCount('gemini', 500, null)).toThrow('HTTP 500');
  });
  it('plausible keys', () => {
    expect(plausibleKey('anthropic', 'sk-ant-' + 'a'.repeat(30))).toBe(true);
    expect(plausibleKey('anthropic', 'xx-' + 'a'.repeat(30))).toBe(false);
    expect(plausibleKey('gemini', 'AIza' + 'b'.repeat(30))).toBe(true);
    expect(plausibleKey('gemini', 'short')).toBe(false);
    expect(plausibleKey('gemini', 'with space ' + 'b'.repeat(30))).toBe(false);
    expect(plausibleKey('gemini', null)).toBe(false);
  });
});

function fakeEl() {
  const a = {};
  const cls = new Set();
  return { setAttribute: (k, v) => (a[k] = v), removeAttribute: (k) => delete a[k], a, cls, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } };
}
function mem(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

describe('themes and language', () => {
  it('ten themes (П-592); old five move to the nearest new one; junk and prototype names fall back to MechtaFork dark (П-698)', () => {
    expect(THEME_IDS).toEqual(['emerald-glass', 'sunset', 'ocean-glass', 'cotton', 'brand-dark', 'winter-night', 'oled', 'term-amber', 'mac84', 'retro95']);
    expect(MIGRATE).toEqual({ glass: 'emerald-glass', formal: 'brand-dark', light: 'cotton', night: 'oled', warm: 'sunset', dark: 'brand-dark' });
    for (const [a, b] of Object.entries(MIGRATE)) {
      expect(normalizeTheme(a)).toBe(b);
      expect(normalizeTheme(' ' + a.toUpperCase() + ' ')).toBe(b);
    }
    for (const junk of ['pink', '', null, undefined, '__proto__', 'toString', 'constructor', 42]) expect(normalizeTheme(junk)).toBe('brand-dark');
    expect(normalizeTheme('oled')).toBe('oled');
    const el = fakeEl();
    const s = mem();
    expect(applyTheme(el, 'cotton', s)).toBe('cotton');
    expect(el.a['data-theme']).toBe('cotton');
    expect(el.a['data-style']).toBe('modern');
    expect(el.cls.has('theme-light')).toBe(true);
    expect(s.m.get(THEME_KEY)).toBe('cotton');
    applyTheme(el, 'term-amber', s);
    expect(el.a['data-style']).toBe('crt');
    expect(el.cls.has('theme-light')).toBe(false);
    applyTheme(el, 'retro95', s);
    expect(el.a['data-style']).toBe('win95');
    expect(savedTheme(mem({ [THEME_KEY]: 'night' }))).toBe('oled');
    expect(savedTheme(null)).toBe('brand-dark'); // первый запуск - MechtaFork тёмная (Алексей 12.12 поздно)
    const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
    expect(applyTheme(fakeEl(), 'oled', bad)).toBe('oled');
    expect(savedTheme(bad)).toBe('brand-dark');
    expect(themeLabel('sunset', 'ru').name).toBe('Закат');
    expect(themeLabel('sunset', 'en').name).toBe('Sunset');
    expect(themeLabel('junk', 'en').note.length).toBeGreaterThan(5);
    for (const t of THEME_LIST) expect(t.sw).toHaveLength(3);
  });
  it('effects: one switch, on by default, only themes with effects get layer classes', () => {
    const s = mem();
    expect(fxEnabled(s)).toBe(true);
    expect(fxEnabled(null)).toBe(true);
    expect(fxClasses('winter-night', true)).toEqual(['fx-snow', 'fx-frost']);
    expect(fxClasses('term-amber', true)).toEqual(['fx-scan']);
    expect(fxClasses('emerald-glass', true)).toEqual([]);
    expect(setFxEnabled(s, false)).toBe(false);
    expect(s.m.get(FX_KEY)).toBe('0');
    expect(fxEnabled(s)).toBe(false);
    expect(fxClasses('winter-night', fxEnabled(s))).toEqual([]);
    setFxEnabled(s, true);
    expect(fxEnabled(s)).toBe(true);
    const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
    expect(fxEnabled(bad)).toBe(true);
    expect(setFxEnabled(bad, true)).toBe(true);
  });
  it('effect holes: overlapping holes merge, the clip path cuts each hole once', () => {
    const merged = unionRects([{ left: 0, top: 0, right: 10, bottom: 10 }, { left: 5, top: 5, right: 15, bottom: 15 }, { left: 3, top: 3, right: 3, bottom: 9 }]);
    const area = merged.reduce((a, b) => a + (b.right - b.left) * (b.bottom - b.top), 0);
    expect(area).toBe(175);
    for (let i = 0; i < merged.length; i++) for (let j = i + 1; j < merged.length; j++) {
      const a = merged[i], b = merged[j];
      expect(Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))).toBe(0);
    }
    expect(unionRects([{ left: 1, top: 1, right: 2, bottom: 2 }])).toHaveLength(1);
    expect(unionRects(null)).toEqual([]);
    const cp = fxClipPath(100.04, 50, [{ left: 10, top: 10, right: 20, bottom: 20 }, { left: 5, top: 5, right: 5, bottom: 9 }]);
    expect(cp.startsWith('polygon(evenodd, 0 0, 100px 0, 100px 50px, 0 50px, 0 0, 10px 10px')).toBe(true);
    expect((cp.match(/px/g) || []).length).toBe(4 + 10); // рамка 4, одна дыра 10, пустая пропущена
  });
  it('language: saved, else the browser, Russian for ru/uk/be/kk', () => {
    expect(pickLang(mem({ [LANG_KEY]: 'en' }), 'ru-RU')).toBe('en');
    expect(pickLang(mem(), 'ru-RU')).toBe('ru');
    expect(pickLang(mem(), 'uk')).toBe('ru');
    expect(pickLang(mem(), 'de-DE')).toBe('en');
    expect(pickLang(null, undefined)).toBe('en');
    expect(pickLang({ getItem() { throw new Error('x'); } }, 'kk')).toBe('ru');
    expect(pickLang(mem({ [LANG_KEY]: 'fr' }), 'fr')).toBe('en');
  });
});

describe('texts', () => {
  const keysOf = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keysOf(v, p + k + '.') : [p + k]));
  it('Russian and English have the same keys, none empty', () => {
    expect(keysOf(STR.ru).sort()).toEqual(keysOf(STR.en).sort());
    for (const lang of ['ru', 'en']) for (const k of keysOf(STR[lang])) {
      const v = tr(lang, k);
      expect(Array.isArray(v) ? v.length : String(v).trim().length).toBeGreaterThan(0);
    }
  });
  it('the same {params} in both languages', () => {
    const params = (s) => (typeof s === 'string' ? (s.match(/\{\w+\}/g) || []).sort() : []);
    for (const k of keysOf(STR.ru)) expect(params(tr('ru', k))).toEqual(params(tr('en', k)));
  });
  it('help has the same number of sections in both languages and covers the page', () => {
    expect(STR.ru.helpSections.length).toBe(STR.en.helpSections.length);
    expect(STR.ru.helpSections.length).toBeGreaterThanOrEqual(8);
  });
  it('parameters, fallbacks, formatting', () => {
    expect(tr('ru', 'window', { p: '1,5', ctx: '1M' })).toBe('1,5 % окна 1M (с ответом)');
    expect(tr('ru', 'window', {})).toContain('{p}');
    expect(tr('xx', 'help')).toBe('How to use');
    expect(tr('ru', 'no.such.key')).toBe('no.such.key');
    expect(tr('ru', 'navPrices')).toBe('Цены');
    expect(fmtInt('ru', 1234567)).toMatch(/^1\s234\s567$/);
    expect(fmtInt('en', 1234.6)).toBe('1,235');
    expect(fmtInt('xx', null)).toBe('0');
    expect(fmtCtx('ru', 1_050_000)).toBe('1,05M');
    expect(fmtCtx('en', 1_000_000)).toBe('1M');
    expect(fmtCtx('en', 200_000)).toBe('200K');
    expect(fmtUsd('ru', 0.0123)).toBe('$0,0123');
    expect(fmtUsd('en', 0.00012)).toBe('$0.00012');
    expect(fmtUsd('en', 12.5)).toBe('$12.50');
    expect(fmtUsd('en', 0)).toBe('$0.00');
    expect(fmtUsd('en', null)).toBe('-');
    expect(fmtPct('ru', 0.05)).toBe('0,050');
    expect(fmtPct('en', 5.25)).toBe('5.3');
    expect(fmtPct('en', 55.2)).toBe('55');
  });
});
