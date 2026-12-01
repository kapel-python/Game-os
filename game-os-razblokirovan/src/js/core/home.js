// Домашний экран: страницы, виджеты, док, контекстное меню, Spotlight-поиск.
import { os } from './os.js';
import { S, bus, trace, phoneNow } from '../state.js';
import { h, clear, play, SPR, rectIn, rubber, clamp, DAYS, fmtHM, relTime, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { drag, onTap } from '../gesture.js';
import { sfx, haptic } from '../sfx.js';
import { HOME_LAYOUT, WEATHER, CONTACTS } from '../data/phone.js';
import { getHealth } from '../data/health.js';
import { avatar } from '../ui/components.js';
import { appIconSmall, displayBatteryPct, computeDrainPerMin } from './system.js';

let pagesEl, dotsEl, dockEl, page = 0, spot = null, cmenu = null;
const updaters = [];

/** Иконка приложения в стиле жидкого стекла */
export function appIconEl(app, { badge = true } = {}) {
  const el = h('div.app-icon', { style: { background: app.bg, color: app.fg || '#fff' } },
    h('span.ai-glyph', { html: icon(app.glyph, 34, 1.9) }), h('i.ai-gloss'));
  if (badge) el.append(h('b.ai-badge', { style: { display: 'none' } }));
  return el;
}

export function initHome() {
  const root = os.layers.home;
  const W = () => os.W;

  pagesEl = h('div.home-pages');
  HOME_LAYOUT.pages.forEach((items) => {
    const grid = h('div.hpage', {}, ...items.map((it) => (it.startsWith('w:') ? widget(it.slice(2)) : icon_cell(it))));
    pagesEl.append(grid);
  });
  dockEl = h('div.dock.glass', {}, ...HOME_LAYOUT.dock.map((id) => icon_cell(id, true)));

  const searchBtn = h('button.dots-search', { type: 'button', 'aria-label': 'Поиск', dataset: { fastTap: '1' }, html: icon('Search', 15, 2.4) });
  onTap(searchBtn, () => os.openSpotlight());

  const pageDots = HOME_LAYOUT.pages.map((_, i) => {
    const d = h('button.dot', { type: 'button', 'aria-label': `Страница ${i + 1}`, dataset: { fastTap: '1' } });
    onTap(d, () => gotoPage(i, true));
    return d;
  });

  dotsEl = h('div.home-dots.glass', {}, searchBtn, ...pageDots);
  root.append(pagesEl, dotsEl, dockEl);
  paintDots();

  // ── свайп между страницами / плавный свайп вниз = Spotlight
  // Если палец лёг прямо на иконку или виджет — порог свайпа выше (26px), чтобы быстрый тап большим пальцем НИКОГДА не срывался!
  let mode = null, base = 0;
  drag(root, {
    threshold: (e) => (e.target.closest?.('.icon-cell, .widget') ? 26 : 14),
    touchAction: 'none',
    shouldStart: (e) => os.view === 'home' && !spot && !cmenu && !e.target.closest('.home-zone, .top-zone'),
    onStart: ({ dx, dy }) => {
      mode = Math.abs(dy) > Math.abs(dx) * 1.1 ? 'y' : 'x';
      stopAnims(pagesEl);
      if (mode === 'x') {
        base = getCurrentTranslateX(pagesEl, -page * W());
      } else {
        base = -page * W();
        pagesEl.style.transform = `translate3d(${base}px, 0px, 0)`;
      }
    },
    onMove: ({ dx, dy }) => {
      if (mode === 'x') {
        const n = HOME_LAYOUT.pages.length;
        let x = base + dx;
        const min = -(n - 1) * W();
        if (x > 0) x = rubber(x, W());
        else if (x < min) x = min - rubber(min - x, W());
        pagesEl.style.transform = `translate3d(${x}px, 0px, 0)`;
      } else if (mode === 'y') {
        const pullY = dy > 0 ? rubber(dy, 52, 0.6) : 0;
        pagesEl.style.transform = `translate3d(${-page * W()}px, ${pullY}px, 0)`;
      }
    },
    onEnd: ({ dx, dy, vx, vy, cancelled }) => {
      if (mode === 'x') {
        const n = HOME_LAYOUT.pages.length;
        let t = page;
        if (!cancelled && (dx < -W() * 0.2 || vx < -380)) t = page + 1;
        else if (!cancelled && (dx > W() * 0.2 || vx > 380)) t = page - 1;
        gotoPage(clamp(t, 0, n - 1), true);
      } else if (mode === 'y') {
        const targetX = -page * W();
        const curT = pagesEl.style.transform || `translate3d(${targetX}px, 0px, 0)`;
        play(pagesEl, { transform: curT }, { transform: `translate3d(${targetX}px, 0px, 0)` }, SPR.snappy, { transform: `translate3d(${targetX}px, 0px, 0)` });
        if (!cancelled && (dy > 34 || vy > 260)) {
          os.openSpotlight();
        }
      }
      mode = null;
    },
  });

  function getCurrentTranslateX(el, fallback) {
    try {
      const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
      return Number.isFinite(m.m41) ? m.m41 : fallback;
    } catch {
      return fallback;
    }
  }

  function gotoPage(i, animate) {
    const n = HOME_LAYOUT.pages.length;
    const next = clamp(i, 0, n - 1);
    const curX = getCurrentTranslateX(pagesEl, -page * W());
    const changed = next !== page;
    page = next;
    paintDots();
    const to = -page * W();
    if (!animate) {
      stopAnims(pagesEl);
      pagesEl.style.transform = `translate3d(${to}px, 0px, 0)`;
      return;
    }
    play(pagesEl, { transform: `translate3d(${curX}px, 0px, 0)` }, { transform: `translate3d(${to}px, 0px, 0)` }, SPR.smooth, { transform: `translate3d(${to}px, 0px, 0)` });
    if (changed) sfx('tick');
  }

  os.gotoPage = gotoPage;
  os.snapHomePage = () => gotoPage(page, false);
  os.homeFirstPage = () => { if (page !== 0) gotoPage(0, true); };
  os.homeShowFor = (appId) => {
    const pi = HOME_LAYOUT.pages.findIndex((p) => p.includes(appId));
    if (pi >= 0 && pi !== page) gotoPage(pi, false);
    else gotoPage(page, false);
  };
  os.animateHomeIconsIn = () => {
    const activePage = pagesEl.children[page];
    if (!activePage) return;
    const items = [...activePage.children];
    items.forEach((el, idx) => {
      stopAnims(el);
      const delay = Math.min(idx * 18, 126);
      play(
        el,
        { transform: 'translate3d(0,22px,0) scale3d(0.84,0.84,1)', opacity: 0.15 },
        { transform: 'translate3d(0,0,0) scale3d(1,1,1)', opacity: 1 },
        { duration: 430, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        { transform: '', opacity: '' }
      );
    });
    if (dockEl) {
      stopAnims(dockEl);
      play(
        dockEl,
        { transform: 'translate3d(0,26px,0) scale3d(0.94,0.94,1)', opacity: 0.3 },
        { transform: 'translate3d(0,0,0) scale3d(1,1,1)', opacity: 1 },
        { duration: 450, delay: 45, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        { transform: '', opacity: '' }
      );
    }
  };
  window.addEventListener('resize', () => gotoPage(page, false));
  gotoPage(0, false);

  const refresh = () => { updateBadges(); updaters.forEach((u) => u()); };
  bus.on('state', refresh);
  bus.on('chats', refresh);
  bus.on('notif', refresh);
  bus.on('weather', refresh);
  let n = 0;
  bus.on('tick', () => { if (++n % 4 === 0) updaters.forEach((u) => u()); });
  bus.on('battery', () => { updaters.forEach((u) => u._isBatt && u()); });
  refresh();

  initSpotlight();
}

function paintDots() {
  [...dotsEl.querySelectorAll('.dot')].forEach((d, i) => d.classList.toggle('on', i === page));
}

function updateBadges() {
  os.layers.home.querySelectorAll('[data-app-icon]').forEach((cell) => {
    const app = os.apps[cell.dataset.appIcon];
    const n = app?.badge?.() || 0;
    const b = cell.querySelector('.ai-badge');
    if (!b) return;
    b.style.display = n ? '' : 'none';
    b.textContent = n > 99 ? '99+' : n;
  });
}

function icon_cell(id, inDock = false) {
  const app = os.apps[id];
  if (!app) return h('div');
  const ic = appIconEl(app);
  const cell = h(
    'button.icon-cell.press',
    { type: 'button', 'data-app-icon': id, 'data-fast-tap': '1', 'aria-label': app.name },
    ic,
    inDock ? null : h('span.icon-label', {}, app.name),
  );
  // Надёжный мгновенный тап с 1-го нажатия (0 мс на pointerup + долгое нажатие для меню)
  onTap(
    cell,
    () => {
      if (cmenu || spot) return;
      os.open(id, { from: rectIn(ic, os.screen) });
    },
    {
      slop: 28,
      longMs: 490,
      onLongPress: () => {
        haptic(18);
        showMenu(app, cell, ic);
      },
    }
  );
  return cell;
}

// ───────────────────────────── Контекстное меню иконки
function showMenu(app, cell, ic) {
  if (cmenu || os.view !== 'home') return;
  const layer = os.layers.spotlight;
  layer.classList.add('on');
  const r = rectIn(ic, os.screen);
  const back = h('div.cm-back');
  const clone = appIconEl(app, { badge: false });
  Object.assign(clone.style, { position: 'absolute', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, zIndex: 3 });
  const items = [{ label: 'Открыть', ic: 'ArrowUpRight', run: () => os.open(app.id, { from: r }) }];
  (app.shortcuts || []).forEach((s) => items.push({ label: s.title, ic: s.icon || 'Plus', run: () => os.open(app.id, { intent: s.intent, from: r }) }));
  const runningWin = os.running.get(app.id);
  if (runningWin?.userOpened) {
    items.push({
      label: 'Закрыть приложение',
      ic: 'X',
      danger: true,
      run: () => {
        runningWin.userOpened = false;
        runningWin.el.style.display = 'none';
        os.toast('Приложение выгружено из фона');
      },
    });
  }
  const menu = h('div.cm.glass', {}, ...items.map((it) => h('button.cm-item.press' + (it.danger ? '.danger' : ''), { type: 'button', onClick: () => { close(); setTimeout(it.run, 60); } }, h('span', {}, it.label), h('i', { html: icon(it.ic === 'ArrowUpRight' ? 'ArrowUp' : it.ic, 18, 2.1) }))));
  const below = r.top < os.H * 0.55;
  Object.assign(menu.style, { left: `${clamp(r.left + r.width / 2 - 110, 16, os.W - 236)}px`, [below ? 'top' : 'bottom']: below ? `${r.top + r.height + 12}px` : `${os.H - r.top + 12}px`, transformOrigin: below ? 'top left' : 'bottom left' });
  layer.append(back, clone, menu);
  cmenu = { back, clone, menu, layer };
  back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'forwards' });
  play(clone, { transform: 'scale(1)' }, { transform: 'scale(1.12)' }, SPR.bouncy);
  play(menu, { transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }, SPR.bouncy);
  back.addEventListener('click', close);
  function close() {
    if (!cmenu) return;
    cmenu = null;
    back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: 'forwards' });
    menu.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.6)' }], { duration: 150, fill: 'forwards' });
    setTimeout(() => { back.remove(); clone.remove(); menu.remove(); if (!spot) layer.classList.remove('on'); }, 175);
  }
  cmenu.close = close;
}

// ───────────────────────────── Виджеты (исправлены Notes и Battery + мгновенный тап с 1 раза)
function widget(kind) {
  const el = h('div.widget.glass.press.w-' + kind, { dataset: { fastTap: '1' } });
  const open = (appId, intent) => onTap(el, () => {
    if (cmenu || spot) return;
    os.open(appId, { intent, from: rectIn(el, os.screen) });
  });
  const upd = (fn, isBatt = false) => { fn._isBatt = isBatt; fn(); updaters.push(fn); };

  if (kind === 'calendar') {
    open('calendar');
    upd(() => {
      const d = new Date(phoneNow());
      const today = S.events.filter((e) => new Date(e.start).toDateString() === d.toDateString() && e.end > d.getTime()).sort((a, b) => a.start - b.start).slice(0, 2);
      el.replaceChildren(
        h('div.w-day', {}, DAYS[d.getDay()].toUpperCase()),
        h('div.w-date', {}, d.getDate()),
        ...(today.length ? today.map((e) => h('div.w-ev', { style: { '--c': e.color } }, h('i'), h('div', {}, h('b', {}, e.title), h('span', {}, e.allDay ? 'Весь день' : fmtHM(e.start))))) : [h('div.w-none', {}, 'Сегодня событий больше нет')]));
    });
  } else if (kind === 'weather') {
    open('weather');
    el.classList.remove('glass');
    upd(() => el.replaceChildren(
      h('div.w-city', {}, WEATHER.city, h('span', { html: icon('Navigation', 11, 2.6, 'fill') })),
      h('div.w-temp', {}, `${WEATHER.temp}°`),
      h('div.w-wic', { html: icon(WEATHER.icon || 'CloudSun', 22, 2) }),
      h('div.w-cond', {}, WEATHER.cond),
      h('div.w-hl', {}, `Макс.: ${WEATHER.hi}°, мин.: ${WEATHER.lo}°`)));
  } else if (kind === 'health') {
    open('health');
    upd(() => {
      const today = getHealth(phoneNow()).days.at(-1);
      const pts = today.hr.slice(-24);
      const last = pts.at(-1)?.bpm ?? 0;
      const mn = Math.min(...pts.map((p) => p.bpm)), mx = Math.max(...pts.map((p) => p.bpm));
      const path = pts.map((p, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * 140},${44 - ((p.bpm - mn) / Math.max(1, mx - mn)) * 40}`).join('');
      el.replaceChildren(
        h('div.w-head', { html: `${icon('Heart', 14, 2.4, 'fill')} <span>Пульс</span>` }),
        h('div.w-big', {}, last, h('small', {}, ' уд/мин')),
        h('div.w-spark', { html: `<svg viewBox="0 0 140 48" preserveAspectRatio="none"><path d="${path}" fill="none" stroke="#ff453a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>` }),
        h('div.w-sub', {}, `Шаги: ${today.steps.toLocaleString('ru-RU')}`));
    });
  } else if (kind === 'notes') {
    open('notes');
    upd(() => {
      const n = S.notes.filter((x) => !x.locked && !x.deleted).sort((a, b) => b.t - a.t)[0];
      // Важно: replaceChildren требует развёрнутые аргументы (...spread), а не вложенный массив!
      el.replaceChildren(
        h('div.w-head.yellow', { html: `${icon('StickyNote', 14, 2.4)} <span>Заметки</span>` }),
        ...(n
          ? [
              h('div.w-ntitle', {}, n.title),
              h('div.w-nbody', {}, n.body.split('\n').slice(1).join(' ').trim().slice(0, 90) || 'Без дополнительного текста'),
              h('div.w-sub', {}, relTime(n.t, phoneNow())),
            ]
          : [h('div.w-none', {}, 'Нет заметок')])
      );
    });
  } else if (kind === 'battery') {
    open('settings', { page: 'battery' });
    let lastStateKey = '';
    upd(() => {
      const b = S.battery, st = S.settings;
      const pct = displayBatteryPct(b.level);
      const key = `${pct}|${b.charging}|${b.eternal}|${st.lowPower}`;
      if (key === lastStateKey) return;
      lastStateKey = key;
      const per = Math.max(0.05, computeDrainPerMin());
      const min = Math.round(b.level / per);
      const col = b.charging ? '#30d158' : pct <= 20 ? '#ff453a' : st.lowPower ? '#ffd60a' : '#30d158';
      el.replaceChildren(
        h('div.w-head', { style: { color: col }, html: `${icon(b.charging ? 'BatteryCharging' : 'Battery', 14, 2.4)} <span>Батарея</span>` }),
        h('div.w-ring', { style: { '--p': `${pct}%`, '--c': col } }, h('b', {}, `${pct}%`)),
        h('div.w-sub', {}, b.charging ? (b.eternal ? '⚡ Вечная зарядка' : 'Заряжается') : `≈ ${min} мин работы`));
    }, true);
  }
  return el;
}

// ───────────────────────────── Spotlight (плавный, без рывков и смещения страниц)
function initSpotlight() {
  os.closeSpotlight = () => {
    if (cmenu) { cmenu.close(); return true; }
    if (!spot) return false;
    spot.close();
    return true;
  };
  os.openSpotlight = () => {
    if (spot || os.view !== 'home' || cmenu) return;
    os.snapHomePage?.();
    const layer = os.layers.spotlight;
    layer.style.pointerEvents = 'auto';
    layer.classList.add('on');
    sfx('tick');
    const back = h('div.sp-back');
    const input = h('input', { type: 'search', placeholder: 'Поиск приложений, заметок и сети', autocomplete: 'off', spellcheck: 'false' });
    const bar = h('div.sp-bar', {},
      h('label.sp-field.glass', {}, h('span', { html: icon('Search', 18, 2.2) }), input),
      h('button.sp-cancel', { type: 'button', onClick: () => spot?.close() }, 'Отмена'),
    );
    const results = h('div.sp-results');
    const wrap = h('div.sp-wrap', {}, bar, results);
    layer.append(back, wrap);
    renderResults(results, '', () => spot?.close());

    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out', fill: 'forwards' });
    const anim = play(
      wrap,
      { transform: 'translate3d(0,-20px,0) scale(.97)', opacity: 0 },
      { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 },
      SPR.snappy,
      { transform: '', opacity: '' }
    );
    anim.finished.then(() => { if (spot) input.focus({ preventScroll: true }); }).catch(() => {});

    let tq;
    const render = () => {
      const q = input.value.trim().toLowerCase();
      renderResults(results, q, () => spot?.close());
      clearTimeout(tq);
      if (q.length > 2) tq = setTimeout(() => trace('search', { q }), 800);
    };
    input.addEventListener('input', render);

    drag(wrap, {
      axis: 'y',
      threshold: 8,
      shouldStart: (e) => !e.target.closest('input') && results.scrollTop <= 0,
      onMove: ({ dy }) => {
        if (dy < 0) wrap.style.transform = `translate3d(0,${dy * 0.65}px,0)`;
        else if (dy > 0) wrap.style.transform = `translate3d(0,${rubber(dy, 40)}px,0)`;
      },
      onEnd: ({ dy, vy }) => {
        if (dy < -32 || vy < -260 || dy > 80 || vy > 480) spot?.close();
        else play(wrap, { transform: wrap.style.transform || 'translate3d(0,0,0)' }, { transform: 'translate3d(0,0,0)' }, SPR.snappy, { transform: '' });
      },
    });
    back.addEventListener('click', () => spot?.close());

    spot = {
      close() {
        if (!spot) return;
        spot = null;
        layer.style.pointerEvents = 'none';
        input.blur();
        os.snapHomePage?.();
        back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 175, easing: 'ease-out', fill: 'forwards' });
        wrap.animate(
          [{ opacity: 1, transform: getComputedStyle(wrap).transform === 'none' ? 'translate3d(0,0,0)' : getComputedStyle(wrap).transform }, { opacity: 0, transform: 'translate3d(0,-16px,0) scale(.97)' }],
          { duration: 175, easing: 'ease-out', fill: 'forwards' }
        );
        setTimeout(() => {
          back.remove();
          wrap.remove();
          layer.style.pointerEvents = '';
          if (!cmenu) layer.classList.remove('on');
          os.snapHomePage?.();
        }, 185);
      },
    };
  };
}

function renderResults(box, q, done) {
  clear(box);
  const go = (appId, intent) => { done(); setTimeout(() => os.open(appId, { intent }), 40); };
  const sec = (title, nodes) => nodes.length && box.append(h('div.sp-sec.glass', {}, h('div.sp-sec-t', {}, title), ...nodes));
  const res = (leading, title, sub, run) => h('button.sp-res.press', { type: 'button', onClick: run }, leading, h('div', {}, h('b', {}, title), sub ? h('span', {}, sub) : null));
  if (!q) {
    const recent = [...os.running.values()].filter((w) => w.userOpened).sort((a, b) => b.last - a.last).map((w) => w.app);
    const sug = (recent.length ? recent : os.appList).slice(0, 4);
    box.append(h('div.sp-sug.glass', {}, h('div.sp-sec-t', {}, 'Предложения Siri'), h('div.sp-sug-row', {}, ...sug.map((a) => h('button.sp-sug-i.press', { type: 'button', onClick: () => go(a.id) }, appIconEl(a, { badge: false }), h('span', {}, a.name))))));
    sec('Недавние поиски', S.browser.searches.slice(0, 3).map((s) => res(h('div.sp-ic', { html: icon('Clock', 18, 2) }), s.q, 'Safari', () => go('safari', { q: s.q }))));
    return;
  }
  const norm = (s) => (s || '').toLowerCase();
  sec('Приложения', os.appList.filter((a) => norm(a.name).includes(q)).map((a) => res(appIconSmall(a.id, 38), a.name, 'Приложение', () => go(a.id))));
  sec('Контакты', CONTACTS.filter((c) => !c.hidden && (norm(c.name).includes(q) || c.phone.replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))).map((c) => res(avatar(c, 38), c.name, c.phone, () => go('phone', { contact: c.id }))));
  const msgs = [];
  for (const c of Object.values(S.chats)) for (const m of c.messages) if (m.text && norm(m.text).includes(q)) msgs.push({ c, m });
  sec('Сообщения', msgs.slice(0, 4).map(({ c, m }) => res(appIconSmall('messages', 38), CONTACTS.find((x) => x.id === c.id)?.name || c.id, m.text.slice(0, 60), () => go('messages', { chat: c.id }))));
  sec('Заметки', S.notes.filter((n) => !n.locked && !n.deleted && (norm(n.title).includes(q) || norm(n.body).includes(q))).slice(0, 4).map((n) => res(appIconSmall('notes', 38), n.title, n.body.split('\n').slice(1).join(' ').trim().slice(0, 60), () => go('notes', { note: n.id }))));
  box.append(h('button.sp-web.glass.press', { type: 'button', onClick: () => go('safari', { q }) }, h('span', { html: icon('Search', 18, 2.2) }), `Искать «${q}» в браузере Safari`));
}
