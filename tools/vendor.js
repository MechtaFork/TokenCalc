// Copies the third-party browser files into web/vendor (the page needs no CDN and no build step):
//   o200k.js        - gpt-tokenizer, the o200k_base encoding (OpenAI), bundled by esbuild
//   tokenizers.mjs  - @huggingface/tokenizers (tokenizer.json of open models)
//   pdf.min.mjs, pdf.worker.min.mjs - pdf.js (Mozilla)
//   mammoth.browser.min.js - mammoth (.docx to text)
// `node tools/vendor.js --check` fails when a file differs from what the installed packages give.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'web', 'vendor');
const nm = path.join(root, 'node_modules');
const check = process.argv.includes('--check');

const copies = [
  ['@huggingface/tokenizers/dist/tokenizers.min.mjs', 'tokenizers.mjs'],
  ['pdfjs-dist/build/pdf.min.mjs', 'pdf.min.mjs'],
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['mammoth/mammoth.browser.min.js', 'mammoth.browser.min.js'],
];

async function bundleO200k() {
  const r = await build({
    stdin: {
      contents: "export { encode, decode } from 'gpt-tokenizer/encoding/o200k_base';",
      resolveDir: root,
      loader: 'js',
    },
    bundle: true,
    format: 'esm',
    minify: true,
    legalComments: 'inline',
    write: false,
    target: 'es2020',
  });
  return Buffer.from(r.outputFiles[0].contents);
}

let bad = 0;
function put(name, data) {
  const file = path.join(out, name);
  if (check) {
    const same = fs.existsSync(file) && Buffer.compare(fs.readFileSync(file), data) === 0;
    if (!same) {
      console.error('stale: web/vendor/' + name);
      bad++;
    }
    return;
  }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(file, data);
  console.log('web/vendor/' + name, (data.length / 1024).toFixed(0) + ' KB');
}

put('o200k.js', await bundleO200k());
for (const [from, to] of copies) put(to, fs.readFileSync(path.join(nm, from)));
if (bad) process.exit(1);
