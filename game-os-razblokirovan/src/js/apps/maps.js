import { trace, phoneNow } from '../state.js';
import { h, clear, SPR, play, clamp, view, plural, dayLabel, stopAnims } from '../util.js';
import { icon } from '../icons.js';
import { segmented, searchBar, group, row, emptyState } from '../ui/components.js';
import { drag } from '../gesture.js';
import { PLACES, LOC_DAYS } from '../data/phone.js';
import { mapSVG } from '../data/scene.js';
import { os } from '../core/os.js';
import { sfx } from '../sfx.js';

const hh = (x) => {
  const hrs = Math.floor(x);
  const mins = Math.min(59, Math.round((x - hrs) * 60));
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};
const place = (id) => PLACES.find((p) => p.id === id);
const dur = (x) => {
  const totalMin = Math.max(1, Math.round(x * 60));
  return totalMin >= 60 ? `${Math.floor(totalMin / 60)} ч ${totalMin % 60} мин` : `${totalMin} мин`;
};

export default {
  id: 'maps',
  name: 'Карты',
  glyph: 'Map',
  bg: 'linear-gradient(160deg,#7be08a,#30b655 55%,#2a9fe0)',
  statusBar: 'dark',
  drain: 1,
  shortcuts: [{ title: 'История локаций', icon: 'Clock', intent: { history: true } }],

  mount(root, ctx) {
    root.classList.add('maps');
    const W = () => os.W || 393, H = () => os.H || 852;
    const v = { s: 0.9, tx: 0, ty: 0 };
    const mapEl = h('div.map-view');
    const world = h('div.map-world', { html: mapSVG() });
    const routeSvg = h('div.map-route', { html: `<svg viewBox="-200 -200 2600 2600" width="2600" height="2600"><g id="rt"></g></svg>` });
    world.append(routeSvg);
    const pinsEl = h('div.map-pins');
    mapEl.append(world, pinsEl);
    root.append(mapEl);

    let selected = null, activeRouteTo = null, tempPin = null, day = 0, tab = 0, query = '';

    // ───────── Пины без наложения подписей друг на друга
    const pins = {};
    PLACES.forEach((p) => {
      const el = h('button.pin', { type: 'button', style: { '--c': p.color }, 'aria-label': p.name },
        h('i', { html: icon(p.icon, 16, 2.4) }),
        h('span.pin-lbl', {}, p.name),
      );
      el.addEventListener('click', (e) => { e.stopPropagation(); select(p.id); });
      pinsEl.append(el);
      pins[p.id] = { id: p.id, el, x: p.x, y: p.y };
    });
    const me = h('div.me-dot', {}, h('i'), h('b'));
    pinsEl.append(me);

    const myPos = () => {
      const hr = new Date(phoneNow()).getHours() + new Date(phoneNow()).getMinutes() / 60;
      const cur = LOC_DAYS[0].filter((e) => e[0] <= hr).at(-1) || LOC_DAYS[0][0];
      const p = place(cur[2]);
      return { x: p.x + 18, y: p.y + 18, place: p };
    };

    function apply() {
      world.style.transform = `translate3d(${v.tx.toFixed(1)}px,${v.ty.toFixed(1)}px,0) scale(${v.s.toFixed(4)})`;
      const screenBoxes = [];
      // Сначала размещаем выбранный пин с высоким приоритетом, затем остальные — скрывая пересекающиеся подписи
      const ordered = Object.values(pins).sort((a, b) => (b.id === selected ? 1 : 0) - (a.id === selected ? 1 : 0));
      for (const pn of ordered) {
        const sx = pn.x * v.s + v.tx;
        const syPos = pn.y * v.s + v.ty;
        pn.el.style.transform = `translate3d(${sx.toFixed(1)}px,${syPos.toFixed(1)}px,0)`;
        const out = sx < -60 || syPos < -60 || sx > W() + 60 || syPos > H() + 60;
        pn.el.style.display = out ? 'none' : '';
        if (!out) {
          const overlap = v.s < 0.65 || (pn.id !== selected && screenBoxes.some(([bx, by]) => Math.abs(bx - sx) < 92 && Math.abs(by - syPos) < 38));
          pn.el.classList.toggle('hide-lbl', overlap);
          if (!overlap) screenBoxes.push([sx, syPos]);
        }
      }
      if (tempPin) {
        const sx = tempPin.x * v.s + v.tx, syPos = tempPin.y * v.s + v.ty;
        tempPin.el.style.transform = `translate3d(${sx.toFixed(1)}px,${syPos.toFixed(1)}px,0)`;
      }
      const m = myPos();
      me.style.transform = `translate3d(${(m.x * v.s + v.tx).toFixed(1)}px,${(m.y * v.s + v.ty).toFixed(1)}px,0)`;
    }

    function center(wx, wy, s = v.s, yOff = -80) {
      v.s = s;
      v.tx = W() / 2 - wx * s;
      v.ty = (H() * 0.5 + yOff) - wy * s;
    }

    let tween = 0;
    function flyTo(wx, wy, s = 1.35, yOff = -105) {
      const id = ++tween;
      const from = { ...v };
      const to = { s, tx: W() / 2 - wx * s, ty: H() * 0.5 + yOff - wy * s };
      const t0 = performance.now(), dMs = 520;
      const step = (t) => {
        if (id !== tween) return;
        const k = clamp((t - t0) / dMs, 0, 1), e = 1 - Math.pow(1 - k, 3);
        v.s = from.s + (to.s - from.s) * e;
        v.tx = from.tx + (to.tx - from.tx) * e;
        v.ty = from.ty + (to.ty - from.ty) * e;
        apply();
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
    center(860, 910, 0.9, -70);

    // ───────── Жесты карты
    const ptrs = new Map();
    let pinch = null, lastTap = 0, mapMoved = false;
    mapEl.style.touchAction = 'none';
    const zoomAt = (cx, cy, ns) => {
      ns = clamp(ns, 0.42, 3.2);
      const k = ns / v.s;
      v.tx = cx - (cx - v.tx) * k;
      v.ty = cy - (cy - v.ty) * k;
      v.s = ns;
      apply();
    };
    const local = (e) => {
      const r = mapEl.getBoundingClientRect();
      const sc = view.scale || 1;
      return [(e.clientX - r.left) / sc, (e.clientY - r.top) / sc];
    };
    mapEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      tween++;
      const [x, y] = local(e);
      zoomAt(x, y, v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    }, { passive: false });

    mapEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.pin,.m-ctl,.m-search,.msheet')) return;
      tween++;
      mapMoved = false;
      try { mapEl.setPointerCapture(e.pointerId); } catch {}
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: v.s };
      } else {
        const now = Date.now();
        if (now - lastTap < 280) {
          const [x, y] = local(e);
          zoomAt(x, y, v.s * 1.75);
          lastTap = 0;
        } else lastTap = now;
      }
    });
    mapEl.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const sc = view.scale || 1;
      const dx = (e.clientX - p.x) / sc, dy = (e.clientY - p.y) / sc;
      if (Math.hypot(dx, dy) > 3) mapMoved = true;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 2 && pinch) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = mapEl.getBoundingClientRect();
        zoomAt(((a.x + b.x) / 2 - r.left) / sc, ((a.y + b.y) / 2 - r.top) / sc, pinch.s * (d / pinch.d));
      } else if (ptrs.size === 1) {
        v.tx += dx; v.ty += dy; apply();
      }
    });
    const up = (e) => {
      const wasTap = ptrs.has(e.pointerId) && !mapMoved && ptrs.size === 1;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (wasTap && sheetState > 0) sheetTo(sheetState - 1);
    };
    mapEl.addEventListener('pointerup', up);
    mapEl.addEventListener('pointercancel', up);

    // ───────── Верхняя панель
    const searchInput = searchBar({
      placeholder: 'Поиск мест и адресов',
      onInput: (q) => {
        query = q.trim().toLowerCase();
        tab = 0;
        segEl.set(0);
        if (query) selected = null;
        renderSheet();
        sheetTo(Math.max(sheetState, 1));
      },
    });
    root.append(
      h('div.m-search', {}, h('div.glass-ui.m-search-in', {}, searchInput)),
      h('div.m-ctl.glass-ui', {},
        h('button.press', { type: 'button', 'aria-label': 'Стиль карты', html: icon('Layers', 21, 2), onClick: () => {
          const isDark = world.classList.toggle('dark');
          routeSvg.classList.toggle('dark', isDark);
          ctx.setStatus(isDark ? 'light' : 'dark');
        } }),
        h('i'),
        h('button.press', { type: 'button', 'aria-label': 'Где я', html: icon('Navigation', 21, 2), onClick: () => {
          const m = myPos();
          flyTo(m.x, m.y, 1.45);
        } }),
      ),
    );

    // ───────── Нижняя шторка с честным скроллом на ЛЮБОМ уровне раскрытия!
    const segEl = segmented(['Места', 'История'], 0, (i) => {
      tab = i;
      renderSheet();
      if (i === 1) trace('viewLocationHistory', { day });
      sheetTo(Math.max(sheetState, 1));
    });
    const sbody = h('div.ms-body');
    const shead = h('div.ms-head', {}, h('i.ms-grab'), h('div.ms-seg', {}, segEl));
    const sheet = h('div.msheet.glass-ui', {}, shead, sbody);
    root.append(sheet);

    let sheetState = 1, sy = 0;
    const TOP_GAP = 108;
    const heightSheet = () => H() - TOP_GAP;
    const yFor = (s) => {
      const hs = heightSheet();
      return [hs - 190, Math.round(hs * 0.42), 0][s];
    };

    /** Обновляем высоту видимой области скролла, чтобы список ВСЕГДА прокручивался до самого низа! */
    function syncBodyHeight(curY = sy) {
      const hs = heightSheet();
      sheet.style.top = `${TOP_GAP}px`;
      sheet.style.height = `${hs}px`;
      const headH = shead.offsetHeight || 66;
      const visibleBodyH = Math.max(110, hs - curY - headH);
      sbody.style.height = `${visibleBodyH}px`;
      sbody.style.maxHeight = `${visibleBodyH}px`;
    }

    function sheetTo(s, from) {
      const prev = from ?? sy;
      sheetState = clamp(s, 0, 2);
      sy = yFor(sheetState);
      sheet.classList.toggle('full', sheetState === 2);
      sheet.classList.toggle('collapsed', sheetState === 0);
      syncBodyHeight(sy);
      play(
        sheet,
        { transform: `translate3d(0,${prev}px,0)` },
        { transform: `translate3d(0,${sy}px,0)` },
        SPR.smooth,
        { transform: `translate3d(0,${sy}px,0)` }
      );
    }

    sy = yFor(1);
    sheet.style.transform = `translate3d(0,${sy}px,0)`;
    requestAnimationFrame(() => syncBodyHeight(sy));

    let dragBase = 0;
    drag(shead, {
      axis: 'y',
      threshold: 4,
      shouldStart: (e) => !e.target.closest('.seg button'),
      onStart: () => { dragBase = sy; stopAnims(sheet); },
      onMove: ({ dy }) => {
        const y = clamp(dragBase + dy, 0, yFor(0) + 24);
        sy = y;
        sheet.style.transform = `translate3d(0,${y}px,0)`;
        syncBodyHeight(y);
      },
      onEnd: ({ vy }) => {
        const proj = sy + vy * 0.16;
        const opts = [0, 1, 2].map((s) => [s, Math.abs(yFor(s) - proj)]).sort((a, b) => a[1] - b[1]);
        sheetTo(opts[0][0], sy);
      },
    });

    // Если шторка свёрнута (state 0), потягивание за тело тоже поднимает её вверх
    drag(sbody, {
      axis: 'y',
      threshold: 8,
      touchAction: 'pan-y',
      shouldStart: () => sheetState === 0,
      onStart: () => { dragBase = sy; stopAnims(sheet); },
      onMove: ({ dy }) => {
        const y = clamp(dragBase + dy, 0, yFor(0) + 20);
        sy = y;
        sheet.style.transform = `translate3d(0,${y}px,0)`;
        syncBodyHeight(y);
      },
      onEnd: ({ dy, vy }) => {
        if (dy < -30 || vy < -220) sheetTo(1, sy);
        else sheetTo(0, sy);
      },
    });

    function select(id, fly = true) {
      selected = id;
      tab = 0;
      segEl.set(0);
      const p = place(id);
      if (!p) return;
      trace('selectPlace', { place: id });
      Object.entries(pins).forEach(([k, pn]) => pn.el.classList.toggle('sel', k === id));
      if (fly) flyTo(p.x, p.y, 1.45, -110);
      renderSheet();
      sheetTo(Math.max(sheetState, 1));
    }

    function buildRouteTo(id) {
      activeRouteTo = activeRouteTo === id ? null : id;
      sfx('tick');
      const p = place(id);
      const m = myPos();
      if (activeRouteTo && p) {
        flyTo((m.x + p.x) / 2, (m.y + p.y) / 2, 0.95, -90);
        trace('routePlace', { place: id });
      }
      renderSheet();
    }

    function dayEntries(d) {
      const now = new Date(phoneNow());
      const hr = now.getHours() + now.getMinutes() / 60;
      let list = LOC_DAYS[d] || [];
      if (d === 0) {
        const filtered = list.filter((e) => e[0] <= hr).map((e) => [e[0], Math.max(e[0] + 0.1, Math.min(e[1], hr)), e[2]]);
        list = filtered.length ? filtered : [list[0]];
      }
      return list;
    }

    function drawRoute() {
      const g = routeSvg.querySelector('#rt');
      g.innerHTML = '';
      if (tab === 1) {
        const es = dayEntries(day);
        if (!es.length) return;
        const pts = es.map((e) => place(e[2])).filter(Boolean).map((p) => `${p.x},${p.y}`);
        let svg = `<polyline points="${pts.join(' ')}" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity=".92"/><polyline class="rt-line" points="${pts.join(' ')}" fill="none" stroke="#0a84ff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 12" vector-effect="non-scaling-stroke"/>`;
        es.forEach((e, i) => {
          const p = place(e[2]);
          if (p) svg += `<circle cx="${p.x}" cy="${p.y}" r="${8 + (i === es.length - 1 ? 4 : 0)}" fill="#0a84ff" stroke="#fff" stroke-width="3.5"/>`;
        });
        g.innerHTML = svg;
      } else if (activeRouteTo) {
        const p = place(activeRouteTo);
        const m = myPos();
        if (!p) return;
        const midX = p.x, midY = m.y;
        const pts = `${m.x},${m.y} ${midX},${midY} ${p.x},${p.y}`;
        g.innerHTML = `<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" opacity=".95"/><polyline class="rt-line" points="${pts}" fill="none" stroke="#30d158" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 13" vector-effect="non-scaling-stroke"/><circle cx="${p.x}" cy="${p.y}" r="10" fill="#30d158" stroke="#fff" stroke-width="4"/>`;
      }
    }

    function renderSheet() {
      clear(sbody);
      sbody.scrollTop = 0;
      drawRoute();
      const touched = new Set(tab === 1 ? dayEntries(day).map((e) => e[2]) : []);
      Object.entries(pins).forEach(([k, pn]) => {
        pn.el.classList.toggle('dim', tab === 1 && !touched.has(k));
        pn.el.classList.toggle('sel', tab === 0 && k === selected);
      });
      apply();

      if (selected && tab === 0 && !query) {
        const p = place(selected);
        const m = myPos();
        const distKm = Math.max(0.2, +(Math.hypot(p.x - m.x, p.y - m.y) / 260).toFixed(1));
        const walkMin = Math.max(3, Math.round(distKm * 11));
        const driveMin = Math.max(2, Math.round(distKm * 3.2));
        const isRouting = activeRouteTo === p.id;
        const visits = LOC_DAYS.flatMap((d, i) => d.filter((e) => e[2] === selected).map((e) => ({ d: i, e })));

        sbody.append(
          h('div.pc', {},
            h('div.pc-ic', { style: { background: p.color }, html: icon(p.icon, 25, 2) }),
            h('div.pc-info', {},
              h('h3', {}, p.name),
              h('span', {}, `${p.addr} · ${distKm} км`),
            ),
            h('button.pc-x.press', {
              type: 'button',
              'aria-label': 'Закрыть карточку',
              html: icon('X', 18, 2.6),
              onClick: () => {
                selected = null;
                activeRouteTo = null;
                renderSheet();
              },
            }),
          ),
          h('div.pc-actions', {},
            h('button.pc-btn.press' + (isRouting ? '.routing' : ''), {
              type: 'button',
              onClick: () => buildRouteTo(p.id),
            },
              h('span.pc-btn-ic', { html: icon('Navigation', 17, 2.4) }),
              h('span', {}, isRouting ? `Сбросить (${driveMin} мин)` : `Маршрут · ${driveMin} мин`),
            ),
            h('button.pc-btn.alt.press', {
              type: 'button',
              onClick: () => {
                navigator.clipboard?.writeText(`${p.name}, ${p.addr}`);
                os.toast('Адрес скопирован', 'Copy');
              },
            },
              h('span.pc-btn-ic', { html: icon('Copy', 16, 2.2) }),
              h('span', {}, 'Адрес'),
            ),
          ),
          isRouting ? h('div.route-banner', {},
            h('div', {}, h('b', {}, `На авто: ${driveMin} мин`), h('span', {}, `Пешком: ${walkMin} мин · ${distKm} км`)),
            h('span.rb-tag', {}, 'Активен'),
          ) : null,
          group(
            visits.length
              ? visits.map(({ d, e }) => row({ ic: 'Clock', bg: '#8e8e93', title: `${hh(e[0])} – ${hh(e[1])}`, sub: `${dayLabel(phoneNow() - d * 864e5)} · ${dur(e[1] - e[0])}` }))
              : [row({ title: 'Нет посещений за последние дни' })],
            { header: 'История посещений владельца' }
          ),
        );
        return;
      }

      if (tab === 0) {
        const list = PLACES.filter((p) => !query || p.name.toLowerCase().includes(query) || p.addr.toLowerCase().includes(query));
        if (tempPin) {
          sbody.append(group([row({
            ic: 'MapPin', bg: '#ff3b30', title: tempPin.label, sub: 'Метка из фотографии',
            onClick: () => flyTo(tempPin.x, tempPin.y, 1.5),
          })], { header: 'Отмеченная точка' }));
        }
        sbody.append(
          list.length
            ? group(list.map((p) => {
                const m = myPos();
                const distKm = Math.max(0.1, +(Math.hypot(p.x - m.x, p.y - m.y) / 260).toFixed(1));
                return row({
                  ic: p.icon,
                  bg: p.color,
                  title: p.name,
                  sub: p.addr,
                  detail: `${distKm} км`,
                  chevron: true,
                  onClick: () => select(p.id),
                });
              }), { header: 'Сохранённые места' })
            : emptyState('MapPin', 'Ничего не найдено')
        );
      } else {
        const dayBtns = [0, 1, 2].map((d) =>
          h('button.day-chip.press' + (d === day ? '.on' : ''), {
            type: 'button',
            onClick: () => {
              day = d;
              sfx('tick');
              trace('viewLocationHistory', { day: d });
              renderSheet();
              const es = dayEntries(d);
              if (es.length) {
                const ps = es.map((e) => place(e[2])).filter(Boolean);
                flyTo(ps.reduce((a, p) => a + p.x, 0) / ps.length, ps.reduce((a, p) => a + p.y, 0) / ps.length, 0.9, -95);
              }
            },
          }, dayLabel(phoneNow() - d * 864e5))
        );

        const es = dayEntries(day);
        const total = es.reduce((n, e) => n + Math.max(0, e[1] - e[0]), 0);
        sbody.append(
          h('div.days', {}, dayBtns),
          h('div.hist-sum', {},
            h('b', {}, `${es.length} ${plural(es.length, ['место', 'места', 'мест'])}`),
            h('span', {}, `Общее время в точках: ${dur(total)}`),
          ),
        );
        const rows = [];
        es.forEach((e, i) => {
          const p = place(e[2]);
          if (!p) return;
          if (i > 0) {
            const gap = e[0] - es[i - 1][1];
            if (gap > 0.05) rows.push(h('div.travel', {}, h('i'), `В пути · ${Math.max(1, Math.round(gap * 60))} мин`));
          }
          rows.push(row({
            ic: p.icon,
            bg: p.color,
            title: p.name,
            sub: `${hh(e[0])} – ${hh(e[1])} · ${dur(e[1] - e[0])}`,
            chevron: true,
            onClick: () => select(p.id),
          }));
        });
        sbody.append(h('div.grp-body.timeline', {}, rows.length ? rows : [emptyState('Clock', 'Нет записей за этот день')]));
      }
      syncBodyHeight(sy);
    }

    renderSheet();
    apply();

    return {
      onShow({ intent }) {
        requestAnimationFrame(() => {
          syncBodyHeight(sy);
          apply();
        });
        if (intent?.history) {
          tab = 1;
          segEl.set(1);
          renderSheet();
          sheetTo(2);
          trace('viewLocationHistory', { day });
        } else if (intent?.focus) {
          tempPin?.el.remove();
          const el = h('div.pin.temp', { style: { '--c': '#ff3b30' } }, h('i', { html: icon('MapPin', 16, 2.4) }), h('span.pin-lbl', {}, intent.label || 'Метка'));
          pinsEl.append(el);
          tempPin = { el, x: intent.focus[0], y: intent.focus[1], label: intent.label || 'Метка' };
          tab = 0; segEl.set(0); query = ''; selected = null;
          renderSheet(); sheetTo(1);
          setTimeout(() => flyTo(intent.focus[0], intent.focus[1], 1.55, -105), 250);
        }
      },
    };
  },
};
