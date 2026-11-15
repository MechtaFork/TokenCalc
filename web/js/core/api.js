// Request bodies for the exact counters of Anthropic and Google (pure: the page sends them).
// Keys never go into a URL: Anthropic takes x-api-key, Gemini takes x-goog-api-key.

export const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages/count_tokens';
export const GEMINI_URL = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:countTokens`;

/** Items with raw data: text items {text}, images {mime, data(base64)}, PDFs {data(base64)}. */
export function anthropicBody(model, items) {
  const content = [];
  for (const it of items) {
    if (it.kind === 'image' && it.data) content.push({ type: 'image', source: { type: 'base64', media_type: it.mime, data: it.data } });
    else if (it.kind === 'pdf' && it.data) content.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: it.data } });
    else if (it.kind === 'text' && it.text) content.push({ type: 'text', text: it.text });
  }
  if (!content.length) content.push({ type: 'text', text: ' ' });
  return { model, messages: [{ role: 'user', content }] };
}

export function anthropicHeaders(key) {
  return {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
}

export function geminiBody(items) {
  const parts = [];
  for (const it of items) {
    if (it.kind === 'image' && it.data) parts.push({ inline_data: { mime_type: it.mime, data: it.data } });
    else if (it.kind === 'pdf' && it.data) parts.push({ inline_data: { mime_type: 'application/pdf', data: it.data } });
    else if (it.kind === 'text' && it.text) parts.push({ text: it.text });
  }
  if (!parts.length) parts.push({ text: ' ' });
  return { contents: [{ role: 'user', parts }] };
}

export function geminiHeaders(key) {
  return { 'content-type': 'application/json', 'x-goog-api-key': key };
}

/** Reads the count from a response body; throws a short readable error otherwise. */
export function parseCount(provider, status, body) {
  if (status >= 200 && status < 300) {
    const n = provider === 'anthropic' ? body && body.input_tokens : body && body.totalTokens;
    if (Number.isFinite(n)) return n;
    throw new Error('no count in the answer');
  }
  const msg = (body && body.error && (body.error.message || body.error.type)) || `HTTP ${status}`;
  throw new Error(String(msg).slice(0, 200));
}

/** A key looks like a key: no spaces, a sane length. Nothing is checked online. */
export function plausibleKey(provider, key) {
  const k = String(key || '').trim();
  if (k.length < 20 || k.length > 300 || /\s/.test(k)) return false;
  return provider === 'anthropic' ? k.startsWith('sk-ant-') : true;
}
