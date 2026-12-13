// The catalog of models: who counts tokens how, the context window and the prices.
// Prices are USD per 1M tokens, checked on PRICES_DATE (Claude: Anthropic docs; OpenAI and Gemini:
// their official pricing pages). Every price can be changed on the page.

export const PRICES_DATE = '2026-12-13';

// Batch API (Anthropic, OpenAI, Google): half price for input and output, the answer comes within 24 h.
export const BATCH_FACTOR = 0.5;

// How text is counted:
//   'claude'     - Claude 4.7+ tokenizer, estimated from o200k (measured factor), exact with an API key;
//   'claude-old' - Claude 4.6 and older tokenizer, a rougher estimate;
//   'o200k'      - OpenAI o200k_base, exact in the browser;
//   'gemini'     - estimate, exact with a Gemini API key or the Gemma 3 tokenizer;
//   'hf'         - an open tokenizer.json from Hugging Face, exact after a download.
// How images are counted: see images.js (rule names below).

export const FAMILIES = ['claude', 'openai', 'gemini', 'open'];

/** @type {Array<{id:string,name:string,family:string,text:string,image:object,pdf?:object,ctx:number,
 *   price:{in:number,out:number,cacheRead?:number,longIn?:number,longOut?:number,longFrom?:number}|null,
 *   hf?:{repo:string,mb:number}, note?:string}>} */
export const MODELS = [
  // ---- Claude (Anthropic) ----
  { id: 'claude-fable-5-2', name: 'Claude Fable 5.2', family: 'claude', text: 'claude', ctx: 1_000_000,
    image: { rule: 'claude', tier: 'high' }, price: { in: 8, out: 40, cacheRead: 0.2 } },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', family: 'claude', text: 'claude', ctx: 1_000_000,
    image: { rule: 'claude', tier: 'high' }, price: { in: 4, out: 20, cacheRead: 0.2 } },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', family: 'claude', text: 'claude', ctx: 1_000_000,
    image: { rule: 'claude', tier: 'high' }, price: { in: 2, out: 10, cacheRead: 0.1 } },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', family: 'claude', text: 'claude', ctx: 1_000_000,
    image: { rule: 'claude', tier: 'high' },
    price: { in: 0.1, out: 0.5, cacheRead: 0.01, longIn: 0.5, longOut: 2.5, longFrom: 100_000 } },
  { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', family: 'claude', text: 'claude-old', ctx: 1_000_000,
    image: { rule: 'claude', tier: 'standard' }, price: { in: 3, out: 15, cacheRead: 0.3 } },
  { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', family: 'claude', text: 'claude-old', ctx: 200_000,
    image: { rule: 'claude', tier: 'standard' }, price: { in: 1, out: 5, cacheRead: 0.1 } },

  // ---- OpenAI ----
  { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 65535, budget: 0, mult: 1.2 }, price: { in: 8, out: 40, cacheRead: 0.4, longIn: 16, longOut: 60, longFrom: 272_000 } },
  { id: 'gpt-6-astra', name: 'GPT-6 Astra', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 65535, budget: 0, mult: 1.2 }, price: { in: 10, out: 50, cacheRead: 1, longIn: 20, longOut: 75, longFrom: 272_000 } },
  { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 65535, budget: 0, mult: 1.2 }, price: { in: 2, out: 10, cacheRead: 0.1, longIn: 4, longOut: 15, longFrom: 272_000 },
    note: 'image' },
  { id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 65535, budget: 0, mult: 1.2 }, price: { in: 2, out: 10, cacheRead: 0.1, longIn: 4, longOut: 15, longFrom: 272_000 },
    note: 'image' },
  { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 65535, budget: 0, mult: 1.2 }, price: { in: 1, out: 5, cacheRead: 0.05, longIn: 2, longOut: 7.5, longFrom: 272_000 },
    note: 'image' },
  { id: 'gpt-6-luna', name: 'GPT-6 Luna', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 65535, budget: 0, mult: 1.2 }, price: { in: 0.1, out: 0.5, cacheRead: 0.01, longIn: 0.2, longOut: 0.75, longFrom: 272_000 },
    note: 'image' },
  { id: 'gpt-5.5', name: 'GPT-5.5', family: 'openai', text: 'o200k', ctx: 1_050_000,
    image: { rule: 'patch', maxDim: 6000, budget: 10_000, mult: 1.2 }, price: { in: 5, out: 30, cacheRead: 0.5, longIn: 10, longOut: 45, longFrom: 272_000 } },
  { id: 'gpt-5.4-mini', name: 'GPT-5.4 mini', family: 'openai', text: 'o200k', ctx: 400_000,
    image: { rule: 'patch', maxDim: 2048, budget: 2500, mult: 1.2 }, price: { in: 0.75, out: 4.5, cacheRead: 0.075 } },
  { id: 'gpt-4o', name: 'GPT-4o', family: 'openai', text: 'o200k', ctx: 128_000,
    image: { rule: 'tile', base: 85, tile: 170 }, price: { in: 2.5, out: 10, cacheRead: 1.25 } },

  // ---- Gemini (Google) ----
  { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', family: 'gemini', text: 'gemini', ctx: 1_000_000,
    image: { rule: 'gemini3', perImage: 1120 }, pdf: { perPage: 560 }, price: { in: 4, out: 20, cacheRead: 0.2 } },
  // Gemini 4 Argon is retired on 15.12.2026 (requests go to Carbon at Carbon rates): Neon takes its place
  { id: 'gemini-4-neon', name: 'Gemini 4 Neon', family: 'gemini', text: 'gemini', ctx: 1_000_000,
    image: { rule: 'gemini3', perImage: 1120 }, pdf: { perPage: 560 }, price: { in: 3, out: 15, cacheRead: 0.15 } },
  { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', family: 'gemini', text: 'gemini', ctx: 1_000_000,
    image: { rule: 'gemini3', perImage: 1120 }, pdf: { perPage: 560 }, price: { in: 1.5, out: 7.5, cacheRead: 0.075 } },
  { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', family: 'gemini', text: 'gemini', ctx: 1_000_000,
    image: { rule: 'gemini3', perImage: 1120 }, pdf: { perPage: 560 }, price: { in: 0.75, out: 3.75, cacheRead: 0.075 }, note: 'price-jan' },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', family: 'gemini', text: 'gemini', ctx: 1_000_000,
    image: { rule: 'gemini-tiles' }, pdf: { perPage: 258 }, price: { in: 0.3, out: 2.5, cacheRead: 0.03 }, note: 'legacy' },

  // ---- Open models (exact tokenizer.json from Hugging Face, no fixed price) ----
  { id: 'llama-3', name: 'Llama 3.x', family: 'open', text: 'hf', ctx: 128_000, image: { rule: 'none' }, price: null,
    hf: { repo: 'Xenova/llama3-tokenizer-new', mb: 9 } },
  { id: 'qwen-3', name: 'Qwen3', family: 'open', text: 'hf', ctx: 128_000, image: { rule: 'none' }, price: null,
    hf: { repo: 'Qwen/Qwen3-0.6B', mb: 11 } },
  { id: 'deepseek-v3', name: 'DeepSeek V3.1', family: 'open', text: 'hf', ctx: 128_000, image: { rule: 'none' }, price: null,
    hf: { repo: 'deepseek-ai/DeepSeek-V3.1', mb: 8 } },
];

export function modelById(id) {
  return MODELS.find((m) => m.id === id) || null;
}

/** Copy of the catalog with price overrides applied: {id: {in, out}}. Unknown ids are ignored,
 *  a non-finite or negative price keeps the catalog value. */
export function withPrices(overrides) {
  return MODELS.map((m) => {
    const o = overrides && overrides[m.id];
    if (!o || !m.price) return m;
    const price = { ...m.price };
    for (const k of ['in', 'out']) {
      const v = Number(o[k]);
      if (o[k] !== undefined && o[k] !== '' && Number.isFinite(v) && v >= 0) price[k] = v;
    }
    return { ...m, price };
  });
}
