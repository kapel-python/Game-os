// Генератор данных «Здоровья» (детерминированный, зависит только от даты)
import { rng, startOfDay } from '../util.js';
import { HEALTH_EVENTS } from './phone.js';

let cache = null, cacheDay = 0;

export function getHealth(now = Date.now()) {
  const today = startOfDay(now);
  if (cache && cacheDay === today) return cache;
  const days = [];
  for (let d = 6; d >= 0; d--) {
    const date = today - d * 864e5;
    const r = rng(Math.floor(date / 864e5) % 9973);
    const isToday = d === 0;
    const limit = isToday ? now : date + 864e5;
    const ev = HEALTH_EVENTS.filter((e) => e.daysAgo === d);
    const hr = [];
    for (let t = date; t < limit; t += 15 * 60000) {
      const hour = (t - date) / 36e5;
      let bpm = hour < 7 ? 54 + Math.sin(hour * 1.3) * 3 + r() * 5 : 70 + Math.sin(hour / 3) * 6 + r() * 14;
      for (const e of ev) bpm += Math.max(0, (e.bpm - 80)) * Math.exp(-Math.pow((hour - e.hour) / 0.55, 2));
      hr.push({ t, bpm: Math.round(bpm) });
    }
    // сон: ночь, закончившаяся в этот день
    const bed = date - 50 * 60000 + Math.round((r() - 0.5) * 50) * 60000; // ~23:10
    const wake = date + (7 * 60 + Math.round(r() * 40)) * 60000;
    const stages = [];
    let cur = bed;
    const order = ['core', 'deep', 'core', 'rem'];
    let i = 0;
    while (cur < wake) {
      const st = order[i++ % 4];
      const len = (st === 'deep' ? 25 + r() * 25 : st === 'rem' ? 15 + r() * 20 : 30 + r() * 30) * 60000;
      const to = Math.min(wake, cur + len);
      stages.push({ stage: st, from: cur, to });
      cur = to;
      if (r() > 0.78 && cur < wake) { const aw = Math.min(wake, cur + (3 + r() * 8) * 60000); stages.push({ stage: 'awake', from: cur, to: aw }); cur = aw; }
    }
    const frac = isToday ? Math.min(1, (now - date) / 864e5 + 0.05) : 1;
    days.push({
      date, hr, sleep: { bed, wake, stages },
      steps: Math.round((4200 + r() * 7600) * frac),
      energy: Math.round((380 + r() * 420) * frac),
      exercise: Math.round((12 + r() * 50) * frac),
      stand: Math.min(12, Math.round((6 + r() * 7) * frac)),
      rest: Math.round(57 + r() * 6),
      water: Math.round((1.1 + r() * 1.2) * 10) / 10,
    });
  }
  cache = { days, events: HEALTH_EVENTS };
  cacheDay = today;
  return cache;
}
export const sleepMinutes = (sl) => Math.round(sl.stages.filter((s) => s.stage !== 'awake').reduce((n, s) => n + (s.to - s.from), 0) / 60000);
