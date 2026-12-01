// Звуки интерфейса через WebAudio (без внешних аудиофайлов, 0 мс блокировки кадров анимации)
import { S } from './state.js';

let ctx = null;
let audioUnlocked = false;

function ac() {
  if (!audioUnlocked) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) {
      try { ctx = new AC(); } catch {}
    }
  }
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function unlockAudio() {
  audioUnlocked = true;
  ac();
}

function tone(freq, dur = 0.05, { type = 'sine', gain = 0.08, to = null, when = 0 } = {}) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain * (S.settings?.volume ?? 0.7), t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.01);
}

const SOUNDS = {
  tap: () => tone(620, 0.018, { gain: 0.035, to: 420 }),
  key: () => tone(1100, 0.022, { type: 'triangle', gain: 0.04, to: 760 }),
  tick: () => tone(900, 0.014, { gain: 0.028, to: 600 }),
  toggle: () => tone(740, 0.035, { gain: 0.045, to: 980 }),
  lock: () => { tone(520, 0.045, { gain: 0.07, to: 260 }); tone(240, 0.06, { gain: 0.05, when: 0.03 }); },
  unlock: () => { tone(440, 0.05, { gain: 0.05, to: 660 }); tone(680, 0.07, { gain: 0.05, to: 880, when: 0.04 }); },
  send: () => { tone(560, 0.07, { gain: 0.06, to: 1120 }); },
  receive: () => { tone(740, 0.09, { gain: 0.065 }); tone(1110, 0.14, { gain: 0.065, when: 0.08 }); },
  notif: () => { tone(880, 0.1, { gain: 0.07 }); tone(1320, 0.16, { gain: 0.06, when: 0.085 }); },
  error: () => { tone(220, 0.09, { type: 'sawtooth', gain: 0.05 }); tone(180, 0.13, { type: 'sawtooth', gain: 0.05, when: 0.09 }); },
  pay: () => { tone(880, 0.08, { gain: 0.06 }); tone(1175, 0.09, { gain: 0.06, when: 0.07 }); tone(1568, 0.18, { gain: 0.07, when: 0.14 }); },
  shutter: () => { tone(1600, 0.025, { type: 'square', gain: 0.05, to: 400 }); tone(900, 0.03, { gain: 0.04, when: 0.03 }); },
  ring: () => { tone(659, 0.18, { gain: 0.08 }); tone(784, 0.18, { gain: 0.08, when: 0.2 }); tone(1047, 0.28, { gain: 0.08, when: 0.4 }); },
};

export function sfx(name) {
  if (!audioUnlocked || S.settings?.silent) return;
  if (S.settings?.dnd && (name === 'notif' || name === 'receive' || name === 'ring')) return;
  queueMicrotask(() => {
    try { SOUNDS[name]?.(); } catch {}
  });
}

export function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch {}
}
