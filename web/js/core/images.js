// How many tokens one image takes, by the rules the providers publish.
// Claude:  platform.claude.com/docs/en/build-with-claude/vision (+ vision-coordinates, reference resize)
// OpenAI:  developers.openai.com/api/docs/guides/images-vision (patches and tiles)
// Gemini:  ai.google.dev/gemini-api/docs/media-resolution and /tokens

export const CLAUDE_TIERS = {
  high: { maxEdge: 2576, maxTokens: 4784 }, // Claude 4.7 and later
  standard: { maxEdge: 1568, maxTokens: 1568 }, // older models
};

/** Visual tokens of an image on Claude: one per 28x28 patch. */
export function claudePatches(w, h) {
  return Math.ceil(w / 28) * Math.ceil(h / 28);
}

/** Round half to even, as the API does (Python round). */
export function roundHalfEven(v) {
  const f = Math.floor(v);
  if (v - f !== 0.5) return Math.round(v);
  return f % 2 === 0 ? f : f + 1;
}

/** The size Claude resizes an image to (before padding): the largest aspect-preserving size within
 *  the tier's long-edge and token limits. Images that fit are returned unchanged. */
export function claudeResize(w, h, tier = 'high') {
  const { maxEdge, maxTokens } = CLAUDE_TIERS[tier] || CLAUDE_TIERS.high;
  const fits = (a, b) => Math.ceil(a / 28) * 28 <= maxEdge && Math.ceil(b / 28) * 28 <= maxEdge && claudePatches(a, b) <= maxTokens;
  if (fits(w, h)) return [w, h];
  if (h > w) {
    const [rh, rw] = claudeResize(h, w, tier);
    return [rw, rh];
  }
  const ratio = w / h;
  let lo = 1;
  let hi = w;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid, Math.max(roundHalfEven(mid / ratio), 1))) lo = mid;
    else hi = mid;
  }
  return [lo, Math.max(roundHalfEven(lo / ratio), 1)];
}

export function claudeImage(w, h, tier = 'high') {
  const [rw, rh] = claudeResize(w, h, tier);
  return { tokens: claudePatches(rw, rh), size: [rw, rh], resized: rw !== w || rh !== h };
}

/** Fit inside maxDim x maxDim keeping the aspect, never enlarging; integer pixels (floor). */
function fitDim(w, h, maxDim) {
  if (!maxDim || (w <= maxDim && h <= maxDim)) return [w, h];
  const s = maxDim / Math.max(w, h);
  return [Math.max(1, Math.floor(w * s)), Math.max(1, Math.floor(h * s))];
}

const patches32 = (w, h) => Math.ceil(w / 32) * Math.ceil(h / 32);

/** OpenAI patch-based models: 32px patches, a pixel limit, an optional patch budget, a multiplier.
 *  Returns tooMany when more than 30,000 patches remain (the API rejects such an image). */
export function openaiPatchImage(w, h, { maxDim = 2048, budget = 2500, mult = 1.2 } = {}) {
  let [rw, rh] = fitDim(w, h, maxDim);
  if (budget > 0 && patches32(rw, rh) > budget) {
    // the published rule: shrink to the budget, then snap so that whole patches cover the image
    const shrink = Math.sqrt((32 * 32 * budget) / (rw * rh));
    const pw = (rw * shrink) / 32;
    const ph = (rh * shrink) / 32;
    const adj = shrink * Math.min(Math.floor(pw) / pw, Math.floor(ph) / ph);
    rw = Math.max(1, Math.floor(rw * adj));
    rh = Math.max(1, Math.floor(rh * adj));
  }
  const p = patches32(rw, rh);
  return { tokens: Math.ceil(p * mult), size: [rw, rh], resized: rw !== w || rh !== h, patches: p, tooMany: p > 30_000 };
}

/** OpenAI tile-based models (gpt-4o, gpt-5.1): fit 2048, shortest side to 768, 512px tiles + base. */
export function openaiTileImage(w, h, { base = 85, tile = 170 } = {}) {
  let [rw, rh] = fitDim(w, h, 2048);
  const short = Math.min(rw, rh);
  if (short > 768) {
    const s = 768 / short;
    if (rw <= rh) {
      rh = Math.floor(rh * s);
      rw = 768;
    } else {
      rw = Math.floor(rw * s);
      rh = 768;
    }
  }
  const tiles = Math.ceil(rw / 512) * Math.ceil(rh / 512);
  return { tokens: base + tiles * tile, size: [rw, rh], resized: rw !== w || rh !== h, tiles };
}

/** Gemini 2.x: <= 384 px on both sides = 258, else 768px tiles of 258 each. */
export function geminiTileImage(w, h) {
  if (w <= 384 && h <= 384) return { tokens: 258, size: [w, h], resized: false, tiles: 1 };
  const tiles = Math.ceil(w / 768) * Math.ceil(h / 768);
  return { tokens: tiles * 258, size: [w, h], resized: false, tiles };
}

/** Tokens of one w x h image for a catalog model; null when the model takes no images. */
export function imageTokens(model, w, h) {
  if (!(w > 0 && h > 0)) return { tokens: 0, size: [0, 0], resized: false };
  const r = model.image || { rule: 'none' };
  switch (r.rule) {
    case 'claude':
      return claudeImage(w, h, r.tier);
    case 'patch':
      return openaiPatchImage(w, h, r);
    case 'tile':
      return openaiTileImage(w, h, r);
    case 'gemini3':
      return { tokens: r.perImage, size: [w, h], resized: false };
    case 'gemini-tiles':
      return geminiTileImage(w, h);
    default:
      return null;
  }
}
