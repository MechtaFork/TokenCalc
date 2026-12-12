// Mutants: break one rule at a time and check that the core laws catch it.
// node tools/mutate.js  -> docs/mutants.json; exit 1 when a mutant survives.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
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
