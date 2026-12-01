// Оконный менеджер уровня iOS 18 / HyperOS («TikTok Speed Test Ready»):
// - Независимая параллельная анимация каждого окна: закрытие одного приложения НЕ блокирует мгновенное открытие следующего (0 мс ожидания)
// - Перехват окна прямо в воздухе (mid-air catch & reverse)
// - Чистый морфинг контента в цельную иконку за 95 мс при закрытии (без «залипающего скриншота с цифрой 2»!)
import { os } from './os.js';
import { S, bus, rt, trace } from '../state.js';
import { h, clear, play, finished, SPR, clamp, lerp, rectIn, sleep, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { drag, onTap } from '../gesture.js';
import { sfx, haptic } from '../sfx.js';
import { trigger } from './engine.js';
import { appIconSmall } from './system.js';

const FULL = 'translate3d(0px,0px,0) scale3d(1,1,1)';
let zTop = 10;
let homeScale = 1;
let veil;
let sw = null;

function setIconHidden(appId, hidden) {
  const el =
    os.layers.home.querySelector(`[data-app-icon="${appId}"] .app-icon`) ||
    os.layers.home.querySelector(`[data-app-icon="${appId}"]`);
  if (el) el.style.opacity = hidden ? '0' : '';
}

function restoreAllHomeIcons() {
  os.layers.home.querySelectorAll('[data-app-icon] .app-icon, [data-app-icon]').forEach((el) => {
    if (el.style.opacity === '0') el.style.opacity = '';
  });
}

/** Точная GPU-поза окна ровно в габаритах иконки/виджета (без тяжёлого clip-path) */
function iconPose(rect) {
  const W = os.W || 393, H = os.H || 852;
  const sx = clamp(rect.width / W, 0.12, 0.65);
  const sy = clamp(rect.height / H, 0.06, 0.65);
  return {
    sx,
    sy,
    aspectFix: sx / sy,
    transform: `translate3d(${rect.left.toFixed(1)}px,${rect.top.toFixed(1)}px,0) scale3d(${sx.toFixed(4)},${sy.toFixed(4)},1)`,
  };
}
const centerRect = () => ({ left: os.W / 2 - 30, top: os.H / 2 - 30, width: 60, height: 60 });

// ───────────────────────────── Домашний экран как «подложка»
function homeSet(scale, veilOp) {
  homeScale = scale;
  stopAnims(os.layers.home);
  os.layers.home.style.transform = scale === 1 ? '' : `scale3d(${scale},${scale},1)`;
  veil.style.opacity = String(veilOp);
}
function homeAnim(scale, veilOp, spr = SPR.open) {
  const current = getComputedStyle(os.layers.home).transform;
  const from = current && current !== 'none' ? current : `scale3d(${homeScale},${homeScale},1)`;
  homeScale = scale;
  play(
    os.layers.home,
    { transform: from },
    { transform: `scale3d(${scale},${scale},1)` },
    spr,
    { transform: scale === 1 ? '' : `scale3d(${scale},${scale},1)` }
  );
  const vo = parseFloat(getComputedStyle(veil).opacity || '0');
  stopAnims(veil);
  veil
    .animate([{ opacity: vo }, { opacity: veilOp }], { duration: Math.round(spr.duration * 0.82), easing: 'ease-out', fill: 'forwards' })
    .finished.then(() => {
      veil.style.opacity = String(veilOp);
      veil.getAnimations().forEach((a) => a.cancel());
    })
    .catch(() => {});
}
const homeShow = () => (os.layers.home.style.visibility = 'visible');
const homeHide = () => {
  // Скрываем домашний экран ТОЛЬКО если ни одно окно сейчас не доигрывает полёт закрытия
  const anyClosing = [...os.running.values()].some((w) => w._closing);
  if (!anyClosing && os.view === 'app' && os.current && !os.current._opening) {
    os.layers.home.style.visibility = 'hidden';
  }
};

// ───────────────────────────── Статус-бар зависит от текущего экрана
function refreshStatus() {
  let st = 'light';
  if (os.view === 'app' && os.current) {
    const w = os.current;
    st = w.status || (w.app.statusBar === 'light' ? 'light' : w.app.statusBar === 'dark' ? 'dark' : S.settings.dark ? 'light' : 'dark');
  }
  os.setStatusStyle?.(st);
}

// ───────────────────────────── Окно приложения
function createWindow(app, userOpened = true) {
  const root = h('div.app', { dataset: { app: app.id } });
  const splashGlyph = h('div.win-splash-glyph', { html: icon(app.glyph, 222, 1.9) });
  const splashGloss = h('i.win-splash-gloss');
  const splash = h(
    'div.win-splash',
    { style: { background: app.bg, color: app.fg || '#fff', display: 'none' } },
    splashGlyph,
    splashGloss,
  );
  const bar = h('div.home-bar.in-app');
  const el = h('div.window', { style: { display: 'none' } }, root, splash, bar);
  os.layers.apps.append(el);
  const win = {
    id: app.id, app, el, root, splash, splashGlyph, bar,
    inst: null, last: Date.now(), status: null, userOpened,
    _token: 0, _opening: false, _closing: false,
  };
  const ctx = {
    os, root, win,
    setStatus: (s) => { win.status = s; if (os.current === win) refreshStatus(); },
    close: () => os.goHome(),
  };
  try {
    win.inst = app.mount(root, ctx) || {};
  } catch (e) {
    console.error('mount error', app.id, e);
    win.inst = {};
    root.textContent = 'Ошибка запуска приложения';
  }
  return win;
}

function iconRect(appId) {
  os.homeShowFor?.(appId);
  const prev = os.layers.home.style.transform;
  os.layers.home.style.transform = '';
  const el =
    os.layers.home.querySelector(`[data-app-icon="${appId}"] .app-icon`) ||
    os.layers.home.querySelector(`[data-app-icon="${appId}"]`);
  const r = el ? rectIn(el, os.screen) : centerRect();
  os.layers.home.style.transform = prev;
  return r;
}

// ───────────────────────────── Инициализация и предпрогрев окон
export function initWindows() {
  veil = h('div.home-veil');
  os.layers.home.append(veil);
  os.layers.home.style.visibility = 'hidden';

  os.refreshStatus = refreshStatus;

  /** Предварительный рендер окон на этапе загрузочного экрана */
  os.prewarmApp = (appId) => {
    const app = os.apps[appId];
    if (!app || os.running.has(appId)) return;
    const win = createWindow(app, false);
    os.running.set(appId, win);
  };

  os.killAll = () => {
    restoreAllHomeIcons();
    [...os.running.values()].forEach((w) => {
      w._token++;
      w._opening = false;
      w._closing = false;
      w.userOpened = false;
      stopAnims(w.el);
      stopAnims(w.root);
      stopAnims(w.splash);
      w.splash.style.display = 'none';
      w.root.style.opacity = '';
      w.root.style.pointerEvents = '';
      w.el.style.display = 'none';
      w.el.style.pointerEvents = '';
      w.el.style.transform = '';
      w.el.style.borderRadius = '';
      w.el.classList.remove('sw-win');
    });
    sw = null;
    os.layers.switcher.classList.remove('on');
    os.layers.switcher.style.pointerEvents = '';
    clear(os.layers.switcher);
    os.layers.apps.classList.remove('sw-on');
    os.current = null;
    rt.currentApp = null;
  };

  os.open = async (appId, { intent = null, from = null } = {}) => {
    const app = os.apps[appId];
    if (!app || rt.dead) return;
    if (S.locked) return os.requestUnlock(() => os.open(appId, { intent, from }));
    closeOverlays();

    let win = os.running.get(appId);
    if (os.view === 'app' && os.current === win && !win._closing) {
      win.userOpened = true;
      win.el.style.pointerEvents = 'auto';
      win.root.style.pointerEvents = '';
      win.root.style.opacity = '';
      win.inst.onShow?.({ intent, fresh: false });
      return;
    }

    const fresh = !win || !win.userOpened;
    if (!win) {
      win = createWindow(app, true);
      os.running.set(appId, win);
    }
    win.userOpened = true;
    win.last = Date.now();

    const prevView = os.view;
    const prevWin = os.current;

    if (prevView === 'switcher') {
      await openFromSwitcher(win, intent);
      return;
    }

    const wasMidClose = win._closing && win.el.style.display === 'block';
    const myToken = ++win._token;
    if (prevWin && prevWin !== win && prevWin._opening) {
      prevWin._token++;
      prevWin._opening = false;
      stopAnims(prevWin.el);
      prevWin.el.style.display = 'none';
      setIconHidden(prevWin.id, false);
      prevWin.inst.onHide?.();
    }
    win._closing = false;
    win._opening = true;

    const fromHome = prevView === 'home' || wasMidClose;
    const rect = fromHome ? from || iconRect(appId) : centerRect();
    const isIconLaunch = fromHome && rect.width <= 84;
    const pose = iconPose(rect);

    // Если приложение поймали прямо в полёте закрытия — плавно разворачиваем его из текущей точки в воздухе!
    let startTransform = pose.transform;
    if (wasMidClose) {
      const cs = getComputedStyle(win.el);
      if (cs.transform && cs.transform !== 'none') startTransform = cs.transform;
    }

    os.view = 'app';
    os.current = win;
    rt.currentApp = appId;
    rt.view = 'app';
    refreshStatus();
    sfx('tick');

    if (intent) win.inst.onShow?.({ intent, fresh });

    stopAnims(win.el);
    stopAnims(win.root);
    stopAnims(win.splash);
    stopAnims(win.splashGlyph);

    win.el.style.pointerEvents = 'auto';
    win.root.style.pointerEvents = 'none';
    win.root.style.opacity = '1';
    win.el.style.display = 'block';
    win.el.style.opacity = '1';
    win.el.style.borderRadius = '48px / 92px';
    win.el.style.zIndex = String(++zTop);
    win.bar.style.opacity = '';

    if (isIconLaunch) {
      setIconHidden(appId, true);
      const startSplashOp = wasMidClose ? parseFloat(getComputedStyle(win.splash).opacity || '0.85') : 1;
      win.splash.style.display = 'grid';
      win.splash.style.opacity = String(startSplashOp);
      play(
        win.splashGlyph,
        { transform: `scale3d(1,${pose.aspectFix.toFixed(3)},1)` },
        { transform: 'scale3d(0.78,0.78,1)' },
        { duration: 220, easing: 'cubic-bezier(0.28, 0.84, 0.22, 1)' },
        { transform: '' }
      );
      play(
        win.splash,
        { opacity: startSplashOp },
        { opacity: 0 },
        { duration: 165, delay: wasMidClose ? 0 : 35, easing: 'ease-out' },
        { opacity: '0', display: 'none' }
      );
    } else {
      win.splash.style.display = 'none';
    }

    const a = play(
      win.el,
      { transform: startTransform, opacity: isIconLaunch ? 1 : 0.4 },
      { transform: FULL, opacity: 1 },
      SPR.open,
      { transform: '', opacity: '', borderRadius: '' }
    );

    homeShow();
    if (fromHome) homeAnim(0.93, 0.38, SPR.open);

    setTimeout(() => {
      if (win._token !== myToken) return;
      if (win.root) win.root.style.pointerEvents = '';
      if (!intent) win.inst.onShow?.({ intent: null, fresh });
      trace('open', { app: appId });
      trigger('openApp', { app: appId });
    }, 170);

    await finished(a);
    if (win._token !== myToken) return;
    win._opening = false;
    setIconHidden(appId, false);
    win.splash.style.display = 'none';
    win.root.style.pointerEvents = '';
    win.root.style.opacity = '';
    win.el.style.borderRadius = '';
    if (prevWin && prevWin !== win && !prevWin._closing && os.current !== prevWin) {
      prevWin.el.style.display = 'none';
      prevWin.inst.onHide?.();
    }
    homeHide();
  };

  os.goHome = async ({ fromSwipe = false } = {}) => {
    if (S.locked) return;
    closeOverlays();
    if (os.view === 'home') return;
    if (os.view === 'switcher') return closeSwitcher();

    const win = os.current;
    os.view = 'home';
    rt.view = 'home';
    rt.currentApp = null;
    refreshStatus();
    if (!win) { restoreAllHomeIcons(); homeShow(); homeSet(1, 0); return; }
    os.current = null;

    const myToken = ++win._token;
    win._opening = false;
    win._closing = true;

    const el = win.el;
    // В 0 мс освобождаем клики — пользователь может МГНОВЕННО открыть любое следующее приложение!
    el.style.pointerEvents = 'none';
    win.root.style.pointerEvents = '';

    // Фиксируем текущую позицию окна в воздухе ДО отмены анимаций
    const cs = getComputedStyle(el);
    const curTransform = cs.transform && cs.transform !== 'none' ? cs.transform : FULL;
    const curSplashOp = win.splash.style.display !== 'none' ? parseFloat(getComputedStyle(win.splash).opacity || '0') : 0;

    stopAnims(el);
    stopAnims(win.root);
    stopAnims(win.splash);
    stopAnims(win.splashGlyph);

    el.style.borderRadius = '56px / 116px';
    win.bar.style.opacity = '0';

    homeShow();
    os.snapHomePage?.();
    const rect = iconRect(win.id);
    const pose = iconPose(rect);
    setIconHidden(win.id, true);

    const closeSpr = fromSwipe ? SPR.closeFast : SPR.close;

    // КАК В НАСТОЯЩЕЙ iOS / One UI:
    // Внутренний «скриншот» приложения (например, двойка в Калькуляторе) растворяется за 90 мс,
    // а окно превращается в чистую аккуратную иконку ещё на подлёте к слоту — никаких «залипающих мини-скриншотов»!
    play(
      win.root,
      { opacity: 1 },
      { opacity: 0 },
      { duration: 95, easing: 'ease-out' },
      { opacity: '0' }
    );

    win.splash.style.display = 'grid';
    win.splash.style.opacity = String(curSplashOp);
    play(
      win.splashGlyph,
      { transform: 'scale3d(0.78,0.78,1)' },
      { transform: `scale3d(1,${pose.aspectFix.toFixed(3)},1)` },
      closeSpr,
      { transform: '' }
    );
    play(
      win.splash,
      { opacity: curSplashOp },
      { opacity: 1 },
      { duration: 105, easing: 'ease-out' },
      { opacity: '1' }
    );

    const a = play(
      el,
      { transform: curTransform, opacity: 1 },
      { transform: pose.transform, opacity: 1 },
      closeSpr,
      { display: 'none', transform: '', opacity: '', borderRadius: '' }
    );

    if (homeScale === 1 && parseFloat(veil.style.opacity || '0') < 0.04) homeSet(0.93, 0.36);
    if (os.view === 'home') homeAnim(1, 0, closeSpr);

    sfx('tick');
    win.inst.onHide?.();
    setTimeout(() => trigger('closeApp', { app: win.id }), 80);

    await finished(a);
    if (win._token !== myToken) return;
    win._closing = false;
    setIconHidden(win.id, false);
    win.splash.style.display = 'none';
    win.splash.style.opacity = '';
    win.root.style.opacity = '';
    win.bar.style.opacity = '';
    el.style.display = 'none';
    el.style.transform = '';
    el.style.borderRadius = '';
    homeHide();
  };

  os.goHomeKey = () => {
    if (rt.passcodeOpen) return;
    if (os.view === 'app' || os.view === 'switcher') os.goHome();
    else if (os.view === 'home') os.closeSpotlight?.() || os.homeFirstPage?.();
  };

  /** Каскадный разлёт иконок SpringBoard при разблокировке экрана */
  os.homeEnter = () => {
    restoreAllHomeIcons();
    homeShow();
    os.snapHomePage?.();
    homeSet(1, 0);
    play(
      os.layers.home,
      { transform: 'scale3d(1.05,1.05,1)', opacity: 0.45 },
      { transform: 'scale3d(1,1,1)', opacity: 1 },
      SPR.soft,
      { transform: '', opacity: '' }
    );
    homeScale = 1;
    os.animateHomeIconsIn?.();
  };

  // ── Жест «домой» от нижней полосы (как в настоящем iPhone: свайп вверх = ВСЕГДА домой, удержание пальца = Переключатель окон)
  const zone = h('div.home-zone');
  os.layers.statusbar.append(zone);
  const syncZone = () => (zone.style.display = os.view === 'lock' || rt.passcodeOpen ? 'none' : '');
  bus.on('tick', syncZone);
  bus.on('state', syncZone);

  let mode = null, dragWin = null, holdTimer = null, lastDy = 0;
  const clearHold = () => { clearTimeout(holdTimer); holdTimer = null; };

  drag(zone, {
    axis: 'y',
    threshold: 4,
    onStart: () => {
      clearHold();
      lastDy = 0;
      closeOverlays(true);
      if (os.shadeOpen?.()) { mode = 'shade'; return; }
      if (os.view === 'app' && os.current) {
        mode = 'app';
        dragWin = os.current;
        dragWin._token++;
        dragWin._opening = false;
        const cs = getComputedStyle(dragWin.el);
        const curT = cs.transform && cs.transform !== 'none' ? cs.transform : FULL;
        stopAnims(dragWin.el);
        stopAnims(dragWin.splash);
        setIconHidden(dragWin.id, false);
        dragWin.splash.style.display = 'none';
        dragWin.root.style.pointerEvents = '';
        dragWin.root.style.opacity = '1';
        dragWin.el.style.transform = curT;
        dragWin.el.style.borderRadius = '42px';
        homeShow();
        homeSet(0.93, 0.36);
      } else if (os.view === 'home') mode = 'home';
      else if (os.view === 'switcher') mode = 'switcher';
      else mode = null;
    },
    onMove: ({ dx, dy }) => {
      lastDy = dy;
      if (mode !== 'app' || !dragWin) return;
      const p = clamp(-dy / 320, 0, 1.25);
      const s = 1 - 0.5 * Math.min(p, 1) - (p > 1 ? (p - 1) * 0.1 : 0);
      const W = os.W, H = os.H;
      const cx = W / 2 + dx * 0.85, cy = H / 2 + dy * 0.45;
      dragWin.el.style.transform = `translate3d(${(cx - (W * s) / 2).toFixed(1)}px,${(cy - (H * s) / 2).toFixed(1)}px,0) scale3d(${s.toFixed(4)},${s.toFixed(4)},1)`;
      const pp = Math.min(p, 1);
      homeSet(lerp(0.93, 1, pp), lerp(0.36, 0, pp));

      // Как на настоящем iPhone: если свайпнули вверх и задержали палец на месте 260 мс — плавно открываем Переключатель окон!
      clearHold();
      if (dy < -75) {
        holdTimer = setTimeout(() => {
          if (mode === 'app' && dragWin && lastDy < -75) {
            haptic(12);
            mode = 'switched';
            dragWin = null;
            openSwitcher(true);
          }
        }, 260);
      }
    },
    onEnd: ({ dy, vy, idleMs = 0, cancelled }) => {
      clearHold();
      if (mode === 'switched') { mode = null; dragWin = null; return; }
      if (mode === 'shade') { os.closeShades?.(); mode = null; return; }
      if (mode === 'app' && dragWin) {
        const w = dragWin;
        // Если пользователь явно поднял и задержал палец перед отпусканием — Переключатель, а любой обычный свайп вверх = мгновенное закрытие Домой!
        if (!cancelled && dy < -80 && idleMs > 190 && Math.abs(vy) < 120) {
          openSwitcher(true);
        } else if (!cancelled && (vy < -180 || dy < -34)) {
          os.goHome({ fromSwipe: true });
        } else {
          const myToken = ++w._token;
          const from = { transform: w.el.style.transform || FULL };
          const a = play(w.el, from, { transform: FULL }, SPR.snappy, { transform: '', borderRadius: '' });
          homeAnim(0.93, 0.36, SPR.snappy);
          finished(a).then(() => { if (w._token === myToken) homeHide(); });
        }
      } else if (mode === 'home' && !cancelled) {
        const activeCount = [...os.running.values()].filter((w) => w.userOpened).length;
        if (dy < -48 && Math.abs(vy) < 950 && activeCount) openSwitcher();
      } else if (mode === 'switcher' && !cancelled) {
        if (dy < -32) os.goHome();
      }
      mode = null; dragWin = null;
    },
  });
  // Быстрый тап прямо по нижней полоске Home Bar тоже мгновенно сворачивает приложение
  onTap(zone, (ev) => {
    const r = os.screen.getBoundingClientRect();
    const relX = (ev.clientX - r.left) / (r.width || 393);
    if (relX > 0.25 && relX < 0.75 && (os.view === 'app' || os.view === 'switcher')) {
      os.goHome({ fromSwipe: true });
    }
  }, { slop: 12 });
  initSwitcherGestures();
}

function closeOverlays(soft) {
  os.closeSpotlight?.();
  if (!soft) os.closeShades?.();
}

// ───────────────────────────── Переключатель приложений
function cardMetrics() {
  const W = os.W, H = os.H;
  const cardW = W * 0.62, s = cardW / W;
  return { W, H, cardW, s, step: cardW + 26, ch: H * s };
}
function layoutSwitcher() {
  if (!sw) return;
  const { W, H, cardW, s, step, ch } = cardMetrics();
  sw.list.forEach((win, i) => {
    const tx = (W - cardW) / 2 - i * step + sw.scrollX;
    const ty = (H - ch) / 2 - 18 + (win._dy || 0);
    win.el.style.transform = `translate3d(${tx}px,${ty}px,0) scale3d(${s},${s},1)`;
    win.el.style.borderRadius = `${Math.round(34 / s)}px`;
    win.el.style.opacity = win._gone ? '0' : '1';
    const c = sw.cards[i];
    c.style.width = `${cardW}px`;
    c.style.height = `${ch}px`;
    c.style.transform = `translate3d(${tx}px,${ty}px,0)`;
  });
}
const swTransition = 'transform var(--sp-open-d) var(--sp-open), opacity .22s ease';
function swAnim(on) {
  if (!sw) return;
  sw.list.forEach((w, i) => { w.el.style.transition = on ? swTransition : 'none'; sw.cards[i].style.transition = on ? swTransition : 'none'; });
}

function springScroll(from, to, v0) {
  const id = ++sw.animId;
  let x = from, v = v0, last = performance.now();
  const k = 260, c = 30;
  const step = (now) => {
    if (!sw || sw.animId !== id) return;
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    v += (-k * (x - to) - c * v) * dt;
    x += v * dt;
    sw.scrollX = x;
    layoutSwitcher();
    if (Math.abs(x - to) < 0.3 && Math.abs(v) < 4) { sw.scrollX = to; layoutSwitcher(); return; }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function openSwitcher(fromDrag) {
  restoreAllHomeIcons();
  const activeList = [...os.running.values()].filter((w) => w.userOpened);
  if (!activeList.length) { os.goHome(); return; }
  const wasApp = os.view === 'app' ? os.current : null;
  const list = activeList.sort((a, b) => (b === wasApp ? 1 : 0) - (a === wasApp ? 1 : 0) || b.last - a.last);
  if (wasApp && list.includes(wasApp)) { list.splice(list.indexOf(wasApp), 1); list.unshift(wasApp); }

  os.view = 'switcher';
  rt.view = 'switcher';
  rt.currentApp = null;
  os.current = null;
  refreshStatus();
  sfx('tick');

  const layer = os.layers.switcher;
  clear(layer);
  layer.style.pointerEvents = 'auto';
  layer.classList.add('on');
  homeShow(); homeSet(1, 0);
  os.layers.apps.classList.add('sw-on');

  const cards = list.map((win) => {
    const c = h('div.sw-card', {}, h('div.sw-label', {}, appIconSmall(win.id, 26), h('span', {}, win.app.name)));
    layer.append(c);
    return c;
  });
  sw = { list, cards, scrollX: 0, animId: 0, root: layer };

  const starts = new Map();
  list.forEach((win, i) => {
    win._token++;
    win._opening = false;
    win._closing = false;
    win.splash.style.display = 'none';
    win.root.style.opacity = '';
    win.bar.style.opacity = '';
    win.el.classList.add('sw-win');
    win.el.style.zIndex = String(10 + list.length - i);
    if (win.el.style.display === 'block') {
      starts.set(win, { transform: fromDrag && win.el.style.transform ? win.el.style.transform : FULL });
    } else {
      win.el.style.display = 'block';
    }
  });
  swAnim(false);
  layoutSwitcher();
  list.forEach((win) => {
    const st = starts.get(win);
    if (st) win.el.style.transform = st.transform;
    else win.el.style.opacity = '0';
  });
  void layer.offsetWidth;
  swAnim(true);
  layoutSwitcher();

  cards.forEach((c, i) => {
    const win = list[i];
    c.addEventListener('click', () => os.open(win.id));
    drag(c, {
      axis: 'y',
      onStart: () => { swAnim(false); sw.animId++; },
      onMove: ({ dy }) => {
        win._dy = Math.min(dy, 40);
        layoutSwitcher();
        win.el.style.opacity = String(clamp(1 + win._dy / 420, 0.3, 1));
      },
      onEnd: ({ dy, vy, cancelled }) => {
        if (!sw) return;
        swAnim(true);
        if (!cancelled && (dy < -95 || vy < -500)) dismissCard(win);
        else { win._dy = 0; layoutSwitcher(); }
      },
    });
  });
}

function initSwitcherGestures() {
  const layer = os.layers.switcher;
  let startScroll = 0;
  drag(layer, {
    axis: 'x',
    shouldStart: () => !!sw,
    onStart: () => { swAnim(false); sw.animId++; startScroll = sw.scrollX; },
    onMove: ({ dx }) => {
      if (!sw) return;
      const max = (sw.list.length - 1) * cardMetrics().step;
      let v = startScroll + dx;
      if (v < 0) v = -Math.pow(-v, 0.78);
      else if (v > max) v = max + Math.pow(v - max, 0.78);
      sw.scrollX = v;
      layoutSwitcher();
    },
    onEnd: ({ vx, cancelled }) => {
      if (!sw) return;
      if (cancelled) vx = 0;
      const { step } = cardMetrics();
      const max = (sw.list.length - 1) * step;
      const target = clamp(Math.round((sw.scrollX + vx * 0.28) / step) * step, 0, max);
      swAnim(false);
      springScroll(sw.scrollX, target, vx * 0.6);
    },
  });
  layer.addEventListener('click', (e) => { if (e.target === layer && os.view === 'switcher') os.goHome(); });
}
os.openSwitcher = () => openSwitcher();

async function dismissCard(win) {
  if (!sw) return;
  const i = sw.list.indexOf(win);
  win._gone = true;
  win.el.style.transition = 'transform .26s cubic-bezier(.4,0,.8,.3), opacity .2s ease';
  win.el.style.opacity = '0';
  win._dy = -os.H;
  layoutSwitcher();
  sfx('tick');
  const s = sw;
  setTimeout(() => {
    if (sw !== s) return;
    win.userOpened = false;
    win.el.classList.remove('sw-win');
    win.el.style.cssText = 'display:none';
    win._dy = 0; win._gone = false;
    win.inst?.onHide?.();

    const card = s.cards[i];
    card.remove();
    s.list.splice(i, 1);
    s.cards.splice(i, 1);
    if (!s.list.length) { closeSwitcher(); return; }
    s.scrollX = clamp(s.scrollX, 0, (s.list.length - 1) * cardMetrics().step);
    swAnim(true);
    layoutSwitcher();
  }, 230);
}

async function openFromSwitcher(win, intent) {
  const s = sw;
  sw = null;
  // Мгновенно отключаем перехват событий у слоя переключателя!
  os.layers.switcher.style.pointerEvents = 'none';
  os.layers.switcher.classList.remove('on');

  os.view = 'app';
  os.current = win;
  rt.currentApp = win.id;
  rt.view = 'app';
  refreshStatus();
  sfx('tick');
  s.cards.forEach((c) => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }));
  s.list.forEach((w) => {
    w.el.style.transition = swTransition;
    if (w !== win) w.el.style.opacity = '0';
  });
  const el = win.el;
  el.style.pointerEvents = 'auto';
  win.root.style.pointerEvents = '';
  win.root.style.opacity = '';
  el.style.zIndex = String(++zTop);
  el.style.transform = FULL;
  el.style.borderRadius = '';
  os.layers.apps.classList.remove('sw-on');
  win.inst.onShow?.({ intent, fresh: false });
  trace('open', { app: win.id });
  trigger('openApp', { app: win.id });
  await sleep(SPR.open.duration);
  s.list.forEach((w) => {
    if (sw?.list.includes(w)) return;
    w.el.classList.remove('sw-win');
    w.el.style.transition = '';
    w.el.style.opacity = '';
    w._dy = 0; w._gone = false;
    if (w !== win && os.current !== w && !w._closing) {
      w.el.style.display = 'none';
      w.el.style.transform = '';
      w.el.style.borderRadius = '';
      w.inst.onHide?.();
    }
  });
  if (os.current === win) el.style.transform = '';
  homeHide();
  if (!sw) {
    clear(os.layers.switcher);
    os.layers.switcher.style.pointerEvents = '';
  }
}

async function closeSwitcher() {
  const s = sw;
  if (!s) { os.view = 'home'; return; }
  sw = null;
  // В 0 мс освобождаем экран, чтобы домашние иконки сразу реагировали с 1-го касания!
  os.layers.switcher.style.pointerEvents = 'none';
  os.layers.switcher.classList.remove('on');

  os.view = 'home';
  rt.view = 'home';
  os.layers.apps.classList.remove('sw-on');
  refreshStatus();
  if (os.view === 'home') { homeShow(); homeSet(1, 0); os.snapHomePage?.(); }

  s.cards.forEach((c) => c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }));
  s.list.forEach((w) => {
    w.el.style.transition = 'transform .24s cubic-bezier(.24,1,.36,1), opacity .18s ease';
    w.el.style.opacity = '0';
    w.el.style.transform = `${w.el.style.transform} scale(.86)`;
  });
  await sleep(245);
  s.list.forEach((w) => {
    if (os.current === w || w._opening || sw?.list.includes(w)) return;
    w.el.classList.remove('sw-win');
    w.el.style.cssText = 'display:none';
    w._dy = 0; w._gone = false;
    w.inst.onHide?.();
  });
  if (!sw) {
    clear(os.layers.switcher);
    os.layers.switcher.style.pointerEvents = '';
  }
}
