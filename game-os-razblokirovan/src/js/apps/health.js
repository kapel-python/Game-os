import { S, trace, phoneNow } from '../state.js';
import { h, clear, fmtHM, DAYS, DAYS_SHORT, cap, fmtDM, startOfDay, dayLabel, view } from '../util.js';
import { icon } from '../icons.js';
import { page, Nav, group, row } from '../ui/components.js';
import { getHealth, sleepMinutes } from '../data/health.js';

const STAGE = { awake: ['Бодрствование', '#ff9f0a', 0], rem: ['REM', '#64d2ff', 1], core: ['Базовый', '#0a84ff', 2], deep: ['Глубокий', '#5e5ce6', 3] };
const hm = (min) => `${Math.floor(min / 60)} ч ${String(min % 60).padStart(2, '0')} мин`;
const ring = (pct, r, color) => {
  const c = 2 * Math.PI * r;
  return `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-opacity=".2" stroke-width="11"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(c * Math.min(1, pct)).toFixed(1)} ${c}" transform="rotate(-90 60 60)"/>`;
};

export default {
  id: 'health',
  name: 'Здоровье',
  glyph: 'Heart',
  bg: 'linear-gradient(180deg,#ffffff,#f1f1f6)',
  fg: '#ff2d55',
  drain: 1,

  mount(root, ctx) {
    const nav = new Nav(root);
    const H = () => getHealth(phoneNow());
    const cardEl = (ic, color, title, right, content, onClick) =>
      h('button.hl-card.press', { onClick }, h('div.hl-hd', {}, h('span', { style: { color }, html: icon(ic, 17, 2.4, ic === 'Heart' ? 'fill' : '') }), h('b', { style: { color } }, title), h('em', {}, right), h('i', { html: icon('ChevronRight', 16, 2.6) })), content);

    function summary() {
      const d = H().days.at(-1);
      const last = d.hr.at(-1)?.bpm ?? 0;
      const hrs = d.hr.map((p) => p.bpm);
      const slp = H().days.at(-1).sleep;
      const sm = sleepMinutes(slp);
      const max = Math.max(...H().days.map((x) => x.steps));
      const content = h('div.hl-grid', {},
        cardEl('Activity', '#ff2d55', 'Активность', 'Сегодня', h('div.act', {},
          h('div.act-ring', { html: `<svg viewBox="0 0 120 120" width="110" height="110">${ring(d.energy / 600, 50, '#ff2d55') + ring(d.exercise / 30, 37, '#8be000') + ring(d.stand / 12, 24, '#00d5ff')}</svg>` }),
          h('div.act-n', {}, h('div', { style: { color: '#ff2d55' } }, h('small', {}, 'Движение'), h('b', {}, `${d.energy}/600 ккал`)), h('div', { style: { color: '#6dbd00' } }, h('small', {}, 'Упражнения'), h('b', {}, `${d.exercise}/30 мин`)), h('div', { style: { color: '#00b8e6' } }, h('small', {}, 'Разминка'), h('b', {}, `${d.stand}/12 ч`)))), () => {}),
        cardEl('Heart', '#ff2d55', 'Пульс', fmtHM(d.hr.at(-1)?.t || phoneNow()), h('div.hl-big', {}, last, h('small', {}, ' уд/мин'), h('div.hl-sub', {}, `Сегодня: ${Math.min(...hrs)}–${Math.max(...hrs)}`)), () => hrDetail(6)),
        cardEl('BedDouble', '#5e5ce6', 'Сон', 'Прошлая ночь', h('div.hl-big', {}, `${Math.floor(sm / 60)}`, h('small', {}, ' ч '), String(sm % 60).padStart(2, '0'), h('small', {}, ' мин'), h('div.hl-sub', {}, `${fmtHM(slp.bed)} – ${fmtHM(slp.wake)}`)), () => sleepDetail(6)),
        cardEl('Footprints', '#ff9f0a', 'Шаги', 'Сегодня', h('div', {}, h('div.hl-big', {}, d.steps.toLocaleString('ru-RU')), h('div.mini-bars', {}, ...H().days.map((x) => h('i', { style: { height: `${Math.max(8, (x.steps / max) * 100)}%` } })))), () => stepsDetail()),
        h('div.hl-two', {},
          cardEl('Flame', '#ff9f0a', 'Энергия', '', h('div.hl-big.sm', {}, d.energy, h('small', {}, ' ккал')), () => {}),
          cardEl('Droplet', '#0a84ff', 'Вода', '', h('div.hl-big.sm', {}, d.water, h('small', {}, ' л')), () => {})));
      return content;
    }
    const main = page({ title: 'Сводка', build(c) { c.append(h('div.hl', {}, summary())); } });
    nav.push(main);

    // ───────── Пульс
    function dayChips(selected, onPick) {
      const ds = H().days;
      return h('div.hl-days', {}, ...ds.map((d, i) => h('button.hl-day.press' + (i === selected ? '.on' : ''), { onClick: () => onPick(i) }, h('small', {}, DAYS_SHORT[new Date(d.date).getDay()]), h('b', {}, new Date(d.date).getDate()))));
    }
    function hrDetail(di) {
      const pg = page({ title: 'Пульс', large: false, cls: 'hl-page', build() {} });
      const draw = () => {
        const d = H().days[di];
        trace('viewHealth', { metric: 'heart', day: di });
        const hr = d.hr;
        const W = 340, Ht = 200, pr = 34, pb = 20;
        const lo = 40, hi = Math.max(160, ...hr.map((p) => p.bpm + 8));
        const x = (t) => ((t - d.date) / 864e5) * (W - pr);
        const y = (b) => Ht - pb - ((b - lo) / (hi - lo)) * (Ht - pb - 8);
        const pts = hr.map((p) => `${x(p.t).toFixed(1)},${y(p.bpm).toFixed(1)}`);
        const maxP = hr.reduce((a, p) => (p.bpm > a.bpm ? p : a), hr[0]);
        const minP = hr.reduce((a, p) => (p.bpm < a.bpm ? p : a), hr[0]);
        const avg = Math.round(hr.reduce((n, p) => n + p.bpm, 0) / hr.length);
        const grid = [60, 100, 140].filter((g) => g < hi).map((g) => `<line x1="0" x2="${W - pr}" y1="${y(g)}" y2="${y(g)}" stroke="var(--sep)" stroke-dasharray="3 4"/><text x="${W - pr + 6}" y="${y(g) + 4}" fill="var(--fg2)" font-size="11">${g}</text>`).join('');
        const xl = [0, 6, 12, 18].map((hr_) => `<text x="${x(d.date + hr_ * 36e5)}" y="${Ht - 4}" fill="var(--fg2)" font-size="11">${hr_}</text>`).join('');
        const evt = H().events.find((e) => e.daysAgo === 6 - di);
        const svg = `<svg viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}"><defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff2d55" stop-opacity=".35"/><stop offset="1" stop-color="#ff2d55" stop-opacity="0"/></linearGradient></defs>${grid}${xl}<path d="M${pts.join('L')}L${x(hr.at(-1).t)},${Ht - pb}L0,${Ht - pb}Z" fill="url(#hg)"/><polyline points="${pts.join(' ')}" fill="none" stroke="#ff2d55" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(maxP.t)}" cy="${y(maxP.bpm)}" r="5" fill="#ff2d55" stroke="#fff" stroke-width="2"/></svg>`;
        const chart = h('div.hl-chart', { html: svg });
        const cross = h('div.hl-cross', {}, h('i'), h('div', {}));
        chart.append(cross);
        const scrub = (e) => {
          const r = chart.getBoundingClientRect();
          const px = ((e.clientX - r.left) / view.scale) / (r.width / view.scale) * W;
          const t = d.date + clamp01(px / (W - pr)) * 864e5;
          const p = hr.reduce((a, q) => (Math.abs(q.t - t) < Math.abs(a.t - t) ? q : a), hr[0]);
          cross.style.display = 'block';
          cross.style.left = `${(x(p.t) / W) * 100}%`;
          cross.querySelector('div').innerHTML = `<b>${p.bpm}</b> уд/мин<small>${fmtHM(p.t)}</small>`;
        };
        chart.style.touchAction = 'none';
        chart.addEventListener('pointerdown', (e) => { chart.setPointerCapture(e.pointerId); scrub(e); });
        chart.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') scrub(e); });
        chart.addEventListener('pointerup', () => (cross.style.display = 'none'));
        pg.content.replaceChildren(
          h('div.hl-title', {}, h('h1', {}, 'Пульс'), h('span', {}, `${cap(dayLabel(d.date))}, ${fmtDM(d.date)}`)),
          dayChips(di, (i) => { di = i; draw(); }),
          h('div.hl-box', {}, h('div.hl-range', {}, h('small', {}, 'Диапазон'), h('b', {}, `${minP.bpm}–${maxP.bpm}`, h('small', {}, ' уд/мин'))), chart),
          group([
            row({ title: 'Максимум', sub: evt ? evt.label : '', detail: `${maxP.bpm} уд/мин · ${fmtHM(maxP.t)}` }),
            row({ title: 'Минимум', detail: `${minP.bpm} уд/мин · ${fmtHM(minP.t)}` }),
            row({ title: 'Среднее', detail: `${avg} уд/мин` }),
            row({ title: 'Пульс покоя', detail: `${d.rest} уд/мин` }),
          ]));
      };
      nav.push(pg);
      draw();
    }
    const clamp01 = (v) => Math.max(0, Math.min(1, v));

    // ───────── Сон
    function sleepDetail(di) {
      const pg = page({ title: 'Сон', large: false, cls: 'hl-page', build() {} });
      const draw = () => {
        const d = H().days[di], sl = d.sleep;
        trace('viewHealth', { metric: 'sleep', day: di });
        const W = 340, rowH = 34, Ht = rowH * 4 + 24;
        const x = (t) => ((t - sl.bed) / (sl.wake - sl.bed)) * W;
        const rects = sl.stages.map((s) => `<rect x="${x(s.from)}" y="${STAGE[s.stage][2] * rowH + 4}" width="${Math.max(2, x(s.to) - x(s.from))}" height="${rowH - 8}" rx="5" fill="${STAGE[s.stage][1]}"/>`).join('');
        const labels = Object.values(STAGE).map(([n, c, i]) => `<text x="2" y="${i * rowH + 3}" fill="var(--fg2)" font-size="10">${n}</text>`).join('');
        const totals = {};
        sl.stages.forEach((s) => (totals[s.stage] = (totals[s.stage] || 0) + (s.to - s.from) / 60000));
        const sm = sleepMinutes(sl);
        pg.content.replaceChildren(
          h('div.hl-title', {}, h('h1', {}, 'Сон'), h('span', {}, `Ночь на ${fmtDM(d.date)}`)),
          dayChips(di, (i) => { di = i; draw(); }),
          h('div.hl-box', {}, h('div.hl-range', {}, h('small', {}, 'Всего'), h('b', {}, hm(sm))), h('div.hl-chart', { html: `<svg viewBox="0 0 ${W} ${Ht}" width="${W}" height="${Ht}">${rects}<text x="0" y="${Ht - 4}" fill="var(--fg2)" font-size="11">${fmtHM(sl.bed)}</text><text x="${W}" text-anchor="end" y="${Ht - 4}" fill="var(--fg2)" font-size="11">${fmtHM(sl.wake)}</text></svg>` })),
          group(Object.entries(STAGE).map(([k, [n, c]]) => row({ leftNode: h('i.dotc', { style: { background: c } }), title: n, detail: hm(Math.round(totals[k] || 0)) }))),
          group([row({ title: 'Лёг спать', detail: fmtHM(sl.bed) }), row({ title: 'Проснулся', detail: fmtHM(sl.wake) })]));
      };
      nav.push(pg);
      draw();
    }

    // ───────── Шаги
    function stepsDetail() {
      trace('viewHealth', { metric: 'steps' });
      const ds = H().days, max = Math.max(...ds.map((x) => x.steps));
      const avg = Math.round(ds.reduce((n, x) => n + x.steps, 0) / ds.length);
      const pg = page({ title: 'Шаги', large: false, cls: 'hl-page', build(c) {
        c.append(h('div.hl-title', {}, h('h1', {}, 'Шаги'), h('span', {}, 'Последние 7 дней')),
          h('div.hl-box', {}, h('div.hl-range', {}, h('small', {}, 'В среднем'), h('b', {}, avg.toLocaleString('ru-RU'))),
            h('div.bar-chart', {}, ...ds.map((d) => h('div', {}, h('i', { style: { height: `${(d.steps / max) * 100}%` } }), h('small', {}, DAYS_SHORT[new Date(d.date).getDay()]))))),
          group(ds.slice().reverse().map((d) => row({ title: cap(dayLabel(d.date)), sub: fmtDM(d.date), detail: d.steps.toLocaleString('ru-RU') }))));
      } });
      nav.push(pg);
    }

    return { onShow({ intent }) { if (intent?.metric === 'hr') hrDetail(intent.day ?? 6); } };
  },
};
