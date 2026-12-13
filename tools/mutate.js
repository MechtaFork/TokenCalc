// Mutants: break one rule at a time and check that the core laws catch it.
// node tools/mutate.js  -> docs/mutants.json; exit 1 when a mutant survives.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = (f) => path.join(root, 'web', 'js', 'core', f);

const MUTANTS = [
  ['claude-patch-size', core('images.js'), 'Math.ceil(w / 28) * Math.ceil(h / 28)', 'Math.ceil(w / 32) * Math.ceil(h / 28)'],
  ['claude-high-edge', core('images.js'), 'high: { maxEdge: 2576, maxTokens: 4784 }', 'high: { maxEdge: 2576, maxTokens: 4800 }'],
  ['claude-std-tokens', core('images.js'), 'standard: { maxEdge: 1568, maxTokens: 1568 }', 'standard: { maxEdge: 1568, maxTokens: 1600 }'],
  ['half-even', core('images.js'), 'return f % 2 === 0 ? f : f + 1;', 'return f + 1;'],
  ['resize-portrait', core('images.js'), 'return [rw, rh];\n  }', 'return [rh, rw];\n  }'],
  ['patch-mult', core('images.js'), 'tokens: Math.ceil(p * mult)', 'tokens: Math.ceil(p * 1.0)'],
  ['patch-snap', core('images.js'), 'Math.min(Math.floor(pw) / pw, Math.floor(ph) / ph)', '1'],
  ['tile-short-side', core('images.js'), 'if (short > 768)', 'if (short > 1024)'],
  ['gemini-small', core('images.js'), 'if (w <= 384 && h <= 384)', 'if (w <= 384 || h <= 384)'],
  ['claude-factor', core('text.js'), 'export const CLAUDE_PER_O200K = 1.44;', 'export const CLAUDE_PER_O200K = 1.3;'],
  ['old-claude-factor', core('text.js'), 'CLAUDE_PER_O200K / 1.2', 'CLAUDE_PER_O200K * 1.2'],
  ['rough-cyrillic', core('text.js'), 't += 1 / 3; // Cyrillic', 't += 1 / 5; // Cyrillic'],
  ['squeeze-indent', core('text.js'), ".replace(/(\\S)[ \\t]{2,}(?=\\S)/g, '$1 ')", ".replace(/[ \\t]{2,}/g, ' ')"],
  ['pdf-dpi', core('calc.js'), 'export const PDF_DPI = 150;', 'export const PDF_DPI = 96;'],
  ['gemini-pdf-text', core('calc.js'), 'parts.pdf += pages.length * model.pdf.perPage;', 'parts.pdf += pages.length * model.pdf.perPage + (it.o200k || 0);'],
  ['long-context', core('calc.js'), 'price.longFrom && inT > price.longFrom', 'price.longFrom && inT >= price.longFrom'],
  ['cache-price', core('calc.js'), 'if (cached && price.cacheRead !== undefined)', 'if (false)'],
  ['window-output', core('calc.js'), 'Math.max(0, inputTokens || 0) + Math.max(0, outputTokens || 0)', 'Math.max(0, inputTokens || 0)'],
  ['general-median', core('calc.js'), 'return v[Math.floor(v.length / 2)];', 'return v[v.length - 1];'],
  ['hf-missing', core('calc.js'), 'return { tokens: base, rough: true, missing: true };', 'return { tokens: base, rough: false, missing: false };'],
  ['skip-dirs', core('files.js'), "'node_modules', '.git',", "'.git',"],
  ['binary-sniff', core('files.js'), 'if (bytes[i] === 0) return true;', 'if (bytes[i] === 1) return true;'],
  ['history-max', core('history.js'), '.slice(0, HISTORY_MAX);\n}', '.slice(0, HISTORY_MAX + 1);\n}'],
  ['history-dedupe', core('history.js'), 'list.filter((e) => e.title !== entry.title)', 'list'],
  ['pieces-join', core('pieces.js'), 'if (!s.includes(REPLACEMENT) || pending.length >= 4)', 'if (true)'],
  ['gemini-key-header', core('api.js'), "'x-goog-api-key': key", "'x-api-key': key"],
  ['browser-header', core('api.js'), "'anthropic-dangerous-direct-browser-access': 'true',", ''],
  ['theme-migrate', core('theme.js'), 'return has(MIGRATE, low) ? MIGRATE[low] : DEFAULT;', 'return DEFAULT;'],
  ['theme-proto', core('theme.js'), 'return has(MIGRATE, low) ? MIGRATE[low] : DEFAULT;', 'return low in MIGRATE ? MIGRATE[low] : DEFAULT;'],
  ['theme-default-emerald', core('theme.js'), "const DEFAULT = 'brand-dark';", "const DEFAULT = 'emerald-glass';"],
  ['theme-style', core('theme.js'), "el.setAttribute('data-style', t.style);", ''],
  ['theme-light-class', core('theme.js'), "if (el.classList) el.classList.toggle('theme-light', t.light);", ''],
  ['fx-default-on', core('theme.js'), "return !storage || storage.getItem(FX_KEY) !== '0';", "return !!storage && storage.getItem(FX_KEY) === '1';"],
  ['fx-classes-off', core('theme.js'), "return on ? themeInfo(id).fx.map((f) => 'fx-' + f) : [];", "return themeInfo(id).fx.map((f) => 'fx-' + f);"],
  ['fx-union', core('theme.js'), '      if (hit && run) run.right = xs[i + 1];', '      if (hit && run) out.push({ ...run });'],
  ['fx-empty-hole', core('theme.js'), '    if (!(b.right > b.left && b.bottom > b.top)) continue;\n    const [x0', '    const [x0'],
  ['tip-image', core('tips.js'), 'if (now - small >= 200)', 'if (now - small >= 200000)'],
  ['price-override', core('models.js'), 'Number.isFinite(v) && v >= 0', 'Number.isFinite(v)'],
  // 0.2.0: Batch, поток запросов, выгрузка, номера токенов, свежие цены (tests/core/volume.test.js)
  ['batch-factor', path.join(root, 'web', 'js', 'core', 'models.js'), 'export const BATCH_FACTOR = 0.5;', 'export const BATCH_FACTOR = 0.6;'],
  ['batch-output', core('calc.js'), 'const output = (outT / 1e6) * outRate * k;', 'const output = (outT / 1e6) * outRate;'],
  ['volume-month', core('calc.js'), 'return { perDay: n, day, month: day * DAYS_IN_MONTH };', 'return { perDay: n, day, month: day * 31 };'],
  ['volume-perday', core('calc.js'), 'const day = cost.total * n;', 'const day = cost.total * (n || 1);'],
  ['clamp-floor', core('calc.js'), 'const n = Math.floor(Number(v));', 'const n = Math.round(Number(v));'],
  ['clamp-max', core('calc.js'), 'return Math.min(MAX_PER_DAY, n);', 'return n;'],
  ['clamp-type', core('calc.js'), "if (typeof v !== 'number' && typeof v !== 'string') return 0;", ''],
  ['rows-batch', core('calc.js'), 'cost: requestCost(m.price, tokens, outputTokens, { cached, batch }),', 'cost: requestCost(m.price, tokens, outputTokens, { cached }),'],
  ['sort-month', core('calc.js'), 'month: (a, b) => (a.volume ? a.volume.month : Infinity) - (b.volume ? b.volume.month : Infinity),', 'month: (a, b) => a.tokens - b.tokens,'],
  ['csv-quote', core('export.js'), `'"' + v.replace(/"/g, '""') + '"'`, `'"' + v + '"'`],
  ['csv-newline', core('export.js'), String.raw`/[",;\r\n]/.test(v)`, String.raw`/[",;]/.test(v)`],
  ['csv-money', core('export.js'), '.toFixed(6));', '.toFixed(4));'],
  ['csv-rough', core('export.js'), '  if (r.rough) return a.rough;\n', ''],
  ['csv-fits', core('export.js'), 'r.context.fits ? YES[L][0] : YES[L][1]', 'YES[L][0]'],
  ['tsv-tabs', core('export.js'), String.raw`.replace(/[\t\r\n]+/g, ' ')`, ''],
  ['pieces-ids', core('pieces.js'), '      pieces.push(s);\n      groups.push(pending);', '      pieces.push(s);\n      groups.push(pending.slice(0, 1));'],
  ['usd-group', path.join(root, 'web', 'js', 'i18n.js'), String.raw`whole.replace(/\B(?=(\d{3})+(?!\d))/g,`, 'whole.replace(/^$/g,'],
  ['readme-image', path.join(root, 'README.md'), 'docs/screens/volume.png', 'docs/screens/light.png'],
  ['price-carbon', path.join(root, 'web', 'js', 'core', 'models.js'), "price: { in: 4, out: 20, cacheRead: 0.2 } },", "price: { in: 2, out: 10, cacheRead: 0.1 } },"],
];

const results = [];
let survived = 0;
for (const [name, file, from, to] of MUTANTS) {
  const orig = fs.readFileSync(file, 'utf8');
  if (!orig.includes(from)) {
    console.error(`! ${name}: pattern not found`);
    results.push({ name, status: 'missing' });
    survived++;
    continue;
  }
  fs.writeFileSync(file, orig.replace(from, to));
  let status;
  try {
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--bail=1'], { cwd: root, encoding: 'utf8' });
    status = r.status === 0 ? 'survived' : 'killed';
  } finally {
    fs.writeFileSync(file, orig);
  }
  if (status === 'survived') survived++;
  console.log(`${status === 'killed' ? 'killed  ' : 'SURVIVED'} ${name}`);
  results.push({ name, status });
}
const killed = results.filter((r) => r.status === 'killed').length;
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'mutants.json'), JSON.stringify({ killed, total: MUTANTS.length, results }, null, 2) + '\n');
console.log(`${killed}/${MUTANTS.length} killed`);
process.exit(survived ? 1 : 0);
