// Пункт уведомлений и Пункт управления (шторки сверху — плавный короткий свайп как на iOS)
import { os } from './os.js';
import { S, bus, rt, commit, phoneNow } from '../state.js';
import { h, clear, play, finished, SPR, clamp, fmtClock, fmtLockDate, view, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { drag } from '../gesture.js';
import { sfx, haptic } from '../sfx.js';
import { slider } from '../ui/components.js';
import { notifCard, openNotif, dismissNotif, clearNotifs, applyTheme } from './system.js';
import { refreshTorch } from './lock.js';

let nc, cc, ncList, ncTime, ncDate, open = null; // open: 'nc' | 'cc' | null

export function initShade() {
  ncTime = h('div.nc-time');
  ncDate = h('div.nc-date');
  ncList = h('div.nc-list');
  nc = h('div.panel.nc', {}, h('div.nc-head', {}, ncDate, ncTime), h('div.nc-scroll', {}, ncList), h('div.panel-grab'));
  os.layers.shade.append(nc);

  cc = h('div.panel.cc', {}, h('div.cc-grid'), h('div.panel-grab'));
  os.layers.cc.append(cc);
  buildCC();

  const panels = { nc, cc };
  const hidden = () => {
    Object.values(panels).forEach((p) => {
      p.style.transform = 'translate3d(0,-102%,0)';
      p.style.opacity = '0';
      p.classList.remove('on');
    });
  };
  hidden();

  function openPanel(which, fromTransform, fromOp = 1) {
    const p = panels[which];
    const alreadyOpen = open === which;
    open = which;
    const hostLayer = os.layers[which === 'nc' ? 'shade' : 'cc'];
    hostLayer.style.pointerEvents = '';
    hostLayer.classList.add('on');
    p.style.pointerEvents = '';
    p.classList.add('on');
    if (which === 'nc') renderNC();
    if (which === 'cc') paintCC();
    play(
      p,
      { transform: fromTransform ?? 'translate3d(0,-20%,0) scale(.96)', opacity: fromOp },
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
      SPR.open,
      { transform: 'translate3d(0,0,0)', opacity: '1' }
    );
    if (!alreadyOpen && which === 'cc') {
      [...cc.querySelectorAll('.cc-grid > *')].forEach((tile, idx) => {
        play(
          tile,
          { transform: 'translate3d(0,-14px,0) scale(0.92)', opacity: 0.35 },
          { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
          { duration: 340, delay: idx * 16, easing: 'cubic-bezier(0.25, 1, 0.38, 1)' },
          { transform: '', opacity: '' }
        );
      });
    }
    sfx('tick');
  }

  async function closePanel(which, fromTransform) {
    const p = panels[which];
    if (open === which) open = null;
    // Мгновенно отключаем перехват кликов у закрывающейся шторки!
    const hostLayer = os.layers[which === 'nc' ? 'shade' : 'cc'];
    hostLayer.classList.remove('on');
    hostLayer.style.pointerEvents = 'none';
    p.style.pointerEvents = 'none';
    const curOp = parseFloat(getComputedStyle(p).opacity || '1');
    const a = play(
      p,
      { transform: fromTransform ?? 'translate3d(0,0,0)', opacity: curOp },
      { transform: 'translate3d(0,-22%,0) scale(.97)', opacity: 0 },
      SPR.snappy,
      { transform: 'translate3d(0,-102%,0)', opacity: '0' }
    );
    await finished(a);
    if (open !== which) {
      p.classList.remove('on');
      p.style.pointerEvents = '';
      hostLayer.style.pointerEvents = '';
    }
  }

  os.shadeOpen = () => !!open;
  os.openShadePanel = (which = 'nc') => openPanel(which, 'translate3d(0,-16%,0) scale(.97)', 0.2);
  os.closeShades = () => { if (open) closePanel(open); };

  // ── Удобный жест сверху: достаточно короткого смахивания вниз (~45px или лёгкого рывка), без тянучки до низа экрана!
  const zone = h('div.top-zone');
  os.layers.statusbar.append(zone);
  let which = null;
  const syncZone = () => (zone.style.display = rt.passcodeOpen || rt.dead ? 'none' : '');
  bus.on('tick', syncZone);
  bus.on('state', syncZone);

  drag(zone, {
    axis: 'y',
    threshold: 5,
    shouldStart: () => !rt.passcodeOpen && !rt.dead,
    onStart: ({ x0 }) => {
      const r = os.screen.getBoundingClientRect();
      const rel = (x0 - r.left) / (view.scale || 1) / os.W;
      if (open) { which = open; return; }
      which = rel > 0.62 ? 'cc' : 'nc';
      const p = panels[which];
      os.layers[which === 'nc' ? 'shade' : 'cc'].classList.add('on');
      p.classList.add('on');
      stopAnims(p);
      if (which === 'nc') renderNC(); else paintCC();
      p.style.transform = 'translate3d(0,-14%,0) scale(.97)';
      p.style.opacity = '0.15';
    },
    onMove: ({ dy }) => {
      if (!which) return;
      const p = panels[which];
      if (open === which) {
        const y = Math.min(0, dy);
        p.style.transform = `translate3d(0,${y}px,0)`;
        p.style.opacity = String(clamp(1 + y / 220, 0.2, 1));
      } else {
        // Быстрое отзывчивое раскрытие уже при первых 90px движения пальцем!
        const prog = clamp(dy / 110, 0, 1);
        const yPct = -14 * (1 - prog);
        const sc = 0.96 + 0.04 * prog;
        p.style.transform = `translate3d(0,${yPct.toFixed(2)}%,0) scale(${sc.toFixed(3)})`;
        p.style.opacity = String(clamp(prog * 1.15, 0.1, 1));
      }
    },
    onEnd: ({ dy, vy }) => {
      if (!which) return;
      const p = panels[which];
      const cur = p.style.transform;
      const curOp = parseFloat(p.style.opacity || '1');
      const wasOpen = open === which;
      if (wasOpen) {
        if (dy < -42 || vy < -260) closePanel(which, cur);
        else openPanel(which, cur, curOp);
      } else if (dy > 44 || vy > 240) {
        openPanel(which, cur, curOp);
      } else {
        open = which;
        closePanel(which, cur);
      }
      which = null;
    },
  });

  // ── Закрытие коротким смахиванием вверх или тапом по свободному месту
  Object.entries(panels).forEach(([k, p]) => {
    drag(p, {
      axis: 'y',
      threshold: 6,
      shouldStart: (e) => open === k && !(e.target.closest('.nc-scroll') && e.target.closest('.nc-scroll').scrollTop > 0) && !e.target.closest('.slider'),
      onMove: ({ dy }) => {
        const y = Math.min(0, dy);
        p.style.transform = `translate3d(0,${y}px,0)`;
        p.style.opacity = String(clamp(1 + y / 240, 0.25, 1));
      },
      onEnd: ({ dy, vy }) => {
        if (dy < -45 || vy < -260) closePanel(k, p.style.transform);
        else openPanel(k, p.style.transform, parseFloat(p.style.opacity || '1'));
      },
    });
    p.addEventListener('click', (e) => {
      if (e.target === p || e.target.classList.contains('cc-grid') || e.target.classList.contains('nc-scroll')) closePanel(k);
    });
  });

  bus.on('notif', () => { if (open === 'nc') renderNC(); });
  bus.on('tick', () => { if (open === 'nc') { ncTime.textContent = fmtClock(new Date(phoneNow())); } });
  bus.on('state', () => { if (open === 'cc') paintCC(); });
  bus.on('battery', () => { if (open === 'cc') paintCC(); });
  bus.on('media', () => { if (open === 'cc') paintCC(); });
}

function renderNC() {
  const d = new Date(phoneNow());
  ncTime.textContent = fmtClock(d);
  ncDate.textContent = fmtLockDate(d);
  clear(ncList);
  const list = S.notifications;
  if (!list.length) { ncList.append(h('div.nc-empty', {}, 'Нет новых уведомлений')); return; }
  ncList.append(h('div.nc-top', {}, h('b', {}, 'Центр уведомлений'), h('button.nc-clear.glass.press', { type: 'button', html: icon('X', 16, 2.6), onClick: () => { clearNotifs(); sfx('tick'); }, 'aria-label': 'Очистить' })));
  list.forEach((n) => ncList.append(h('div.lock-ncard.glass', {}, notifCard(n, {
    onOpen: (x) => { os.closeShades(); openNotif(x); },
    onClear: (x) => { dismissNotif(x.id); },
  }))));
}

// ───────────────────────────── Пункт управления
const tiles = {};
function setting(key, v) {
  S.settings[key] = v;
  sfx('toggle'); haptic(10);
  if (['wifi', 'cellular', 'bluetooth', 'airplane'].includes(key)) bus.emit('connectivity');
  commit('settings');
  applyTheme();
  refreshTorch();
  paintCC();
}
export function setConn(key) {
  const st = S.settings;
  if (key === 'airplane') {
    st.airplane = !st.airplane;
    os.toast(st.airplane ? 'Авиарежим включён' : 'Авиарежим выключен', 'Plane');
  } else {
    if (st.airplane) st.airplane = false;
    st[key] = !st[key];
  }
  setting('airplane', st.airplane);
}

function tile(id, ic, label, { color = '#fff', key, onTap, size = '1x1', fg } = {}) {
  const el = h('button.cc-tile.glass.press', { type: 'button', class: `t-${size}`, 'aria-label': label, style: { '--on': color, '--onfg': fg || '#111' }, html: icon(ic, 24, 2.1) });
  el.addEventListener('click', onTap || (() => setting(key, !S.settings[key])));
  tiles[id] = el;
  return el;
}

function buildCC() {
  const grid = cc.querySelector('.cc-grid');
  const conn = h('div.cc-block.glass.t-2x2', {},
    ['airplane', 'cellular', 'wifi', 'bluetooth'].map((k) => {
      const map = { airplane: ['Plane', '#ff9f0a', 'Авиарежим'], cellular: ['Signal', '#30d158', 'Сотовая связь'], wifi: ['Wifi', '#0a84ff', 'Wi-Fi'], bluetooth: ['Bluetooth', '#0a84ff', 'Bluetooth'] }[k];
      const b = h('button.cc-round.press', { type: 'button', 'aria-label': map[2], style: { '--on': map[1] }, html: icon(map[0], 24, 2.1), onClick: () => setConn(k) });
      tiles[k] = b;
      return b;
    }));
  const media = h('div.cc-block.glass.t-2x2.media', {}, h('div.cm-art'), h('div.cm-title'), h('div.cm-sub'), h('div.cm-ctl'));
  tiles.media = media;
  const bri = slider({ vertical: true, value: (S.settings.brightness - 0.15) / 0.85, icon: 'Sun', cls: 'cc-sl', onChange: (v) => { S.settings.brightness = 0.15 + 0.85 * v; applyTheme(); commit(); } });
  const vol = slider({ vertical: true, value: S.settings.volume, icon: 'Volume2', cls: 'cc-sl', onChange: (v) => { S.settings.volume = v; commit(); } });
  vol.addEventListener('pointerup', () => sfx('tick'));
  tiles.bri = bri; tiles.vol = vol;
  grid.append(
    conn, media,
    tile('rot', 'RotateCw', 'Блокировка ориентации', { color: '#ff453a', fg: '#fff', key: 'rotationLock' }),
    tile('lp', 'Battery', 'Режим энергосбережения', { color: '#ffd60a', key: 'lowPower' }),
    bri, vol,
    tile('dnd', 'Moon', 'Не беспокоить', { color: '#5e5ce6', fg: '#fff', key: 'dnd', size: '2x1' }),
    tile('torch', 'Flashlight', 'Фонарик', { key: 'flashlight' }),
    tile('calc', 'Calculator', 'Калькулятор', { onTap: () => { os.closeShades(); setTimeout(() => os.open('calculator'), 90); } }),
    tile('weather', 'CloudSun', 'Погода', { color: '#5ac8fa', onTap: () => { os.closeShades(); setTimeout(() => os.open('weather'), 90); } }),
    tile('note', 'SquarePen', 'Новая заметка', { onTap: () => { os.closeShades(); setTimeout(() => os.open('notes', { intent: { newNote: true } }), 90); } }),
    tile('dark', 'Sun', 'Тёмное оформление', { color: '#fff', key: 'dark' }),
    tile('snd', 'Bell', 'Звук', { key: 'sounds' }),
    tile('sleep', 'Lock', 'Заблокировать', { onTap: () => { os.closeShades(); setTimeout(() => os.sleep(), 200); } }),
    tile('chg', 'Zap', 'Зарядка', { color: '#30d158', onTap: () => { os.setCharging(!S.battery.charging); paintCC(); } }),
  );
}

function paintCC() {
  const st = S.settings;
  const on = (el, v) => el && el.classList.toggle('on', !!v);
  on(tiles.airplane, st.airplane);
  on(tiles.cellular, st.cellular && !st.airplane);
  on(tiles.wifi, st.wifi && !st.airplane);
  on(tiles.bluetooth, st.bluetooth && !st.airplane);
  on(tiles.rot, st.rotationLock);
  on(tiles.lp, st.lowPower);
  on(tiles.dnd, st.dnd);
  on(tiles.torch, st.flashlight);
  on(tiles.dark, st.dark);
  on(tiles.snd, st.sounds);
  on(tiles.chg, S.battery.charging);
  tiles.dnd.innerHTML = icon('Moon', 24, 2.1) + `<span>${st.dnd ? 'Не беспокоить' : 'Фокусировка'}</span>`;
  tiles.bri.set((st.brightness - 0.15) / 0.85);
  tiles.vol.set(st.volume);
  const m = rt.playing;
  const el = tiles.media;
  el.classList.toggle('idle', !m);
  el.querySelector('.cm-title').textContent = m ? m.title : 'Не исполняется';
  el.querySelector('.cm-sub').textContent = m ? 'Диктофон' : '';
  const ctl = el.querySelector('.cm-ctl');
  clear(ctl);
  if (m) ctl.append(h('button.press', { type: 'button', html: icon(m.paused ? 'Play' : 'Pause', 26, 2, 'fill'), onClick: () => { m.toggle?.(); setTimeout(paintCC, 50); } }));
  el.querySelector('.cm-art').innerHTML = icon('Mic', 22, 2);
}
