// Totals for every model from a list of inputs, the price and the share of the context window.
//
// An input item is one of:
//   {kind:'text',  text, o200k, hf:{modelId:count}}            typed text, a code or text file, a .docx
//   {kind:'image', w, h}                                        a picture
//   {kind:'pdf',   pages:[{w,h}] (points), text, o200k, hf}     a PDF: its text and its pages
// o200k is the exact o200k_base count of the text (null until the tokenizer is loaded: then a rough
// count is used and the result is marked rough).

import { textTokensFromO200k, roughTokens, ESTIMATE_SPREAD } from './text.js';
import { imageTokens } from './images.js';
import { BATCH_FACTOR } from './models.js';

// PDF pages are rasterized by the provider; 150 DPI is taken for the estimate (a point is 1/72 inch).
export const PDF_DPI = 150;

export function pageImageSize(p) {
  return [Math.max(1, Math.round((p.w * PDF_DPI) / 72)), Math.max(1, Math.round((p.h * PDF_DPI) / 72))];
}

function textPart(model, item) {
  if (model.text === 'hf') {
    const n = item.hf && item.hf[model.id];
    if (Number.isFinite(n)) return { tokens: n, rough: false, missing: false };
    // not downloaded yet: o200k as a stand-in, marked
    const base = Number.isFinite(item.o200k) ? item.o200k : roughTokens(item.text);
    return { tokens: base, rough: true, missing: true };
  }
  if (Number.isFinite(item.o200k)) return { tokens: textTokensFromO200k(model.text, item.o200k), rough: false, missing: false };
  return { tokens: textTokensFromO200k(model.text, roughTokens(item.text)), rough: true, missing: false };
}

/** Tokens of all the inputs for one model, split by kind. */
export function countForModel(model, items) {
  const parts = { text: 0, images: 0, pdf: 0 };
  let rough = false;
  let missingTokenizer = false;
  let unsupported = 0; // images or PDF pages the model cannot take
  for (const it of items || []) {
    if (it.kind === 'text') {
      const t = textPart(model, it);
      parts.text += t.tokens;
      rough = rough || t.rough;
      missingTokenizer = missingTokenizer || t.missing;
    } else if (it.kind === 'image') {
      const r = imageTokens(model, it.w, it.h);
      if (r === null) unsupported++;
      else parts.images += r.tokens;
    } else if (it.kind === 'pdf') {
      const pages = it.pages || [];
      if (model.pdf && model.pdf.perPage) {
        // Gemini: a fixed count per page, the native text is not charged
        parts.pdf += pages.length * model.pdf.perPage;
      } else {
        const t = textPart(model, it);
        parts.pdf += t.tokens;
        rough = rough || t.rough;
        missingTokenizer = missingTokenizer || t.missing;
        for (const p of pages) {
          const [w, h] = pageImageSize(p);
          const r = imageTokens(model, w, h);
          if (r === null) unsupported++;
          else parts.pdf += r.tokens;
        }
      }
    }
  }
  const tokens = parts.text + parts.images + parts.pdf;
  const spread = ESTIMATE_SPREAD[model.text] ?? 0;
  return { tokens, parts, rough, missingTokenizer, unsupported, spread, exact: !rough && spread === 0 && !missingTokenizer };
}

/** Price of a request in USD: input tokens (optionally read from the prompt cache) plus output tokens.
 *  Long-context rates apply to the whole request once the input passes longFrom; the Batch API halves
 *  both sides (on top of the cache and long-context rates). null when unknown. */
export function requestCost(price, inputTokens, outputTokens = 0, { cached = false, batch = false } = {}) {
  if (!price) return null;
  const inT = Math.max(0, inputTokens || 0);
  const outT = Math.max(0, outputTokens || 0);
  const long = price.longFrom && inT > price.longFrom;
  let inRate = long && price.longIn !== undefined ? price.longIn : price.in;
  const outRate = long && price.longOut !== undefined ? price.longOut : price.out;
  if (cached && price.cacheRead !== undefined) inRate = long ? price.cacheRead * (inRate / price.in) : price.cacheRead;
  const k = batch ? BATCH_FACTOR : 1;
  const input = (inT / 1e6) * inRate * k;
  const output = (outT / 1e6) * outRate * k;
  return { input, output, total: input + output, long: !!long, batch: !!batch };
}

export const DAYS_IN_MONTH = 30;

/** What a stream of equal requests costs: perDay requests a day, a day and a 30-day month.
 *  perDay is rounded down and clamped to 0..10 000 000; null when the request has no price. */
export function volumeCost(cost, perDay) {
  if (!cost) return null;
  const n = clampPerDay(perDay);
  const day = cost.total * n;
  return { perDay: n, day, month: day * DAYS_IN_MONTH };
}

export const MAX_PER_DAY = 10_000_000;

export function clampPerDay(v) {
  // only a number or a string: a broken saved state (an object, null) must not throw
  if (typeof v !== 'number' && typeof v !== 'string') return 0;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(MAX_PER_DAY, n);
}

/** Share of the context window, in percent; fits=false when input+output do not fit. */
export function contextShare(ctx, inputTokens, outputTokens = 0) {
  const used = Math.max(0, inputTokens || 0) + Math.max(0, outputTokens || 0);
  if (!(ctx > 0)) return { percent: 0, fits: false, left: 0 };
  return { percent: (used / ctx) * 100, fits: used <= ctx, left: Math.max(0, ctx - used) };
}

/** One row per model: tokens, cost, share of the window. */
export function compareModels(models, items, { outputTokens = 0, cached = false, batch = false, perDay = 1, exactTotals = {} } = {}) {
  return models.map((m) => {
    const c = countForModel(m, items);
    const exact = Number.isFinite(exactTotals[m.id]) ? exactTotals[m.id] : null;
    const tokens = exact ?? c.tokens;
    return {
      id: m.id,
      name: m.name,
      family: m.family,
      tokens,
      parts: c.parts,
      exact: exact !== null || c.exact,
      fromApi: exact !== null,
      rough: exact === null && c.rough,
      spread: exact !== null ? 0 : c.spread,
      missingTokenizer: exact === null && c.missingTokenizer,
      unsupported: c.unsupported,
      cost: requestCost(m.price, tokens, outputTokens, { cached, batch }),
      context: contextShare(m.ctx, tokens, outputTokens),
      ctx: m.ctx,
    };
  }).map((r) => ({ ...r, volume: volumeCost(r.cost, perDay) }));
}

/** "About this many tokens in any popular model": the median of the Claude, OpenAI and Gemini
 *  rows (one flagship of each), so a single odd tokenizer does not pull it. */
export function generalEstimate(rows) {
  const pick = ['claude-opus-5-5', 'gpt-6-astra', 'gemini-4-hydrogen'];
  const v = rows.filter((r) => pick.includes(r.id)).map((r) => r.tokens).sort((a, b) => a - b);
  if (!v.length) return 0;
  return v[Math.floor(v.length / 2)];
}

export const SORTS = {
  tokens: (a, b) => a.tokens - b.tokens,
  cost: (a, b) => (a.cost ? a.cost.total : Infinity) - (b.cost ? b.cost.total : Infinity),
  // a month of the same requests: the order of the request cost (one perDay for every row)
  month: (a, b) => (a.volume ? a.volume.month : Infinity) - (b.volume ? b.volume.month : Infinity),
  context: (a, b) => a.context.percent - b.context.percent,
  name: (a, b) => a.name.localeCompare(b.name),
};

export function sortRows(rows, key = 'tokens', dir = 1) {
  const f = SORTS[key] || SORTS.tokens;
  return [...rows].sort((a, b) => dir * f(a, b) || a.name.localeCompare(b.name));
}
