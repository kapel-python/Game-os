// Глобальное состояние ОС + сохранение в браузере
import { buildSeed } from './data/phone.js';
import { emitter, debounce } from './util.js';

const KEY = 'razblokirovan:save';
const VER = 3;
export const bus = emitter();

/** Временное (не сохраняется) */
export const rt = { typing: {}, openChat: null, sleeping: false, playing: null, currentApp: null, view: 'lock', dead: false };

function defaults() {
  const now = Date.now();
  return {
    ver: VER,
    startedAt: now,
    firstUnlockAt: 0,
    clockOffset: 0,
    locked: true,
    battery: { level: 100, charging: false, eternal: false, warned20: false, warned10: false },
    settings: {
      airplane: false, wifi: true, bluetooth: true, cellular: true, dnd: false, lowPower: false, dark: false,
      brightness: 0.9, volume: 0.7, flashlight: false, rotationLock: true, wallpaper: 'liquid', autoLock: 300,
      passcode: '1234', passcodeOn: true, showHint: true, speed: 1, sounds: true, haptics: true, banners: true, textBig: false,
    },
    weatherCities: [
      { id: 'moscow', name: 'Москва', lat: 55.7558, lon: 37.6173, primary: true },
      { id: 'spb', name: 'Санкт-Петербург', lat: 59.9343, lon: 30.3351 },
      { id: 'karelia', name: 'Петрозаводск', lat: 61.7849, lon: 34.3469 },
      { id: 'istanbul', name: 'Стамбул', lat: 41.0082, lon: 28.9784 },
    ],
    flags: {},
    traces: [],
    notifications: [],
    queue: [],
    scenario: { fired: {} },
    recentApps: [],
    photos: { trashed: {}, restored: {}, purged: {}, fav: {} },
    health: {},
    usage: {},
    lastSeen: now,
    ...buildSeed(now),
  };
}

function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s.ver === VER) {
        const merged = {
          ...d,
          ...s,
          settings: { ...d.settings, ...s.settings },
          battery: { ...d.battery, ...s.battery },
          weatherCities: s.weatherCities?.length ? s.weatherCities : d.weatherCities,
        };
        return merged;
      }
    }
  } catch (e) { console.warn('save corrupted', e); }
  return d;
}

export const S = load();
const persist = debounce(() => {
  try { S.lastSeen = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn(e); }
}, 350);
export const save = persist;
export function saveNow() {
  try { S.lastSeen = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
}
export function commit(topic) {
  persist();
  bus.emit('state');
  if (topic) bus.emit(topic);
}
export function resetAll() {
  try { localStorage.removeItem(KEY); } catch {}
  location.reload();
}
window.addEventListener('beforeunload', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });

export const phoneNow = () => Date.now() + (S.clockOffset || 0);

/** Журнал «следов» игрока: что открыл, прочитал, удалил, кому написал. */
export function trace(type, data = {}) {
  S.traces.push({ t: phoneNow(), type, ...data });
  if (S.traces.length > 600) S.traces.splice(0, S.traces.length - 600);
  persist();
  bus.emit('trace', { type, ...data });
}
export const flag = (k) => !!S.flags[k];
export function setFlag(k, v = true) {
  if (S.flags[k] === v) return;
  S.flags[k] = v;
  trace('flag', { key: k, value: v });
  bus.emit('flag', k, v);
  persist();
}
export const online = () => !S.settings.airplane && (S.settings.wifi || S.settings.cellular);
