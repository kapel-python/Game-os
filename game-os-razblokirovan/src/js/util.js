// ───────────────────────────── Утилиты общего назначения
export const view = { scale: 1 };

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const pad = (n) => String(n).padStart(2, '0');
export const uid = () => Math.random().toString(36).slice(2, 9);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const rubber = (x, dim = 300, c = 0.55) => (1 - 1 / ((x * c) / dim + 1)) * dim;
export const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ───────────────────────────── Мини-hyperscript
export function h(sel, props, ...kids) {
  if (props != null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    kids.unshift(props);
    props = null;
  }
  const [tagRaw, ...cls] = sel.split('.');
  const el = document.createElement(tagRaw || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style') {
        if (typeof v === 'string') el.style.cssText += v;
        else for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
      } else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  appendKids(el, kids);
  return el;
}
export function appendKids(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
export const clear = (el) => {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
};
export const html = (str) => {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
};

// ───────────────────────────── Время и даты (по-русски)
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export const MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const DAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
export const DAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtClock = (d) => `${d.getHours()}:${pad(d.getMinutes())}`;
export const fmtHM = (ts) => fmtClock(new Date(ts));
export const fmtLockDate = (d) => cap(`${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`);
export const fmtDM = (ts) => {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};
export const fmtFull = (ts) => {
  const d = new Date(ts);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} г., ${fmtClock(d)}`;
};
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
export const startOfDay = (ts) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
export function dayLabel(ts, now = Date.now()) {
  const diff = Math.round((startOfDay(now) - startOfDay(ts)) / 864e5);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  if (diff > 1 && diff < 7) return cap(DAYS[new Date(ts).getDay()]);
  return fmtDM(ts);
}
export function relTime(ts, now = Date.now()) {
  const m = Math.floor((now - ts) / 60000);
  if (m < 1) return 'сейчас';
  if (m < 60) return `${m} мин. назад`;
  const hh = Math.floor((now - ts) / 3600000);
  if (hh < 24) return `${hh} ч. назад`;
  return dayLabel(ts, now);
}
export function listTime(ts, now = Date.now()) {
  const diff = Math.round((startOfDay(now) - startOfDay(ts)) / 864e5);
  if (diff === 0) return fmtHM(ts);
  if (diff === 1) return 'Вчера';
  if (diff < 7) return DAYS_SHORT[new Date(ts).getDay()];
  const d = new Date(ts);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
}
export const fmtMoney = (n, cur = '₽') => {
  const s = Math.abs(n).toLocaleString('ru-RU', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return `${n < 0 ? '−' : ''}${s} ${cur}`;
};
export const fmtDur = (sec) => `${Math.floor(sec / 60)}:${pad(Math.floor(sec % 60))}`;
export function plural(n, [a, b, c]) {
  const m = Math.abs(n) % 100, d = m % 10;
  if (m > 10 && m < 20) return c;
  if (d > 1 && d < 5) return b;
  return d === 1 ? a : c;
}

// ───────────────────────────── Генератор случайных чисел с seed
export function rng(seed = 1) {
  let a = seed >>> 0 || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────────────────────────── Фирменные кривые iOS 18 / SpringBoard — быстрые, плавные, без «вязкого хвоста»
export const SPR = {
  snappy:    { duration: 260, easing: 'cubic-bezier(0.25, 1, 0.38, 1)' },
  close:     { duration: 410, easing: 'cubic-bezier(0.32, 0.65, 0.28, 1)' },
  closeFast: { duration: 335, easing: 'cubic-bezier(0.25, 0.7, 0.32, 1)' },
  smooth:    { duration: 360, easing: 'cubic-bezier(0.28, 0.85, 0.24, 1)' },
  nav:       { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
  open:      { duration: 460, easing: 'cubic-bezier(0.26, 0.65, 0.25, 1)' },
  bouncy:    { duration: 440, easing: 'cubic-bezier(0.24, 1.24, 0.36, 1)' },
  soft:      { duration: 480, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
};

export function spring() {
  return SPR.smooth;
}

/** Безопасно остановить текущие анимации, сохранив промежуточные стили без рывка */
export function stopAnims(el) {
  el?.getAnimations?.().forEach((a) => {
    try { a.commitStyles?.(); } catch {}
    try { a.cancel(); } catch {}
  });
}

/** Проиграть анимацию на GPU-композиторе и зафиксировать финальное состояние */
export function play(el, from, to, spr = SPR.smooth, final = to) {
  stopAnims(el);
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const a = el.animate([from, to], {
    duration: reduced ? 0 : spr.duration,
    delay: reduced ? 0 : spr.delay || 0,
    easing: spr.easing,
    fill: 'both',
  });
  let cancelled = false;
  const origCancel = a.cancel.bind(a);
  a.cancel = () => { cancelled = true; origCancel(); };
  a.finished.then(() => {
    if (cancelled) return;
    try { if (final) Object.assign(el.style, final); } catch {}
    try { origCancel(); } catch {}
  }).catch(() => {});
  return a;
}
export const finished = (a) => a.finished.catch(() => {});

// Определение rect элемента в координатах экрана ОС (без учёта масштаба устройства)
export function rectIn(el, screen) {
  const r = el.getBoundingClientRect();
  const s = screen.getBoundingClientRect();
  const k = view.scale || 1;
  return { left: (r.left - s.left) / k, top: (r.top - s.top) / k, width: r.width / k, height: r.height / k };
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
export function emitter() {
  const m = new Map();
  return {
    on(e, f) { (m.get(e) || m.set(e, new Set()).get(e)).add(f); return () => m.get(e)?.delete(f); },
    emit(e, ...a) { m.get(e)?.forEach((f) => { try { f(...a); } catch (err) { console.error(err); } }); },
  };
}
