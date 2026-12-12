// Тема до первой отрисовки (без вспышки темы по умолчанию): обычный скрипт в <head>, тот же список 10 тем, что в
// js/core/theme.js (оба блока пишет tools/themes/export.mjs репо Paint). Старое имя переносится в новое.
(function () {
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
  var s = null;
  try { s = localStorage.getItem('tokencalc-theme'); } catch (e) { s = null; }
  s = String(s == null ? '' : s).trim();
  var t = null, i;
  for (i = 0; i < THEMES.length; i++) if (THEMES[i].id === s) t = THEMES[i];
  if (!t) {
    var low = s.toLowerCase(), id = Object.prototype.hasOwnProperty.call(MIGRATE, low) ? MIGRATE[low] : DEFAULT;
    for (i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) t = THEMES[i];
  }
  var el = document.documentElement;
  el.setAttribute('data-theme', t.id);
  el.setAttribute('data-style', t.style);
  if (t.light) el.classList.add('theme-light');
  try { if (localStorage.getItem('tokencalc-theme-fx') === '0') el.classList.add('no-fx'); } catch (e) { /* не беда */ }
})();
