// Темы и язык: список, выбор, перенос старого выбора, память. К DOM - только через переданный элемент, поэтому модуль
// проверяется в Node (tests/core/more.test.js). Список 10 тем пишет tools/themes/export.mjs репо Paint (П-592).

// themes-10:meta:begin - пишет tools/themes/export.mjs (репо Paint), руками не править
  const THEMES = [
    { id: 'emerald-glass', name: 'Изумрудное стекло', en: 'Emerald glass', note: 'Зелёное стекло на тёмном, мягкий градиент', noteEn: 'Green glass on dark, soft gradient', style: 'modern', fx: [], light: false, sw: ['#04140f', '#e9fff6', '#34d399'] },
    { id: 'sunset', name: 'Закат', en: 'Sunset', note: 'Тёплое стекло: коралл и сливовый вечер', noteEn: 'Warm glass: coral and a plum evening', style: 'modern', fx: [], light: false, sw: ['#1a0f1f', '#fff0f3', '#ff7a59'] },
    { id: 'ocean-glass', name: 'Океан', en: 'Ocean', note: 'Синее стекло, голубой акцент', noteEn: 'Blue glass, light-blue accent', style: 'modern', fx: [], light: false, sw: ['#061520', '#e8f7ff', '#38bdf8'] },
    { id: 'cotton', name: 'Хлопок', en: 'Cotton', note: 'Светлая, почти без цвета, чёрный акцент', noteEn: 'Light, almost colourless, black accent', style: 'modern', fx: [], light: true, sw: ['#f7f7f7', '#1c1c1c', '#2b2b2b'] },
    { id: 'brand-dark', name: 'MechtaFork тёмная', en: 'MechtaFork dark', note: 'Цвета MechtaFork: тёмная хвоя и янтарь', noteEn: 'MechtaFork colours: dark pine and amber', style: 'brand', fx: [], light: false, sw: ['#0f1a1c', '#e9efe8', '#f2a93b'] },
    { id: 'winter-night', name: 'Зимняя ночь', en: 'Winter night', note: 'Холодное стекло, снег и иней (выключаются)', noteEn: 'Cold glass, snow and frost (can be switched off)', style: 'winter', fx: ['snow', 'frost'], light: false, sw: ['#0a1626', '#f6fbff', '#8fdcff'] },
    { id: 'oled', name: 'OLED-чёрная', en: 'OLED black', note: 'Чистый чёрный для тёмной комнаты и OLED', noteEn: 'Pure black for a dark room and OLED', style: 'modern', fx: [], light: false, sw: ['#000000', '#f2f2f2', '#3d8bff'] },
    { id: 'term-amber', name: 'Терминал: янтарь', en: 'Amber terminal', note: 'Янтарный монитор, развёртка (выключается)', noteEn: 'Amber monitor, scanlines (can be switched off)', style: 'crt', fx: ['scan'], light: false, sw: ['#120a00', '#ffb84d', '#ffb000'] },
    { id: 'mac84', name: 'Макинтош 84', en: 'Macintosh 84', note: 'Чёрно-белый Макинтош 1984 года', noteEn: 'Black and white Macintosh of 1984', style: 'mac84', fx: [], light: true, sw: ['#ffffff', '#000000', '#000000'] },
    { id: 'retro95', name: 'Ретро 95', en: 'Retro 95', note: 'Объёмные серые кнопки, как в Windows 95', noteEn: 'Bevelled grey buttons, as in Windows 95', style: 'win95', fx: [], light: true, sw: ['#c0c0c0', '#000000', '#000080'] }
  ];
  const DEFAULT = 'brand-dark';
  const MIGRATE = { glass: 'emerald-glass', formal: 'brand-dark', light: 'cotton', night: 'oled', warm: 'sunset', dark: 'brand-dark' };
// themes-10:meta:end

export const THEME_LIST = THEMES;
export const THEME_IDS = THEMES.map((t) => t.id);
export const DEFAULT_THEME = DEFAULT;
export { MIGRATE };
export const THEME_KEY = 'tokencalc-theme';
export const FX_KEY = 'tokencalc-theme-fx';
export const LANG_KEY = 'tokencalc-lang';
export const LANGS = ['ru', 'en'];

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Сохранённое имя -> тема: новое как есть, старые пять (до 0.2: glass, formal, light, night, warm) - в ближайшую новую,
 *  неизвестное, пустое и битое (в том числе __proto__, toString) - тема по умолчанию. */
export function normalizeTheme(id) {
  const s = String(id == null ? '' : id).trim();
  if (THEME_IDS.includes(s)) return s;
  const low = s.toLowerCase();
  return has(MIGRATE, low) ? MIGRATE[low] : DEFAULT;
}

export function themeInfo(id) {
  const n = normalizeTheme(id);
  return THEMES.find((t) => t.id === n);
}

/** Название и пояснение темы на языке страницы. */
export function themeLabel(id, lang) {
  const t = themeInfo(id);
  return lang === 'en' ? { name: t.en, note: t.noteEn } : { name: t.name, note: t.note };
}

/** Поставить тему на элемент (data-theme, data-style, класс theme-light) и запомнить, если можно. */
export function applyTheme(el, id, storage) {
  const t = themeInfo(id);
  el.setAttribute('data-theme', t.id);
  el.setAttribute('data-style', t.style);
  if (el.classList) el.classList.toggle('theme-light', t.light);
  try {
    if (storage) storage.setItem(THEME_KEY, t.id);
  } catch {
    /* приватный режим: тема всё равно стоит */
  }
  return t.id;
}

export function savedTheme(storage) {
  try {
    return normalizeTheme(storage ? storage.getItem(THEME_KEY) : null);
  } catch {
    return DEFAULT;
  }
}

// ---- эффекты (снег, иней, развёртка): один выключатель на все темы, по умолчанию включены ----
export function fxEnabled(storage) {
  try {
    return !storage || storage.getItem(FX_KEY) !== '0';
  } catch {
    return true;
  }
}
export function setFxEnabled(storage, on) {
  try {
    if (storage) storage.setItem(FX_KEY, on ? '1' : '0');
  } catch {
    /* не беда */
  }
  return !!on;
}
/** Классы слоя эффектов: пусто, если выключено или у темы их нет. */
export function fxClasses(id, on) {
  return on ? themeInfo(id).fx.map((f) => 'fx-' + f) : [];
}

/** Объединение прямоугольников в непересекающиеся полосы (чётно-нечётное правило иначе закрыло бы перекрытые дыры). */
export function unionRects(rects) {
  const ok = (rects || []).filter((b) => b.right > b.left && b.bottom > b.top);
  if (ok.length < 2) return ok;
  const xs = [...new Set(ok.flatMap((b) => [b.left, b.right]))].sort((a, b) => a - b);
  const ys = [...new Set(ok.flatMap((b) => [b.top, b.bottom]))].sort((a, b) => a - b);
  const out = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const cy = (ys[j] + ys[j + 1]) / 2;
    let run = null;
    for (let i = 0; i + 1 < xs.length; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const hit = ok.some((b) => cx > b.left && cx < b.right && cy > b.top && cy < b.bottom);
      if (hit && run) run.right = xs[i + 1];
      else if (hit) run = { left: xs[i], top: ys[j], right: xs[i + 1], bottom: ys[j + 1] };
      if (!hit && run) {
        out.push(run);
        run = null;
      }
    }
    if (run) out.push(run);
  }
  return out;
}

/** clip-path слоя w x h с дырами {left, top, right, bottom}: чётно-нечётное правило вырезает каждую. */
export function fxClipPath(w, h, holes) {
  const r = (v) => Math.round(v * 10) / 10;
  const pts = ['0 0', `${r(w)}px 0`, `${r(w)}px ${r(h)}px`, `0 ${r(h)}px`, '0 0'];
  for (const b of holes || []) {
    if (!(b.right > b.left && b.bottom > b.top)) continue;
    const [x0, y0, x1, y1] = [r(b.left), r(b.top), r(b.right), r(b.bottom)];
    pts.push(`${x0}px ${y0}px`, `${x0}px ${y1}px`, `${x1}px ${y1}px`, `${x1}px ${y0}px`, `${x0}px ${y0}px`, '0 0');
  }
  return `polygon(evenodd, ${pts.join(', ')})`;
}

/** Сохранённый язык, иначе язык браузера (русский для ru/uk/be/kk), иначе английский. */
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
