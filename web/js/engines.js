// Tokenizers loaded at run time: o200k (local file), open models (Hugging Face, on request),
// and the exact counters of Anthropic and Google (on request, with the user's key).
import { anthropicBody, anthropicHeaders, geminiBody, geminiHeaders, parseCount, ANTHROPIC_URL, GEMINI_URL } from './core/api.js';

let o200k = null;
let o200kLoading = null;
const NO_SPECIAL = { disallowedSpecial: new Set() };

export function loadO200k() {
  if (o200k) return Promise.resolve(o200k);
  if (!o200kLoading) {
    o200kLoading = import('../vendor/o200k.js').then((m) => (o200k = m)).catch((e) => {
      o200kLoading = null;
      throw e;
    });
  }
  return o200kLoading;
}
export const o200kReady = () => !!o200k;
export const encodeO200k = (text) => (o200k ? o200k.encode(text || '', NO_SPECIAL) : null);
export const countO200k = (text) => (o200k ? o200k.encode(text || '', NO_SPECIAL).length : null);
export const decodeO200k = (ids) => o200k.decode(ids);

// ---- open models ----
let TokenizerClass = null;
const hf = new Map(); // repo -> tokenizer
const CACHE = 'tokencalc-hf-v1';

async function fetchJson(url) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) return hit.json();
  } catch {
    cache = null; // no Cache API (file://, private mode): plain fetch
  }
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (cache) {
    try {
      await cache.put(url, res.clone());
    } catch {
      /* quota: still works this time */
    }
  }
  return res.json();
}

export const hfReady = (repo) => hf.has(repo);

export async function loadHf(repo) {
  if (hf.has(repo)) return hf.get(repo);
  if (!TokenizerClass) TokenizerClass = (await import('../vendor/tokenizers.mjs')).Tokenizer;
  const base = `https://huggingface.co/${repo}/resolve/main/`;
  const [json, config] = await Promise.all([fetchJson(base + 'tokenizer.json'), fetchJson(base + 'tokenizer_config.json')]);
  const t = new TokenizerClass(json, config);
  hf.set(repo, t);
  return t;
}

export function encodeHf(repo, text) {
  const t = hf.get(repo);
  return t ? t.encode(text || '', { add_special_tokens: false }).ids : null;
}
export const countHf = (repo, text) => {
  const ids = encodeHf(repo, text);
  return ids ? ids.length : null;
};
export const decodeHf = (repo, ids) => hf.get(repo).decode(ids);

// ---- exact counts on the providers' servers ----
async function post(url, headers, body) {
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

export async function anthropicCount(key, model, items) {
  const r = await post(ANTHROPIC_URL, anthropicHeaders(key), anthropicBody(model, items));
  return parseCount('anthropic', r.status, r.data);
}

export async function geminiCount(key, model, items) {
  const r = await post(GEMINI_URL(model), geminiHeaders(key), geminiBody(items));
  return parseCount('gemini', r.status, r.data);
}
