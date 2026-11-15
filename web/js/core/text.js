// Text: estimates for models whose tokenizer is not public, and plain statistics.

// Claude 4.7+ tokens per o200k token, measured 15.11.2026 on Claude Opus 5.5 (usage deltas of real
// requests, 13 samples: prose, markdown, code, JSON, CSV, YAML, HTML; 1.36-1.51, all together 1.44).
// See docs/calibration.md.
export const CLAUDE_PER_O200K = 1.44;
// Claude 4.6 and older: the new tokenizer uses 1.0-1.35x the old one; the middle is taken.
export const CLAUDE_OLD_PER_O200K = CLAUDE_PER_O200K / 1.2;
// Gemini: no public tokenizer; its 256K vocabulary splits text close to o200k.
export const GEMINI_PER_O200K = 1.0;

export const ESTIMATE_SPREAD = { claude: 0.06, 'claude-old': 0.15, gemini: 0.15, o200k: 0, hf: 0 };

/** Tokens of a text for a model kind, from the o200k count (exact for 'o200k'). */
export function textTokensFromO200k(kind, o200k) {
  const n = Math.max(0, o200k | 0);
  if (n === 0) return 0;
  switch (kind) {
    case 'o200k':
      return n;
    case 'claude':
      return Math.ceil(n * CLAUDE_PER_O200K);
    case 'claude-old':
      return Math.ceil(n * CLAUDE_OLD_PER_O200K);
    case 'gemini':
      return Math.ceil(n * GEMINI_PER_O200K);
    default:
      return n;
  }
}

/** A rough count with no tokenizer at all (before o200k is loaded): by kinds of characters. */
export function roughTokens(text) {
  if (!text) return 0;
  let t = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 128) t += 1 / 4;
    else if (c >= 0x0400 && c <= 0x04ff) t += 1 / 3; // Cyrillic
    else if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3040 && c <= 0x30ff) || (c >= 0xac00 && c <= 0xd7af)) t += 1; // CJK
    else t += 1 / 2;
  }
  return Math.ceil(t);
}

/** Characters, words, lines and the shares of Latin, Cyrillic, digits/punctuation and other. */
export function textStats(text) {
  const s = text || '';
  let latin = 0;
  let cyr = 0;
  let other = 0;
  let space = 0;
  let chars = 0;
  for (const ch of s) {
    chars++;
    const c = ch.codePointAt(0);
    if (/\s/.test(ch)) space++;
    else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) latin++;
    else if (c >= 0x0400 && c <= 0x04ff) cyr++;
    else other++;
  }
  const trimmed = s.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const lines = s ? s.split(/\r\n|\r|\n/).length : 0;
  const letters = latin + cyr + other;
  return {
    chars,
    words,
    lines,
    spaces: space,
    share: {
      latin: letters ? latin / letters : 0,
      cyrillic: letters ? cyr / letters : 0,
      other: letters ? other / letters : 0,
    },
  };
}

/** Whitespace that can go without changing the meaning: trailing spaces, runs of blank lines and
 *  runs of spaces inside a line. Indentation at the start of a line is kept (it matters in code). */
export function squeezeWhitespace(text) {
  return (text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/(\S)[ \t]{2,}(?=\S)/g, '$1 ');
}
