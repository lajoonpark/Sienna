// Sleeve art for the records the landing page stocks the shop with (catalogue.js). Nobody's real cover is
// used: each one is drawn here, flat and bold, from a small set of motifs and palettes taken from the shop
// itself (terracotta, lemon, olive, indigo, the arches, the sea). The app then paints over it in oil, as
// it does with every cover (app/src/coverpaint.js), so only shapes that survive a thick brush are drawn.
//   coverArt(seed, title, artist) -> a data: url (the only kind of picture the app loads besides Google's)
import { rng } from '../../../app/src/rand.js';

const S = 320;

// [ground, a, b, c, lettering]
const PALETTES = [
  ['#a6442f', '#f6e9d0', '#e0a63a', '#2d3158', '#f6e9d0'],
  ['#6e7a3a', '#f6e9d0', '#c9573a', '#2e3320', '#f6e9d0'],
  ['#2d3158', '#d98a8a', '#f6e9d0', '#e0a63a', '#f6e9d0'],
  ['#2f6f73', '#f6e9d0', '#e2725b', '#1d2b45', '#f6e9d0'],
  ['#e0a63a', '#5a2d4a', '#f6e9d0', '#a6442f', '#3a1f33'],
  ['#8fb8d8', '#f6e9d0', '#f2c641', '#2d3158', '#22274a'],
  ['#5a2d4a', '#f0b490', '#f6e9d0', '#2f6f73', '#f6e9d0'],
  ['#f1e4c8', '#2d3158', '#a6442f', '#6e7a3a', '#2b2436'],
  ['#1f2340', '#f4ecd6', '#5d7fb0', '#d98a8a', '#f4ecd6'],
  ['#8a3a2a', '#e3c79a', '#9aa67a', '#2b2436', '#f3e2c4'],
  ['#d98a6a', '#f6e9d0', '#2f6f73', '#5a2d4a', '#3a1f33'],
  ['#3d5a45', '#e9d9a8', '#d1663f', '#1e2d24', '#f1e6c4'],
];

const circle = (g, x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const arch = (g, x, y, w, h, fill) => {
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h);
  g.closePath(); g.fill();
};

const MOTIFS = [
  // the sun (or the moon) over a horizon, its light lying on the water in bars
  function sun(g, p, r) {
    const hz = S * (0.56 + r() * 0.14), cx = S * (0.32 + r() * 0.36), rad = S * (0.17 + r() * 0.1);
    circle(g, cx, hz - rad * (0.2 + r() * 0.7), rad, p[1]);
    g.fillStyle = p[3]; g.fillRect(0, hz, S, S - hz);
    g.fillStyle = p[2];
    for (let i = 0, y = hz + S * 0.035; y < S; i++, y += S * (0.05 + i * 0.012)) g.fillRect(cx - rad * (1 - i * 0.14), y, rad * 2 * (1 - i * 0.14), S * 0.02);
  },
  // the piazza's arches, one of them lit
  function arches(g, p, r) {
    const n = 3 + Math.floor(r() * 2), w = S / (n + 0.6), lit = Math.floor(r() * n), top = S * (0.2 + r() * 0.12);
    g.fillStyle = p[3]; g.fillRect(0, S * 0.82, S, S * 0.18);
    for (let i = 0; i < n; i++) arch(g, w * 0.3 + i * w + w * 0.1, top, w * 0.8, S * 0.82 - top, i === lit ? p[2] : p[1]);
  },
  // a lemon and its leaf
  function lemon(g, p, r) {
    const cx = S * (0.4 + r() * 0.2), cy = S * (0.42 + r() * 0.14), a = -0.5 + r();
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.fillStyle = p[2]; g.beginPath(); g.ellipse(0, 0, S * 0.27, S * 0.2, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(S * 0.27, 0, S * 0.05, S * 0.045, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = p[3]; g.beginPath(); g.ellipse(-S * 0.3, -S * 0.13, S * 0.15, S * 0.06, -0.6, 0, Math.PI * 2); g.fill();
    g.restore();
    g.fillStyle = p[1]; g.fillRect(0, S * 0.86, S, S * 0.035);
  },
  // grooves: rings round a point off to one side
  function rings(g, p, r) {
    const cx = S * (r() < 0.5 ? 0.22 : 0.78), cy = S * (0.3 + r() * 0.4);
    [p[3], p[1], p[2], p[0], p[1], p[3]].forEach((c, i) => circle(g, cx, cy, S * (0.62 - i * 0.1), c));
  },
  // an awning's stripes, and the sun
  function stripes(g, p, r) {
    const w = S * (0.11 + r() * 0.06);
    g.save(); g.translate(S / 2, S / 2); g.rotate(-0.5 + r() * 0.25);
    for (let i = -8; i < 8; i++) { g.fillStyle = [p[1], p[0], p[2], p[0]][((i % 4) + 4) % 4]; g.fillRect(i * w, -S, w + 1, S * 2); }
    g.restore();
    circle(g, S * (0.28 + r() * 0.44), S * (0.3 + r() * 0.3), S * 0.14, p[3]);
  },
  // hills, one behind another
  function hills(g, p, r) {
    circle(g, S * (0.25 + r() * 0.5), S * 0.3, S * 0.11, p[2]);
    [p[1], p[3], p[2]].forEach((c, i) => {
      const y = S * (0.5 + i * 0.15), ph = r() * 6;
      g.fillStyle = c; g.beginPath(); g.moveTo(0, S);
      for (let x = 0; x <= S; x += 8) g.lineTo(x, y + Math.sin(x / S * (3 + i) + ph) * S * 0.07);
      g.lineTo(S, S); g.closePath(); g.fill();
    });
  },
  // the lounge's arched window, and a pot on the sill
  function windowed(g, p, r) {
    const w = S * 0.46, x = S * (0.14 + r() * 0.26), top = S * 0.12;
    arch(g, x, top, w, S * 0.7, p[1]);
    g.fillStyle = p[0];
    g.fillRect(x + w / 2 - 3, top, 6, S * 0.7);
    for (const k of [0.36, 0.58, 0.8]) g.fillRect(x, top + S * 0.7 * k, w, 6);
    g.fillStyle = p[3]; g.fillRect(0, S * 0.82, S, S * 0.18);
    circle(g, x + w + S * 0.14, S * 0.74, S * 0.09, p[2]);
  },
  // floor tiles
  function tiles(g, p, r) {
    const n = 4, c = S / n, odd = Math.floor(r() * n * n);
    for (let i = 0; i < n * n; i++) {
      const x = (i % n) * c, y = Math.floor(i / n) * c;
      g.fillStyle = (i + Math.floor(i / n)) % 2 ? p[1] : p[0]; g.fillRect(x, y, c, c);
      if (i === odd) circle(g, x + c / 2, y + c / 2, c * 0.34, p[2]);
      else if ((i * 7 + odd) % 5 === 0) { g.fillStyle = p[3]; g.beginPath(); g.moveTo(x, y + c); g.lineTo(x + c, y + c); g.lineTo(x + c, y); g.closePath(); g.fill(); }
    }
  },
  // quarter circles, four to a sleeve
  function quarters(g, p, r) {
    const h = S / 2, cols = [p[1], p[2], p[3], p[1]];
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * h, y = Math.floor(i / 2) * h, k = Math.floor(r() * 4);
      g.fillStyle = i % 3 ? p[0] : p[3]; g.fillRect(x, y, h, h);
      g.fillStyle = cols[(i + k) % 4];
      g.beginPath(); g.moveTo(x + (k % 2) * h, y + (k > 1 ? h : 0)); g.arc(x + (k % 2) * h, y + (k > 1 ? h : 0), h, 0, Math.PI * 2); g.save();
      g.beginPath(); g.rect(x, y, h, h); g.clip();
      circle(g, x + (k % 2) * h, y + (k > 1 ? h : 0), h, cols[(i + k) % 4]);
      g.restore();
    }
  },
  // the sea, in bands, and the moon
  function sea(g, p, r) {
    circle(g, S * (0.66 + r() * 0.16), S * 0.24, S * 0.1, p[1]);
    for (let i = 0; i < 5; i++) {
      const y = S * (0.44 + i * 0.12), ph = r() * 6;
      g.fillStyle = [p[3], p[2], p[3], p[1], p[3]][i]; g.beginPath(); g.moveTo(0, S);
      for (let x = 0; x <= S; x += 6) g.lineTo(x, y + Math.sin(x / S * 9 + ph) * S * 0.022);
      g.lineTo(S, S); g.closePath(); g.fill();
    }
  },
  // one big letter, run off the edge
  function letter(g, p, r, title) {
    g.fillStyle = p[3]; g.fillRect(S * 0.08, S * 0.08, S * 0.84, S * 0.84);
    g.fillStyle = p[2]; g.font = `italic 700 ${S * 1.05}px Georgia, 'Times New Roman', serif`;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText((title.trim()[0] || 'S').toUpperCase(), S * (0.42 + r() * 0.16), S * 0.9);
    circle(g, S * 0.8, S * 0.2, S * 0.05, p[1]);
  },
  // a record, half out of its sleeve
  function record(g, p, r) {
    const cx = S * (0.56 + r() * 0.1), cy = S * 0.5;
    circle(g, cx, cy, S * 0.4, p[3]);
    circle(g, cx, cy, S * 0.15, p[2]);
    circle(g, cx, cy, S * 0.025, p[3]);
    g.fillStyle = p[1]; g.fillRect(0, 0, S * 0.36, S);
    g.fillStyle = p[2]; g.fillRect(S * 0.3, 0, S * 0.06, S);
  },
];

// Half the sleeves carry their name, set small in a corner, as printed sleeves do.
function lettering(g, p, r, title, artist) {
  if (r() < 0.42) return;
  const top = r() < 0.5, x = S * 0.07, size = S * 0.074;
  const y = top ? S * 0.07 : S * 0.93 - size * 2.15;
  g.fillStyle = p[0]; g.globalAlpha = 0.82;
  g.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  const w = Math.min(S * 0.86, Math.max(g.measureText(title.toUpperCase()).width, S * 0.3) + size * 1.1);
  g.fillRect(x - size * 0.45, y - size * 0.4, w, size * 2.75);
  g.globalAlpha = 1;
  g.fillStyle = p[4]; g.textAlign = 'left'; g.textBaseline = 'top';
  g.fillText(title.toUpperCase(), x, y, S * 0.8);
  g.font = `italic 400 ${size * 0.74}px Georgia, 'Times New Roman', serif`;
  g.fillText(artist, x, y + size * 1.2, S * 0.8);
}

let board = null;
export function coverArt(seed, title = '', artist = '') {
  board ??= Object.assign(document.createElement('canvas'), { width: S, height: S });
  const g = board.getContext('2d');
  const r = rng(seed * 2654435761 + 97);
  const p = PALETTES[Math.floor(r() * PALETTES.length)];
  g.globalAlpha = 1;
  g.fillStyle = p[0]; g.fillRect(0, 0, S, S);
  MOTIFS[Math.floor(r() * MOTIFS.length)](g, p, r, title);
  lettering(g, p, r, title, artist);
  return board.toDataURL('image/jpeg', 0.86);
}
export const COVER_MOTIFS = MOTIFS.length, COVER_PALETTES = PALETTES.length;
