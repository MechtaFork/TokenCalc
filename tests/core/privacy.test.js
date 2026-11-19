// Nothing private in the repository files: the author's folder on disk, the home server
// address, the e-mail. The repository goes to GitHub in the open; the publish script also
// replaces such strings across the whole history, but this law catches them earlier, on the
// commit that brought them. The patterns are assembled from pieces, or the law would find itself.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PATTERNS = [
  new RegExp('dri' + 've[\\\\/]+' + 'alex' + 'ey', 'i'),
  new RegExp('192\\.' + '168\\.\\d+\\.\\d+'),
  new RegExp('@' + 'gmail\\.com', 'i'),
];

function tracked() {
  try {
    return execFileSync('git', ['ls-files', '-z'], { cwd: ROOT }).toString('utf8').split('\0').filter(Boolean);
  } catch (e) {
    return [];
  }
}

describe('privacy', () => {
  it('no personal path, home server address or e-mail in the repository files', () => {
    const files = tracked();
    expect(files.length).toBeGreaterThan(10);
    const found = [];
    for (const f of files) {
      if (f.startsWith('web/vendor/')) continue;
      let data;
      try { data = fs.readFileSync(path.join(ROOT, f)); } catch (e) { continue; }
      if (data.subarray(0, 8192).includes(0)) continue; // pictures and other binaries
      const text = data.toString('utf8');
      for (const re of PATTERNS) if (re.test(text)) found.push(`${f}: ${re}`);
    }
    expect(found).toEqual([]);
  });
});
