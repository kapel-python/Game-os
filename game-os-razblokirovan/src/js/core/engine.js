// Движок: сообщения, «следы», флаги, сценарные события по расписанию и триггерам.
import { S, bus, rt, commit, saveNow, trace, setFlag, online, phoneNow } from '../state.js';
import { os } from './os.js';
import { SCENARIO } from '../data/scenario.js';
import { matchesSignal } from './scenario-format.js';
import { CONTACTS, WEATHER } from '../data/phone.js';
import { sleep, uid, fmtClock, clamp } from '../util.js';
import { sfx } from '../sfx.js';

const tpl = (s = '') =>
  s.replace(/\{(\w+)\}/g, (_, k) => ({
    time: fmtClock(new Date(phoneNow())),
    battery: `${Math.round(S.battery.level)}%`,
    city: WEATHER.city,
    temp: `${WEATHER.temp}°`,
  }[k] ?? ''));

export const contactName = (id) => CONTACTS.find((c) => c.id === id)?.name || id;
export function getChat(id) {
  if (!S.chats[id]) S.chats[id] = { id, unread: 0, messages: [] };
  return S.chats[id];
}
export const isUnseen = (m) => m.from !== 'me' && !m.seen && m.status !== 'read';
export const unreadCount = (c) => c.messages.filter(isUnseen).length;
export const totalUnread = () => Object.values(S.chats).reduce((n, c) => n + unreadCount(c), 0);

// ───────────────────────────── Входящие
export async function deliver(chatId, o) {
  if (!online()) { S.queue.push({ chatId, o }); commit(); return null; }
  if (o.typing) {
    rt.typing[chatId] = true;
    bus.emit('typing', chatId);
    await sleep(o.typing);
    delete rt.typing[chatId];
    bus.emit('typing', chatId);
    if (!online()) { S.queue.push({ chatId, o: { ...o, typing: 0 } }); commit(); return null; }
  }
  const chat = getChat(chatId);
  const msg = { id: uid(), from: o.from || chatId, text: tpl(o.text || ''), t: phoneNow(), status: 'received' };
  if (o.photo) msg.photo = o.photo;
  if (o.voice) msg.voice = o.voice;
  if (o.choices) msg.choices = o.choices;
  chat.messages.push(msg);
  const viewing = rt.openChat === chatId && os.view === 'app' && rt.currentApp === 'messages' && !rt.sleeping;
  if (viewing) {
    msg.seen = true;
    sfx('receive');
  } else if (o.notify !== false) {
    os.notify({ app: 'messages', title: contactName(chatId), body: msg.text || '📷 Фото', intent: { chat: chatId }, sender: chatId });
  }
  commit('chats');
  return msg;
}

// ───────────────────────────── Исходящие (от имени владельца)
export function send(chatId, text, extra = {}) {
  const chat = getChat(chatId);
  const m = { id: uid(), from: 'me', text, t: phoneNow(), status: online() ? 'sent' : 'failed', ...extra };
  chat.messages.push(m);
  chat.draft = '';
  sfx('send');
  trace('send', { chat: chatId, text });
  commit('chats');
  if (m.status === 'sent') {
    setTimeout(() => { if (m.status === 'sent') { m.status = 'delivered'; commit('chats'); } }, 700);
    if (!chat.service) setTimeout(() => { if (m.status === 'delivered') { m.status = 'read'; commit('chats'); } }, 3500 + Math.random() * 3000);
  }
  if (m.status === 'sent') trigger('reply', { chat: chatId, text });
  return m;
}
export function retry(chatId, msgId) {
  const m = getChat(chatId).messages.find((x) => x.id === msgId);
  if (!m || m.from !== 'me' || m.status !== 'failed' || !online()) return false;
  m.status = 'sent';
  commit('chats');
  setTimeout(() => { if (m.status === 'sent') { m.status = 'delivered'; commit('chats'); } }, 700);
  trigger('reply', { chat: chatId, text: m.text });
  return true;
}

/** Владелец открыл переписку: собеседник увидит «прочитано». Это след. */
export function markRead(chatId) {
  const c = S.chats[chatId];
  if (!c) return;
  let newly = false;
  c.messages.forEach((m) => { if (isUnseen(m)) { m.seen = true; newly = true; } });
  const prevCount = S.notifications.length;
  S.notifications = S.notifications.filter((n) => !(n.app === 'messages' && n.intent?.chat === chatId));
  if (prevCount !== S.notifications.length) commit('notif');
  if (newly) {
    trace('read', { chat: chatId });
    setFlag(`read:${chatId}`);
    commit('chats');
    trigger('readChat', { chat: chatId });
  }
}

export async function choose(chatId, msgId, choiceId) {
  const c = getChat(chatId);
  const m = c.messages.find((x) => x.id === msgId);
  const ch = m?.choices?.find((x) => x.id === choiceId);
  if (!ch || m.answered || !online()) return;
  m.answered = choiceId;
  Object.entries(ch.set || {}).forEach(([k, v]) => setFlag(k, v));
  trace('choice', { id: choiceId, chat: chatId });
  send(chatId, ch.text);
  trigger('choice', { id: choiceId, chat: chatId });
}

export function flush() {
  if (!online()) return;
  while (S.queue.length) {
    const { chatId, o } = S.queue.shift();
    // Сохраняем очередь до восстановления связи; при доставке не повторяем эффект набора.
    void deliver(chatId, { ...o, typing: 0 });
  }
  saveNow();
}
bus.on('connectivity', flush);

// ───────────────────────────── Сценарий
const events = new Map(SCENARIO.events.map((ev) => [ev.id, ev]));
const running = new Set();
let timer;
const progress = S.scenario.id === SCENARIO.id ? S.scenario : {
  id: SCENARIO.id,
  fired: !S.scenario.id && SCENARIO.id === 'demo' ? S.scenario.fired : {},
  pending: {},
};
S.scenario = progress;

function canFire(ev) {
  if (progress.ending || progress.pending[ev.id] || (progress.fired[ev.id] && !ev.repeat)) return false;
  return Object.entries(ev.if || {}).every(([k, value]) => (S.flags[k] ?? false) === value);
}

function fire(ev) {
  if (!canFire(ev)) return;
  progress.fired[ev.id] = Date.now();
  progress.pending[ev.id] = { next: 0, wakeAt: null };
  saveNow();
  void run(ev);
}

async function run(ev) {
  const job = progress.pending[ev.id];
  if (!job || running.has(ev.id)) return;
  running.add(ev.id);
  try {
    while (job.next < ev.actions.length) {
      const a = ev.actions[job.next];
      if (a.type === 'wait') {
        job.wakeAt ??= Date.now() + a.ms;
        if (job.wakeAt > Date.now()) { saveNow(); return; }
      } else if (a.type === 'message') {
        await deliver(a.chat, a);
      } else {
        act(a);
      }
      job.wakeAt = null;
      job.next++;
      saveNow();
    }
    delete progress.pending[ev.id];
    saveNow();
  } catch (error) {
    console.error('Сценарное событие остановлено:', ev.id, error);
    job.failed = true;
    saveNow();
  } finally { running.delete(ev.id); }
}

function act(a) {
  switch (a.type) {
    case 'notify': os.notify(a); break;
    case 'flag': setFlag(a.key, a.value ?? true); break;
    case 'battery': S.battery.level = clamp(S.battery.level + a.delta, 0, 100); commit('battery'); break;
    case 'toast': os.toast(a.text); break;
    case 'trace': trace(a.traceType || 'custom', a.data); break;
    case 'ending':
      if (!progress.ending) {
        progress.ending = { id: a.id, title: a.title, at: phoneNow() };
        os.toast(a.title);
        commit('ending');
      }
      break;
  }
}

const signals = [];
let dispatching = false;
export function trigger(type, payload = {}) {
  signals.push({ type, payload });
  if (dispatching) return;
  dispatching = true;
  try {
    // Ограничиваем каскад, если повторяемые события породили циклические сигналы.
    for (let count = 0; signals.length && count < 100; count++) {
      const next = signals.shift();
      for (const ev of SCENARIO.events) if (matchesSignal(ev.on, next.type, next.payload)) fire(ev);
    }
    if (signals.length) console.warn('Сценарий: превышен лимит каскада событий');
  } finally { signals.length = 0; dispatching = false; }
}

export function tick() {
  for (const [id, job] of Object.entries(progress.pending)) {
    if (events.has(id) && !job.failed && (!job.wakeAt || Date.now() >= job.wakeAt)) void run(events.get(id));
  }
  if (!S.firstUnlockAt) return;
  const now = Date.now();
  for (const ev of SCENARIO.events) {
    const on = ev.on;
    if (on.type === 'time' && now - S.firstUnlockAt >= on.at * 1000) fire(ev);
    if (on.type === 'after' && progress.fired[on.event] && now - progress.fired[on.event] >= on.delay * 1000) fire(ev);
  }
}
export function startEngine() {
  if (timer !== undefined) return;
  bus.on('trace', ({ type, ...data }) => trigger('trace', { ...data, kind: type }));
  timer = setInterval(tick, 500);
  flush();
  tick();
}
