import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  claudeResize, claudeImage, claudePatches, roundHalfEven, openaiPatchImage, openaiTileImage, geminiTileImage,
  imageTokens, CLAUDE_TIERS,
} from '../../web/js/core/images.js';
import { MODELS, modelById } from '../../web/js/core/models.js';

const dim = fc.integer({ min: 1, max: 9000 });

describe('Claude images: the published table', () => {
  // platform.claude.com/docs/en/build-with-claude/vision, "Resolution and token cost"
  const table = [
    [200, 200, 'standard', [200, 200], 64],
    [1000, 1000, 'standard', [1000, 1000], 1296],
    [1092, 1092, 'standard', [1092, 1092], 1521],
    [1920, 1080, 'standard', [1456, 819], 1560],
    // the docs table says 1269x952 here, its own reference code gives 1270x952; the tokens agree
    [2000, 1500, 'standard', null, 1564],
    [3840, 2160, 'standard', [1456, 819], 1560],
    [1920, 1080, 'high', [1920, 1080], 2691],
    [2000, 1500, 'high', [2000, 1500], 3888],
    [3840, 2160, 'high', [2576, 1449], 4784],
  ];
  for (const [w, h, tier, size, tokens] of table) {
    it(`${w}x${h} on ${tier} -> ${size ? size.join("x") : "?"}, ${tokens}`, () => {
      const r = claudeImage(w, h, tier);
      if (size) expect(r.size).toEqual(size);
      expect(r.tokens).toBe(tokens);
    });
  }
  it('the A4 scan of vision-coordinates: 1075x1520 -> 924x1307 on the standard tier, unchanged on high', () => {
    expect(claudeResize(1075, 1520, 'standard')).toEqual([924, 1307]);
    expect(claudeResize(1075, 1520, 'high')).toEqual([1075, 1520]);
  });
  it('squares hit the token budget, not the edge: 3000x3000 -> 1092x1092 (standard), 4000x4000 -> 1932x1932, 4761 (high)', () => {
    expect(claudeImage(3000, 3000, 'standard')).toMatchObject({ size: [1092, 1092], tokens: 1521 });
    expect(claudeImage(4000, 4000, 'high')).toMatchObject({ size: [1932, 1932], tokens: 4761 });
    expect(claudeImage(5000, 2000, 'high')).toMatchObject({ size: [2576, 1030], tokens: 3404 });
    // 2074x1773 needs 75*64 = 4800 patches: just over the 4784 budget, so it shrinks by 2 px
    expect(claudeImage(2074, 1773, 'high')).toMatchObject({ size: [2072, 1771], tokens: 4736 });
  });
  it('round half to even like the API', () => {
    expect(roundHalfEven(2.5)).toBe(2);
    expect(roundHalfEven(3.5)).toBe(4);
    expect(roundHalfEven(2.4)).toBe(2);
    expect(roundHalfEven(2.6)).toBe(3);
  });
});

describe('Claude images: laws', () => {
  it('never more than the tier allows, never larger than the original, aspect kept', () => {
    fc.assert(fc.property(dim, dim, fc.constantFrom('high', 'standard'), (w, h, tier) => {
      const { maxEdge, maxTokens } = CLAUDE_TIERS[tier];
      const [rw, rh] = claudeResize(w, h, tier);
      expect(rw).toBeLessThanOrEqual(w);
      expect(rh).toBeLessThanOrEqual(h);
      expect(claudePatches(rw, rh)).toBeLessThanOrEqual(maxTokens);
      expect(Math.ceil(Math.max(rw, rh) / 28) * 28).toBeLessThanOrEqual(maxEdge);
      // the short side is the long side divided by the aspect, rounded: off by at most half a pixel
      if (rw !== w || rh !== h) {
        if (w >= h && rh > 1) expect(Math.abs(rh * w - rw * h)).toBeLessThanOrEqual(0.5 * w + 1e-9);
        if (h > w && rw > 1) expect(Math.abs(rw * h - rh * w)).toBeLessThanOrEqual(0.5 * h + 1e-9);
      }
    }), { numRuns: 400, seed: 7 });
  });
  it('a picture that fits is not touched; a resized one uses most of the budget (aspect up to 4:1)', () => {
    fc.assert(fc.property(dim, dim, fc.constantFrom('high', 'standard'), (w, h, tier) => {
      fc.pre(Math.max(w, h) / Math.min(w, h) <= 4);
      const r = claudeImage(w, h, tier);
      if (!r.resized) expect(r.tokens).toBe(claudePatches(w, h));
      else {
        // the limit is the token budget or, for long pictures, the long edge
        const { maxEdge, maxTokens } = CLAUDE_TIERS[tier];
        const k = Math.min(1, maxEdge / Math.max(w, h));
        const edgeLimited = claudePatches(Math.floor(w * k), Math.floor(h * k));
        expect(r.tokens).toBeGreaterThanOrEqual(0.8 * Math.min(claudePatches(w, h), maxTokens, edgeLimited));
      }
    }), { numRuns: 500, seed: 11 });
  });
  it('the high tier never costs less than the standard tier', () => {
    fc.assert(fc.property(dim, dim, (w, h) => {
      expect(claudeImage(w, h, 'high').tokens).toBeGreaterThanOrEqual(claudeImage(w, h, 'standard').tokens);
    }), { numRuns: 300, seed: 3 });
  });
});

describe('OpenAI images', () => {
  // developers.openai.com/api/docs/guides/images-vision, the gpt-6-astra examples (2500-patch budget)
  const budget = { maxDim: 65535, budget: 2500, mult: 1.2 };
  it('1024x1024 -> 1024 patches, 1229 tokens', () => {
    const r = openaiPatchImage(1024, 1024, budget);
    expect(r.patches).toBe(1024);
    expect(r.tokens).toBe(1229);
  });
  it('2048x2048 -> 1600x1600, 2500 patches, 3000 tokens', () => {
    const r = openaiPatchImage(2048, 2048, budget);
    expect(r.size).toEqual([1600, 1600]);
    expect(r.tokens).toBe(3000);
  });
  it('4096x512 stays: 2048 patches, 2458 tokens', () => {
    const r = openaiPatchImage(4096, 512, budget);
    expect(r.size).toEqual([4096, 512]);
    expect(r.tokens).toBe(2458);
  });
  it('the patch budget is never exceeded', () => {
    fc.assert(fc.property(dim, dim, fc.constantFrom(2500, 6144, 10000), (w, h, b) => {
      expect(openaiPatchImage(w, h, { maxDim: 6000, budget: b, mult: 1.2 }).patches).toBeLessThanOrEqual(b);
    }), { numRuns: 400, seed: 5 });
  });
  it('more than 30,000 patches with no budget is marked as rejected', () => {
    expect(openaiPatchImage(8000, 8000, { maxDim: 65535, budget: 0, mult: 1.2 }).tooMany).toBe(true);
    expect(openaiPatchImage(1000, 1000, { maxDim: 65535, budget: 0, mult: 1.2 }).tooMany).toBe(false);
  });
  it('tiles: 1024x1024 on gpt-4o -> 768x768, 4 tiles, 765 tokens', () => {
    const r = openaiTileImage(1024, 1024, { base: 85, tile: 170 });
    expect(r.size).toEqual([768, 768]);
    expect(r.tokens).toBe(765);
  });
  it('tiles: 2048x4096 -> 768x1536, 6 tiles, 1105', () => {
    const r = openaiTileImage(2048, 4096, { base: 85, tile: 170 });
    expect(r.size).toEqual([768, 1536]);
    expect(r.tokens).toBe(85 + 6 * 170);
  });
  it('tiles: a small picture is one tile', () => {
    expect(openaiTileImage(300, 200, { base: 70, tile: 140 }).tokens).toBe(210);
  });
});

describe('Gemini images', () => {
  it('<= 384 on both sides is 258', () => expect(geminiTileImage(384, 384).tokens).toBe(258));
  it('bigger pictures: 768px tiles of 258', () => expect(geminiTileImage(1000, 800).tokens).toBe(4 * 258));
  it('one small side is not enough for the flat 258: 300x1000 is two tiles', () => expect(geminiTileImage(300, 1000).tokens).toBe(2 * 258));
  it('Gemini 4/3: a fixed 1120 by default', () => expect(imageTokens(modelById('gemini-4-hydrogen'), 4000, 3000).tokens).toBe(1120));
});

describe('every catalog model', () => {
  it('gives a non-negative count or null (no images) and 0 for an empty picture', () => {
    for (const m of MODELS) {
      const r = imageTokens(m, 1280, 720);
      if (r !== null) expect(r.tokens).toBeGreaterThan(0);
      expect(imageTokens(m, 0, 10).tokens).toBe(0);
    }
  });
  it('open models take no images', () => expect(imageTokens(modelById('qwen-3'), 100, 100)).toBeNull());
});
