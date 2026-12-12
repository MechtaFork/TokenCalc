/*
 * Свой выпадающий список в цветах темы (П-697, Алексей 12.12: «в хабе 10 тем, но выпадающий список я бы сделал
 * красивее» - системный список Chromium был белой или тёмной простынёй с синей полосой выбора).
 *
 * Один файл на все программы (копии кладёт tools/sync-select-ui.js, закон сверяет байты). Нативный <select> остаётся
 * источником значения и лицом списка: старый код читает .value и слушает change, законы галочки (.sel-wrap::after)
 * не меняются. Компонент только перехватывает открытие: вместо системной простыни - своя панель (.sel-pop), выбор
 * ставит select.value и шлёт input и change, как родной список.
 *
 * Клавиатура (как у ARIA combobox): закрытый - стрелки, Enter, пробел, F4, Alt+стрелка вниз открывают; открытый -
 * стрелки, Home/End, PageUp/PageDown, буквы (поиск по началу), Enter и пробел выбирают, Esc и Tab закрывают.
 * Закрытие ещё и щелчком снаружи, сменой размера окна, уходом из окна; при прокрутке страницы панель едет за списком,
 * а когда список ушёл из окна - закрывается.
 * Панель не вылезает за окно: открывается вниз, а если снизу места меньше, чем надо, и сверху больше - вверх;
 * высота - не больше места, дальше прокрутка.
 * Список тем (data-swatch="theme" у select) - у каждого пункта кружок-образец: основа и акцент темы (AppTheme.THEMES[].sw).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SelectUI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MARGIN = 8;      // от края окна
  const GAP = 4;         // от списка до панели
  const MAX_H = 360;     // выше - прокрутка
  let seq = 0;
  let cur = null;        // { sel, pop, items, active, typed, typedAt }

  /** Образец темы для пункта: [основа, акцент] или null (не список тем, тема неизвестна). */
  function swatchOf(sel, value) {
    if (!sel.dataset || sel.dataset.swatch !== 'theme') return null;
    const T = typeof AppTheme !== 'undefined' ? AppTheme : null;
    const t = T && T.THEMES && T.THEMES.find((x) => x.id === value);
    return t && t.sw ? [t.sw[0], t.sw[2]] : null;
  }

  /** Пункты списка в порядке select.options; группы optgroup - подписью над своими пунктами. */
  function build(sel) {
    const pop = document.createElement('div');
    pop.className = 'sel-pop';
    pop.id = 'sel-pop-' + (++seq);
    pop.setAttribute('role', 'listbox');
    const label = sel.getAttribute('aria-label') || sel.title || '';
    if (label) pop.setAttribute('aria-label', label);
    const items = [];
    let group = null;
    for (const o of sel.options) {
      const g = o.parentElement && o.parentElement.tagName === 'OPTGROUP' ? o.parentElement : null;
      if (g && g !== group) {
        const h = document.createElement('div');
        h.className = 'sel-group';
        h.setAttribute('role', 'presentation');
        h.textContent = g.label;
        pop.appendChild(h);
      }
      group = g;
      if (o.hidden) continue;
      const it = document.createElement('div');
      it.className = 'sel-opt';
      it.id = pop.id + '-' + o.index;
      it.setAttribute('role', 'option');
      it.setAttribute('aria-selected', String(o.selected));
      if (o.disabled || (g && g.disabled)) it.setAttribute('aria-disabled', 'true');
      it.dataset.index = String(o.index);
      const mark = document.createElement('span');
      mark.className = 'sel-check';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = o.selected ? '✓' : '';
      it.appendChild(mark);
      const sw = swatchOf(sel, o.value);
      if (sw) {
        const s = document.createElement('span');
        s.className = 'sel-sw';
        s.setAttribute('aria-hidden', 'true');
        s.style.background = `linear-gradient(135deg, ${sw[0]} 0 50%, ${sw[1]} 50% 100%)`;
        it.appendChild(s);
      }
      const t = document.createElement('span');
      t.className = 'sel-text';
      t.textContent = o.textContent;
      it.appendChild(t);
      pop.appendChild(it);
      items.push(it);
    }
    return { pop, items };
  }

  /** Поставить панель у списка: вниз или вверх, внутри окна. */
  function place(sel, pop) {
    const r = sel.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || innerWidth, vh = document.documentElement.clientHeight || innerHeight;
    pop.style.minWidth = Math.round(r.width) + 'px';
    pop.style.maxWidth = Math.max(120, vw - 2 * MARGIN) + 'px';
    pop.style.maxHeight = 'none';
    const need = pop.scrollHeight + 2;
    const below = vh - r.bottom - GAP - MARGIN, above = r.top - GAP - MARGIN;
    const up = need > below && above > below;
    const h = Math.max(0, Math.min(need, up ? above : below, MAX_H));
    pop.style.maxHeight = h + 'px';
    const w = pop.offsetWidth;
    const left = Math.min(Math.max(MARGIN, r.left), Math.max(MARGIN, vw - MARGIN - w));
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(up ? r.top - GAP - pop.offsetHeight : r.bottom + GAP) + 'px';
    pop.dataset.side = up ? 'up' : 'down';
  }

  function enabled(it) { return it && it.getAttribute('aria-disabled') !== 'true'; }

  function setActive(i, scroll) {
    if (!cur) return;
    const { items, sel, pop } = cur;
    if (cur.active >= 0 && items[cur.active]) items[cur.active].classList.remove('is-active');
    cur.active = i;
    const it = items[i];
    if (!it) { sel.removeAttribute('aria-activedescendant'); return; }
    it.classList.add('is-active');
    sel.setAttribute('aria-activedescendant', it.id);
    if (scroll) {
      const top = it.offsetTop, bottom = top + it.offsetHeight;
      if (top < pop.scrollTop) pop.scrollTop = top - 4;
      else if (bottom > pop.scrollTop + pop.clientHeight) pop.scrollTop = bottom - pop.clientHeight + 4;
    }
  }

  /** Следующий доступный пункт от i в сторону dir; на краю - сам край. */
  function step(i, dir) {
    const { items } = cur;
    for (let j = i + dir; j >= 0 && j < items.length; j += dir) if (enabled(items[j])) return j;
    return i;
  }

  function edge(dir) {
    const { items } = cur;
    if (dir > 0) { for (let j = items.length - 1; j >= 0; j--) if (enabled(items[j])) return j; }
    else for (let j = 0; j < items.length; j++) if (enabled(items[j])) return j;
    return -1;
  }

  function openList(sel) {
    if (cur && cur.sel === sel) return;
    close(false);
    if (sel.disabled || !sel.options.length) return;
    const { pop, items } = build(sel);
    document.body.appendChild(pop);
    cur = { sel, pop, items, active: -1, typed: '', typedAt: 0 };
    sel.setAttribute('aria-expanded', 'true');
    sel.setAttribute('aria-controls', pop.id);
    sel.closest('.sel-wrap') && sel.closest('.sel-wrap').classList.add('is-open');
    place(sel, pop);
    const at = items.findIndex((it) => Number(it.dataset.index) === sel.selectedIndex);
    setActive(at >= 0 && enabled(items[at]) ? at : edge(-1), true);
    pop.addEventListener('pointerdown', (e) => e.preventDefault()); // фокус остаётся на списке
    pop.addEventListener('pointermove', (e) => {
      const it = e.target.closest('.sel-opt');
      if (it && enabled(it)) setActive(cur.items.indexOf(it), false);
    });
    pop.addEventListener('click', (e) => {
      const it = e.target.closest('.sel-opt');
      if (it && enabled(it)) choose(cur.items.indexOf(it));
    });
  }

  /** Закрыть; back - вернуть фокус на список (Esc, выбор). */
  function close(back) {
    if (!cur) return;
    const { sel, pop } = cur;
    cur = null;
    pop.remove();
    sel.setAttribute('aria-expanded', 'false');
    sel.removeAttribute('aria-activedescendant');
    sel.removeAttribute('aria-controls');
    sel.closest('.sel-wrap') && sel.closest('.sel-wrap').classList.remove('is-open');
    if (back && document.activeElement !== sel) sel.focus();
  }

  function choose(i) {
    if (!cur) return;
    const { sel, items } = cur;
    const it = items[i];
    if (!it || !enabled(it)) return;
    const idx = Number(it.dataset.index);
    close(true);
    if (sel.selectedIndex === idx) return;
    sel.selectedIndex = idx;
    sel.dispatchEvent(new Event('input', { bubbles: true }));
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Поиск по первым буквам: набранное за последние 0,7 с; одна и та же буква - следующий пункт на неё. */
  function typeahead(ch) {
    const now = Date.now();
    cur.typed = now - cur.typedAt > 700 ? ch : cur.typed + ch;
    cur.typedAt = now;
    const q = cur.typed.toLocaleLowerCase();
    const same = q.split('').every((c) => c === q[0]);
    const n = cur.items.length;
    const from = same ? cur.active + 1 : cur.active;
    for (let k = 0; k < n; k++) {
      const j = ((from + k) % n + n) % n;
      const it = cur.items[j];
      const text = it.querySelector('.sel-text').textContent.trim().toLocaleLowerCase();
      if (enabled(it) && text.startsWith(same ? q[0] : q)) { setActive(j, true); return; }
    }
  }

  function onKey(e) {
    const sel = e.currentTarget;
    const open = cur && cur.sel === sel;
    const k = e.key;
    if (!open) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ' || k === 'F4') {
        e.preventDefault();
        openList(sel);
      }
      return;
    }
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (k === 'Tab') { close(false); return; }
    if (k === 'Enter' || (k === ' ' && !cur.typed)) { e.preventDefault(); choose(cur.active); return; }
    let to = null;
    if (k === 'ArrowDown') to = e.altKey ? cur.active : step(cur.active, 1);
    else if (k === 'ArrowUp') to = e.altKey ? cur.active : step(cur.active, -1);
    else if (k === 'Home') to = edge(-1);
    else if (k === 'End') to = edge(1);
    else if (k === 'PageDown') { to = cur.active; for (let n = 0; n < 8; n++) to = step(to, 1); }
    else if (k === 'PageUp') { to = cur.active; for (let n = 0; n < 8; n++) to = step(to, -1); }
    if (to !== null) { e.preventDefault(); setActive(to, true); return; }
    if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); typeahead(k); }
  }

  function onDown(e) {
    const sel = e.currentTarget;
    if (e.button !== 0) return;
    e.preventDefault(); // без системной простыни
    if (cur && cur.sel === sel) { close(true); return; }
    sel.focus();
    openList(sel);
  }

  /** Подключить список (повторный вызов ничего не делает). */
  function enhance(sel) {
    if (!sel || sel.dataset.selectUi === '1') return sel;
    sel.dataset.selectUi = '1';
    sel.setAttribute('aria-haspopup', 'listbox');
    sel.setAttribute('aria-expanded', 'false');
    sel.addEventListener('mousedown', onDown);
    sel.addEventListener('keydown', onKey);
    sel.addEventListener('blur', () => { if (cur && cur.sel === sel) close(false); });
    return sel;
  }

  /** Все списки .sel-wrap > select внутри root. */
  function enhanceAll(root) {
    const list = (root || document).querySelectorAll('.sel-wrap > select');
    for (const s of list) enhance(s);
    return list.length;
  }

  let wired = false;
  function wire() {
    if (wired || typeof document === 'undefined') return;
    wired = true;
    document.addEventListener('pointerdown', (e) => {
      if (cur && !cur.pop.contains(e.target) && e.target !== cur.sel) close(false);
    }, true);
    // прокрутка страницы: панель едет за списком (в том числе плавная прокрутка, начатая до открытия); список ушёл
    // из окна - панель закрывается
    document.addEventListener('scroll', (e) => {
      if (!cur || cur.pop.contains(e.target)) return;
      const r = cur.sel.getBoundingClientRect();
      const vh = document.documentElement.clientHeight || innerHeight;
      if (r.bottom < 0 || r.top > vh) { close(false); return; }
      const keep = cur.pop.scrollTop;
      place(cur.sel, cur.pop);
      cur.pop.scrollTop = keep;
    }, true);
    addEventListener('resize', () => close(false));
    addEventListener('blur', () => close(false));
  }

  if (typeof document !== 'undefined') {
    wire();
    const run = () => enhanceAll(document);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
  }

  return {
    enhance, enhanceAll, close: () => close(false),
    isOpen: () => !!cur, openFor: () => (cur ? cur.sel : null),
    _place: place, _swatchOf: swatchOf,
  };
});
