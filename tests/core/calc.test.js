import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { MODELS, modelById, withPrices, FAMILIES } from '../../web/js/core/models.js';
import {
  countForModel, requestCost, contextShare, compareModels, generalEstimate, sortRows, pageImageSize,
} from '../../web/js/core/calc.js';
import { textTokensFromO200k, roughTokens, textStats, squeezeWhitespace, CLAUDE_PER_O200K } from '../../web/js/core/text.js';

const text = (s, o200k = null, hf) => ({ kind: 'text', text: s, o200k, hf });
const opus = modelById('claude-opus-5-5');
const astra = modelById('gpt-6-astra');

describe('catalog', () => {
  it('ids are unique, families known, windows positive, prices non-negative', () => {
    const ids = new Set();
    for (const m of MODELS) {
      expect(ids.has(m.id)).toBe(false);
      ids.add(m.id);
      expect(FAMILIES).toContain(m.family);
      expect(m.ctx).toBeGreaterThan(0);
      if (m.price) for (const v of Object.values(m.price)) expect(v).toBeGreaterThanOrEqual(0);
      if (m.text === 'hf') expect(m.hf.repo).toMatch(/^[\w.-]+\/[\w.-]+$/);
    }
  });
  it('every family has at least two models', () => {
    for (const f of FAMILIES) expect(MODELS.filter((m) => m.family === f).length).toBeGreaterThanOrEqual(2);
  });
  it('price overrides: valid numbers replace, junk keeps the catalog value', () => {
    const list = withPrices({ 'claude-opus-5-5': { in: '3', out: -1 }, nope: { in: 1 }, 'qwen-3': { in: 2 } });
    const m = list.find((x) => x.id === 'claude-opus-5-5');
    expect(m.price.in).toBe(3);
    expect(m.price.out).toBe(20);
    expect(list.find((x) => x.id === 'qwen-3').price).toBeNull();
    expect(withPrices(null).length).toBe(MODELS.length);
    expect(withPrices({ 'claude-opus-5-5': { in: '' } }).find((x) => x.id === 'claude-opus-5-5').price.in).toBe(4);
  });
  it('modelById of an unknown id is null', () => expect(modelById('x')).toBeNull());
});

describe('text estimates', () => {
  it('the Claude factor is the one measured on 15.11.2026 (13 samples, 1.36-1.51 over o200k, all together 1.44)', () => {
    expect(CLAUDE_PER_O200K).toBeGreaterThanOrEqual(1.4);
    expect(CLAUDE_PER_O200K).toBeLessThanOrEqual(1.48);
    expect(textTokensFromO200k('claude', 1000)).toBe(1440);
  });
  it('o200k is exact, Claude is the measured factor, old Claude below new', () => {
    expect(textTokensFromO200k('o200k', 1000)).toBe(1000);
    expect(textTokensFromO200k('claude', 1000)).toBe(Math.ceil(1000 * CLAUDE_PER_O200K));
    expect(textTokensFromO200k('claude-old', 1000)).toBeLessThan(textTokensFromO200k('claude', 1000));
    expect(textTokensFromO200k('gemini', 1000)).toBe(1000);
    expect(textTokensFromO200k('hf', 7)).toBe(7);
    expect(textTokensFromO200k('claude', 0)).toBe(0);
    expect(textTokensFromO200k('claude', -5)).toBe(0);
  });
  it('monotone in the o200k count for every kind', () => {
    fc.assert(fc.property(fc.constantFrom('o200k', 'claude', 'claude-old', 'gemini', 'hf'), fc.nat(1e6), fc.nat(1000), (k, n, d) => {
      expect(textTokensFromO200k(k, n + d)).toBeGreaterThanOrEqual(textTokensFromO200k(k, n));
    }), { seed: 1 });
  });
  it('rough count: empty is 0, appending text never lowers it, Cyrillic costs more than Latin', () => {
    expect(roughTokens('')).toBe(0);
    fc.assert(fc.property(fc.string(), fc.string(), (a, b) => {
      expect(roughTokens(a + b)).toBeGreaterThanOrEqual(roughTokens(a));
    }), { seed: 2 });
    expect(roughTokens('привет мир как дела')).toBeGreaterThan(roughTokens('hello world how are'));
    expect(roughTokens('漢字漢字')).toBe(4);
    expect(roughTokens('éééé')).toBe(2);
  });
  it('stats', () => {
    const s = textStats('Привет world\n\n12!');
    expect(s.words).toBe(3);
    expect(s.lines).toBe(3);
    expect(s.chars).toBe(17);
    expect(s.share.cyrillic + s.share.latin + s.share.other).toBeCloseTo(1);
    expect(textStats('').words).toBe(0);
    expect(textStats('').share.latin).toBe(0);
    expect(textStats(null).lines).toBe(0);
  });
  it('whitespace squeeze never adds characters, keeps indentation, is idempotent', () => {
    fc.assert(fc.property(fc.string(), (s) => {
      const q = squeezeWhitespace(s);
      expect(q.length).toBeLessThanOrEqual(s.length);
      expect(squeezeWhitespace(q)).toBe(q);
    }), { seed: 3 });
    expect(squeezeWhitespace('  a   b  \n\n\n\n    c')).toBe('  a b\n\n    c');
    expect(squeezeWhitespace(null)).toBe('');
  });
});

describe('counting inputs', () => {
  it('the total is the sum of the parts', () => {
    const items = [text('hello', 1000), { kind: 'image', w: 1920, h: 1080 }, { kind: 'pdf', pages: [{ w: 595, h: 842 }], text: 'x', o200k: 10 }];
    for (const m of MODELS) {
      const c = countForModel(m, items);
      expect(c.tokens).toBe(c.parts.text + c.parts.images + c.parts.pdf);
    }
  });
  it('adding an input never lowers any model total', () => {
    const item = fc.oneof(
      fc.record({ kind: fc.constant('text'), text: fc.string(), o200k: fc.nat(5000) }),
      fc.record({ kind: fc.constant('image'), w: fc.integer({ min: 1, max: 5000 }), h: fc.integer({ min: 1, max: 5000 }) }),
      fc.record({ kind: fc.constant('pdf'), text: fc.string(), o200k: fc.nat(3000), pages: fc.array(fc.record({ w: fc.integer({ min: 100, max: 1200 }), h: fc.integer({ min: 100, max: 1200 }) }), { maxLength: 4 }) }),
    );
    fc.assert(fc.property(fc.array(item, { maxLength: 5 }), item, (items, extra) => {
      for (const m of MODELS) expect(countForModel(m, [...items, extra]).tokens).toBeGreaterThanOrEqual(countForModel(m, items).tokens);
    }), { numRuns: 120, seed: 4 });
  });
  it('without o200k the count is rough; with it, GPT is exact and Claude has a spread', () => {
    expect(countForModel(astra, [text('hello world')]).rough).toBe(true);
    const g = countForModel(astra, [text('hello world', 2)]);
    expect(g.exact).toBe(true);
    expect(g.tokens).toBe(2);
    const c = countForModel(opus, [text('hello world', 2)]);
    expect(c.exact).toBe(false);
    expect(c.spread).toBeGreaterThan(0);
  });
  it('open models: the tokenizer count when downloaded, else o200k marked as missing', () => {
    const qwen = modelById('qwen-3');
    expect(countForModel(qwen, [text('abc', 5, { 'qwen-3': 3 })])).toMatchObject({ tokens: 3, exact: true, missingTokenizer: false });
    expect(countForModel(qwen, [text('abc', 5)])).toMatchObject({ tokens: 5, missingTokenizer: true, exact: false });
    expect(countForModel(qwen, [text('abc')]).missingTokenizer).toBe(true);
  });
  it('open models count images and PDF pages as not supported, PDF text still counts', () => {
    const qwen = modelById('qwen-3');
    const c = countForModel(qwen, [{ kind: 'image', w: 10, h: 10 }, { kind: 'pdf', pages: [{ w: 595, h: 842 }, { w: 595, h: 842 }], text: 'abc', o200k: 7, hf: { 'qwen-3': 6 } }]);
    expect(c.unsupported).toBe(3);
    expect(c.parts.pdf).toBe(6);
  });
  it('Gemini PDF: a fixed price per page, the text is free', () => {
    const c = countForModel(modelById('gemini-4-hydrogen'), [{ kind: 'pdf', pages: [{ w: 595, h: 842 }, { w: 595, h: 842 }], text: 'long text', o200k: 9999 }]);
    expect(c.parts.pdf).toBe(1120);
  });
  it('Claude PDF: text plus every page as a picture at 150 DPI', () => {
    const [w, h] = pageImageSize({ w: 595, h: 842 });
    expect([w, h]).toEqual([1240, 1754]);
    const c = countForModel(opus, [{ kind: 'pdf', pages: [{ w: 595, h: 842 }], text: 'x', o200k: 100 }]);
    expect(c.parts.pdf).toBe(Math.ceil(100 * CLAUDE_PER_O200K) + Math.ceil(1240 / 28) * Math.ceil(1754 / 28));
  });
  it('empty input, unknown kinds and a PDF without pages are 0', () => {
    for (const m of MODELS) {
      expect(countForModel(m, []).tokens).toBe(0);
      expect(countForModel(m, undefined).tokens).toBe(0);
      expect(countForModel(m, [{ kind: 'audio' }]).tokens).toBe(0);
    }
    expect(countForModel(opus, [{ kind: 'pdf', text: '', o200k: 0 }]).tokens).toBe(0);
  });
});

describe('cost and window', () => {
  it('cost is linear and non-negative; unknown price is null', () => {
    fc.assert(fc.property(fc.nat(90_000), fc.nat(50_000), (i, o) => {
      const c = requestCost(opus.price, i, o);
      expect(c.total).toBeCloseTo((i * 4 + o * 20) / 1e6, 10);
      expect(c.total).toBeGreaterThanOrEqual(0);
    }), { seed: 6 });
    expect(requestCost(null, 10, 10)).toBeNull();
    expect(requestCost(opus.price, -5, -5).total).toBe(0);
    expect(requestCost(opus.price, undefined).total).toBe(0);
  });
  it('the prompt cache reads input for the cache price', () => {
    expect(requestCost(opus.price, 1e6, 0, { cached: true }).input).toBeCloseTo(0.2);
    expect(requestCost(astra.price, 1e6, 0, { cached: true }).input).toBeCloseTo(2); // long: 1 * 20/10
    expect(requestCost({ in: 1, out: 1 }, 1e6, 0, { cached: true }).input).toBeCloseTo(1); // no cache price
  });
  it('long context: Haiku 5.5 over 100K and GPT over 272K pay the long rate for the whole request', () => {
    const h = modelById('claude-haiku-5-5');
    expect(requestCost(h.price, 100_000, 0).long).toBe(false);
    expect(requestCost(h.price, 100_001, 0).input).toBeCloseTo(100_001 * 0.5 / 1e6);
    expect(requestCost(h.price, 200_000, 1000).output).toBeCloseTo(1000 * 2.5 / 1e6);
    expect(requestCost(astra.price, 300_000, 0).input).toBeCloseTo(300_000 * 20 / 1e6);
  });
  it('window share', () => {
    expect(contextShare(1000, 500, 100)).toEqual({ percent: 60, fits: true, left: 400 });
    expect(contextShare(1000, 1500).fits).toBe(false);
    expect(contextShare(1000, 1500).left).toBe(0);
    expect(contextShare(0, 10)).toEqual({ percent: 0, fits: false, left: 0 });
    expect(contextShare(1000, -3, -3).percent).toBe(0);
  });
});

describe('the comparison table', () => {
  const items = [text('hello', 100)];
  it('one row per model; API totals replace the estimate and are exact', () => {
    const rows = compareModels(MODELS, items, { outputTokens: 500, exactTotals: { 'claude-opus-5-5': 151 } });
    expect(rows.length).toBe(MODELS.length);
    const o = rows.find((r) => r.id === 'claude-opus-5-5');
    expect(o).toMatchObject({ tokens: 151, exact: true, fromApi: true, spread: 0 });
    expect(o.context.percent).toBeCloseTo((651 / 1e6) * 100);
    expect(rows.find((r) => r.id === 'qwen-3').cost).toBeNull();
    expect(compareModels(MODELS, items).length).toBe(MODELS.length);
  });
  it('the general estimate is the median of three flagships', () => {
    const rows = compareModels(MODELS, items);
    const v = ['claude-opus-5-5', 'gpt-6-astra', 'gemini-4-hydrogen'].map((id) => rows.find((r) => r.id === id).tokens).sort((a, b) => a - b);
    expect(generalEstimate(rows)).toBe(v[1]);
    expect(generalEstimate([])).toBe(0);
  });
  it('sorting by every key is a permutation and ordered', () => {
    const rows = compareModels(MODELS, [text('x', 1000), { kind: 'image', w: 3000, h: 2000 }], { outputTokens: 100 });
    for (const key of ['tokens', 'cost', 'context', 'name', 'bogus']) {
      for (const dir of [1, -1]) {
        const s = sortRows(rows, key, dir);
        expect(s.map((r) => r.id).sort()).toEqual(rows.map((r) => r.id).sort());
      }
    }
    const byTok = sortRows(rows, 'tokens');
    for (let i = 1; i < byTok.length; i++) expect(byTok[i].tokens).toBeGreaterThanOrEqual(byTok[i - 1].tokens);
    const byCost = sortRows(rows, 'cost');
    expect(byCost[byCost.length - 1].cost).toBeNull(); // unknown prices last
    expect(sortRows(rows).length).toBe(rows.length);
  });
});
