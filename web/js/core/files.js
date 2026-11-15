// Which files of a dropped folder are read and how.

export const SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build', 'out', 'coverage', '__pycache__', '.venv', 'venv',
  '.next', '.nuxt', 'target', 'bin', 'obj', '.idea', '.vs', '.gradle', '.cache', '.pytest_cache', '.mypy_cache',
]);

export const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp']);
export const BINARY_EXT = new Set([
  'exe', 'dll', 'so', 'dylib', 'bin', 'zip', '7z', 'rar', 'gz', 'tar', 'xz', 'iso', 'msi', 'apk', 'jar', 'class',
  'pyc', 'o', 'obj', 'lib', 'a', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'wav', 'ogg', 'flac', 'mp4', 'mkv',
  'avi', 'mov', 'webm', 'ico', 'psd', 'blend', 'glb', 'gltf', 'fbx', 'db', 'sqlite', 'pdb', 'xlsx', 'pptx', 'doc',
  'xls', 'ppt', 'odt', 'tif', 'tiff', 'heic', 'svgz', 'wasm', 'pak', 'unitypackage',
]);
// Generated files that are big and rarely worth sending to a model.
export const NOISY_NAMES = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'poetry.lock', 'Cargo.lock', 'composer.lock']);

export const MAX_TEXT_BYTES = 5 * 1024 * 1024;

export function extOf(name) {
  const base = String(name || '').split(/[\\/]/).pop();
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}

/** 'image' | 'pdf' | 'docx' | 'text' | 'skip' by the path inside the folder. */
export function classify(path) {
  const parts = String(path || '').split(/[\\/]/).filter(Boolean);
  if (!parts.length) return 'skip';
  for (const dir of parts.slice(0, -1)) if (SKIP_DIRS.has(dir)) return 'skip';
  const name = parts[parts.length - 1];
  const ext = extOf(name);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (BINARY_EXT.has(ext)) return 'skip';
  if (/\.min\.(js|css)$/i.test(name)) return 'skip';
  return 'text';
}

export function isNoisy(path) {
  const name = String(path || '').split(/[\\/]/).pop();
  return NOISY_NAMES.has(name) || /\.min\.(js|css)$/i.test(name) || /\.map$/i.test(name);
}

/** A text file has no NUL bytes in its first 8 KB. */
export function looksBinary(bytes) {
  const n = Math.min(bytes.length, 8192);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

/** The heaviest entries first: [{name, tokens}] -> top N. */
export function heaviest(entries, n = 10) {
  return [...entries].sort((a, b) => b.tokens - a.tokens || a.name.localeCompare(b.name)).slice(0, n);
}
