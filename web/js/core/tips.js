// Advice on how to spend fewer tokens, with the saving in tokens for one reference model.
// Each tip is {code, save, ...numbers}; the page turns the code into words in its language.

import { claudeImage } from './images.js';
import { squeezeWhitespace, textStats, CLAUDE_PER_O200K } from './text.js';
import { pageImageSize } from './calc.js';

export const SMALL_IMAGE_EDGE = 1000;

/**
 * @param items  inputs (see calc.js)
 * @param count  (text) => o200k tokens, or null when the tokenizer is not loaded
 * @param ref    the reference model for the numbers (a Claude 4.7+ model)
 */
export function tips(items, count, ref) {
  const out = [];
  const tier = (ref && ref.image && ref.image.tier) || 'high';
  const list = items || [];

  // 1. big pictures: a 1000 px long edge is enough for most questions about a photo
  for (const it of list) {
    if (it.kind !== 'image') continue;
    const now = claudeImage(it.w, it.h, tier).tokens;
    const s = SMALL_IMAGE_EDGE / Math.max(it.w, it.h);
    if (s >= 1) continue;
    const w = Math.max(1, Math.round(it.w * s));
    const h = Math.max(1, Math.round(it.h * s));
    const small = claudeImage(w, h, tier).tokens;
    if (now - small >= 200) out.push({ code: 'image-smaller', name: it.name || '', w, h, save: now - small });
  }

  // 2. PDF pages are also sent as pictures: the text alone is much cheaper when the layout does not matter
  for (const it of list) {
    if (it.kind !== 'pdf' || !(it.pages && it.pages.length)) continue;
    let pagesCost = 0;
    for (const p of it.pages) {
      const [w, h] = pageImageSize(p);
      pagesCost += claudeImage(w, h, tier).tokens;
    }
    if (it.text && it.text.trim().length > 50) out.push({ code: 'pdf-as-text', name: it.name || '', pages: it.pages.length, save: pagesCost });
  }

  if (count) {
    const texts = list.filter((i) => i.kind === 'text' && i.text);
    // 3. extra whitespace
    let wsSave = 0;
    for (const it of texts) {
      const a = count(it.text);
      const b = count(squeezeWhitespace(it.text));
      wsSave += Math.max(0, a - b);
    }
    if (wsSave >= 20) out.push({ code: 'whitespace', save: Math.ceil(wsSave * CLAUDE_PER_O200K) });

    // 4. Russian costs more tokens than English for the same meaning
    const all = texts.map((t) => t.text).join('\n');
    const st = textStats(all);
    if (st.share.cyrillic > 0.5 && st.chars > 400) {
      const tok = count(all);
      out.push({ code: 'english', save: Math.round(tok * CLAUDE_PER_O200K * 0.3) });
    }
  }

  // 5. the same big context again and again: prompt caching reads it for a tenth of the price
  const totalChars = list.reduce((s, i) => s + (i.text ? i.text.length : 0), 0);
  if (totalChars > 8000) out.push({ code: 'cache', save: 0 });

  return out.sort((a, b) => b.save - a.save);
}
