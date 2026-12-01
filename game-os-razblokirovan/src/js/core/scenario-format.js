const identifier = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9_:-]*$/i.test(v) && !Object.hasOwn(Object.prototype, v);
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v) => typeof v === 'string' && v.trim().length > 0;
const seconds = (v) => Number.isFinite(v) && v >= 0 && v <= 86400 * 365;
const milliseconds = (v) => Number.isFinite(v) && v >= 0 && v <= 86400 * 1000;
const flags = (v) => object(v) && Object.entries(v).every(([k, x]) => identifier(k) && typeof x === 'boolean');
const signals = new Set(['unlock', 'openApp', 'closeApp', 'readChat', 'reply', 'choice', 'lowBattery', 'trace']);
const checks = {
  message: (a) => identifier(a.chat) && (text(a.text) || text(a.photo) || text(a.voice)) &&
    (a.typing === undefined || milliseconds(a.typing)) &&
    (a.choices === undefined || (Array.isArray(a.choices) && a.choices.length > 0 &&
      a.choices.every((c) => object(c) && identifier(c.id) && text(c.text) && (c.set === undefined || flags(c.set))) &&
      new Set(a.choices.map((c) => c.id)).size === a.choices.length)),
  notify: (a) => identifier(a.app) && text(a.title) && text(a.body),
  flag: (a) => identifier(a.key) && (a.value === undefined || typeof a.value === 'boolean'),
  wait: (a) => milliseconds(a.ms),
  battery: (a) => Number.isFinite(a.delta),
  toast: (a) => text(a.text),
  trace: (a) => (a.traceType === undefined || identifier(a.traceType)) && (a.data === undefined || object(a.data)),
  ending: (a) => identifier(a.id) && text(a.title),
};

export function matchesSignal(on, type, payload) {
  if (on.type !== type) return false;
  if (!['app', 'chat', 'id', 'kind'].every((k) => on[k] === undefined || on[k] === payload[k])) return false;
  return on.text === undefined || (typeof payload.text === 'string' &&
    on.text.trim().toLowerCase() === payload.text.trim().toLowerCase());
}

export function validateScenario(data) {
  const fail = (path) => { throw new Error(`Некорректный сценарий: ${path}`); };
  if (!object(data) || !identifier(data.id) || !Array.isArray(data.events)) fail('id / events');
  const ids = new Map();
  for (const [i, ev] of data.events.entries()) {
    const path = `events[${i}]`;
    if (!object(ev) || !identifier(ev.id) || ids.has(ev.id)) fail(`${path}.id`);
    ids.set(ev.id, ev);
    if (!object(ev.on)) fail(`${path}.on`);
    const { on } = ev;
    const filters = { openApp: ['app'], closeApp: ['app'], readChat: ['chat'], reply: ['chat', 'text'], choice: ['id', 'chat'], trace: ['kind'] };
    const allowed = on.type === 'time' ? ['at'] : on.type === 'after' ? ['event', 'delay'] : Object.hasOwn(filters, on.type) ? filters[on.type] : [];
    if (Object.keys(on).some((k) => k !== 'type' && !allowed.includes(k))) fail(`${path}.on (поле фильтра)`);
    if (on.type === 'time' ? !seconds(on.at) : on.type === 'after' ? !identifier(on.event) || !seconds(on.delay) : !signals.has(on.type)) fail(`${path}.on`);
    if (['app', 'chat', 'id', 'kind'].some((k) => on[k] !== undefined && !identifier(on[k])) || (on.text !== undefined && !text(on.text))) fail(`${path}.on (значение фильтра)`);
    if (ev.repeat !== undefined && (typeof ev.repeat !== 'boolean' || (ev.repeat && !signals.has(on.type)))) fail(`${path}.repeat`);
    if (ev.if !== undefined && !flags(ev.if)) fail(`${path}.if`);
    if (!Array.isArray(ev.actions) || !ev.actions.length) fail(`${path}.actions`);
    ev.actions.forEach((a, j) => {
      if (!object(a) || !Object.hasOwn(checks, a.type) || !checks[a.type](a)) fail(`${path}.actions[${j}]`);
    });
  }
  for (const ev of ids.values()) {
    const chain = new Set([ev.id]);
    let current = ev;
    while (current.on.type === 'after') {
      const id = current.on.event;
      if (!ids.has(id) || chain.has(id)) fail(`${ev.id}: отсутствующая или циклическая зависимость ${id}`);
      chain.add(id);
      current = ids.get(id);
    }
  }
  return data;
}
