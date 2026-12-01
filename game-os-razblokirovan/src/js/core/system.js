// Системные службы: слои экрана, статус-бар, Dynamic Island, уведомления, батарея, сон/пробуждение, яркость.
import { os } from './os.js';
import { S, bus, rt, commit, save, phoneNow, trace, setFlag } from '../state.js';
import { h, uid, clamp, SPR, play, relTime, fmtClock, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { drag } from '../gesture.js';
import { sfx, haptic, unlockAudio } from '../sfx.js';
import { trigger } from './engine.js';
import { alertDialog } from '../ui/components.js';
import wallLiquid from '../../assets/wall-liquid.jpg';
import wallNight from '../../assets/wall-night.jpg';

export const WALLPAPERS = [
  { id: 'liquid', name: 'Жидкое стекло' },
  { id: 'night', name: 'Ночная набережная' },
  { id: 'aurora', name: 'Аврора' },
  { id: 'sunset', name: 'Закат' },
  { id: 'graphite', name: 'Графит' },
];

const LAYERS = ['wallpaper', 'home', 'apps', 'switcher', 'spotlight', 'lock', 'shade', 'cc', 'passcode', 'modal', 'statusbar', 'banners', 'island', 'toasts', 'torch', 'dim', 'off'];

/** Честное отображение процента заряда: каждый 1% идёт строго равномерно вплоть до 0% */
export const displayBatteryPct = (lvl = S.battery.level) => (lvl <= 0 ? 0 : Math.min(100, Math.ceil(lvl)));

export async function preloadAssets() {
  const urls = [wallLiquid, wallNight];
  await Promise.all(urls.map((src) => new Promise((res) => {
    const img = new Image();
    img.src = src;
    if (img.decode) img.decode().then(res).catch(res);
    else { img.onload = res; img.onerror = res; }
  })));
  if (document.fonts?.ready) {
    try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 600))]); } catch {}
  }
}

export function buildLayers(screen) {
  os.screen = screen;
  screen.style.setProperty('--img-liquid', `url(${wallLiquid})`);
  screen.style.setProperty('--img-night', `url(${wallNight})`);
  const sp = (n, s) => { screen.style.setProperty(`--sp-${n}`, s.easing); screen.style.setProperty(`--sp-${n}-d`, `${s.duration}ms`); };
  Object.entries(SPR).forEach(([k, v]) => sp(k, v));
  for (const id of LAYERS) {
    const el = h('div.layer', { id: `L-${id}` });
    screen.append(el);
    os.layers[id] = el;
  }
  os.layers.wallpaper.append(
    h('div.wp', {}, h('div.wp-blobs', {}, h('i'), h('i'), h('i'), h('i')), h('div.wp-shade'))
  );
  os.layers.torch.append(h('div.torch-glow'));

  os.createBootLoader = (offLayer) => {
    offLayer.style.transition = 'none';
    offLayer.classList.add('on');
    const barFill = h('i');
    const pctEl = h('span.boot-pct', {}, '0%');
    const statusEl = h('div.boot-status', {}, 'Инициализация системы…');
    const loader = h('div.boot', {},
      h('div.boot-logo-wrap', {},
        h('div.boot-ring'),
        h('div.boot-orb'),
      ),
      h('div.boot-name', {}, 'Разблокирован'),
      h('div.boot-sub', {}, 'Mobile OS Simulation'),
      h('div.boot-bar-wrap', {},
        h('div.boot-bar', {}, barFill),
        h('div.boot-meta', {}, statusEl, pctEl),
      ),
    );
    offLayer.replaceChildren(loader);
    void offLayer.offsetWidth;
    offLayer.style.transition = '';
    return {
      update(pct, label) {
        const p = clamp(Math.round(pct), 0, 100);
        barFill.style.width = `${p}%`;
        pctEl.textContent = `${p}%`;
        if (label) statusEl.textContent = label;
      },
      async finish() {
        const a = offLayer.animate(
          [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.03)' }],
          { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }
        );
        await a.finished.catch(() => {});
        offLayer.classList.remove('on');
        offLayer.replaceChildren();
        offLayer.getAnimations().forEach((x) => x.cancel());
      },
    };
  };
}

export function applyTheme() {
  const st = S.settings;
  os.screen.dataset.theme = st.dark ? 'dark' : 'light';
  os.screen.dataset.wp = st.wallpaper;
  os.screen.classList.toggle('lowpower', !!st.lowPower);
  os.screen.classList.toggle('text-big', !!st.textBig);
  os.layers.dim.style.opacity = String((1 - st.brightness) * 0.72);
  os.layers.torch.classList.toggle('on', !!st.flashlight);
  os.screen.querySelector('.wp').dataset.wp = st.wallpaper;
  updateStatusBar();
}

// ───────────────────────────── Статус-бар
let sb;
const sigSVG = `<svg width="17" height="11" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="currentColor"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="currentColor"/><rect x="10" y="3" width="3" height="9" rx="1" fill="currentColor"/><rect x="15" y="0" width="3" height="12" rx="1" fill="currentColor"/></svg>`;
export function initStatusBar() {
  sb = h('div.sb.light', {},
    h('div.sb-l', {}, h('span.sb-time')),
    h('div.sb-c'),
    h('div.sb-r', {}, h('span.sb-sig', { html: sigSVG }), h('span.sb-net'), h('span.sb-batt', {}, h('i.fill'), h('b'), h('em'))),
  );
  os.layers.statusbar.append(sb);
  os.setStatusStyle = (s) => { sb.classList.toggle('light', s === 'light'); sb.classList.toggle('dark', s === 'dark'); };
  bus.on('tick', updateStatusBar);
  bus.on('battery', updateStatusBar);
  bus.on('state', updateStatusBar);
}
let lastSbNetSig = '', lastSbBattSig = '', lastSbTime = '';
function updateStatusBar() {
  if (!sb) return;
  const st = S.settings, b = S.battery;
  const tStr = fmtClock(new Date(phoneNow()));
  if (tStr !== lastSbTime) {
    lastSbTime = tStr;
    sb.querySelector('.sb-time').textContent = tStr;
  }
  const noCell = st.airplane || !st.cellular;
  const netSig = `${noCell ? 1 : 0}|${st.airplane ? 1 : 0}|${st.wifi ? 1 : 0}`;
  if (netSig !== lastSbNetSig) {
    lastSbNetSig = netSig;
    const sig = sb.querySelector('.sb-sig'), net = sb.querySelector('.sb-net');
    sig.style.display = noCell ? 'none' : '';
    net.innerHTML = st.airplane ? icon('Plane', 14, 2.4) : st.wifi ? icon('Wifi', 15, 2.4) : '';
  }
  const lvl = displayBatteryPct(b.level);
  const battSig = `${lvl}|${b.charging ? 1 : 0}|${st.lowPower ? 1 : 0}`;
  if (battSig !== lastSbBattSig) {
    lastSbBattSig = battSig;
    const bt = sb.querySelector('.sb-batt');
    bt.classList.toggle('low', lvl <= 20 && !b.charging);
    bt.classList.toggle('lp', !!st.lowPower && !b.charging && lvl > 20);
    bt.classList.toggle('chg', !!b.charging);
    bt.querySelector('.fill').style.width = `${clamp(lvl, 5, 100)}%`;
    bt.querySelector('b').textContent = lvl;
    bt.querySelector('em').innerHTML = b.charging ? icon('Zap', 8, 3, 'fill') : '';
  }
}

// ───────────────────────────── Dynamic Island (компактный как на iPhone + анимация ГС)
const ISL_W = 94, ISL_H = 26, ISL_R = 14;

export function initIsland() {
  const el = h('div.island', {}, h('div.island-in'), h('div.island-live'));
  os.layers.island.append(el);
  let timer, contentTimer, live = null;
  const inner = el.querySelector('.island-in');
  const liveEl = el.querySelector('.island-live');

  const apply = (w, hh, r) => {
    el.style.width = `${w}px`;
    el.style.height = `${hh}px`;
    el.style.borderRadius = `${r}px`;
  };
  apply(ISL_W, ISL_H, ISL_R);

  const compact = () => {
    inner.style.opacity = '0';
    el.classList.remove('open');
    if (live) {
      el.classList.add('has-live');
      apply(live.w || 148, 28, 15);
      liveEl.style.opacity = '1';
      liveEl.style.transform = 'scale(1)';
      el.onclick = live.onClick || (() => os.open('voice'));
    } else {
      el.classList.remove('has-live');
      liveEl.style.opacity = '0';
      liveEl.style.transform = 'scale(.78)';
      apply(ISL_W, ISL_H, ISL_R);
      el.onclick = null;
    }
    contentTimer = setTimeout(() => inner.replaceChildren(), 240);
  };

  // Свайп вниз по Dynamic Island открывает Центр уведомлений
  drag(el, {
    axis: 'y',
    threshold: 8,
    onEnd: ({ dy, vy }) => {
      if (dy > 28 || vy > 240) os.openShadePanel?.('nc');
    },
  });

  os.island = {
    show(node, { w = 236, hh = 48, ms = 2800, onClick } = {}) {
      clearTimeout(timer);
      clearTimeout(contentTimer);
      liveEl.style.opacity = '0';
      liveEl.style.transform = 'scale(.8)';
      inner.style.opacity = '0';
      inner.replaceChildren(node);
      el.classList.add('open');
      apply(w, hh, Math.min(26, hh / 2));
      el.onclick = onClick ? () => { onClick(); compact(); } : () => compact();
      setTimeout(() => (inner.style.opacity = '1'), 90);
      if (ms) timer = setTimeout(compact, ms);
    },
    hide: compact,
    /** Индикатор активности (например, воспроизведение ГС / диктофона) с плавным появлением и исчезновением */
    live(data) {
      const hadLive = !!live;
      live = data;
      if (data) {
        liveEl.replaceChildren(data.node);
        if (!el.classList.contains('open')) {
          el.classList.add('has-live');
          apply(data.w || 148, 28, 15);
          play(
            el,
            { transform: 'translateX(-50%) scale(.86)' },
            { transform: 'translateX(-50%) scale(1)' },
            SPR.bouncy,
            { transform: 'translateX(-50%)' }
          );
          liveEl.style.opacity = '1';
          liveEl.style.transform = 'scale(1)';
          el.onclick = data.onClick || (() => os.open('voice'));
        }
      } else if (hadLive) {
        liveEl.style.opacity = '0';
        liveEl.style.transform = 'scale(.72)';
        if (!el.classList.contains('open')) {
          el.classList.remove('has-live');
          apply(ISL_W, ISL_H, ISL_R);
          play(
            el,
            { transform: 'translateX(-50%) scale(1.06)' },
            { transform: 'translateX(-50%) scale(1)' },
            SPR.smooth,
            { transform: 'translateX(-50%)' }
          );
          el.onclick = null;
        }
        setTimeout(() => { if (!live) liveEl.replaceChildren(); }, 240);
      }
    },
  };
}

// ───────────────────────────── Тосты
export function initToasts() {
  os.toast = (text, ic) => {
    const t = h('div.toast.glass', { html: `${ic ? icon(ic, 18, 2.2) : ''}<span></span>` });
    t.querySelector('span').textContent = text;
    os.layers.toasts.append(t);
    play(t, { transform: 'translateY(-30px) scale(.85)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }, SPR.bouncy);
    setTimeout(() => {
      const a = t.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-14px) scale(.92)' }], { duration: 240, fill: 'forwards' });
      a.finished.then(() => t.remove()).catch(() => t.remove());
    }, 2200);
  };
}

// ───────────────────────────── Уведомления
export function appIconSmall(appId, size = 38) {
  const app = os.apps[appId];
  const el = h('div.app-icon.sm', { style: { width: `${size}px`, height: `${size}px`, background: app?.bg || '#555', color: app?.fg || '#fff' } });
  el.innerHTML = app ? icon(app.glyph, Math.round(size * 0.55), 2) : '';
  return el;
}
export function notifCard(n, { onOpen, onClear } = {}) {
  const el = h('div.ncard', {},
    appIconSmall(n.app),
    h('div.ncard-txt', {},
      h('div.ncard-top', {}, h('b', {}, n.title || os.apps[n.app]?.name || ''), h('span', {}, relTime(n.t, phoneNow()))),
      h('div.ncard-body', {}, n.body || '')),
  );
  el.addEventListener('click', () => onOpen?.(n));
  if (onClear) {
    drag(el, {
      axis: 'x',
      onMove: ({ dx }) => { el.style.transition = 'none'; el.style.transform = `translateX(${Math.min(dx, 0)}px)`; el.style.opacity = String(1 + Math.min(dx, 0) / 260); },
      onEnd: ({ dx, vx }) => {
        el.style.transition = '';
        if (dx < -80 || vx < -420) {
          play(el, { transform: el.style.transform, opacity: el.style.opacity }, { transform: 'translateX(-420px)', opacity: 0 }, SPR.snappy);
          setTimeout(() => onClear(n), 150);
        } else {
          el.style.transform = '';
          el.style.opacity = '';
        }
      },
    });
  }
  return el;
}
export function openNotif(n) {
  S.notifications = S.notifications.filter((x) => x.id !== n.id);
  commit('notif');
  const intent = { ...(n.intent || {}) };
  const appId = n.app;
  if (rt.view === 'lock' || S.locked) os.requestUnlock(() => os.open(appId, { intent }));
  else os.open(appId, { intent });
}
export function dismissNotif(id) {
  S.notifications = S.notifications.filter((x) => x.id !== id);
  commit('notif');
}
export function clearNotifs() {
  S.notifications = [];
  commit('notif');
}

let bannerEl = null, bannerTimer;
function showBanner(n) {
  clearTimeout(bannerTimer);
  bannerEl?.remove();
  const card = notifCard(n, { onOpen: (x) => { hideBanner(true); openNotif(x); } });
  const el = h('div.banner.glass', {}, card);
  bannerEl = el;
  os.layers.banners.append(el);
  play(el, { transform: 'translateY(-110px) scale(.86)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }, SPR.bouncy);
  drag(el, {
    axis: 'y',
    onMove: ({ dy }) => { el.style.transform = `translateY(${Math.min(dy, 10)}px)`; },
    onEnd: ({ dy, vy }) => { if (dy < -18 || vy < -260) hideBanner(); else play(el, { transform: el.style.transform }, { transform: 'translateY(0)' }, SPR.snappy); },
  });
  bannerTimer = setTimeout(() => hideBanner(), 4800);
}
function hideBanner(instant) {
  clearTimeout(bannerTimer);
  const el = bannerEl;
  if (!el) return;
  bannerEl = null;
  if (instant) return el.remove();
  const a = el.animate([{ transform: getComputedStyle(el).transform, opacity: 1 }, { transform: 'translateY(-120px) scale(.88)', opacity: 0 }], { duration: 280, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' });
  a.finished.then(() => el.remove()).catch(() => el.remove());
}

export function initNotifications() {
  os.notify = (n) => {
    const rec = { id: uid(), app: n.app || 'messages', title: n.title, body: n.body, t: phoneNow(), intent: n.intent || {}, sender: n.sender };
    S.notifications.unshift(rec);
    S.notifications = S.notifications.slice(0, 40);
    commit('notif');
    trace('notify', { app: rec.app, title: rec.title });
    const st = S.settings;
    if (rt.dead) return;
    if (st.dnd) return;
    if (rt.sleeping) {
      os.wake();
      sfx('notify'); haptic([20, 40, 20]);
      return;
    }
    sfx('notify');
    haptic([20, 40, 20]);
    if (st.banners && os.view !== 'lock') showBanner(rec);
  };
  os.dismissNotif = dismissNotif;
  os.openNotif = openNotif;
  os.clearNotifs = clearNotifs;
}

// ───────────────────────────── Батарея (равномерный расход + фон + подписка с вечной зарядкой)
/**
 * Расчёт скорости расхода заряда (% в минуту):
 * — Сон: минимальный расход (0.025 %/мин)
 * — Экран блокировки / Главный экран / Системные слои: малый расход (0.20–0.32 %/мин)
 * — Любое открытое приложение (единый расход без перекосов между приложениями): 0.62 %/мин
 * — Приложения в фоне: небольшой расход (+0.045 %/мин за каждое открытое в фоне, но не более +0.22 %/мин)
 * — Режим энергосбережения: снижает расход ровно на 28% (множитель 0.72 — не более 30%!)
 */
export function computeDrainPerMin() {
  const st = S.settings;
  if (rt.sleeping) return 0.025 * (st.lowPower ? 0.72 : 1) * (st.speed || 1);
  let base;
  if (os.view === 'lock') base = 0.20;
  else if (os.view === 'app' && os.current) base = 0.62;
  else base = 0.30; // Главный экран, поиск, переключатель

  // Фоновые приложения (запущенные пользователем, кроме текущего на экране)
  const openWins = [...os.running.values()].filter((w) => w.userOpened && w !== os.current);
  const bgDrain = Math.min(0.22, openWins.length * 0.045);

  const brightMult = 0.75 + 0.32 * st.brightness;
  const lpMult = st.lowPower ? 0.72 : 1; // Снижение скорости на 28% (макс. 30%)
  const radioMult = st.airplane ? 0.92 : 1;
  const torchMult = st.flashlight ? 1.35 : 1;
  return (base + bgDrain) * brightMult * lpMult * radioMult * torchMult * (st.speed || 1);
}

export function initBattery() {
  let last = performance.now(), lastSave = 0;

  os.setCharging = (on, { eternal = false } = {}) => {
    if (!on && S.battery.eternal && !S.flags.storyCompleted) {
      os.toast('Вечная зарядка активна по подписке', 'Zap');
      bus.emit('battery');
      return;
    }
    if (eternal) S.battery.eternal = true;
    const changed = S.battery.charging !== on;
    S.battery.charging = on;
    if (on && S.battery.level <= 0) S.battery.level = 1;
    commit('battery');
    if (on && (changed || eternal)) {
      unlockAudio();
      sfx('charge');
      haptic([25, 40, 35]);
    }
    if (rt.dead && on) {
      startChargingWake(eternal);
    } else if (on && changed) {
      chargeIsland();
    }
    bus.emit('battery');
  };

  /** Активация бесплатного доступа (подписка → вечная зелёная зарядка до конца сюжета) */
  os.activateEternalCharge = () => {
    setFlag('subscribed', true);
    S.battery.eternal = true;
    S.battery.warned20 = false;
    S.battery.warned10 = false;
    trace('activateSubscriptionCharge');
    os.setCharging(true, { eternal: true });
  };

  os.addBattery = (d) => {
    S.battery.level = clamp(S.battery.level + d, 0, 100);
    bus.emit('battery');
    commit();
  };

  // Высокоточный тик каждые 250 мс для абсолютно равномерного изменения заряда
  setInterval(() => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 1.0);
    last = now;
    const b = S.battery;

    // Если сюжет завершён — вечная зарядка может отключиться
    if (b.eternal && !S.flags.storyCompleted && !b.charging) {
      b.charging = true;
    }

    if (rt.dead && !b.charging) return;

    if (!rt.sleeping && os.view === 'app' && os.current) {
      S.usage = S.usage || {};
      S.usage[os.current.id] = (S.usage[os.current.id] || 0) + dt;
    }

    if (b.charging) {
      const rate = b.eternal ? 2.4 : 0.45; // при вечной зарядке плавно и быстро набирает до 100% и остаётся зелёной
      if (b.level < 100) {
        b.level = Math.min(100, b.level + rate * dt);
      }
    } else if (b.level > 0) {
      const perMin = computeDrainPerMin();
      b.level = Math.max(0, b.level - (perMin / 60) * dt);
      if (b.level <= 0) {
        b.level = 0;
        shutdown();
      }
    }

    const shown = displayBatteryPct(b.level);
    if (shown > 24) b.warned20 = false;
    if (shown > 12) b.warned10 = false;
    if (!b.charging && !rt.dead) {
      if (shown <= 20 && shown > 10 && !b.warned20) { b.warned20 = true; lowWarning(20); }
      else if (shown <= 10 && shown > 0 && !b.warned10) { b.warned10 = true; lowWarning(10); }
    }
    bus.emit('battery');
    if (now - lastSave > 4000) { lastSave = now; save(); }
  }, 250);
}

function chargeIsland() {
  if (!os.island || rt.sleeping) return;
  const pct = displayBatteryPct(S.battery.level);
  const sub = S.battery.eternal ? `Вечная · ${pct}%` : `${pct}%`;
  const node = h('div.isl-row', {
    html: `<span class="isl-ico green">${icon('Zap', 15, 2.6, 'fill')}</span><div class="isl-col"><b>Зарядка</b><small>${sub}</small></div><div class="isl-ring"><i style="--p:${pct}%"></i></div>`,
  });
  os.island.show(node, { w: 230, hh: 46, ms: 2600 });
}

let lowDialogOpen = false;
function lowWarning(pct) {
  sfx('low');
  haptic([40, 60, 40]);
  trace('lowBattery', { pct });
  trigger('lowBattery', { pct });
  if (rt.sleeping) return;
  if (os.island) {
    os.island.show(
      h('div.isl-row', { html: `<span class="isl-ico red">${icon('BatteryLow', 16, 2.4)}</span><div class="isl-col"><b>Низкий заряд</b><small>Осталось ${pct}%</small></div>` }),
      { w: 224, hh: 46, ms: 2800 }
    );
  }
  if ((os.view === 'lock' && !rt.passcodeOpen) || lowDialogOpen) return;
  setTimeout(() => {
    if (rt.sleeping || rt.dead || lowDialogOpen) return;
    lowDialogOpen = true;
    alertDialog({
      iconName: 'BatteryLow',
      iconColor: '#ff3b30',
      title: 'Низкий уровень заряда',
      message: `Осталось ${pct}% заряда аккумулятора.`,
      stacked: true,
      actions: S.settings.lowPower
        ? [{ id: 'ok', label: 'Закрыть', style: 'cancel' }]
        : [
            { id: 'lp', label: 'Включить энергосбережение', style: 'default' },
            { id: 'ok', label: 'Закрыть', style: 'cancel' },
          ],
    }).then((r) => {
      lowDialogOpen = false;
      if (r === 'lp') {
        S.settings.lowPower = true;
        commit('settings');
        applyTheme();
        os.toast('Энергосбережение включено', 'Battery');
      }
    });
  }, 900);
}

/** Экран разрядки с фирменным окном подписки и мгновенной активацией вечной зарядки */
function shutdown() {
  rt.dead = true;
  rt.sleeping = false;
  os.closeShades?.();
  os.closeSpotlight?.();
  S.locked = true;
  S.settings.flashlight = false;
  trace('shutdown');

  const off = os.layers.off;
  off.classList.add('on', 'dead');
  const card = h('div.paywall-card.glass', {},
    h('div.pw-glow'),
    h('div.pw-badge', {}, h('span', { html: icon('Crown', 14, 2.4) }), 'Разблокирован Plus'),
    h('div.pw-batt-ico', {},
      h('div.pw-batt-shell', {}, h('i.pw-batt-red')),
      h('span.pw-zap', { html: icon('Zap', 20, 2.6, 'fill') }),
    ),
    h('h2.pw-title', {}, 'Заряд телефона исчерпан'),
    h('p.pw-desc', {}, 'Бесплатный запас энергии подошёл к концу. Продолжение расследования доступно по подписке с безлимитной подзарядкой.'),
    h('div.pw-perks', {},
      h('div.pw-perk', {}, h('span.pw-pk-ic.green', { html: icon('Zap', 15, 2.6, 'fill') }), h('span', {}, 'Вечная зелёная зарядка до самого финала сюжета')),
      h('div.pw-perk', {}, h('span.pw-pk-ic.blue', { html: icon('ShieldCheck', 15, 2.4) }), h('span', {}, 'Полный доступ ко всем приложениям и уликам без таймера')),
    ),
    h('button.pw-cta.press', {
      type: 'button',
      onClick: () => os.activateEternalCharge(),
    }, h('span', { html: icon('Zap', 18, 2.6, 'fill') }), 'Продолжить бесплатно · Включить зарядку'),
    h('div.pw-note', {}, 'Оплата временно не требуется — доступ открывается мгновенно для всех игроков'),
  );

  off.replaceChildren(h('div.dead-in', {}, card));
  play(card, { transform: 'translateY(24px) scale(.94)', opacity: 0 }, { transform: 'translateY(0) scale(1)', opacity: 1 }, SPR.bouncy, { transform: '', opacity: '' });
  commit();
  applyTheme();
}

/** Красивая анимация подключения MagSafe-зарядки и запуска после разрядки */
function startChargingWake(eternal) {
  const off = os.layers.off;
  off.classList.remove('dead');
  const ringEl = h('div.magsafe-ring', {},
    h('div.ms-circle', {}, h('span.ms-bolt', { html: icon('Zap', 34, 2.4, 'fill') })),
    h('div.ms-label', {}, eternal ? 'Вечная зарядка активирована' : 'Зарядка подключена'),
    h('div.ms-sub', {}, 'Запуск системы…'),
  );
  off.replaceChildren(ringEl);
  play(ringEl, { transform: 'scale(.78)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }, SPR.bouncy, { transform: '', opacity: '' });
  setTimeout(() => {
    rt.dead = false;
    S.battery.warned20 = false;
    S.battery.warned10 = false;
    const a = off.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
    a.finished.then(() => {
      off.classList.remove('on');
      off.replaceChildren();
      off.getAnimations().forEach((x) => x.cancel());
      os.lock?.({ silent: true });
      os.refreshLock?.();
      setTimeout(() => chargeIsland(), 220);
    }).catch(() => {});
  }, 1350);
}

// ───────────────────────────── Сон / пробуждение / перезагрузка
export function initPower() {
  const off = os.layers.off;
  os.sleep = () => {
    if (rt.sleeping || rt.dead) return;
    rt.sleeping = true;
    os.closeShades?.();
    os.lock?.({ silent: true });
    sfx('lock'); haptic(15);
    off.classList.add('on');
    off.replaceChildren();
  };
  os.wake = () => {
    if (!rt.sleeping) return;
    rt.sleeping = false;
    off.classList.remove('on');
    sfx('unlock');
    os.touch();
    os.refreshLock?.();
  };
  off.addEventListener('click', () => { if (rt.sleeping) os.wake(); });
  os.reboot = async () => {
    rt.dead = false;
    off.classList.remove('dead');
    off.replaceChildren(h('div.boot', {}, h('div.boot-orb'), h('div.boot-name', {}, 'Разблокирован')));
    off.classList.add('on');
    if (S.battery.charging) S.battery.level = Math.max(S.battery.level, 5);
    S.battery.warned20 = S.battery.warned10 = false;
    await new Promise((r) => setTimeout(r, 1400));
    if (rt.dead) return;
    off.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' }).finished.then(() => {
      off.classList.remove('on'); off.replaceChildren(); off.getAnimations().forEach((a) => a.cancel());
    });
    os.lock?.({ silent: true });
    os.refreshLock?.();
  };

  // автоблокировка
  let lastActive = Date.now();
  os.touch = () => { lastActive = Date.now(); };
  ['pointerdown', 'keydown', 'wheel'].forEach((e) => window.addEventListener(e, os.touch, { passive: true }));
  setInterval(() => {
    if (rt.sleeping || rt.dead) return;
    const idle = (Date.now() - lastActive) / 1000;
    if (rt.keepAwake) return;
    if (os.view === 'lock' && !rt.passcodeOpen && idle > 45) os.sleep();
    else if (os.view !== 'lock' && S.settings.autoLock > 0 && idle > S.settings.autoLock) os.sleep();
  }, 1000);
  document.getElementById('power').addEventListener('click', () => {
    if (rt.dead) return;
    rt.sleeping ? os.wake() : os.sleep();
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.matches?.('input,textarea,[contenteditable]')) return;
    if (e.key === 'l' || e.key === 'L' || e.key === 'д' || e.key === 'Д') { if (!rt.dead) (rt.sleeping ? os.wake() : os.sleep()); }
    if (e.key === 'Escape') os.goHomeKey?.();
  });
}

export function startClock() {
  setInterval(() => bus.emit('tick'), 1000);
}
