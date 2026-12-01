import { S, commit, trace, phoneNow } from '../state.js';
import { h, clear, SPR, play, clamp, dayLabel, fmtHM, cap, DAYS, fmtDM, view } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, group, row, openSheet, actionSheet, confirmDialog, emptyState } from '../ui/components.js';
import { drag } from '../gesture.js';
import { PHOTOS_STATIC } from '../data/phone.js';
import { sceneURI, sceneSVG } from '../data/scene.js';
import { os } from '../core/os.js';
import { sfx } from '../sfx.js';

const timeOf = (p) => {
  const d = new Date(phoneNow());
  d.setDate(d.getDate() - p.daysAgo);
  d.setHours(p.hm[0], p.hm[1], 0, 0);
  return d.getTime();
};
const isPurged = (p) => !!S.photos.purged[p.id];
const isDeleted = (p) => !isPurged(p) && ((p.deleted && !S.photos.restored[p.id]) || !!S.photos.trashed[p.id]);
const isFav = (p) => (p.id in S.photos.fav ? S.photos.fav[p.id] : !!p.fav);
const delTime = (p) => S.photos.trashed[p.id] || phoneNow() - (p.deletedDaysAgo || 0) * 864e5;
const lib = () => PHOTOS_STATIC.filter((p) => !isDeleted(p) && !isPurged(p)).sort((a, b) => timeOf(a) - timeOf(b));

export default {
  id: 'photos',
  name: 'Фото',
  glyph: 'Image',
  bg: 'linear-gradient(140deg,#ffb02e,#ff4d6d 50%,#9b5cff)',
  drain: 1.3,

  mount(root, ctx) {
    const nav = new Nav(root);
    let tab = 'lib';
    const body = h('div.ph-body');
    const tabbar = h('div.tabbar.glass-ui', {}, ...[['lib', 'Медиатека', 'Image'], ['albums', 'Альбомы', 'Folder']].map(([id, l, ic]) =>
      h('button.tab.press', { 'data-tab': id, onClick: () => setTab(id) }, h('span', { html: icon(ic, 22, 2) }), h('small', {}, l))));
    const main = page({ title: 'Медиатека', build(c, pg) { c.append(body); pg.el.append(tabbar); } });
    main.el.classList.add('has-tabbar');
    nav.push(main);

    function setTab(id, initial = false) {
      if (!initial && tab === id) return;
      tab = id;
      if (!initial) sfx('tick');
      main.setTitle(id === 'lib' ? 'Медиатека' : 'Альбомы');
      tabbar.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === id));
      render();
      if (!initial) body.animate([{ opacity: 0, transform: 'translate3d(0,8px,0)' }, { opacity: 1, transform: 'translate3d(0,0,0)' }], { duration: 250, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    function grid(list, { deleted = false } = {}) {
      const g = h('div.pgrid');
      list.forEach((p, i) => {
        const t = h('button.pthumb.press', { onClick: () => openViewer(list, i, { deleted }) },
          h('img', { src: sceneURI(p.kind, p.seed), alt: '', loading: 'lazy', draggable: 'false' }),
          isFav(p) && !deleted ? h('i.pfav', { html: icon('Heart', 13, 2.4, 'fill') }) : null,
          deleted ? h('i.pdays', {}, `${Math.max(1, 30 - Math.floor((phoneNow() - delTime(p)) / 864e5))} дн.`) : null);
        g.append(t);
      });
      return g;
    }
    function render() {
      clear(body);
      if (tab === 'lib') {
        const list = lib();
        if (!list.length) return body.append(emptyState('Image', 'Нет фотографий'));
        body.append(grid(list), h('div.lib-count', {}, `${list.length} фото`));
        requestAnimationFrame(() => main.scroll.scrollTo({ top: main.scroll.scrollHeight }));
      } else {
        const favs = lib().filter(isFav);
        const del = PHOTOS_STATIC.filter(isDeleted);
        const card = (title, ph, count, onClick, lock) => h('button.album.press', { onClick },
          h('div.album-img', {}, ph ? h('img', { src: sceneURI(ph.kind, ph.seed), alt: '' }) : h('div.album-empty', { html: icon('Image', 28, 1.6) }), lock ? h('i.album-lock', { html: icon('Lock', 16, 2.4) }) : null),
          h('b', {}, title), h('span', {}, count));
        body.append(
          h('div.albums', {}, card('Недавние', lib().at(-1), lib().length, () => openAlbum('Недавние', lib())), card('Избранное', favs.at(-1), favs.length, () => openAlbum('Избранное', favs))),
          group([
            row({ ic: 'MapPin', bg: '#34c759', title: 'Места', detail: new Set(lib().map((p) => p.place)).size, chevron: true, onClick: () => places() }),
            row({ ic: 'Trash2', bg: '#8e8e93', title: 'Недавно удалённые', detail: h('span', {}, del.length, ' ', h('i', { html: icon('Lock', 13, 2.4), style: { marginLeft: '4px' } })), chevron: true, onClick: () => openDeleted() }),
          ], { header: 'Другое' }));
      }
    }
    function openAlbum(title, list, opts = {}) {
      const pg = page({ title, build(c) { c.append(list.length ? grid(list, opts) : emptyState('Image', 'Пусто'), opts.deleted ? h('div.lib-count', {}, 'Фото хранятся 30 дней, после чего удаляются') : null); } });
      nav.push(pg);
    }
    async function openDeleted() {
      const ok = await os.askPasscode({ title: 'Недавно удалённые', sub: 'Введите код-пароль для просмотра' });
      trace(ok ? 'openTrash' : 'failTrash');
      if (!ok) return;
      openAlbum('Недавно удалённые', PHOTOS_STATIC.filter(isDeleted).sort((a, b) => delTime(b) - delTime(a)), { deleted: true });
    }
    function places() {
      const by = {};
      lib().forEach((p) => (by[p.place] = by[p.place] || []).push(p));
      const pg = page({ title: 'Места', build(c) { c.append(group(Object.entries(by).map(([name, ps]) => row({ ic: 'MapPin', bg: '#ff3b30', title: name, detail: ps.length, chevron: true, onClick: () => openAlbum(name, ps) })))); } });
      nav.push(pg);
    }

    // ───────── Просмотр с зумом
    function openViewer(list, index, { deleted = false } = {}) {
      let idx = index, scale = 1, tx = 0, ty = 0;
      let p = list[idx];
      const stage = h('div.pv-stage');
      const img = h('div.pv-img');
      stage.append(img);
      const title = h('div.pv-title');
      const zoomTag = h('div.pv-zoom', {});
      const top = h('div.pv-top', {}, h('button.nb-btn.glass-ui.press', { html: icon('ChevronLeft', 22, 2.6), onClick: close }), title, h('span', { style: { width: '44px' } }));
      const favBtn = h('button.pv-btn.press', { onClick: toggleFav });
      const bottom = h('div.pv-bottom.glass-ui', {},
        h('button.pv-btn.press', { html: icon('Share', 22, 2), onClick: () => os.toast('Отправка недоступна в этой версии', 'Share') }),
        deleted ? null : favBtn,
        h('button.pv-btn.press', { html: icon('Info', 22, 2), onClick: info }),
        h('button.pv-btn.press', { html: icon(deleted ? 'RotateCcw' : 'Trash2', 22, 2), onClick: remove }));
      const ov = h('div.pv', {}, stage, top, bottom, zoomTag);
      root.append(ov);
      ov.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });

      function load() {
        p = list[idx];
        img.innerHTML = sceneSVG(p.kind, p.seed, p.hidden || [], { grain: false });
        scale = 1; tx = 0; ty = 0; apply();
        const t = timeOf(p);
        title.innerHTML = `<b>${dayLabel(t)}</b><span>${fmtHM(t)} · ${p.place}</span>`;
        favBtn.innerHTML = icon('Heart', 22, 2, isFav(p) ? 'fill' : '');
        favBtn.classList.toggle('on', isFav(p));
        trace('viewPhoto', { photo: p.id, deleted });
      }
      function apply(anim) {
        const W = stage.clientWidth, H = stage.clientHeight;
        const iw = Math.min(W, (H * 0.8)), ih = iw * 1.25;
        const maxX = Math.max(0, (iw * scale - W) / 2), maxY = Math.max(0, (ih * scale - H) / 2);
        tx = clamp(tx, -maxX, maxX); ty = clamp(ty, -maxY, maxY);
        img.style.width = `${iw}px`; img.style.height = `${ih}px`;
        img.style.transition = anim ? 'transform .35s cubic-bezier(.2,.8,.2,1)' : 'none';
        img.style.transform = `translate(${tx}px,${ty}px) scale(${scale})`;
        zoomTag.textContent = `${scale.toFixed(1)}×`;
        zoomTag.classList.toggle('on', scale > 1.15);
        ov.classList.toggle('zoomed', scale > 1.05);
      }
      // — жесты: колесо, двойной тап, щипок, перетаскивание, смахивание вниз
      const ptrs = new Map();
      let pinch0 = null, lastTap = 0, pan0 = null, dismiss = 0, swipe0 = null;
      stage.style.touchAction = 'none';
      stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, scale * (e.deltaY < 0 ? 1.18 : 1 / 1.18)); }, { passive: false });
      function zoomAt(cx, cy, ns) {
        ns = clamp(ns, 1, 9);
        const r = stage.getBoundingClientRect();
        const k = ns / scale;
        const ox = (cx - (r.left + r.width / 2)) / view.scale, oy = (cy - (r.top + r.height / 2)) / view.scale;
        tx = ox - (ox - tx) * k; ty = oy - (oy - ty) * k;
        scale = ns;
        if (ns === 1) { tx = 0; ty = 0; }
        apply();
      }
      stage.addEventListener('pointerdown', (e) => {
        stage.setPointerCapture(e.pointerId);
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = { d: Math.hypot(a.x - b.x, a.y - b.y), s: scale }; pan0 = null; swipe0 = null; }
        else {
          pan0 = { x: e.clientX, y: e.clientY, tx, ty };
          swipe0 = scale === 1 ? { x: e.clientX, y: e.clientY } : null;
          const now = Date.now();
          if (now - lastTap < 280) { scale > 1.2 ? (scale = 1, tx = 0, ty = 0, apply(true)) : (() => { zoomAt(e.clientX, e.clientY, 3); })(); lastTap = 0; } else lastTap = now;
        }
      });
      stage.addEventListener('pointermove', (e) => {
        if (!ptrs.has(e.pointerId)) return;
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const k = 1;
        if (ptrs.size === 2 && pinch0) {
          const [a, b] = [...ptrs.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch0.s * (d / pinch0.d));
        } else if (pan0 && ptrs.size === 1) {
          const dx = (e.clientX - pan0.x) / view.scale, dy = (e.clientY - pan0.y) / view.scale;
          if (scale > 1.02) { tx = pan0.tx + dx; ty = pan0.ty + dy; apply(); }
          else if (swipe0) {
            if (Math.abs(dy) > Math.abs(dx) && dy > 0) { dismiss = dy; img.style.transition = 'none'; img.style.transform = `translate(0,${dy}px) scale(${1 - dy / 1400})`; ov.style.background = `rgba(0,0,0,${1 - dy / 500})`; top.style.opacity = bottom.style.opacity = String(1 - dy / 160); }
          }
        }
      });
      const end = (e) => {
        if (!ptrs.has(e.pointerId)) return;
        const start = swipe0;
        ptrs.delete(e.pointerId);
        pinch0 = null;
        if (scale < 1.02 && !ptrs.size) {
          if (dismiss > 120) { close(); dismiss = 0; return; }
          if (dismiss) { dismiss = 0; ov.style.background = ''; top.style.opacity = bottom.style.opacity = ''; apply(true); }
          else if (start) {
            const dx = e.clientX - start.x;
            if (Math.abs(dx) > 70 && Math.abs(e.clientY - start.y) < 60) {
              const n = idx + (dx < 0 ? 1 : -1);
              if (n >= 0 && n < list.length) {
                const out = dx < 0 ? -80 : 80;
                img.animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(${out}px)` }], { duration: 150 }).finished.then(() => { idx = n; load(); img.animate([{ opacity: 0, transform: `translateX(${-out}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }); }).catch(() => {});
              }
            }
          }
        }
        if (!ptrs.size) pan0 = null;
      };
      stage.addEventListener('pointerup', end);
      stage.addEventListener('pointercancel', end);

      function close() {
        const a = ov.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 220, fill: 'forwards' });
        a.finished.then(() => { ov.remove(); render(); }).catch(() => ov.remove());
      }
      function toggleFav() { S.photos.fav[p.id] = !isFav(p); trace('favPhoto', { photo: p.id }); commit(); favBtn.innerHTML = icon('Heart', 22, 2, isFav(p) ? 'fill' : ''); favBtn.classList.toggle('on', isFav(p)); sfx('toggle'); }
      async function remove() {
        if (deleted) {
          const r = await actionSheet({ title: 'Недавно удалённое фото', actions: [{ id: 'restore', label: 'Восстановить', icon: 'RotateCcw' }, { id: 'purge', label: 'Удалить навсегда', icon: 'Trash2', style: 'destructive' }] });
          if (r === 'restore') { delete S.photos.trashed[p.id]; S.photos.restored[p.id] = true; trace('restorePhoto', { photo: p.id }); }
          else if (r === 'purge') { S.photos.purged[p.id] = true; trace('purgePhoto', { photo: p.id }); }
          else return;
        } else {
          const ok = await confirmDialog({ title: 'Удалить фото?', message: 'Фото будет перемещено в «Недавно удалённые» на 30 дней.', okLabel: 'Удалить', danger: true });
          if (!ok) return;
          S.photos.trashed[p.id] = phoneNow();
          trace('deletePhoto', { photo: p.id, place: p.place });
        }
        commit();
        os.toast(deleted ? 'Готово' : 'Фото удалено', 'Trash2');
        list.splice(idx, 1);
        if (!list.length) return close();
        idx = Math.min(idx, list.length - 1);
        load();
      }
      function info() {
        const t = timeOf(p);
        openSheet({
          host: ov, title: 'Информация',
          build(b) {
            const d = new Date(t);
            b.append(
              h('div.info-photo', {}, h('img', { src: sceneURI(p.kind, p.seed), alt: '' })),
              group([
                row({ ic: 'Calendar', bg: '#ff3b30', title: `${cap(DAYS[d.getDay()])}, ${fmtDM(t)} ${d.getFullYear()}`, sub: fmtHM(t) }),
                row({ ic: 'MapPin', bg: '#34c759', title: p.ll ? p.place : 'Место не определено', sub: p.ll ? `${p.ll[0].toFixed(4)}° с. ш., ${p.ll[1].toFixed(4)}° в. д.` : 'Геометка отсутствует в метаданных', chevron: !!p.map, onClick: p.map ? () => { os.open('maps', { intent: { focus: p.map, label: p.place } }); } : null }),
                row({ ic: 'Camera', bg: '#5e5ce6', title: p.cam, sub: `IMG_${String(4000 + p.seed * 17).slice(0, 4)}.HEIC · 3024 × 4032 · ${(2.1 + (p.seed % 7) / 5).toFixed(1)} МБ` }),
                p.deleted || S.photos.trashed[p.id] ? row({ ic: 'Trash2', bg: '#8e8e93', title: 'Удалено', sub: `${dayLabel(delTime(p))}, ${fmtHM(delTime(p))}` }) : null,
              ]),
            );
          },
        });
      }
      load();
    }

    setTab('lib');
    return {
      onShow({ intent }) {
        if (intent?.photo) { const p = PHOTOS_STATIC.find((x) => x.id === intent.photo); if (p) openViewer([p], 0); }
      },
    };
  },
};
