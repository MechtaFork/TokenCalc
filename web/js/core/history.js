// History of counts and remembered settings in localStorage. Any storage error (private mode,
// quota, broken JSON) is swallowed: the page works without it.

export const HISTORY_KEY = 'tokencalc-history';
export const HISTORY_MAX = 30;

export function safeGet(storage, key, fallback) {
  try {
    const raw = storage && storage.getItem(key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function safeSet(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function validEntry(e) {
  return e && typeof e === 'object' && typeof e.title === 'string' && Number.isFinite(e.tokens) && Number.isFinite(e.at);
}

export function loadHistory(storage) {
  const v = safeGet(storage, HISTORY_KEY, []);
  return Array.isArray(v) ? v.filter(validEntry).slice(0, HISTORY_MAX) : [];
}

/** New entry first; the same title replaces the older one; at most HISTORY_MAX. */
export function addHistory(list, entry) {
  if (!validEntry(entry)) return list;
  const rest = list.filter((e) => e.title !== entry.title);
  return [entry, ...rest].slice(0, HISTORY_MAX);
}

/** A short title of what was counted. */
export function titleOf(text, files, maxLen = 60) {
  const t = (text || '').trim().replace(/\s+/g, ' ');
  if (t) return t.length > maxLen ? t.slice(0, maxLen - 1) + '…' : t;
  if (files && files.length) {
    const first = files[0];
    return files.length === 1 ? first : `${first} +${files.length - 1}`;
  }
  return '';
}
