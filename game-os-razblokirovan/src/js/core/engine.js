// Движок: сообщения, «следы», флаги, сценарные события по расписанию и триггерам.
import { S, bus, rt, commit, trace, setFlag, online, phoneNow } from '../state.js';
import { os } from './os.js';
import { SCENARIO } from '../data/scenario.js';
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
  trigger('reply', { chat: chatId, text });
  return m;
}
export function retry(chatId, msgId) {
  const m = getChat(chatId).messages.find((x) => x.id === msgId);
  if (!m || !online()) return false;
  m.status = 'sent';
  commit('chats');
  setTimeout(() => { m.status = 'delivered'; commit('chats'); }, 700);
  return true;
}

/** Владелец открыл переписку: собеседник увидит «прочитано». Это след. */
export function markRead(chatId) {
  const c = S.chats[chatId];
  if (!c) return;
  let newly = false;
  c.messages.forEach((m) => { if (isUnseen(m)) { m.seen = true; newly = true; } });
  S.notifications = S.notifications.filter((n) => !(n.app === 'messages' && n.intent?.chat === chatId));
  bus.emit('notif');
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
  if (!ch || m.answered) return;
  m.answered = choiceId;
  Object.entries(ch.set || {}).forEach(([k, v]) => setFlag(k, v));
  trace('choice', { id: choiceId, chat: chatId });
  send(chatId, ch.text);
  trigger('choice', { id: choiceId, chat: chatId });
}

export function flush() {
  if (!online() || !S.queue.length) return;
  const q = S.queue.splice(0);
  commit();
  q.forEach((x, i) => setTimeout(() => deliver(x.chatId, { ...x.o, typing: x.o.typing ? 1200 : 0 }), 900 + i * 1400));
}
bus.on('connectivity', flush);

// ───────────────────────────── Сценарий
const canFire = (ev) => {
  if (S.scenario.fired[ev.id] && !ev.repeat) return false;
  if (ev.if) for (const k in ev.if) if (!!S.flags[k] !== !!ev.if[k]) return false;
  return true;
};
function fire(ev) {
  if (!canFire(ev)) return;
  S.scenario.fired[ev.id] = Date.now();
  commit();
  runActions(ev.actions);
}
async function runActions(list) {
  for (const a of list) {
    try { await act(a); } catch (e) { console.error(e); }
  }
}
async function act(a) {
  switch (a.type) {
    case 'message': await deliver(a.chat, a); break;
    case 'notify': os.notify(a); break;
    case 'flag': setFlag(a.key, a.value ?? true); break;
    case 'wait': await sleep(a.ms); break;
    case 'battery': S.battery.level = clamp(S.battery.level + a.delta, 0, 100); commit(); break;
    case 'toast': os.toast(a.text); break;
    case 'trace': trace(a.traceType || 'custom', a.data); break;
  }
}
export function trigger(type, payload = {}) {
  for (const ev of SCENARIO.events) {
    const on = ev.on;
    if (!on || on.type !== type) continue;
    if (on.app && on.app !== payload.app) continue;
    if (on.chat && on.chat !== payload.chat) continue;
    if (on.id && on.id !== payload.id) continue;
    fire(ev);
  }
}
export function tick() {
  if (!S.firstUnlockAt) return;
  const el = (Date.now() - S.firstUnlockAt) / 1000;
  for (const ev of SCENARIO.events) {
    const on = ev.on;
    if (on.type === 'time' && el >= on.at) fire(ev);
    else if (on.type === 'after') {
      const f = S.scenario.fired[on.event];
      if (f && Date.now() - f >= on.delay * 1000) fire(ev);
    }
  }
}
export function startEngine() {
  setInterval(tick, 1000);
  flush();
}
