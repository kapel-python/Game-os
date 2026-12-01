import { S, commit, trace, phoneNow } from '../state.js';
import { h, clear, uid, MONTHS_NOM, DAYS, DAYS_SHORT, cap, fmtHM, fmtDM, sameDay, startOfDay, SPR, play, pad } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, group, row, openSheet, confirmDialog, emptyState, toggle } from '../ui/components.js';
import { drag } from '../gesture.js';
import { os } from '../core/os.js';
import { sfx } from '../sfx.js';

const COLORS = ['#0a84ff', '#ff375f', '#30d158', '#ff9f0a', '#bf5af2', '#ff453a'];

export default {
  id: 'calendar',
  name: 'Календарь',
  glyph: 'Calendar',
  bg: 'linear-gradient(180deg,#ffffff,#f2f2f7)',
  fg: '#ff3b30',
  drain: 0.9,
  shortcuts: [{ title: 'Новое событие', icon: 'Plus', intent: { add: true } }],

  mount(root, ctx) {
    const nav = new Nav(root);
    const now0 = new Date(phoneNow());
    let year = now0.getFullYear(), month = now0.getMonth(), sel = startOfDay(phoneNow());
    const gridBox = h('div.cal-grid');
    const agenda = h('div.cal-agenda');
    const weekdays = h('div.cal-wd', {}, ...['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((d, i) => h('span', { class: i > 4 ? 'we' : '' }, d)));
    const evOn = (ts) => S.events.filter((e) => sameDay(e.start, ts) || (e.allDay && e.start <= ts + 864e5 && e.end >= ts)).sort((a, b) => a.start - b.start);

    const main = page({
      title: 'Календарь',
      right: [h('button.nb-btn.glass-ui.press', { 'aria-label': 'Сегодня', onClick: today }, h('b', { style: { fontSize: '14px', padding: '0 6px' } }, 'Сегодня')), h('button.nb-btn.glass-ui.press', { 'aria-label': 'Добавить', html: icon('Plus', 22, 2.6), onClick: () => addSheet() })],
      build(c) {
        c.append(h('div.cal-head', {}, h('button.cal-arr.press', { html: icon('ChevronLeft', 22, 2.6), onClick: () => shift(-1) }), h('div.cal-title'), h('button.cal-arr.press', { html: icon('ChevronRight', 22, 2.6), onClick: () => shift(1) })), weekdays, gridBox, agenda);
      },
    });
    nav.push(main);

    function today() { const d = new Date(phoneNow()); year = d.getFullYear(); month = d.getMonth(); sel = startOfDay(phoneNow()); render(0); }
    function shift(dir) { month += dir; if (month < 0) { month = 11; year--; } if (month > 11) { month = 0; year++; } render(dir); }

    function render(dir = 0) {
      main.content.querySelector('.cal-title').textContent = `${MONTHS_NOM[month]} ${year}`;
      const first = new Date(year, month, 1);
      const offset = (first.getDay() + 6) % 7;
      const cells = [];
      for (let i = 0; i < 42; i++) {
        const d = new Date(year, month, 1 - offset + i);
        const ts = d.getTime();
        const evs = evOn(ts);
        const isToday = sameDay(ts, phoneNow());
        cells.push(h('button.cal-day.press' + (d.getMonth() !== month ? '.out' : '') + (isToday ? '.today' : '') + (sameDay(ts, sel) ? '.sel' : ''), { onClick: () => { sel = ts; if (d.getMonth() !== month) { month = d.getMonth(); year = d.getFullYear(); } sfx('tick'); render(); } },
          h('span', {}, d.getDate()), h('div.dots', {}, ...evs.slice(0, 3).map((e) => h('i', { style: { background: e.color } })))));
      }
      clear(gridBox);
      gridBox.append(...cells);
      if (dir) gridBox.animate([{ opacity: 0, transform: `translateX(${dir * 30}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' });
      // повестка
      clear(agenda);
      const d = new Date(sel);
      const evs = evOn(sel);
      agenda.append(h('div.ag-title', {}, `${cap(DAYS[d.getDay()])}, ${fmtDM(sel)}`));
      if (!evs.length) agenda.append(h('div.ag-empty', {}, 'Нет событий'));
      else agenda.append(group(evs.map((e) => row({
        leftNode: h('i.ev-bar', { style: { background: e.color } }),
        title: e.title, sub: [e.allDay ? 'Весь день' : `${fmtHM(e.start)} – ${fmtHM(e.end)}`, e.place ? ` · ${e.place}` : ''],
        onClick: () => detail(e),
      }))));
    }

    drag(gridBox, {
      axis: 'x',
      onEnd: ({ dx, vx }) => { if (dx < -50 || vx < -500) shift(1); else if (dx > 50 || vx > 500) shift(-1); },
    });

    function detail(e) {
      trace('viewEvent', { event: e.id, title: e.title });
      openSheet({
        title: 'Событие', host: root,
        build(b, ctl) {
          b.append(
            h('div.ev-hero', {}, h('i', { style: { background: e.color } }), h('div', {}, h('h2', {}, e.title), h('span', {}, `${cap(DAYS[new Date(e.start).getDay()])}, ${fmtDM(e.start)}`))),
            group([row({ title: 'Время', detail: e.allDay ? 'Весь день' : `${fmtHM(e.start)} – ${fmtHM(e.end)}` }), e.place ? row({ title: 'Место', detail: e.place, chevron: true, onClick: () => { ctl.close(); os.open('maps'); } }) : null]),
            group([row({ title: 'Удалить событие', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Удалить событие?', message: e.title, okLabel: 'Удалить', danger: true, host: root })) { S.events.splice(S.events.indexOf(e), 1); trace('deleteEvent', { title: e.title }); commit(); ctl.close(); render(); } } })]));
        },
      });
    }
    function addSheet() {
      openSheet({
        title: 'Новое событие', host: root, full: true,
        build(b, ctl) {
          const d0 = new Date(sel);
          const ymd = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`;
          const title = h('input.f-input', { placeholder: 'Название', type: 'text' });
          const place = h('input.f-input', { placeholder: 'Место', type: 'text' });
          const date = h('input.f-input', { type: 'date', value: ymd });
          const t1 = h('input.f-input', { type: 'time', value: '12:00' });
          const t2 = h('input.f-input', { type: 'time', value: '13:00' });
          let color = COLORS[0], allDay = false;
          const colors = h('div.f-colors', {}, ...COLORS.map((c, i) => h('button' + (i === 0 ? '.on' : ''), { style: { background: c }, onClick: (e) => { color = c; colors.querySelectorAll('button').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); } })));
          b.append(group([h('div.row', {}, title), h('div.row', {}, place)]),
            group([row({ title: 'Весь день', right: toggle(false, (v) => (allDay = v)) }), row({ title: 'Дата', right: date }), row({ title: 'Начало', right: t1 }), row({ title: 'Конец', right: t2 })]),
            group([h('div.row', {}, h('div.row-txt', {}, h('div.row-title', {}, 'Цвет')), colors)]),
            h('div.pad-x', {}, h('button.sf-btn.big.press', { onClick: save }, 'Добавить')));
          setTimeout(() => title.focus(), 350);
          function save() {
            if (!title.value.trim()) { title.focus(); return; }
            const [y, m, dd] = date.value.split('-').map(Number);
            const [h1, m1] = t1.value.split(':').map(Number), [h2, m2] = t2.value.split(':').map(Number);
            const ev = { id: uid(), title: title.value.trim(), place: place.value.trim(), color, allDay, start: new Date(y, m - 1, dd, allDay ? 0 : h1, allDay ? 0 : m1).getTime(), end: new Date(y, m - 1, dd, allDay ? 23 : h2, allDay ? 59 : m2).getTime() };
            S.events.push(ev);
            trace('addEvent', { title: ev.title });
            commit(); ctl.close(); render();
            os.toast('Событие добавлено', 'Check');
          }
        },
      });
    }

    render();
    return { onShow({ intent }) { if (intent?.add) addSheet(); } };
  },
};
