// Themes and language: the list, choosing and remembering. No DOM access except through the element
// passed in, so the module is checked in Node.

export const THEMES = ['glass', 'formal', 'light', 'night', 'warm'];
export const DEFAULT_THEME = 'glass';
export const THEME_KEY = 'tokencalc-theme';
export const LANG_KEY = 'tokencalc-lang';
export const LANGS = ['ru', 'en'];

export function normalizeTheme(id) {
  return THEMES.includes(id) ? id : DEFAULT_THEME;
}

/** Put the theme on the element (Glass has no attribute, as in Paint) and remember it if possible. */
export function applyTheme(el, id, storage) {
  const theme = normalizeTheme(id);
  if (theme === DEFAULT_THEME) el.removeAttribute('data-theme');
  else el.setAttribute('data-theme', theme);
  try {
    if (storage) storage.setItem(THEME_KEY, theme);
  } catch {
    /* private mode: the theme still applies */
  }
  return theme;
}

export function savedTheme(storage) {
  try {
    return normalizeTheme(storage ? storage.getItem(THEME_KEY) : null);
  } catch {
    return DEFAULT_THEME;
  }
}

/** The saved language, else the browser's (Russian for ru/uk/be/kk), else English. */
export function pickLang(storage, navLang) {
  let saved = null;
  try {
    saved = storage ? storage.getItem(LANG_KEY) : null;
  } catch {
    saved = null;
  }
  if (LANGS.includes(saved)) return saved;
  return /^(ru|uk|be|kk)\b/i.test(String(navLang || '')) ? 'ru' : 'en';
}
