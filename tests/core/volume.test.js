// Законы 0.2.0: Batch API, поток запросов (в день / в месяц), выгрузка таблицы (CSV/TSV), номера токенов,
// свежесть цен. Образцы - калькуляторы цен LLM (запросов в день, скидка Batch) и tiktokenizer (номера токенов).
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { encode, decode } from '../../web/vendor/o200k.js';
import { requestCost, volumeCost, clampPerDay, compareModels, sortRows, MAX_PER_DAY, DAYS_IN_MONTH } from '../../web/js/core/calc.js';
import { MODELS, BATCH_FACTOR, PRICES_DATE } from '../../web/js/core/models.js';
import { tableCells, toCsv, toTsv, parseCsv } from '../../web/js/core/export.js';
import { tokenPieces } from '../../web/js/core/pieces.js';
import { fmtUsd } from '../../web/js/i18n.js';

const priced = MODELS.filter((m) => m.price);
const near = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b));
const SEED = { seed: 20261213, numRuns: 400 };

describe('Batch API', () => {
  it('ровно половина цены за вход и ответ - при кэше, длинном контексте и любых числах', () => {
    fc.assert(fc.property(fc.constantFrom(...priced), fc.nat(2_000_000), fc.nat(200_000), fc.boolean(), (m, inT, outT, cached) => {
      const full = requestCost(m.price, inT, outT, { cached });
      const half = requestCost(m.price, inT, outT, { cached, batch: true });
      expect(near(half.input, full.input * BATCH_FACTOR)).toBe(true);
      expect(near(half.output, full.output * BATCH_FACTOR)).toBe(true);
      expect(near(half.total, full.total * BATCH_FACTOR)).toBe(true);
      expect(half.long).toBe(full.long);
      expect(half.batch).toBe(true);
      expect(full.batch).toBe(false);
    }), SEED);
    expect(BATCH_FACTOR).toBe(0.5);
  });
  it('compareModels передаёт batch в цену каждой строки', () => {
    const items = [{ kind: 'text', text: 'hello world', o200k: 2 }];
    const a = compareModels(MODELS, items, { outputTokens: 500 });
    const b = compareModels(MODELS, items, { outputTokens: 500, batch: true });
    for (let i = 0; i < a.length; i++) {
      if (!a[i].cost) expect(b[i].cost).toBe(null);
      else expect(near(b[i].cost.total, a[i].cost.total / 2)).toBe(true);
    }
  });
});

describe('поток запросов', () => {
  it('в день = цена запроса x запросов, в месяц = 30 дней', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.nat(MAX_PER_DAY), (total, n) => {
      const v = volumeCost({ total }, n);
      expect(v.perDay).toBe(n);
      expect(near(v.day, total * n)).toBe(true);
      expect(near(v.month, total * n * DAYS_IN_MONTH)).toBe(true);
    }), SEED);
    expect(DAYS_IN_MONTH).toBe(30);
    expect(volumeCost(null, 5)).toBe(null);
    // ноль запросов (пустое поле, мусор в сохранении) - ноль в день, а не цена одного запроса
    for (const zero of [0, '', 'abc', -5, null]) {
      const v = volumeCost({ total: 0.25 }, zero);
      expect(v.perDay).toBe(0);
      expect(v.day).toBe(0);
      expect(v.month).toBe(0);
    }
  });
  it('число запросов: целое, 0..10 000 000, мусор - 0', () => {
    fc.assert(fc.property(fc.anything(), (x) => {
      const n = clampPerDay(x);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(MAX_PER_DAY);
    }), SEED);
    expect(clampPerDay('2500')).toBe(2500);
    expect(clampPerDay(7.9)).toBe(7);
    expect(clampPerDay(-3)).toBe(0);
    expect(clampPerDay('')).toBe(0);
    expect(clampPerDay('abc')).toBe(0);
    expect(clampPerDay(1e12)).toBe(MAX_PER_DAY);
    expect(clampPerDay(Infinity)).toBe(0);
  });
  it('больше запросов - не дешевле (монотонно)', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 50, noNaN: true }), fc.nat(1_000_000), fc.nat(1_000_000), (total, a, b) => {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      expect(volumeCost({ total }, lo).month).toBeLessThanOrEqual(volumeCost({ total }, hi).month);
    }), SEED);
  });
  it('строки сравнения несут поток, сортировка «в месяц» = сортировке по цене запроса', () => {
    fc.assert(fc.property(fc.nat(50_000), fc.integer({ min: 1, max: 100_000 }), fc.boolean(), (o, perDay, batch) => {
      const items = [{ kind: 'text', text: 'x'.repeat(o % 300), o200k: o }];
      const rows = compareModels(MODELS, items, { outputTokens: 1000, perDay, batch });
      for (const r of rows) {
        if (!r.cost) expect(r.volume).toBe(null);
        else {
          expect(r.volume.perDay).toBe(perDay);
          expect(near(r.volume.month, r.cost.total * perDay * 30)).toBe(true);
        }
      }
      const byCost = sortRows(rows, 'cost').map((r) => r.id);
      const byMonth = sortRows(rows, 'month').map((r) => r.id);
      expect(byMonth).toEqual(byCost);
    }), { ...SEED, numRuns: 150 });
  });
});

// fc.string по умолчанию - только печатный ASCII: переводов строк и табов в нём нет, и законы CSV/TSV
// их не видели (мутанты csv-newline и tsv-tabs выживали). Символы-разделители подмешаны явно.
const CHAR = fc.oneof(
  { weight: 3, arbitrary: fc.string({ minLength: 1, maxLength: 1 }) },
  { weight: 2, arbitrary: fc.constantFrom(',', '"', ';', ' ', '\t', '\n', '\r\n', 'й', 'Ж') },
);
const NAME = fc.string({ unit: CHAR, maxLength: 24 }).map((s) => s.replace(/\r(?!\n)/g, ' '));
const ROW = fc.record({
  name: NAME,
  family: fc.constantFrom('claude', 'openai', 'gemini', 'open'),
  tokens: fc.nat(5_000_000),
  fromApi: fc.boolean(),
  missingTokenizer: fc.boolean(),
  rough: fc.boolean(),
  exact: fc.boolean(),
  spread: fc.constantFrom(0, 0.06, 0.15),
  cost: fc.option(fc.record({ total: fc.double({ min: 0, max: 10, noNaN: true }) }), { nil: null }),
  percent: fc.double({ min: 0, max: 400, noNaN: true }),
  perDay: fc.integer({ min: 1, max: 100_000 }),
}).map((r) => ({
  ...r,
  context: { percent: r.percent, fits: r.percent <= 100 },
  volume: volumeCost(r.cost, r.perDay),
}));

describe('выгрузка таблицы', () => {
  it('CSV читается обратно ровно в те же ячейки (запятые, кавычки, переводы строк в имени)', () => {
    fc.assert(fc.property(fc.array(ROW, { maxLength: 8 }), fc.constantFrom('ru', 'en'), (rows, lang) => {
      const csv = toCsv(rows, lang);
      expect(csv.endsWith('\r\n')).toBe(true);
      expect(parseCsv(csv)).toEqual(tableCells(rows, lang));
    }), SEED);
    // генератор действительно даёт разделители (иначе закон проверяет пустоту)
    const names = fc.sample(NAME, { seed: SEED.seed, numRuns: 400 }).join('');
    for (const ch of [',', '"', '\t', '\n']) expect(names.includes(ch), JSON.stringify(ch)).toBe(true);
  });
  it('числа - с точкой, без разделителей тысяч; деньги - 6 знаков и равны цене', () => {
    fc.assert(fc.property(fc.array(ROW, { minLength: 1, maxLength: 6 }), (rows) => {
      const cells = tableCells(rows, 'ru');
      expect(cells.length).toBe(rows.length + 1);
      rows.forEach((r, i) => {
        const c = cells[i + 1];
        expect(c).toHaveLength(9);
        expect(c[2]).toMatch(/^\d+$/);
        expect(Number(c[2])).toBe(Math.round(r.tokens));
        if (r.cost) {
          expect(c[4]).toMatch(/^\d+\.\d{6}$/);
          expect(Math.abs(Number(c[4]) - r.cost.total)).toBeLessThanOrEqual(5e-7);
          expect(Math.abs(Number(c[6]) - r.volume.month)).toBeLessThanOrEqual(5e-7 + r.volume.month * 1e-12);
        } else expect(c[4] + c[5] + c[6]).toBe('');
        expect(c[7]).toMatch(/^\d+\.\d{2}$/);
        expect(c[8]).toBe(r.context.fits ? 'да' : 'нет');
      });
    }), SEED);
  });
  it('точность в CSV - та же, что на значке строки', () => {
    const base = { name: 'm', family: 'claude', tokens: 1, cost: null, volume: null, context: { percent: 1, fits: true }, spread: 0.06 };
    const acc = (o, lang = 'ru') => tableCells([{ ...base, ...o }], lang)[1][3];
    expect(acc({ fromApi: true, missingTokenizer: true })).toBe('по API');
    expect(acc({ missingTokenizer: true, rough: true })).toBe('нужен счётчик');
    expect(acc({ rough: true, exact: true })).toBe('грубо');
    expect(acc({ exact: true })).toBe('точно');
    expect(acc({})).toBe('оценка ±6%');
    expect(acc({ spread: 0 })).toBe('оценка');
    expect(acc({ exact: true }, 'en')).toBe('exact');
    expect(tableCells([], 'de')[0][0]).toBe('Model');
  });
  it('TSV для буфера: столько же строк и колонок, внутри ячеек нет табов и переводов строк', () => {
    fc.assert(fc.property(fc.array(ROW, { maxLength: 8 }), (rows) => {
      const lines = toTsv(rows, 'en').split('\n');
      expect(lines.length).toBe(rows.length + 1);
      for (const l of lines) expect(l.split('\t')).toHaveLength(9);
    }), SEED);
  });
});

describe('номера токенов', () => {
  it('у каждого кусочка свои номера; вместе - все номера по порядку; номера дают тот же кусочек', () => {
    fc.assert(fc.property(fc.string({ unit: 'grapheme', maxLength: 60 }), (s) => {
      const all = encode(s, { disallowedSpecial: new Set() });
      const { pieces, ids, more } = tokenPieces(all, decode, 10_000);
      expect(more).toBe(0);
      expect(ids).toHaveLength(pieces.length);
      expect(ids.flat()).toEqual(all);
      ids.forEach((g, i) => {
        expect(g.length).toBeGreaterThan(0);
        expect(decode(g)).toBe(pieces[i]);
      });
    }), { ...SEED, numRuns: 300 });
  });
  it('при обрезке номера есть только у показанных кусочков', () => {
    const all = encode('word '.repeat(50), { disallowedSpecial: new Set() });
    const r = tokenPieces(all, decode, 7);
    expect(r.ids).toHaveLength(7);
    expect(r.ids.flat().length + r.more).toBe(all.length);
  });
});

describe('деньги крупно и свежесть цен', () => {
  it('суммы в тысячи - с разделителем, и читаются обратно', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1e9, noNaN: true }), fc.constantFrom('ru', 'en'), (v, lang) => {
      const s = fmtUsd(lang, v);
      const back = Number(s.slice(1).replace(lang === 'ru' ? / /g : /,/g, '').replace(',', '.'));
      expect(Math.abs(back - v)).toBeLessThanOrEqual(Math.max(0.005, v * 1e-9));
      const whole = s.slice(1).split(lang === 'ru' ? ',' : '.')[0];
      for (const grp of whole.split(lang === 'ru' ? ' ' : ',').slice(1)) expect(grp).toMatch(/^\d{3}$/);
    }), SEED);
    expect(fmtUsd('ru', 2728.95)).toBe('$2 728,95');
    expect(fmtUsd('en', 1234567.891)).toBe('$1,234,567.89');
    expect(fmtUsd('en', 0.0364)).toBe('$0.0364');
  });
  it('цены сверены 13.12.2026; снятых моделей нет; у каждой цены есть вход, ответ и чтение кэша', () => {
    expect(PRICES_DATE).toBe('2026-12-13');
    expect(MODELS.some((m) => m.id === 'gemini-4-argon')).toBe(false);
    expect(new Set(MODELS.map((m) => m.id)).size).toBe(MODELS.length);
    for (const m of priced) {
      for (const k of ['in', 'out', 'cacheRead']) expect(m.price[k]).toBeGreaterThan(0);
      expect(m.price.cacheRead).toBeLessThan(m.price.in);
      expect(m.price.out).toBeGreaterThan(m.price.in);
      if (m.price.longFrom) expect(m.price.longIn).toBeGreaterThan(m.price.in);
    }
    // официальные страницы 13.12: Gemini 4 Carbon подорожал вдвое после вводной цены, у 3.8 Flash вводная до 31.12
    const p = (id) => MODELS.find((m) => m.id === id);
    expect(p('gemini-4-carbon').price).toMatchObject({ in: 4, out: 20, cacheRead: 0.2 });
    expect(p('gemini-3.8-flash').note).toBe('price-jan');
    expect(p('gpt-6.3-astra').price).toMatchObject({ in: 8, out: 40, cacheRead: 0.4, longFrom: 272_000 });
  });
});

describe('README', () => {
  // 13.12: в обоих README стоял кадр docs/screens/light.png, которого нет - на GitHub вместо картинки была пустая рамка
  it('каждая картинка из README есть в репозитории', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const root = path.resolve(import.meta.dirname, '..', '..');
    for (const f of ['README.md', 'README.ru.md']) {
      const text = fs.readFileSync(path.join(root, f), 'utf8');
      const pics = [...text.matchAll(/\]\(((?:docs|assets)\/[^)\s]+\.(?:png|svg|jpg|gif))\)/g)].map((m) => m[1]);
      expect(pics.length, f).toBeGreaterThan(3);
      for (const p of pics) expect(fs.existsSync(path.join(root, p)), `${f}: ${p}`).toBe(true);
    }
  });
});
