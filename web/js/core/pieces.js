// Splitting a text into visible token pieces for the highlight. A single token may hold only a part
// of a UTF-8 character (decoded as U+FFFD); such tokens are joined with the next ones until the
// piece decodes cleanly.

const REPLACEMENT = String.fromCharCode(0xfffd);

/**
 * @param ids     token ids
 * @param decode  (ids[]) => string
 * @param limit   at most this many pieces (the rest is reported as `more`)
 * @returns {{pieces: string[], ids: number[][], more: number}}  ids[i] - the token ids of pieces[i]
 */
export function tokenPieces(ids, decode, limit = 4000) {
  const pieces = [];
  const groups = [];
  let pending = [];
  let used = 0;
  for (let i = 0; i < ids.length; i++) {
    if (pieces.length >= limit) break;
    pending.push(ids[i]);
    const s = decode(pending);
    if (!s.includes(REPLACEMENT) || pending.length >= 4) {
      pieces.push(s);
      groups.push(pending);
      used += pending.length;
      pending = [];
    }
  }
  if (pending.length && pieces.length < limit) {
    pieces.push(decode(pending));
    groups.push(pending);
    used += pending.length;
  }
  return { pieces, ids: groups, more: Math.max(0, ids.length - used) };
}

/** Pieces of a text when the page has no tokenizer for it: words and spaces, marked rough. */
export function roughPieces(text, limit = 4000) {
  const m = (text || '').match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) || [];
  return { pieces: m.slice(0, limit), more: Math.max(0, m.length - limit) };
}
