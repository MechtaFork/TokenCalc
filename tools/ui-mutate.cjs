// Мутанты законов вида (tests/web/ui.spec.cjs, задание 79): по одной поломке на копии web/ во временной папке, для
// каждой - свой сервер (TC_WEB_ROOT, TC_PORT) и только законы, которые должны её поймать. Исходники не трогаются.
// Копия одна на прогон (D:/DevCache/tokencalc/uimut-<время>, иначе временная папка): файл мутанта после прогона
// возвращается; удалять копию нечем и незачем - правило Алексея «удалять только в Корзину».
// node tools/ui-mutate.cjs [имя-подстрока]  -> docs/ui-mutants.json; код 1, если мутант выжил или не применился.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const WEB = path.join(ROOT, 'web');
const S = 'css/style.css', A = 'js/app.js', H = 'index.html', P = 'css/presentation.css', T = 'css/themes.css';
const READ = 'every label is readable', PHONE = 'phone 360', ARROW = 'list chevrons', BAR = 'top bar at', FIRST = 'main thing',
  NAV = 'top bar sections', KEYS = 'keys:', EMPTY = 'empty state', HOLES = 'no panel is mostly empty', FX = 'effects:', OLD = 'old saved theme';

// [имя, файл, было, стало, законы (подстрока -g)]
const MUTANTS = [
  ['пустое состояние: приглушённый текст на подложке акцента', S, '.empty p { margin: 4px 0 0; font-size: 13.5px; color: color-mix(in srgb, var(--text-dim) 50%, var(--text)); }', '.empty p { margin: 4px 0 0; font-size: 13.5px; color: var(--text-dim); }', 'our own dropdown'],
  ['свой список: Esc не закрывает', 'ui/select-ui.js', "if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }", '', 'our own dropdown'],
  ['свой список: вылезает за правый край', 'ui/select-ui.js', 'const left = Math.min(Math.max(MARGIN, r.left), Math.max(MARGIN, vw - MARGIN - w));', 'const left = r.left + 400;', 'our own dropdown'],
  // П-696: золотая середина 13-15 px - ловятся и 12 px (близко), и 17 px (далеко)
  ['галочка у края (12 px)', S, 'content: ""; position: absolute; right: 16px;', 'content: ""; position: absolute; right: 13.9px;', ARROW],
  ['галочка далеко (17 px)', S, 'content: ""; position: absolute; right: 16px;', 'content: ""; position: absolute; right: 18.9px;', ARROW],
  ['акцентный текст без смешения', S, '--accent-ink: color-mix(in srgb, var(--accent) 40%, var(--text));', '--accent-ink: var(--accent);', READ],
  ['системный серый плейсхолдер', S, '::placeholder { color: var(--dim-strong); opacity: 1; }', '', PHONE],
  ['снег поверх надписей', A, "themeInfo(S.theme).fx.includes('snow') ? FX_HOLES.concat(FX_SNOW_HOLES) : FX_HOLES", 'FX_HOLES', PHONE],
  ['дыра за краем окна', A, 'if (r.right > r.left && r.bottom > r.top) rects.push(r);', 'rects.push({ left: b.left, top: b.top, right: b.right, bottom: b.bottom });', PHONE],
  ['снег над полем текста', A, "const FX_HOLES = ['#text', '#hl'];", "const FX_HOLES = ['#hl'];", FX],
  ['поле текста не тянется', S, '.input-panel textarea { flex: 1 1 auto; }', '', HOLES],
  ['нижний ряд в три колонки', S, '.grid.lower { grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); align-items: start; }', '.grid.lower { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr); }', HOLES],
  ['цены без шапки группы', A, '    group.append(head);\n', '', HOLES],
  ['разделы не прокручиваются', S, '.nav { display: flex; gap: 2px; flex: 1; min-width: 0; overflow-x: auto;', '.nav { display: flex; gap: 2px; flex: 1; min-width: 0; overflow-x: visible;', BAR + ' 320'],
  ['подпись справки на телефоне', S, '  .chip-label { display: none; }\n', '', BAR + ' 320'],
  ['раздел под шапкой', S, 'scroll-behavior: smooth; scroll-padding-top: 76px; }', 'scroll-behavior: smooth; scroll-padding-top: 0px; }', NAV],
  ['текущий раздел не отмечается', A, 'if (sec && sec.getBoundingClientRect().top <= top) cur = i;', 'if (false) cur = i;', NAV],
  ['шапка уезжает', S, '.topbar {\n  position: sticky;', '.topbar {\n  position: relative;', NAV],
  ['F1 не открывает справку', A, "if (e.key === 'F1') {", "if (e.key === 'F2') {", KEYS],
  ['Ctrl+O не открывает файлы', A, "      $('pick-files').click();\n", '', KEYS],
  ['фокус не виден', S, ':focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }', ':focus-visible { outline: none; }', KEYS],
  ['нет ссылки «К полю»', H, '<a class="skip" href="#text"', '<a class="skip"', KEYS],
  ['пустое состояние не показано', A, "$('empty').hidden = !empty;", "$('empty').hidden = true;", EMPTY],
  ['пример затирает текст', A, "if (box.value.trim() && !confirm(t('sampleReplace'))) return;", '', EMPTY],
  ['чистить пустую историю', A, "  $('btn-history-clear').hidden = !S.history.length; // чистить нечего - кнопки нет\n", '', EMPTY],
  ['нули вместо подсказки', S, '.is-empty :is(.hero, #stats-box, #tips-box) { display: none; }', '', EMPTY],
  ['эффекты не выключаются', A, 'setFxEnabled(store, !fxEnabled(store));', 'setFxEnabled(store, true);', FX],
  ['слой эффектов виден при no-fx', T, 'html.no-fx #fx-layer { display: none !important; }', '', FX],
  ['движение при «меньше движения»', S, '  *, *::before, *::after { transition: none !important; animation: none !important; }\n', '', FX],
  ['медленный переход', S, 'white-space: nowrap;\n  transition: background-color .15s, border-color .15s;', 'white-space: nowrap;\n  transition: background-color .4s, border-color .4s;', FX],
  ['старая тема не пересохраняется', A, 'S.theme = applyTheme(document.documentElement, S.theme, store);', 'S.theme = applyTheme(document.documentElement, S.theme, null);', OLD],
  ['галочка меню двигает текст', A, "b.append(el('span', 'mi-check', th.id === S.theme ? '✓' : ''), sw, txt);", "b.append(...(th.id === S.theme ? [el('span', 'mi-check', '✓')] : []), sw, txt);", OLD],
  ['заголовок страницы мелкий', S, '.intro h1 { margin: 0; font-size: 30px;', '.intro h1 { margin: 0; font-size: 17px;', FIRST],
  ['подвал 95-го нечитаем', P, 'html[data-style="win95"] .foot { color: #ffffff; }', '', READ],
  ['меню темы без пояснений', A, "txt.append(el('span', 'mi-name', lab.name), el('span', 'mi-note', lab.note));", "txt.append(el('span', 'mi-name', lab.name), el('span', 'mi-note', ''));", OLD],
  // 0.2.0 (tests/web/volume.spec.cjs)
  ['шапка: у конца страницы нажатый раздел не в счёт', A, 'if (c && c.top >= 0 && c.top < window.innerHeight) cur = clicked;', 'if (false) cur = clicked;', NAV],
  ['значок точности в выделенной строке Ретро 95', P, 'html[data-style="win95"] #compare tbody tr.sel .badge,', 'html[data-style="none"] #compare tbody tr.sel .badge,', READ],
  ['значок точности на подложке выбора', S, '#compare tr.sel .badge.est { color: color-mix(in srgb, var(--accent) 22%, var(--text)); }', '', READ],
  ['0.2.0: строки «в день/в месяц» не прячутся', A, '$(\'c-vol\').hidden = !vol;', '$(\'c-vol\').hidden = false;', '0.2.0 volume: a day'],
  ['0.2.0: колонка «В месяц» всегда', A, "$('compare').classList.toggle('with-month', S.perDay > 1);", "$('compare').classList.toggle('with-month', true);", '0.2.0 volume: a day'],
  ['0.2.0: пустое поле сбрасывает', A, '    if (n < 1) return; // пустое поле посреди набора - не сбрасывать\n', '', '0.2.0 volume: a half'],
  ['0.2.0: change без поправки поля', A, '    e.target.value = String(S.perDay);\n', '', '0.2.0 volume: a half'],
  ['0.2.0: Batch не сохраняется', A, 'batch: S.batch, perDay: S.perDay, hlIds: S.hlIds, sort:', 'perDay: S.perDay, hlIds: S.hlIds, sort:', '0.2.0 persist'],
  ['0.2.0: Batch без пометки', A, "  if (row.cost && row.cost.batch) notes.push(t('batchNote'));\n", '', '0.2.0 batch'],
  ['0.2.0: CSV без BOM', A, "new Blob(['\\ufeff' + toCsv(rows, S.lang)]", 'new Blob([toCsv(rows, S.lang)]', '0.2.0 export: CSV'],
  ['0.2.0: CSV без фильтра семейства', A, "    const blob = new Blob(", "    rows.push(...lastRows.filter((r) => !rows.includes(r)));\n    const blob = new Blob(", '0.2.0 export: CSV'],
  ['высокий экран: отмечен последний раздел', A, 'else if (window.scrollY > 0 && vis.length) cur', 'else if (vis.length) cur', 'whole page on a tall screen'],
  ['шапка 560: название темы не прячется', S, '@media (max-width: 760px) {\n  #theme-name { display: none; }\n}', '', BAR + ' 560'],
  ['шапка 320: кнопки второй строкой', S, '  .top-actions { gap: 4px; }\n  .chip { padding: 6px 8px; }\n', '', BAR + ' 320'],
  ['0.2.0: копирование молчит', A, "    flashTable(ok ? t('copied') : t('copyFail'));", '', '0.2.0 export: Copy'],
  ['0.2.0: номера у грубых кусочков', A, 'const ids = S.hlIds && !rough ? res.ids : null;', 'const ids = S.hlIds ? (res.ids || res.pieces.map((_, i) => [i])) : null;', '0.2.0 token ids'],
  ['0.2.0: номера без выключателя', A, 'const ids = S.hlIds && !rough ? res.ids : null;', 'const ids = !rough ? res.ids : null;', '0.2.0 token ids'],
  // проверка типа в clampPerDay ловит закон ядра (мутант clamp-type); на странице мусор из JSON и так даёт 0 -
  // здесь ломается то, что держит страницу на «1 запрос в день» при испорченном сохранении
  ['0.2.0: испорченное сохранение', A, '  perDay: clampPerDay(ui.perDay) || 1,', '  perDay: clampPerDay(ui.perDay),', '0.2.0 broken saved'],
];

const only = process.argv[2] || '';
const results = [];
let bad = 0, port = 4300;
const base = fs.existsSync('D:/DevCache') ? 'D:/DevCache/tokencalc' : os.tmpdir();
const dir = path.join(base, 'uimut-' + new Date().toISOString().replace(/[:.]/g, '-'), 'web');
fs.cpSync(WEB, dir, { recursive: true });
for (const [name, file, from, to, grep] of MUTANTS) {
  if (only && !name.includes(only)) continue;
  const f = path.join(dir, file);
  const src = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  let status;
  if (!src.includes(from)) status = 'не применился';
  else {
    fs.writeFileSync(f, src.replace(from, to));
    const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', '--config=playwright.config.cjs', 'tests/web/ui.spec.cjs', 'tests/web/volume.spec.cjs', '-g', grep, '--reporter=line', '--max-failures=1'],
      { cwd: ROOT, encoding: 'utf8', env: { ...process.env, TC_WEB_ROOT: dir, TC_PORT: String(port++) }, timeout: 600_000 });
    fs.writeFileSync(f, src);
    status = r.status === 0 ? 'ВЫЖИЛ' : 'пойман';
  }
  if (status !== 'пойман') bad++;
  console.log(`${status === 'пойман' ? 'пойман  ' : status} ${name}`);
  results.push({ name, grep, status });
}
const caught = results.filter((r) => r.status === 'пойман').length;
console.log(`итог: ${caught}/${results.length} пойманы`);
if (!only) {
  fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs', 'ui-mutants.json'), JSON.stringify({ caught, total: results.length, results }, null, 2) + '\n');
}
process.exit(bad ? 1 : 0);
