// ═══════════════════════════════════════════════
//  «Разблокирован» — мини-ОС чужого телефона. Точка входа.
// ═══════════════════════════════════════════════
import './styles/base.css';
import './styles/os.css';
import './styles/ui.css';
import './styles/apps.css';

import { os } from './js/core/os.js';
import { S, bus, commit, phoneNow } from './js/state.js';
import { view, raf, sleep, clamp } from './js/util.js';
import { installPress } from './js/gesture.js';
import { unlockAudio } from './js/sfx.js';
import {
  buildLayers, applyTheme, initStatusBar, initIsland, initToasts,
  initNotifications, initBattery, initPower, startClock, preloadAssets,
} from './js/core/system.js';
import { initLock, initPasscode } from './js/core/lock.js';
import { initHome } from './js/core/home.js';
import { initWindows } from './js/core/windows.js';
import { initShade } from './js/core/shade.js';
import { registerApps } from './js/apps/index.js';
import { startEngine } from './js/core/engine.js';
import { PHOTOS_STATIC } from './js/data/phone.js';
import { sceneURI, mapSVG } from './js/data/scene.js';
import { getHealth } from './js/data/health.js';

const stage = document.getElementById('stage');
const screen = document.getElementById('screen');
const device = document.getElementById('device');

/** Управление главным экраном загрузки (#boot-splash), который виден с 0-й миллисекунды */
function connectBootSplash() {
  const el = document.getElementById('boot-splash');
  const fill = document.getElementById('boot-bar-fill');
  const pctEl = document.getElementById('boot-pct');
  const statusEl = document.getElementById('boot-status');
  return {
    set(pct, text) {
      const p = clamp(Math.round(pct), 0, 100);
      if (fill) fill.style.width = `${p}%`;
      if (pctEl) pctEl.textContent = `${p}%`;
      if (text && statusEl) statusEl.textContent = text;
    },
    async done() {
      stage?.classList.add('ready');
      await raf();
      if (!el) return;
      el.classList.add('hide');
      await sleep(500);
      el.remove();
    },
  };
}

/** Декодирование URI картинки в GPU-битмап, чтобы при открытии не было фризов */
function decodeImageURI(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    if (img.decode) img.decode().then(resolve).catch(resolve);
    else { img.onload = resolve; img.onerror = resolve; }
  });
}

/** Подгоняем «устройство» под окно: на десктопе — корпус с масштабом, на телефоне — во весь экран. */
function fit() {
  const iw = window.innerWidth, ih = window.innerHeight;
  const mobile = iw <= 520 || (window.matchMedia('(pointer: coarse)').matches && iw <= 900);
  document.body.classList.toggle('mobile', mobile);
  if (mobile) {
    screen.style.setProperty('--sw', `${iw}px`);
    screen.style.setProperty('--sh', `${ih}px`);
    device.style.transform = '';
    view.scale = 1;
    os.W = iw; os.H = ih;
  } else {
    screen.style.setProperty('--sw', '393px');
    screen.style.setProperty('--sh', '852px');
    const k = Math.min(1, (ih - 40) / (852 + 26), (iw - 24) / (393 + 26));
    device.style.transform = k < 1 ? `scale(${k})` : '';
    view.scale = k;
    os.W = 393; os.H = 852;
  }
  bus.emit('resize');
}

async function boot() {
  const bootStartedAt = performance.now();
  const splash = connectBootSplash();
  splash.set(20, 'Инициализация ядра ОС…');
  await raf();

  fit();
  window.addEventListener('resize', fit);

  // Сброс временных состояний (сохраняем вечную зарядку по подписке до конца сюжета)
  S.locked = true;
  if (S.battery.eternal && !S.flags.storyCompleted) {
    S.battery.charging = true;
    if (S.battery.level <= 0) S.battery.level = 100;
  } else {
    S.battery.charging = false;
    if (S.battery.level <= 0) S.battery.level = 15;
  }
  S.settings.flashlight = false;

  buildLayers(screen);
  registerApps();
  initStatusBar();
  initIsland();
  initToasts();
  initNotifications();
  initBattery();
  initPower();
  initHome();
  initWindows();
  initLock();
  initPasscode();
  initShade();
  applyTheme();
  startClock();
  installPress(screen);

  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  // Лёгкий параллакс обоев за указателем мыши (только десктоп)
  let pxRaf = false;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || pxRaf || S.settings.lowPower || document.body.classList.contains('mobile')) return;
    pxRaf = true;
    const cx = e.clientX, cy = e.clientY;
    requestAnimationFrame(() => {
      pxRaf = false;
      const r = screen.getBoundingClientRect();
      const nx = (cx - (r.left + r.width / 2)) / window.innerWidth;
      const ny = (cy - (r.top + r.height / 2)) / window.innerHeight;
      const wp = screen.querySelector('.wp');
      if (wp) {
        wp.style.setProperty('--px', `${(-nx * 16).toFixed(1)}px`);
        wp.style.setProperty('--py', `${(-ny * 16).toFixed(1)}px`);
      }
    });
  }, { passive: true });

  os.view = 'lock';
  os.resume = 'home';
  os.lock({ silent: true });

  // Честная пошаговая предзагрузка всех текстур, фото, карты и окон приложений
  const steps = [
    ['Декодирование обоев и шрифтов…', () => preloadAssets()],
    ['Генерация векторной карты…', () => { mapSVG(); getHealth(phoneNow()); }],
    ['Кэширование медиатеки…', async () => {
      await Promise.all(PHOTOS_STATIC.map((p) => decodeImageURI(sceneURI(p.kind, p.seed, p.hidden || []))));
    }],
    ...os.appList.map((app) => [
      `Подготовка: ${app.name}…`,
      () => os.prewarmApp?.(app.id),
    ]),
    ['Прогрев графических слоёв…', async () => {
      // Принудительный расчёт стилей предзагруженных окон под загрузочным экраном,
      // чтобы первый тап по любому приложению не вызывал перерасчёт верстки
      void screen.offsetHeight;
      await raf();
    }],
  ];

  for (let i = 0; i < steps.length; i++) {
    const [label, fn] = steps[i];
    const pct = 24 + ((i + 1) / steps.length) * 74;
    splash.set(pct, label);
    await raf();
    try { await fn(); } catch (e) { console.warn(e); }
    await sleep(36);
  }

  // Гарантируем плавное завершение стартовой анимации (минимум ~1.35 с), чтобы не было резкого мигания
  const elapsed = performance.now() - bootStartedAt;
  if (elapsed < 1350) await sleep(1350 - elapsed);

  splash.set(100, 'Система готова');
  await sleep(220);
  await splash.done();

  startEngine();
  commit();

  window.__os = os;
  window.__S = S;
}

boot();
