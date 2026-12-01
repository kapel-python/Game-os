// Экран блокировки и код-пароль
import { os } from './os.js';
import { S, bus, rt, commit, phoneNow, trace } from '../state.js';
import { h, clear, fmtClock, fmtLockDate, SPR, play, finished, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { drag } from '../gesture.js';
import { sfx, haptic, unlockAudio } from '../sfx.js';
import { notifCard, openNotif, dismissNotif, applyTheme, displayBatteryPct } from './system.js';
import { trigger } from './engine.js';

let root, main, elTime, elDate, elNotifs, elCharge, torchBtn;

export function initLock() {
  root = os.layers.lock;
  torchBtn = h('button.lock-btn.glass.press', { type: 'button', 'aria-label': 'Фонарик', html: icon('Flashlight', 22, 2), onClick: () => toggleTorch() });
  const camBtn = h('button.lock-btn.glass.press', { type: 'button', 'aria-label': 'Камера', html: icon('Camera', 22, 2), onClick: () => { sfx('shutter'); os.toast('Камера недоступна в этой версии', 'Camera'); } });
  elTime = h('div.lock-time');
  elDate = h('div.lock-date');
  elCharge = h('div.lock-charge');
  elNotifs = h('div.lock-notifs');
  const hint = h('button.lock-hint', { type: 'button', onClick: () => tryUnlock() }, 'Проведите вверх, чтобы разблокировать');
  main = h('div.lock-main', {},
    h('div.lock-top', {}, elDate, elTime),
    elNotifs,
    h('div.lock-bottom', {}, torchBtn, h('div.lock-mid', {}, elCharge, hint), camBtn),
    h('div.home-bar'),
  );
  root.append(main);

  drag(root, {
    axis: 'y',
    threshold: 8,
    shouldStart: (e) => !e.target.closest('.lock-btn, .ncard') && !rt.passcodeOpen,
    onMove: ({ dy }) => {
      const d = Math.min(dy, 0);
      main.style.transition = 'none';
      main.style.transform = `translate3d(0,${d * 0.85}px,0) scale(${1 + d / 2600})`;
      main.style.opacity = String(Math.max(0, 1 + d / 460));
    },
    onEnd: ({ dy, vy, cancelled }) => {
      main.style.transition = '';
      if (!cancelled && (dy < -65 || vy < -380)) tryUnlock(true);
      else resetMain();
    },
  });

  window.addEventListener('keydown', (e) => {
    if (os.view === 'lock' && !rt.sleeping && !rt.passcodeOpen && !rt.dead && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowUp')) {
      e.preventDefault();
      tryUnlock();
    }
  });

  bus.on('tick', refresh);
  bus.on('notif', refresh);
  bus.on('battery', refreshCharge);
  os.refreshLock = refresh;
  refresh();

  os.lock = ({ silent = false } = {}) => {
    if (!silent) { sfx('lock'); haptic(12); }
    if (os.view === 'switcher') os.goHome();
    if (os.view !== 'lock') os.resume = os.view === 'app' ? 'app' : 'home';
    else os.resume = os.resume || 'home';
    os.layers.home.style.visibility = 'hidden';
    os.layers.apps.style.visibility = 'hidden';
    S.locked = true;
    os.view = 'lock';
    rt.view = 'lock';
    os.closeShades?.();
    os.closeSpotlight?.();
    root.classList.remove('gone');
    root.style.pointerEvents = 'auto';
    stopAnims(root);
    root.style.transform = '';
    root.style.opacity = '';
    resetMain(true);
    os.setStatusStyle('light');
    refresh();
    commit();
  };

  os.requestUnlock = (cb) => {
    if (!S.locked) return cb?.();
    tryUnlock(false, cb);
  };

  os.unlock = async (cb) => {
    if (!S.locked) return;
    S.locked = false;
    // Мгновенно отключаем перехват кликов слоем блокировки, чтобы первый же тап по иконкам работал сразу!
    root.style.pointerEvents = 'none';
    sfx('unlock');
    haptic(15);
    const back = os.resume === 'app' && os.current ? 'app' : 'home';
    os.view = back;
    rt.view = back;
    os.layers.apps.style.visibility = '';
    if (!S.firstUnlockAt) S.firstUnlockAt = Date.now();
    trace('unlock');
    commit();
    os.refreshStatus?.();
    if (back === 'home') os.homeEnter?.();
    const a = root.animate(
      [{ transform: 'translate3d(0,0,0)', opacity: 1 }, { transform: 'translate3d(0,-105%,0)', opacity: 0.15 }],
      { duration: 420, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' }
    );
    cb?.();
    await finished(a);
    if (!S.locked) root.classList.add('gone');
    a.cancel();
    trigger('unlock');
  };
}

function resetMain(instant) {
  if (instant) {
    main.style.transform = '';
    main.style.opacity = '';
    return;
  }
  play(main, { transform: main.style.transform || 'translate3d(0,0,0)', opacity: main.style.opacity || '1' }, { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }, SPR.snappy, { transform: '', opacity: '' });
}

function tryUnlock(fromSwipe, cb) {
  if (rt.dead || rt.sleeping || rt.passcodeOpen) return;
  if (!S.settings.passcodeOn) { resetMain(true); return os.unlock(cb); }
  play(main, { transform: main.style.transform || 'translate3d(0,0,0)', opacity: main.style.opacity || '1' }, { transform: 'translate3d(0,-24px,0) scale(.96)', opacity: 0 }, SPR.smooth);
  os.askPasscode({ title: 'Введите код-пароль' }).then((ok) => {
    if (ok) { resetMain(true); os.unlock(cb); }
    else play(main, { transform: 'translate3d(0,-24px,0) scale(.96)', opacity: 0 }, { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }, SPR.smooth, { transform: '', opacity: '' });
  });
}

function toggleTorch() {
  S.settings.flashlight = !S.settings.flashlight;
  sfx('toggle'); haptic(14);
  commit('settings');
  applyTheme();
  refreshTorch();
}
export function refreshTorch() {
  torchBtn?.classList.toggle('on', !!S.settings.flashlight);
}

let lastChargeSig = '';
function refreshCharge() {
  if (!elCharge) return;
  const b = S.battery;
  const pct = displayBatteryPct(b.level);
  const sig = b.charging ? `${b.eternal ? 1 : 0}:${pct}` : 'off';
  if (sig === lastChargeSig) return;
  lastChargeSig = sig;
  if (b.charging) {
    const label = b.eternal ? `Вечная зарядка · ${pct}%` : `Заряжается · ${pct}%`;
    elCharge.innerHTML = `<span>${icon('Zap', 13, 2.6, 'fill')}</span> ${label}`;
  } else elCharge.textContent = '';
}

function refresh() {
  if (!root) return;
  const d = new Date(phoneNow());
  elTime.textContent = fmtClock(d);
  elDate.textContent = fmtLockDate(d);
  refreshTorch();
  refreshCharge();
  const list = S.notifications;
  const sig = list.map((n) => n.id).join(',') + '|' + Math.floor(Date.now() / 60000);
  if (elNotifs.dataset.sig === sig) return;
  elNotifs.dataset.sig = sig;
  clear(elNotifs);
  list.slice(0, 4).forEach((n) => {
    const card = h('div.lock-ncard.glass', {}, notifCard(n, { onOpen: openNotif, onClear: (x) => dismissNotif(x.id) }));
    elNotifs.append(card);
  });
  if (list.length > 4) elNotifs.append(h('div.lock-more.glass', {}, `Ещё ${list.length - 4}`));
}

// ───────────────────────────── Код-пароль (мгновенный отклик с первого тапа на pointerdown!)
const LETTERS = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ'];

export function initPasscode() {
  const layer = os.layers.passcode;
  let attempts = 0, lockedUntil = 0;

  os.askPasscode = ({ title = 'Введите код-пароль', sub = '', cancelable = true, code } = {}) =>
    new Promise((resolve) => {
      const target = code || S.settings.passcode || '0000';
      let value = '', closing = false;
      rt.passcodeOpen = true;
      layer.style.pointerEvents = 'auto';
      layer.classList.add('on');
      clear(layer);

      const dots = h('div.pass-dots', {}, ...[...target].map(() => h('i')));
      const subEl = h('div.pass-sub', {}, sub);
      const cancelBtn = h('button.pass-link', { type: 'button' }, 'Отмена');
      cancelBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (value) del(); else close(false);
      });

      const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, ''].map((k, i) => {
        if (k === '') return h('div.pass-gap');
        const btn = h('button.pass-key', { type: 'button', style: { '--i': i } },
          h('b', {}, k),
          h('small', {}, k === 0 ? '+' : LETTERS[k - 1]),
        );
        // Мгновенное срабатывание на pointerdown как в настоящей iOS — ни один первый тап не теряется!
        btn.addEventListener('pointerdown', (e) => {
          if (e.button > 0) return;
          e.preventDefault();
          e.stopPropagation();
          unlockAudio();
          btn.classList.add('is-pressed');
          const rel = () => {
            btn.classList.remove('is-pressed');
            window.removeEventListener('pointerup', rel);
            window.removeEventListener('pointercancel', rel);
          };
          window.addEventListener('pointerup', rel);
          window.addEventListener('pointercancel', rel);
          press(String(k));
        });
        return btn;
      });

      const wrap = h('div.pass', {},
        h('div.pass-lock', { html: icon('Lock', 22, 2.2) }),
        h('div.pass-title', {}, title),
        subEl,
        dots,
        h('div.pass-pad', {}, keys),
        h('div.pass-foot', {}, h('span', {}, ''), cancelable ? cancelBtn : h('span')),
        S.settings.showHint ? h('div.pass-hint', {}, `Демо-версия · код-пароль: ${target}`) : null,
      );
      layer.append(wrap);
      play(wrap, { opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'scale(1)' }, SPR.snappy, { opacity: '1', transform: '' });

      const paint = () => {
        [...dots.children].forEach((d, i) => d.classList.toggle('on', i < value.length));
        cancelBtn.textContent = value ? 'Удалить' : 'Отмена';
        cancelBtn.style.display = !cancelable && !value ? 'none' : '';
      };
      const del = () => { value = value.slice(0, -1); paint(); sfx('tick'); };
      const close = (ok) => {
        if (closing) return;
        closing = true;
        window.removeEventListener('keydown', onKey, true);
        rt.passcodeOpen = false;
        // Мгновенно отключаем перехват кликов слоем пароля, чтобы первый тап на домашнем экране сработал сразу!
        layer.style.pointerEvents = 'none';
        const a = wrap.animate([{ opacity: 1 }, { opacity: 0, transform: ok ? 'scale(1.03)' : 'scale(.98)' }], { duration: 170, easing: 'ease-out', fill: 'forwards' });
        a.finished.then(() => { layer.classList.remove('on'); layer.style.pointerEvents = ''; clear(layer); }).catch(() => { layer.classList.remove('on'); layer.style.pointerEvents = ''; clear(layer); });
        resolve(ok);
      };
      function press(k) {
        if (closing || Date.now() < lockedUntil) return;
        if (value.length >= target.length) return;
        value += k;
        sfx('tick'); haptic(6);
        paint();
        if (value.length === target.length) {
          setTimeout(() => {
            if (value === target) { attempts = 0; sfx('unlock'); close(true); }
            else {
              attempts++;
              sfx('error'); haptic([60, 40, 60]);
              trace('wrongPass', { n: attempts });
              dots.animate([
                { transform: 'translateX(0)' }, { transform: 'translateX(-14px)' },
                { transform: 'translateX(12px)' }, { transform: 'translateX(-9px)' },
                { transform: 'translateX(6px)' }, { transform: 'translateX(0)' },
              ], { duration: 380, easing: 'ease-out' });
              value = '';
              paint();
              if (attempts >= 5) {
                lockedUntil = Date.now() + 30000;
                attempts = 0;
                const iv = setInterval(() => {
                  const left = Math.ceil((lockedUntil - Date.now()) / 1000);
                  if (left <= 0) { clearInterval(iv); subEl.textContent = sub; wrap.classList.remove('locked'); }
                  else { subEl.textContent = `Слишком много попыток. Повторите через ${left} с`; wrap.classList.add('locked'); }
                }, 500);
              } else subEl.textContent = 'Неверный код-пароль';
            }
          }, 100);
        }
      }
      function onKey(e) {
        if (/^[0-9]$/.test(e.key)) { e.stopPropagation(); press(e.key); }
        else if (e.key === 'Backspace') { e.stopPropagation(); del(); }
        else if (e.key === 'Escape' && cancelable) { e.stopPropagation(); close(false); }
      }
      window.addEventListener('keydown', onKey, true);
      paint();
    });
}
