// Библиотека UI-компонентов в стиле iOS 26
import { os } from '../core/os.js';
import { h, clear, SPR, play, finished, clamp, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { drag } from '../gesture.js';
import { sfx, haptic } from '../sfx.js';
import { contactById } from '../data/phone.js';

const modalHost = () => os.layers.modal;

// ───────────────────────────── Страницы и навигация (push / pop + свайп от края)
export function page({ title = '', large = true, left = null, right = null, build, fixed = false, bg = '', cls = '', onShow, onHide, onDestroy } = {}) {
  const back = h('button.nb-btn.nb-back.glass-ui.press', { 'aria-label': 'Назад', html: icon('ChevronLeft', 22, 2.6), style: { display: 'none' } });
  const small = h('div.nb-title', {}, title);
  const leftBox = h('div.nb-side.nb-left', {}, back, left);
  const rightBox = h('div.nb-side.nb-right', {}, right);
  const navbar = h('div.navbar', {}, h('div.navbar-bg'), leftBox, small, rightBox);
  const content = h('div.page-content');
  const scroll = h('div.scroll' + (fixed ? '.fixed' : ''), {}, large ? h('h1.large-title', {}, title) : null, content);
  const el = h('div.page' + (cls ? '.' + cls.split(' ').join('.') : ''), { style: bg ? { background: bg } : null }, scroll, navbar);
  if (!large) navbar.classList.add('small-only', 'scrolled');
  scroll.addEventListener('scroll', () => {
    if (large) navbar.classList.toggle('scrolled', scroll.scrollTop > 34);
    else navbar.classList.toggle('edge', scroll.scrollTop > 2);
  }, { passive: true });
  const pg = {
    el, scroll, content, navbar, title, nav: null, back,
    setTitle(t) { pg.title = t; small.textContent = t; const lt = scroll.querySelector('.large-title'); if (lt) lt.textContent = t; },
    setRight(...nodes) { clear(rightBox); rightBox.append(...nodes.flat().filter(Boolean)); },
    setLeft(...nodes) { clear(leftBox); leftBox.append(back, ...nodes.flat().filter(Boolean)); },
    onShow, onHide, onDestroy,
  };
  back.addEventListener('click', () => pg.nav?.pop());
  build?.(content, pg);
  return pg;
}

export class Nav {
  constructor(host) {
    this.el = h('div.nav');
    this.stack = [];
    host.append(this.el);
    const edge = h('div.nav-edge');
    this.el.append(edge);
    let prev, top, W;
    drag(edge, {
      axis: 'x',
      threshold: 5,
      shouldStart: () => this.stack.length > 1,
      onStart: () => {
        W = this.el.clientWidth || 393;
        top = this.top;
        prev = this.stack[this.stack.length - 2];
        prev.el.style.display = '';
        stopAnims(top.el);
        stopAnims(prev.el);
      },
      onMove: ({ dx }) => {
        const d = Math.max(0, dx);
        top.el.style.transform = `translate3d(${d}px,0,0)`;
        prev.el.style.transform = `translate3d(${-28 * (1 - d / W)}%,0,0)`;
      },
      onEnd: ({ dx, vx }) => {
        const d = Math.max(0, dx);
        if (d > W * 0.32 || vx > 480) this.pop({ from: d });
        else {
          play(top.el, { transform: `translate3d(${d}px,0,0)` }, { transform: 'translate3d(0,0,0)' }, SPR.snappy, { transform: '' });
          play(prev.el, { transform: `translate3d(${-28 * (1 - d / W)}%,0,0)` }, { transform: 'translate3d(-28%,0,0)' }, SPR.snappy, { transform: '', display: 'none' });
        }
      },
    });
  }
  get top() { return this.stack[this.stack.length - 1]; }
  push(pg, { instant = false } = {}) {
    if (!instant && this._lastNavAt && performance.now() - this._lastNavAt < 110) return this.top;
    if (!instant) this._lastNavAt = performance.now();
    const prev = this.top;
    this.stack.push(pg);
    pg.nav = this;
    this.el.append(pg.el);
    if (prev) {
      pg.back.style.display = '';
      pg.el.classList.add('pushed');
    }
    if (!prev || instant) { pg.onShow?.(); if (prev) prev.el.style.display = 'none'; return pg; }
    prev.onHide?.();
    sfx('tick');
    play(pg.el, { transform: 'translate3d(100%,0,0)' }, { transform: 'translate3d(0,0,0)' }, SPR.nav, { transform: '' });
    play(prev.el, { transform: 'translate3d(0,0,0)', opacity: 1 }, { transform: 'translate3d(-28%,0,0)', opacity: 0.78 }, SPR.nav, { transform: '', opacity: '', display: 'none' });
    pg.onShow?.();
    return pg;
  }
  pop({ from = 0 } = {}) {
    if (this.stack.length < 2) return;
    if (!from && this._lastNavAt && performance.now() - this._lastNavAt < 110) return;
    this._lastNavAt = performance.now();
    const pg = this.stack.pop();
    const prev = this.top;
    prev.el.style.display = '';
    const W = this.el.clientWidth || 393;
    const startX = from ? `${from}px` : '0px';
    sfx('tick');
    const a = play(pg.el, { transform: `translate3d(${startX},0,0)` }, { transform: 'translate3d(100%,0,0)' }, SPR.nav, { transform: 'translate3d(100%,0,0)' });
    play(prev.el, { transform: `translate3d(${from ? -28 * (1 - from / W) : -28}%,0,0)`, opacity: from ? 0.78 + 0.22 * (from / W) : 0.78 }, { transform: 'translate3d(0,0,0)', opacity: 1 }, SPR.nav, { transform: '', opacity: '' });
    finished(a).then(() => { pg.el.remove(); pg.onDestroy?.(); });
    prev.onShow?.();
  }
  popToRoot() {
    while (this.stack.length > 1) {
      const pg = this.stack.pop();
      pg.el.remove();
      pg.onDestroy?.();
    }
    if (this.top) {
      this.top.el.style.display = '';
      this.top.el.style.transform = '';
    }
  }
}

// ───────────────────────────── Шторки (bottom sheets)
export function openSheet({ host = modalHost(), title = '', build, full = false, onClose, closable = true, cls = '' } = {}) {
  const back = h('div.sheet-back');
  const body = h('div.sheet-body');
  const closeBtn = h('button.nb-btn.sheet-close.glass-ui.press', { type: 'button', 'aria-label': 'Закрыть', html: icon('X', 20, 2.6) });
  const head = h('div.sheet-head', {}, h('div.sheet-grab'), h('div.sheet-title', {}, title), closable ? closeBtn : null);
  const sheet = h('div.sheet.glass-ui' + (full ? '.full' : '') + (cls ? '.' + cls : ''), {}, head, body);
  host.append(back, sheet);
  if (host === os.layers.modal) host.classList.add('on');
  let closed = false;
  const ctl = {
    el: sheet, body, back,
    setTitle: (t) => (head.querySelector('.sheet-title').textContent = t),
    async close() {
      if (closed) return;
      closed = true;
      back.style.pointerEvents = 'none';
      sheet.style.pointerEvents = 'none';
      if (host === os.layers.modal && [...host.children].every((c) => c.style.pointerEvents === 'none')) host.classList.remove('on');
      sfx('tick');
      const cur = getComputedStyle(sheet).transform;
      back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
      const a = play(sheet, { transform: cur === 'none' ? 'translate3d(0,0,0)' : cur }, { transform: 'translate3d(0,105%,0)' }, SPR.snappy, { transform: 'translate3d(0,105%,0)' });
      await finished(a);
      back.remove();
      sheet.remove();
      if (host === os.layers.modal && !host.children.length) host.classList.remove('on');
      onClose?.();
    },
  };
  closeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  closeBtn.addEventListener('click', (e) => { e.stopPropagation(); ctl.close(); });
  if (closable) back.addEventListener('click', () => ctl.close());
  back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, fill: 'forwards' });
  play(sheet, { transform: 'translate3d(0,100%,0)' }, { transform: 'translate3d(0,0,0)' }, SPR.open, { transform: '' });
  if (closable) {
    drag(head, {
      axis: 'y',
      threshold: 6,
      shouldStart: (e) => !e.target.closest('.sheet-close, button'),
      onMove: ({ dy }) => { sheet.style.transform = `translate3d(0,${dy > 0 ? dy : dy / 6}px,0)`; },
      onEnd: ({ dy, vy }) => {
        if (dy > 80 || vy > 420) ctl.close();
        else play(sheet, { transform: sheet.style.transform }, { transform: 'translate3d(0,0,0)' }, SPR.snappy, { transform: '' });
      },
    });
  }
  build?.(body, ctl);
  return ctl;
}

// ───────────────────────────── Алерты и action sheet
export function alertDialog({ title, message, iconName = null, iconColor = null, actions = [{ id: 'ok', label: 'OK', style: 'default' }], stacked = null, host = modalHost(), input = null } = {}) {
  return new Promise((resolve) => {
    const back = h('div.alert-back');
    let field = null;
    if (input) field = h('input.alert-input', { placeholder: input.placeholder || '', type: input.type || 'text', value: input.value || '' });
    const hasLongLabel = actions.some((a) => (a.label || '').length > 11);
    const useRow2 = stacked === false || (stacked == null && actions.length === 2 && !input && !hasLongLabel);
    const badge = iconName
      ? h('div.alert-ico', { style: iconColor ? { background: `color-mix(in srgb, ${iconColor} 18%, transparent)`, color: iconColor } : null, html: icon(iconName, 22, 2.3) })
      : null;
    let closed = false;
    const box = h('div.alert.glass-ui', {},
      h('div.alert-txt', {}, badge, title ? h('b', {}, title) : null, message ? h('p', {}, message) : null, field),
      h('div.alert-actions' + (useRow2 ? '.row2' : '.stacked'), {},
        ...actions.map((a) => h('button.alert-btn.press', {
          type: 'button',
          class: a.style || 'default',
          onClick: (e) => { e.stopPropagation(); close(a.id); },
        }, a.label))));
    host.append(back, box);
    if (host === os.layers.modal) host.classList.add('on');
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 210, fill: 'forwards' });
    play(box, { transform: 'translate(-50%,-50%) scale(0.86)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, SPR.bouncy, { transform: 'translate(-50%,-50%) scale(1)', opacity: '1' });
    if (field) setTimeout(() => field.focus(), 100);
    back.addEventListener('click', () => {
      const cancelAct = actions.find((a) => a.style === 'cancel');
      if (cancelAct) close(cancelAct.id);
    });
    function close(id) {
      if (closed) return;
      closed = true;
      back.style.pointerEvents = 'none';
      box.style.pointerEvents = 'none';
      if (host === os.layers.modal && [...host.children].every((c) => c.style.pointerEvents === 'none')) host.classList.remove('on');
      sfx('tick');
      back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' });
      const a = box.animate([{ opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.93)' }], { duration: 150, fill: 'forwards' });
      finished(a).then(() => {
        back.remove();
        box.remove();
        if (host === os.layers.modal && !host.children.length) host.classList.remove('on');
      });
      resolve(field ? { id, value: field.value } : id);
    }
    field?.addEventListener('keydown', (e) => { if (e.key === 'Enter') close(actions.find((a) => a.style !== 'cancel')?.id || 'ok'); });
  });
}
export async function promptDialog({ title, message, placeholder, value = '', okLabel = 'OK', type = 'text', host } = {}) {
  const r = await alertDialog({ title, message, host, input: { placeholder, value, type }, actions: [{ id: 'cancel', label: 'Отмена', style: 'cancel' }, { id: 'ok', label: okLabel, style: 'default' }], stacked: false });
  return r.id === 'ok' ? r.value : null;
}
export function confirmDialog({ title, message, okLabel = 'OK', danger = false, host } = {}) {
  return alertDialog({ title, message, host, actions: [{ id: 'cancel', label: 'Отмена', style: 'cancel' }, { id: 'ok', label: okLabel, style: danger ? 'destructive' : 'default' }] }).then((r) => r === 'ok');
}
export function actionSheet({ title, message, actions, host = modalHost(), cancel = 'Отмена' } = {}) {
  return new Promise((resolve) => {
    let closed = false;
    const back = h('div.sheet-back');
    const list = h('div.as-list.glass-ui', {},
      title || message ? h('div.as-head', {}, title ? h('b', {}, title) : null, message ? h('span', {}, message) : null) : null,
      ...actions.map((a) => h('button.as-btn.press', { type: 'button', class: a.style || '', onClick: () => close(a.id) }, a.icon ? h('span', { html: icon(a.icon, 20, 2) }) : null, a.label)));
    const cancelBtn = h('button.as-cancel.glass-ui.press', { type: 'button', onClick: () => close(null) }, cancel);
    const wrap = h('div.as', {}, list, cancelBtn);
    host.append(back, wrap);
    if (host === os.layers.modal) host.classList.add('on');
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'forwards' });
    play(wrap, { transform: 'translate3d(0,110%,0)' }, { transform: 'translate3d(0,0,0)' }, SPR.open, { transform: '' });
    back.addEventListener('click', () => close(null));
    function close(id) {
      if (closed) return;
      closed = true;
      back.style.pointerEvents = 'none';
      wrap.style.pointerEvents = 'none';
      if (host === os.layers.modal && [...host.children].every((c) => c.style.pointerEvents === 'none')) host.classList.remove('on');
      sfx('tick');
      back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
      finished(play(wrap, { transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(0,110%,0)' }, SPR.snappy, { transform: 'translate3d(0,110%,0)' })).then(() => {
        back.remove();
        wrap.remove();
        if (host === os.layers.modal && !host.children.length) host.classList.remove('on');
      });
      resolve(id);
    }
  });
}

// ───────────────────────────── Мелкие контролы
export function toggle(checked, onChange) {
  const el = h('button.switch' + (checked ? '.on' : ''), { type: 'button', role: 'switch', 'aria-checked': String(!!checked) }, h('i'));
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const on = !el.classList.contains('on');
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', String(on));
    sfx('toggle'); haptic(8);
    onChange?.(on);
  });
  el.set = (v) => { el.classList.toggle('on', !!v); el.setAttribute('aria-checked', String(!!v)); };
  return el;
}
export function segmented(items, idx = 0, onChange) {
  const el = h('div.seg', { style: { '--n': items.length, '--i': idx } }, h('i.seg-thumb'),
    ...items.map((t, i) => h('button', { type: 'button', class: i === idx ? 'on' : '', onClick: () => set(i, true) }, t)));
  function set(i, emit) {
    el.style.setProperty('--i', i);
    [...el.querySelectorAll('button')].forEach((b, k) => b.classList.toggle('on', k === i));
    if (emit) { sfx('toggle'); haptic(6); onChange?.(i); }
  }
  el.set = (i) => set(i, false);
  return el;
}
export function slider({ value = 0.5, onChange, vertical = false, icon: ic = null, cls = '' } = {}) {
  const fill = h('i.sl-fill');
  const el = h('div.slider' + (vertical ? '.v' : '') + (cls ? '.' + cls : ''), {}, fill, ic ? h('span.sl-ic', { html: icon(ic, 22, 2) }) : null);
  let v = value;
  const paint = () => (fill.style[vertical ? 'height' : 'width'] = `${v * 100}%`);
  paint();
  let rect;
  drag(el, {
    threshold: 0,
    touchAction: 'none',
    onStart: ({ e }) => { rect = el.getBoundingClientRect(); setFrom(e); },
    onMove: ({ e }) => setFrom(e),
  });
  el.addEventListener('pointerdown', (e) => { rect = el.getBoundingClientRect(); setFrom(e); });
  function setFrom(e) {
    v = vertical ? clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1) : clamp((e.clientX - rect.left) / rect.width, 0, 1);
    paint();
    onChange?.(v);
  }
  el.set = (x) => { v = x; paint(); };
  return el;
}
export function avatar(c, size = 40) {
  const ct = typeof c === 'string' ? contactById(c) || { name: c, color: '#8e8e93' } : c || { name: '?', color: '#8e8e93' };
  const words = ct.name.replace(/[+()\d\s-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const ini = words.length ? words.slice(0, 2).map((w) => w[0]).join('').toUpperCase() : '';
  const el = h('div.avatar', { style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.4)}px`, background: `linear-gradient(180deg, color-mix(in srgb, ${ct.color} 62%, #fff), ${ct.color})` } });
  if (ini) el.textContent = ini; else el.innerHTML = icon('User', Math.round(size * 0.55), 2);
  return el;
}
export function searchBar({ placeholder = 'Поиск', onInput, value = '' } = {}) {
  const input = h('input', { type: 'search', placeholder, value, enterkeyhint: 'search' });
  const el = h('label.searchbar', {}, h('span', { html: icon('Search', 17, 2.2) }), input);
  input.addEventListener('input', () => onInput?.(input.value));
  el.input = input;
  return el;
}

// ───────────────────────────── Сгруппированные списки (как в Настройках iOS)
export function group(rows, { header, footer, cls = '' } = {}) {
  return h('section.grp' + (cls ? '.' + cls : ''), {},
    header ? h('div.grp-head', {}, header) : null,
    h('div.grp-body', {}, ...rows.filter(Boolean)),
    footer ? h('div.grp-foot', {}, footer) : null);
}
export function row({ ic, bg = '#8e8e93', title, sub, detail, chevron = false, right, onClick, danger = false, check = false, avatarNode, leftNode } = {}) {
  const el = h('div.row' + (onClick ? '.tap' : '') + (danger ? '.danger' : ''), {},
    avatarNode || leftNode || (ic ? h('div.row-ico', { style: { background: bg }, html: icon(ic, 18, 2.2) }) : null),
    h('div.row-txt', {}, h('div.row-title', {}, title), sub ? h('div.row-sub', {}, sub) : null),
    detail != null ? h('div.row-detail', {}, detail) : null,
    right || null,
    check ? h('span.row-check', { html: icon('Check', 20, 2.8) }) : null,
    chevron ? h('span.row-chev', { html: icon('ChevronRight', 18, 2.4) }) : null);
  if (onClick) el.addEventListener('click', onClick);
  return el;
}
export const emptyState = (ic, title, text) =>
  h('div.empty', {}, h('div.empty-ic', { html: icon(ic, 44, 1.6) }), h('b', {}, title), text ? h('p', {}, text) : null);
