import { view } from './util.js';
import { unlockAudio } from './sfx.js';

// Отслеживаем ТОЛЬКО конкретные pointerId, которые реально перешли в drag,
// чтобы завершение свайпа «Домой» никогда не блокировало следующий быстрый тап по новой иконке!
const draggedPointers = new Set();
let lastSameElementDragAt = 0;
export const wasJustDragged = () => performance.now() - lastSameElementDragAt < 45;

// Разблокировка WebAudio строго по первому реальному пользовательскому жесту
let gestureHooked = false;
function ensureGestureUnlock() {
  if (gestureHooked || typeof window === 'undefined') return;
  gestureHooked = true;
  const once = () => {
    unlockAudio();
    window.removeEventListener('pointerdown', once, true);
    window.removeEventListener('keydown', once, true);
  };
  window.addEventListener('pointerdown', once, true);
  window.addEventListener('keydown', once, true);
}
ensureGestureUnlock();

/**
 * Перехватывает ровно один отложенный синтетический click браузера (45–80 мс после pointerup на тач-экранах),
 * чтобы он НЕ пробивал сквозь только что открывшееся окно приложения, шторку или модалку.
 */
export function suppressTrailingClick(clientX, clientY, windowMs = 340) {
  const armedAt = performance.now();
  const stop = (ev) => {
    if (!ev.isTrusted) return;
    const age = performance.now() - armedAt;
    const dist = Math.hypot((ev.clientX || 0) - clientX, (ev.clientY || 0) - clientY);
    if (age < windowMs && dist < 44) {
      ev.stopImmediatePropagation();
      ev.stopPropagation();
      ev.preventDefault();
    }
    window.removeEventListener('click', stop, true);
  };
  window.addEventListener('click', stop, true);
  setTimeout(() => window.removeEventListener('click', stop, true), windowMs + 20);
}

/**
 * Универсальный drag-жест на pointer events.
 */
export function drag(el, opts = {}) {
  const { axis = null, threshold = 10, shouldStart, onStart, onMove, onEnd } = opts;
  el.style.touchAction = opts.touchAction || (axis === 'x' ? 'pan-y' : axis === 'y' ? 'pan-x' : 'none');

  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || (opts.mouse === false && e.pointerType === 'mouse')) return;
    if (shouldStart && !shouldStart(e)) return;
    const id = e.pointerId;
    const sx = e.clientX, sy = e.clientY;
    const effThreshold = typeof threshold === 'function' ? threshold(e) : threshold;
    let started = false, lx = sx, ly = sy, lt = performance.now(), vx = 0, vy = 0;
    const k = () => view.scale || 1;

    const info = (ev, extra) => ({
      dx: (ev.clientX - sx) / k(),
      dy: (ev.clientY - sy) / k(),
      vx,
      vy,
      x0: sx,
      y0: sy,
      heldMs: performance.now() - lt,
      e: ev,
      ...extra,
    });

    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const dx = (ev.clientX - sx) / k(), dy = (ev.clientY - sy) / k();
      if (!started) {
        if (Math.hypot(dx, dy) < effThreshold) return;
        if ((axis === 'x' && Math.abs(dy) > Math.abs(dx) * 1.15) || (axis === 'y' && Math.abs(dx) > Math.abs(dy) * 1.15)) {
          return cleanup();
        }
        started = true;
        draggedPointers.add(id);
        setTimeout(() => draggedPointers.delete(id), 1000);
        try { el.setPointerCapture(id); } catch {}
        onStart?.(info(ev));
      }
      const now = performance.now();
      const dt = Math.max(1, now - lt);
      vx = vx * 0.55 + (((ev.clientX - lx) / k()) / dt) * 1000 * 0.45;
      vy = vy * 0.55 + (((ev.clientY - ly) / k()) / dt) * 1000 * 0.45;
      lx = ev.clientX; ly = ev.clientY; lt = now;
      onMove?.(info(ev));
    };

    const up = (ev) => {
      if (ev.pointerId !== id) return;
      const wasStarted = started;
      const idleMs = performance.now() - lt;
      if (idleMs > 120) { vx = 0; vy = 0; }
      cleanup();
      if (wasStarted) {
        lastSameElementDragAt = performance.now();
        try { if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id); } catch {}
        suppressTrailingClick(ev.clientX, ev.clientY, 140);
        onEnd?.(info(ev, { idleMs, cancelled: ev.type === 'pointercancel' }));
        setTimeout(() => draggedPointers.delete(id), 30);
      }
    };

    function cleanup() {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

/**
 * Надёжный мгновенный тап с защитой от промахов при быстром переборе иконок:
 * - прощает естественный сдвиг подушечки большого пальца (до 26px или внутри границ самой кнопки);
 * - НИКОГДА не блокируется прошлым свайпом закрытия предыдущего приложения;
 * - гасит отложенный синтетический click браузера, чтобы он не нажимал кнопки внутри открывшегося окна.
 */
export function onTap(el, fn, { slop = 26, onLongPress = null, longMs = 480 } = {}) {
  let activeId = null, sx = 0, sy = 0, moved = false, lpFired = false, lpTimer = null, lastPointerTapAt = 0;

  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    activeId = e.pointerId;
    sx = e.clientX;
    sy = e.clientY;
    moved = false;
    lpFired = false;
    clearTimeout(lpTimer);
    if (onLongPress) {
      lpTimer = setTimeout(() => {
        if (activeId !== null && !moved && !draggedPointers.has(activeId)) {
          lpFired = true;
          lastPointerTapAt = performance.now();
          onLongPress(e);
        }
      }, longMs);
    }
    const k = () => view.scale || 1;
    const onMove = (ev) => {
      if (ev.pointerId !== activeId) return;
      if (draggedPointers.has(ev.pointerId)) {
        moved = true;
        clearTimeout(lpTimer);
        return;
      }
      const dist = Math.hypot((ev.clientX - sx) / k(), (ev.clientY - sy) / k());
      if (dist > 12) clearTimeout(lpTimer);
      if (dist > slop) {
        // Даже если палец сместился чуть сильнее, но всё ещё находится на самой кнопке — не сбрасываем тап, пока не начался реальный свайп страницы!
        const r = el.getBoundingClientRect();
        const inside = ev.clientX >= r.left - 8 && ev.clientX <= r.right + 8 && ev.clientY >= r.top - 8 && ev.clientY <= r.bottom + 8;
        if (!inside || dist > slop * 1.45) moved = true;
      }
    };
    const onUp = (ev) => {
      if (ev.pointerId !== activeId) return;
      const pid = activeId;
      const wasDragged = draggedPointers.has(pid);
      activeId = null;
      clearTimeout(lpTimer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (lpFired) {
        suppressTrailingClick(ev.clientX, ev.clientY, 380);
        return;
      }
      if (ev.type === 'pointerup' && !moved && !wasDragged && pid === ev.pointerId) {
        lastPointerTapAt = performance.now();
        suppressTrailingClick(ev.clientX, ev.clientY, 340);
        fn(ev);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });

  // Fallback для клавиатуры (Enter / Space) или программного .click()
  el.addEventListener('click', (e) => {
    if (performance.now() - lastPointerTapAt < 380 || lpFired) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    fn(e);
  });
}

/** Долгое нажатие (для контекстных действий внутри списков). */
export function longPress(el, cb, ms = 450) {
  let cancelActive = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || cancelActive) return;
    const id = e.pointerId, sx = e.clientX, sy = e.clientY;
    const cancel = () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      cancelActive = null;
    };
    const move = (ev) => {
      if (ev.pointerId === id && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 14) cancel();
    };
    const end = (ev) => { if (ev.pointerId === id) cancel(); };
    const timer = setTimeout(() => { cancel(); if (el.isConnected) cb(e); }, ms);
    cancelActive = cancel;
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}

/**
 * Тактильный отклик .press без синтетических дублирующих setTimeout-кликов.
 */
export function installPress(root) {
  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const pressEl = e.target.closest?.('.press');
    if (!pressEl) return;
    pressEl.classList.add('is-pressed');
    const pid = e.pointerId;
    const off = (ev) => {
      if (ev.pointerId !== pid) return;
      pressEl.classList.remove('is-pressed');
      window.removeEventListener('pointerup', off);
      window.removeEventListener('pointercancel', off);
    };
    window.addEventListener('pointerup', off);
    window.addEventListener('pointercancel', off);
  });

  // Световой блик .glass только для мыши на десктопе
  let rafPending = false;
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || rafPending) return;
    const g = e.target.closest?.('.glass');
    if (!g) return;
    rafPending = true;
    const cx = e.clientX, cy = e.clientY;
    requestAnimationFrame(() => {
      rafPending = false;
      const r = g.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        g.style.setProperty('--mx', `${((cx - r.left) / r.width) * 100}%`);
        g.style.setProperty('--my', `${((cy - r.top) / r.height) * 100}%`);
      }
    });
  }, { passive: true });
}
