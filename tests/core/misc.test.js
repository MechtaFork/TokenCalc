import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { classify, isNoisy, looksBinary, heaviest, extOf } from '../../web/js/core/files.js';
import { loadHistory, addHistory, safeGet, safeSet, titleOf, HISTORY_MAX, HISTORY_KEY } from '../../web/js/core/history.js';
import { tips } from '../../web/js/core/tips.js';
import { modelById } from '../../web/js/core/models.js';

describe('folder files', () => {
  it('classifies by extension and skips service folders', () => {
    expect(classify('a/b/photo.JPG')).toBe('image');
    expect(classify('doc.pdf')).toBe('pdf');
    expect(classify('x/report.docx')).toBe('docx');
    expect(classify('src/main.py')).toBe('text');
    expect(classify('Makefile')).toBe('text');
    expect(classify('node_modules/a/index.js')).toBe('skip');
    expect(classify('p\\.git\\HEAD')).toBe('skip');
    expect(classify('app.exe')).toBe('skip');
    expect(classify('lib/jquery.min.js')).toBe('skip');
    expect(classify('')).toBe('skip');
    expect(classify(undefined)).toBe('skip');
  });
  it('a file inside any skipped folder is skipped at any depth', () => {
    fc.assert(fc.property(fc.array(fc.stringMatching(/^[a-z]{1,6}$/), { maxLength: 3 }), fc.constantFrom('node_modules', '.git', 'dist', '__pycache__'), (pre, skip) => {
      expect(classify([...pre, skip, 'f.js'].join('/'))).toBe('skip');
    }), { seed: 8 });
  });
  it('noisy and binary', () => {
    expect(isNoisy('a/package-lock.json')).toBe(true);
    expect(isNoisy('x.js.map')).toBe(true);
    expect(isNoisy('a.min.css')).toBe(true);
    expect(isNoisy('main.js')).toBe(false);
    expect(looksBinary(new Uint8Array([65, 0, 66]))).toBe(true);
    expect(looksBinary(new Uint8Array([65, 66]))).toBe(false);
    expect(extOf('.gitignore')).toBe('');
    expect(extOf('a.tar.GZ')).toBe('gz');
  });
  it('heaviest first, at most n, ties by name', () => {
    const e = [{ name: 'b', tokens: 5 }, { name: 'a', tokens: 5 }, { name: 'c', tokens: 9 }];
    expect(heaviest(e, 2).map((x) => x.name)).toEqual(['c', 'a']);
    expect(heaviest(e).length).toBe(3);
  });
});

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), m };
}

describe('history and storage', () => {
  it('broken or missing storage never throws', () => {
    const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
    expect(loadHistory(throwing)).toEqual([]);
    expect(safeSet(throwing, 'k', 1)).toBe(false);
    expect(loadHistory(memStorage({ [HISTORY_KEY]: '{not json' }))).toEqual([]);
    expect(loadHistory(memStorage({ [HISTORY_KEY]: '{"a":1}' }))).toEqual([]);
    expect(loadHistory(memStorage({ [HISTORY_KEY]: 'null' }))).toEqual([]);
    expect(loadHistory(null)).toEqual([]);
    expect(safeGet(memStorage(), 'none', 5)).toBe(5);
  });
  it('junk entries are dropped, good ones kept', () => {
    const s = memStorage({ [HISTORY_KEY]: JSON.stringify([{ title: 'a', tokens: 1, at: 1 }, { title: 2 }, null, { title: 'b', tokens: NaN, at: 1 }]) });
    expect(loadHistory(s).map((e) => e.title)).toEqual(['a']);
  });
  it('never longer than the maximum, newest first, same title replaced', () => {
    fc.assert(fc.property(fc.array(fc.record({ title: fc.constantFrom('a', 'b', 'c', 'd'), tokens: fc.nat(), at: fc.nat() }), { maxLength: 80 }), (adds) => {
      let list = [];
      for (const e of adds) list = addHistory(list, e);
      expect(list.length).toBeLessThanOrEqual(HISTORY_MAX);
      expect(new Set(list.map((e) => e.title)).size).toBe(list.length);
      if (adds.length) expect(list[0]).toEqual(adds[adds.length - 1]);
    }), { seed: 9 });
    expect(addHistory([], { title: 'x' })).toEqual([]);
  });
  it('40 different counts keep exactly the newest 30', () => {
    let list = [];
    for (let i = 0; i < 40; i++) list = addHistory(list, { title: 't' + i, tokens: i, at: i });
    expect(list.length).toBe(30);
    expect(list[0].title).toBe('t39');
    expect(list[29].title).toBe('t10');
  });
  it('save then load gives the same list', () => {
    const s = memStorage();
    const list = [{ title: 'a', tokens: 3, at: 5 }];
    expect(safeSet(s, HISTORY_KEY, list)).toBe(true);
    expect(loadHistory(s)).toEqual(list);
  });
  it('titles', () => {
    expect(titleOf('  hello   world  ')).toBe('hello world');
    expect(titleOf('x'.repeat(100)).length).toBe(60);
    expect(titleOf('', ['a.png'])).toBe('a.png');
    expect(titleOf('', ['a.png', 'b.png', 'c'])).toBe('a.png +2');
    expect(titleOf('', [])).toBe('');
    expect(titleOf(null, null)).toBe('');
  });
});

describe('tips', () => {
  const ref = modelById('claude-opus-5-5');
  const count = (s) => Math.ceil(s.length / 3);
  it('a big photo gets the "smaller" tip with a positive saving; a small one does not', () => {
    const t = tips([{ kind: 'image', w: 4000, h: 3000, name: 'p.jpg' }, { kind: 'image', w: 800, h: 600 }], null, ref);
    const img = t.filter((x) => x.code === 'image-smaller');
    expect(img.length).toBe(1);
    expect(img[0]).toMatchObject({ name: 'p.jpg', w: 1000, h: 750 });
    expect(img[0].save).toBeGreaterThan(0);
  });
  it('a PDF with text gets the "send the text" tip', () => {
    const t = tips([{ kind: 'pdf', pages: [{ w: 595, h: 842 }], text: 'a'.repeat(100), name: 'd.pdf' }, { kind: 'pdf', pages: [], text: 'x' }], null, ref);
    expect(t.find((x) => x.code === 'pdf-as-text')).toMatchObject({ pages: 1 });
    expect(t.filter((x) => x.code === 'pdf-as-text').length).toBe(1);
  });
  it('whitespace, Russian and cache tips need text; savings are sorted, never negative', () => {
    const ru = 'Привет   мир, это проверка    подсказок.   \n\n\n\n'.repeat(40);
    const t = tips([{ kind: 'text', text: ru + 'x'.repeat(8000) }], count, ref);
    const codes = t.map((x) => x.code);
    expect(codes).toContain('whitespace');
    expect(codes).toContain('cache');
    for (let i = 1; i < t.length; i++) expect(t[i - 1].save).toBeGreaterThanOrEqual(t[i].save);
    for (const x of t) expect(x.save).toBeGreaterThanOrEqual(0);
    const ruOnly = tips([{ kind: 'text', text: 'Привет мир, это проверка подсказок. '.repeat(30) }], count, ref);
    expect(ruOnly.map((x) => x.code)).toContain('english');
    expect(tips([], count, ref)).toEqual([]);
    expect(tips(null, null, null)).toEqual([]);
    expect(tips([{ kind: 'text', text: 'hello' }], null, undefined)).toEqual([]);
  });
});
