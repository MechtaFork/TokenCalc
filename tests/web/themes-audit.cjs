// Закон читаемости КАЖДОЙ надписи (Алексей 11.12.2026: «темы то меняются, а вот читаемость надписей то плохо»),
// копия Calculators/tools/themes/audit.js для веб-программ Хаба: законы тем (tests/web/<id>-themes.spec.js) передают
// эту функцию в страницу (page.evaluate) и получают список надписей, которые не читаются. Отличия от калькуляторов:
// «земля» - opts.shell (по умолчанию body), и подложка ::before с той же картинкой фона, что у земли (копия фона
// под панелью вместо backdrop-filter, Компилятор 1.1.2), - тоже земля, а ::after поверх неё - стекло панели.
//
// Пороги WCAG: обычный текст >= 4.5:1; крупный (>= 24 px или >= 18.66 px жирный), значки (svg, знак без букв и цифр)
// и недоступные кнопки >= 3:1. Цвет текста - с прозрачностью его и всех предков. Фон - стопка фонов до «земли»
// (.app-shell и всё, что рисует фон окна): под ней основа окна и КАЖДОЕ пятно градиента фона поверх неё. Эффекты:
// иней (--fx-frost поверх земли), снег (белое 0.85, ослабленное размытием стекла над ним), развёртка (полосы
// --fx-scan-line и полоса акцента --fx-scan-band поверх всего) - только если надпись не в дыре слоя эффектов.
// Всплывающие меню лежат поверх клавиш: под ними - ещё и цвет каждой клавиши.
'use strict';

function textAudit(opts) {
  // rgb()/rgba() и color(srgb r g b / a) - так Chromium отдаёт результат color-mix()
  const COLORS = /rgba?\([^)]+\)|color\(srgb[^)]+\)/g;
  const P = (c) => {
    const s = /color\(srgb\s+([^)]+)\)/.exec(c);
    if (s) { const p = s[1].split(/[\s/]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
    const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16), a: 1 });
  const col = (c) => (c.trim().startsWith('#') ? hex(c.trim()) : P(c));
  const over = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
  const ch = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const L = (c) => 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
  const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const root = getComputedStyle(document.documentElement);
  const shell = document.querySelector(opts.shell || 'body');
  // фон окна рисует само окно или его ::before на весь экран (Медиаплеер, Файловый менеджер: body прозрачный,
  // фон темы - fixed-подложка body::before); основа - непрозрачный цвет фона (бирюзовый стол 95-го), иначе --app-base
  const own = getComputedStyle(shell);
  const ownBg = P(own.backgroundColor);
  const shellPs = getComputedStyle(shell, '::before');
  const shellCs = own.backgroundImage === 'none' && !(ownBg && ownBg.a > 0) && shellPs.content !== 'none' ? shellPs : own;
  const baseBg = P(shellCs.backgroundColor);
  const base = baseBg && baseBg.a >= 1 ? baseBg : col(root.getPropertyValue('--app-base'));
  const groundImage = shellCs.backgroundImage;
  const spots = (groundImage.match(COLORS) || []).map(P);
  const grounds0 = [base, ...spots.map((s) => over(s, base))];
  let grounds = grounds0;
  const fxl = document.getElementById('fx-layer');
  const fxOn = (f) => fxl && getComputedStyle(fxl).display !== 'none' && fxl.classList.contains('fx-' + f);
  if (fxOn('frost')) { const fr = P(root.getPropertyValue('--fx-frost')); grounds = grounds.concat(grounds.map((b) => over(fr, b))); }
  const acc = col(root.getPropertyValue('--accent'));
  const scan = fxOn('scan') ? [P(root.getPropertyValue('--fx-scan-line')), { ...acc, a: parseFloat(root.getPropertyValue('--fx-scan-band')) / 100 }] : [];
  // многоугольник clip-path слоя (координаты слоя = координаты .app-shell); точка внутри - чётно-нечётно
  const sb = shell.getBoundingClientRect();
  const poly = fxl && fxl.style.clipPath ? fxl.style.clipPath.replace(/^polygon\(evenodd,\s*/, '').replace(/\)$/, '').split(',').map((p) => p.trim().split(/\s+/).map(parseFloat)) : null;
  const underFx = (x, y) => {
    if (!poly) return true;
    x -= sb.left; y -= sb.top;
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const blurOf = (el) => { let m = 0; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const b = /blur\(([\d.]+)px/.exec(getComputedStyle(e).backdropFilter || ''); if (b) m = Math.max(m, +b[1]); } return m; };
  const opacityOf = (el) => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  // цвета клавиш (над основой): то, что лежит под всплывающим меню
  const keyColors = [];
  for (const k of document.querySelectorAll(opts.keys || '.btn')) {
    if (!k.getClientRects().length) continue;
    const cs = getComputedStyle(k);
    const g = cs.backgroundImage.includes('gradient') ? (cs.backgroundImage.match(COLORS) || []).map(P) : [];
    for (const c of [P(cs.backgroundColor), ...g]) if (c && c.a > 0) keyColors.push(over(c, base));
  }
  const stackOf = (el) => {
    const st = [];
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      // земля: само окно или панель поверх слоя эффектов, нарисованная фоном окна (история iOS) - под ней снега нет
      if (e === shell || (groundImage !== 'none' && cs.backgroundImage === groundImage)) return { st, grad: null, ground: true, covered: e !== shell };
      // подложка псевдоэлементом на всю площадь (плотная подложка меню)
      const pb = getComputedStyle(e, '::before');
      if (e !== shell && groundImage !== 'none' && pb.content !== 'none' && pb.backgroundImage === groundImage) {
        const pa = getComputedStyle(e, '::after');
        const ac = pa.content !== 'none' && pa.display !== 'none' ? P(pa.backgroundColor) : null;
        if (ac && ac.a > 0) st.push(ac);
        return { st, grad: null, ground: true, covered: true };
      }
      const g = cs.backgroundImage.includes('gradient') ? (cs.backgroundImage.match(COLORS) || []).map(P) : null;
      const c = P(cs.backgroundColor);
      if (g && g.length && g.every((x) => x.a >= 1)) return { st, grad: g };
      if (g && g.length) st.push(g.reduce((m, x) => (x.a > m.a ? x : m)));
      if (c && c.a > 0) { st.push(c); if (c.a >= 1) return { st, grad: null, opaque: true }; }
      if (pb.content !== 'none' && pb.position === 'absolute') {
        const pc = P(pb.backgroundColor);
        if (pc && pc.a > 0) st.push({ ...pc, a: pc.a * +pb.opacity });
      }
    }
    return { st, grad: null, ground: true };
  };
  const bad = [];
  const vw = innerWidth, vh = innerHeight;
  const check = (el, fgCss, kind) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right < 0 || r.bottom < 0 || r.left > vw || r.top > vh) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') return;
    // надпись, закрытая другим элементом (уехала под полосу вкладок при прокрутке), не видна - не проверяется (12.12)
    { const top = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
      if (top && top !== el && !el.contains(top) && !top.contains(el)) return; }
    const fg0 = P(fgCss); if (!fg0) return;
    const fg = { ...fg0, a: fg0.a * opacityOf(el) };
    if (fg.a < 0.02) return;   // невидимое (галочка выключенного пункта)
    const size = parseFloat(cs.fontSize), w = +cs.fontWeight || 400;
    const disabled = !!el.closest(':disabled, [disabled], .disabled, [aria-disabled="true"]');
    const glyph = kind === 'text' && /^[^\p{L}\p{N}]{1,2}$/u.test((el.textContent || '').trim());
    const need = kind === 'icon' || glyph || disabled || size >= 24 || (size >= 18.66 && w >= 700) ? 3 : 4.5;
    const { st, grad, opaque, covered } = stackOf(el);
    const popup = opts.popups && el.closest(opts.popups);
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const fxHere = underFx(cx, cy);
    // иней - только там, где слой эффектов есть (не в дыре над рабочей областью и строками)
    let lows = grad || (opaque ? [st.pop()] : fxHere ? grounds : grounds0);
    if (popup && !grad && !opaque) lows = lows.concat(keyColors);
    let snowK = 0;
    if (fxHere && fxOn('snow') && !opaque && !grad && !covered) { const bl = blurOf(el); snowK = 0.85 * Math.pow(2.4 / (2.4 + bl), 2); }
    let worst = 99;
    for (const b0 of lows) {
      for (const k of snowK ? [0, snowK] : [0]) {
        let bg = k ? over({ r: 255, g: 255, b: 255, a: k }, b0) : b0;
        for (let i = st.length - 1; i >= 0; i--) bg = over(st[i], bg);
        const f = over(fg, bg);
        worst = Math.min(worst, ratio(f, bg));
        if (fxHere) for (const s of scan) worst = Math.min(worst, ratio(over(s, f), over(s, bg)));
      }
    }
    if (worst < need) {
      const name = el.id ? '#' + el.id : el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '');
      const host = el instanceof SVGElement && el.parentElement ? el.parentElement.closest('[id], [class]') : null;
      const where = host ? ' в ' + (host.id ? '#' + host.id : '.' + String(host.className).trim().split(/\s+/)[0]) : '';
      bad.push(`${name}${where} «${(el.textContent || el.value || '').trim().slice(0, 16)}» ${worst.toFixed(2)}<${need}`);
    }
  };
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('#fx-layer, script, style')) continue;
    if (el instanceof SVGElement) { if (el.tagName.toLowerCase() === 'svg' && el.getClientRects().length) check(el, getComputedStyle(el).color, 'icon'); continue; }
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && el.getClientRects().length) check(el, getComputedStyle(el).color, 'text');
    // подсказка в пустом поле (::placeholder) - тоже надпись: системный серый на тёмном стекле читался плохо
    if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.placeholder && !el.value && el.getClientRects().length) check(el, getComputedStyle(el, '::placeholder').color, 'text');
    // надписи псевдоэлементами ([ кнопки ] терминала)
    for (const ps of ['::before', '::after']) {
      const pc = getComputedStyle(el, ps);
      if (/^["'].*[^\s"'].*["']$/.test(pc.content) && el.getClientRects().length) check(el, pc.color, 'text');
    }
  }
  return [...new Set(bad)];
}

// Закон галочки выпадающих списков (Алексей 12.12.2026: сначала «стрелочки слишком близко, надо чуть левее» - было 13-18 px,
// потом «теперь стрелочки слишком далеко, надо золотую середину» - 20-22 px, П-696): у каждого видимого <select> системной
// стрелки нет (appearance: none), своя галочка - ::after обёртки .sel-wrap; правый край повёрнутого уголка - в opts.min..opts.max
// (13-15, середина 14) px от правого края списка, левый - не ближе opts.air (8) px к концу самого длинного пункта. Уголок -
// повёрнутый на 45° квадрат: его ширина на экране - диагональ квадрата по рамке. Возвращает список нарушений.
function selectArrowAudit(opts) {
  const min = (opts && opts.min) || 13, max = (opts && opts.max) || 15, air = (opts && opts.air) || 8;
  const bad = [];
  const ctx = document.createElement('canvas').getContext('2d');
  for (const sel of document.querySelectorAll('select')) {
    const r = sel.getBoundingClientRect();
    if (!sel.getClientRects().length || r.width < 1) continue;
    const cs = getComputedStyle(sel);
    const name = sel.id ? '#' + sel.id : 'select';
    if (cs.appearance !== 'none') { bad.push(`${name}: системная стрелка (appearance ${cs.appearance})`); continue; }
    const wrap = sel.parentElement;
    const af = wrap && wrap.classList.contains('sel-wrap') ? getComputedStyle(wrap, '::after') : null;
    if (!af || af.content === 'none') { bad.push(`${name}: нет своей галочки (.sel-wrap::after)`); continue; }
    const wr = wrap.getBoundingClientRect();
    // размер уголка - по рамке (при content-box ширина без толщины линий)
    const box = af.boxSizing === 'border-box' ? parseFloat(af.width) : parseFloat(af.width) + parseFloat(af.borderLeftWidth) + parseFloat(af.borderRightWidth);
    const diag = box * Math.SQRT2;
    const cx = wr.right - parseFloat(af.right) - box / 2;
    const right = cx + diag / 2, left = cx - diag / 2;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const textW = Math.max(0, ...[...sel.options].map((o) => ctx.measureText(o.textContent).width));
    // длинный пункт обрезается краем содержимого (max-width списка) - конец видимого текста не дальше него
    const textEnd = Math.min(r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + textW, r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight));
    const gap = r.right - right;
    if (gap < min - 0.01 || gap > max + 0.01) bad.push(`${name}: галочка в ${gap.toFixed(1)} px от края (нужно ${min}-${max})`);
    if (left - textEnd < air - 0.01) bad.push(`${name}: галочка в ${(left - textEnd).toFixed(1)} px от текста (нужно >= ${air})`);
    if (parseFloat(af.borderRightWidth) < 1 || af.color === 'rgba(0, 0, 0, 0)') bad.push(`${name}: галочка не видна`);
  }
  return bad;
}

module.exports = { textAudit, selectArrowAudit };
