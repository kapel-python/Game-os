// Процедурная графика: «фотографии» (SVG) и карта города. Без внешних файлов.
import { rng } from '../util.js';

const W = 800, H = 1000;
let GRAIN = true;
const svgWrap = (inner, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs>${defs}<filter id="bl"><feGaussianBlur stdDeviation="14"/></filter><filter id="gr"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .12 0"/></filter></defs>${inner}${GRAIN ? `<rect width="${W}" height="${H}" filter="url(#gr)"/>` : ''}</svg>`;

function details(list = []) {
  return list
    .map(
      (d) =>
        `<g><rect x="${d.x - 4}" y="${d.y - d.size - 3}" width="${d.text.length * d.size * 0.62 + 8}" height="${d.size + 8}" rx="1.5" fill="${d.bg || '#ffffffcc'}"/><text x="${d.x}" y="${d.y}" font-family="monospace" font-size="${d.size}" fill="${d.fg || '#333'}">${d.text}</text></g>`
    )
    .join('');
}

const SCENES = {
  sea(r, dt) {
    const hue = 15 + r() * 25;
    let s = `<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue + 200} 60% 38%)"/><stop offset=".55" stop-color="hsl(${hue + 20} 90% 62%)"/><stop offset="1" stop-color="hsl(${hue} 95% 72%)"/></linearGradient>
    <linearGradient id="se" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue + 10} 80% 62%)"/><stop offset="1" stop-color="hsl(210 60% 18%)"/></linearGradient>`;
    let b = `<rect width="${W}" height="${H}" fill="url(#sk)"/><circle cx="${300 + r() * 200}" cy="560" r="90" fill="#fff6d8"/><circle cx="400" cy="560" r="170" fill="#ffd9a0" opacity=".35" filter="url(#bl)"/>`;
    b += `<rect y="580" width="${W}" height="${H - 580}" fill="url(#se)"/>`;
    for (let i = 0; i < 46; i++) b += `<rect x="${r() * W}" y="${590 + i * 9 + r() * 6}" width="${40 + r() * 220}" height="2" rx="1" fill="#fff" opacity="${0.08 + r() * 0.25}"/>`;
    b += `<path d="M0 580 L0 540 L90 545 L140 580Z" fill="#1d2a3a"/><rect x="560" y="572" width="240" height="7" fill="#101820"/>`;
    for (let i = 0; i < 6; i++) b += `<rect x="${580 + i * 40}" y="578" width="4" height="${24 + r() * 8}" fill="#101820"/>`;
    return svgWrap(b + details(dt), s);
  },
  city(r, dt) {
    const hue = 250 + r() * 60;
    const s = `<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 55% 20%)"/><stop offset=".7" stop-color="hsl(${hue - 80} 85% 58%)"/><stop offset="1" stop-color="hsl(30 95% 70%)"/></linearGradient>`;
    let b = `<rect width="${W}" height="${H}" fill="url(#sk)"/>`;
    for (let layer = 0; layer < 3; layer++) {
      const base = 650 + layer * 60, col = ['#2a2150', '#1c1838', '#100e24'][layer];
      let x = -20;
      while (x < W) {
        const w = 50 + r() * 90, hh = 120 + r() * (260 - layer * 50);
        b += `<rect x="${x}" y="${base - hh}" width="${w}" height="${hh + 400}" fill="${col}"/>`;
        if (layer > 0) for (let wy = base - hh + 14; wy < base - 10; wy += 22) for (let wx = x + 8; wx < x + w - 10; wx += 16) if (r() > 0.55) b += `<rect x="${wx}" y="${wy}" width="7" height="11" fill="hsl(${40 + r() * 15} 95% ${60 + r() * 25}%)" opacity="${0.55 + r() * 0.4}"/>`;
        x += w + r() * 6;
      }
    }
    b += `<rect y="860" width="${W}" height="140" fill="#0a0818"/>`;
    for (let i = 0; i < 24; i++) b += `<rect x="${r() * W}" y="${870 + r() * 110}" width="${4 + r() * 40}" height="3" fill="hsl(${35 + r() * 20} 95% 65%)" opacity=".35"/>`;
    return svgWrap(b + details(dt), s);
  },
  night(r, dt) {
    const s = `<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050b1d"/><stop offset="1" stop-color="#173050"/></linearGradient>`;
    let b = `<rect width="${W}" height="${H}" fill="url(#sk)"/>`;
    for (let i = 0; i < 90; i++) b += `<circle cx="${r() * W}" cy="${r() * 500}" r="${r() * 1.6 + 0.3}" fill="#fff" opacity="${0.3 + r() * 0.7}"/>`;
    b += `<circle cx="${560 + r() * 100}" cy="150" r="46" fill="#f4f1de"/><circle cx="${580 + r() * 100}" cy="140" r="46" fill="#0a1530" opacity=".0"/>`;
    b += `<rect y="560" width="${W}" height="440" fill="#0c1a2e"/>`;
    let x = 0;
    while (x < W) { const w = 40 + r() * 80, hh = 80 + r() * 160; b += `<rect x="${x}" y="${560 - hh}" width="${w}" height="${hh}" fill="#0b1426"/>`; for (let k = 0; k < 6; k++) if (r() > 0.4) b += `<rect x="${x + 8 + r() * (w - 20)}" y="${560 - hh + 10 + r() * (hh - 20)}" width="6" height="9" fill="#ffd27a" opacity=".8"/>`; x += w + 4; }
    for (let i = 0; i < 40; i++) { const cx = r() * W, cy = 620 + r() * 330, c = ['#ffd27a', '#ff8a5c', '#7ad1ff'][i % 3]; b += `<circle cx="${cx}" cy="${cy}" r="${6 + r() * 26}" fill="${c}" opacity="${0.1 + r() * 0.3}" filter="url(#bl)"/>`; }
    b += `<rect y="548" width="${W}" height="14" fill="#06101f"/>`;
    for (let i = 0; i < 9; i++) b += `<rect x="${40 + i * 90}" y="480" width="3" height="70" fill="#06101f"/><circle cx="${41 + i * 90}" cy="478" r="7" fill="#ffe7a8"/><circle cx="${41 + i * 90}" cy="478" r="26" fill="#ffd27a" opacity=".25" filter="url(#bl)"/>`;
    return svgWrap(b + details(dt), s);
  },
  forest(r, dt) {
    const s = `<linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6d8"/><stop offset="1" stop-color="#7fae92"/></linearGradient>`;
    let b = `<rect width="${W}" height="${H}" fill="url(#sk)"/>`;
    for (let l = 0; l < 5; l++) {
      const y0 = 420 + l * 110, col = `hsl(${150 - l * 4} ${30 + l * 8}% ${62 - l * 11}%)`;
      for (let i = 0; i < 12 + l * 3; i++) {
        const x = r() * W, hh = 140 + r() * 160 + l * 20, w = 50 + r() * 50;
        b += `<path d="M${x} ${y0 - hh} L${x + w} ${y0 + 40} L${x - w} ${y0 + 40}Z" fill="${col}"/>`;
      }
      b += `<rect y="${y0 + 20}" width="${W}" height="${H}" fill="${col}"/><rect y="${y0 - 40}" width="${W}" height="140" fill="#e8f3ec" opacity="${0.18 - l * 0.02}" filter="url(#bl)"/>`;
    }
    return svgWrap(b + details(dt), s);
  },
  room(r, dt) {
    const s = `<linearGradient id="wl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9dcc8"/><stop offset="1" stop-color="#bfa98a"/></linearGradient><linearGradient id="wn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe4ff"/><stop offset="1" stop-color="#fff3d0"/></linearGradient>`;
    let b = `<rect width="${W}" height="${H}" fill="url(#wl)"/><rect x="90" y="120" width="360" height="420" rx="8" fill="url(#wn)" stroke="#7a5f40" stroke-width="14"/><path d="M270 120V540M90 330H450" stroke="#7a5f40" stroke-width="9"/>`;
    b += `<path d="M90 540 L450 540 L820 1000 L-100 1000Z" fill="#fff6d6" opacity=".35"/><rect y="720" width="${W}" height="280" fill="#7d5a3a"/><rect x="60" y="640" width="680" height="40" rx="8" fill="#5d4129"/><rect x="100" y="680" width="22" height="200" fill="#4a3320"/><rect x="680" y="680" width="22" height="200" fill="#4a3320"/>`;
    b += `<rect x="520" y="560" width="70" height="80" rx="10" fill="#f4f4f0"/><path d="M590 585q38 6 0 40" fill="none" stroke="#f4f4f0" stroke-width="9"/><ellipse cx="555" cy="562" rx="30" ry="7" fill="#6b3f26"/>`;
    b += `<rect x="200" y="590" width="190" height="48" rx="4" fill="#fff"/><rect x="215" y="600" width="160" height="6" fill="#ccd"/><rect x="215" y="614" width="110" height="6" fill="#ccd"/>`;
    return svgWrap(b + details(dt), s);
  },
  food(r, dt) {
    const s = `<radialGradient id="pl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ddd"/></radialGradient>`;
    let b = `<rect width="${W}" height="${H}" fill="#6b4a32"/>`;
    for (let i = 0; i < 18; i++) b += `<rect x="0" y="${i * 58}" width="${W}" height="2" fill="#000" opacity=".12"/>`;
    b += `<circle cx="400" cy="480" r="290" fill="url(#pl)"/><circle cx="400" cy="480" r="220" fill="#f2f2f2"/>`;
    for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = r() * 170; b += `<circle cx="${400 + Math.cos(a) * d}" cy="${480 + Math.sin(a) * d}" r="${10 + r() * 22}" fill="hsl(${10 + r() * 40} 80% ${40 + r() * 25}%)"/>`; }
    for (let i = 0; i < 12; i++) b += `<circle cx="${400 + (r() - 0.5) * 300}" cy="${480 + (r() - 0.5) * 300}" r="${6 + r() * 12}" fill="hsl(${90 + r() * 30} 55% 45%)"/>`;
    return svgWrap(b + details(dt), s);
  },
};

const svgCache = new Map();
const uriCache = new Map();

export function sceneSVG(kind, seed = 1, dt = [], { grain = true } = {}) {
  const key = `${kind}|${seed}|${dt.length}|${grain ? 1 : 0}`;
  if (svgCache.has(key)) return svgCache.get(key);
  const r = rng(seed * 9973 + kind.length * 31);
  GRAIN = grain;
  const out = (SCENES[kind] || SCENES.sea)(r, dt);
  svgCache.set(key, out);
  return out;
}
export function sceneURI(kind, seed, dt = []) {
  const key = `${kind}|${seed}|${dt?.length || 0}`;
  if (uriCache.has(key)) return uriCache.get(key);
  const out = 'data:image/svg+xml;utf8,' + encodeURIComponent(sceneSVG(kind, seed, dt, { grain: false }));
  uriCache.set(key, out);
  return out;
}

// ───────────────────────────── Карта города (мир 2000×2000)
export const MAP = { size: 2000 };
let mapCache;
export function mapSVG() {
  if (mapCache) return mapCache;
  const r = rng(42);
  const gaps = (n, a, b, start) => { const out = [start]; for (let i = 0; i < n; i++) out.push(out[i] + a + r() * (b - a)); return out; };
  const xs = gaps(15, 95, 175, -80), ys = gaps(15, 95, 175, -80);
  let g = `<rect x="-200" y="-200" width="2600" height="2600" fill="#fbfaf6"/>`;
  const rw = 9;
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const x = xs[i] + rw, y = ys[j] + rw, w = xs[i + 1] - xs[i] - rw * 2, hh = ys[j + 1] - ys[j] - rw * 2;
    const k = r();
    const fill = k < 0.14 ? '#cfe6c1' : k < 0.2 ? '#d9e6c9' : k < 0.5 ? '#ece8de' : k < 0.8 ? '#e4e0d4' : '#eae4d6';
    g += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="6" fill="${fill}"/>`;
    if (k >= 0.2 && r() > 0.45) g += `<rect x="${x + w * 0.15}" y="${y + hh * 0.2}" width="${w * 0.35}" height="${hh * 0.4}" rx="3" fill="#d6d1c3"/><rect x="${x + w * 0.55}" y="${y + hh * 0.35}" width="${w * 0.28}" height="${hh * 0.45}" rx="3" fill="#d0cbbb"/>`;
  }
  const river = 'M -250 760 C 350 520, 800 1180, 1250 940 S 1800 1380, 2250 1180';
  g += `<path d="${river}" fill="none" stroke="#b9d8ee" stroke-width="96" stroke-linecap="round"/><path d="${river}" fill="none" stroke="#a5cce8" stroke-width="84" stroke-linecap="round"/>`;
  g += `<path d="${river}" fill="none" stroke="#c9e3f3" stroke-width="3" stroke-dasharray="4 26" stroke-linecap="round" opacity=".8"/>`;
  [3, 7, 11].forEach((i) => (g += `<line x1="${xs[i]}" y1="-200" x2="${xs[i]}" y2="2300" stroke="#fff" stroke-width="${rw * 2 + 2}"/>`));
  [4, 9].forEach((j) => (g += `<line y1="${ys[j]}" x1="-200" y2="${ys[j]}" x2="2300" stroke="#fff" stroke-width="${rw * 2 + 2}"/>`));
  [3, 7, 11].forEach((i) => (g += `<line x1="${xs[i]}" y1="-200" x2="${xs[i]}" y2="2300" stroke="#ffd98a" stroke-width="5" opacity=".9"/>`));
  g += `<line x1="-200" y1="${ys[6]}" x2="2300" y2="${ys[6]}" stroke="#ffd98a" stroke-width="5"/>`;
  const labels = [['ЦЕНТР', 980, 880, 34], ['НАБЕРЕЖНАЯ', 560, 780, 22], ['СЕВЕРНЫЙ', 1180, 420, 26], ['ПРОМЗОНА', 1500, 1500, 26], ['ПАРК', 700, 1250, 22], ['СТАРЫЙ ГОРОД', 1300, 1050, 24]];
  labels.forEach(([t, x, y, s]) => (g += `<text x="${x}" y="${y}" font-family="Inter, sans-serif" font-weight="700" font-size="${s}" letter-spacing="6" fill="#8a8678" opacity=".55" text-anchor="middle">${t}</text>`));
  mapCache = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -200 2600 2600" width="2600" height="2600">${g}</svg>`;
  return mapCache;
}
