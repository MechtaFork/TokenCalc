import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { encode, decode } from '../../web/vendor/o200k.js';
import { tokenPieces, roughPieces } from '../../web/js/core/pieces.js';
import { anthropicBody, anthropicHeaders, geminiBody, geminiHeaders, parseCount, plausibleKey, GEMINI_URL, ANTHROPIC_URL } from '../../web/js/core/api.js';
import { THEMES, normalizeTheme, applyTheme, savedTheme, pickLang, THEME_KEY, LANG_KEY } from '../../web/js/core/theme.js';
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
  return { setAttribute: (k, v) => (a[k] = v), removeAttribute: (k) => delete a[k], a };
}
function mem(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}

describe('themes and language', () => {
  it('five themes; unknown falls back to Glass which has no attribute', () => {
    expect(THEMES.length).toBe(5);
    expect(normalizeTheme('pink')).toBe('glass');
    const el = fakeEl();
    const s = mem();
    expect(applyTheme(el, 'light', s)).toBe('light');
    expect(el.a['data-theme']).toBe('light');
    expect(s.m.get(THEME_KEY)).toBe('light');
    applyTheme(el, 'glass', s);
    expect(el.a['data-theme']).toBeUndefined();
    expect(savedTheme(s)).toBe('glass');
    expect(savedTheme(null)).toBe('glass');
    const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
    expect(applyTheme(fakeEl(), 'night', bad)).toBe('night');
    expect(savedTheme(bad)).toBe('glass');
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
    expect(tr('ru', 'themes').light).toBe('Светлая');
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
