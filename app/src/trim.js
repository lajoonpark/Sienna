// The building's own trimmings, the same in every room so the rooms read as one house: vault ribs in
// alternating terracotta and cream (the stripes of Siena's cathedral), the corbels they spring from, a stone
// string course at their feet, a painted dado with a walnut cap rail and a skirting, painted roundels, framed
// prints, plates and wall lamps.
//
// Nothing here is instanced: a rib has some twenty wedges and a room a few dozen boxes, so each room's pieces
// are merged into one mesh per colour (finish). Walls are in a wall frame M like masonry.js (x along the wall,
// y up from the room's floor, +z into the room, the plaster at z = 0). Whatever hangs on a wall behind a rack
// must stay within FLAT of it: the racks stand that close (racks/floorlean.js, wall.js, cubby.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { trs, mul } from './kit.js';
import { toon, ownColour, glass } from './materials.js';
import { registerLamp, glowMesh } from './env.js';
import { rng } from './rand.js';

export const OCHRE = '#dfbb85'; // the light stripe: dark enough to show against the plaster
export const STONE = '#ecdcbc', TERRACOTTA = '#b25f3e', CREAM = '#f0dfbf', WALNUT = '#6b4628', IRON = '#2b2a2e', GOLD = '#c9a24e';
export const FLAT = 0.05;

// everything merged has position, normal and uv, no index
function plain(g) {
  const out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
  return out;
}
const unitBox = plain(new THREE.BoxGeometry(1, 1, 1));

export function createTrim() {
  const byColor = new Map(), prints = [], bulbs = [], out = [];
  const T = {
    out,                                        // meshes of their own (halos), added as they are
    geo(g, M, color) {
      const k = String(color);
      if (!byColor.has(k)) byColor.set(k, []);
      byColor.get(k).push(plain(g).clone().applyMatrix4(M));
    },
    box(M, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) { T.geo(unitBox, mul(M, trs(x, y, z, rx, ry, rz, sx, sy, sz)), color); },
    print(g, M) { prints.push(plain(g).applyMatrix4(M)); },
    bulb(M, x, y, z, r = 0.045) { bulbs.push(plain(new THREE.SphereGeometry(r, 8, 6)).applyMatrix4(mul(M, trs(x, y, z)))); },
    // -> meshes. `order`: when this room's wall lamps come on in the evening wave (env.js)
    finish({ order = 0.3 } = {}) {
      for (const [color, list] of byColor) {
        const m = new THREE.Mesh(mergeGeometries(list), toon(color));
        m.receiveShadow = true;
        out.push(m);
      }
      if (prints.length) {
        const m = new THREE.Mesh(mergeGeometries(prints), ownColour(new THREE.MeshToonMaterial({ map: printSheet() })));
        m.userData.noStrokes = true;            // small and full of detail: a dab from the wall would cover it
        out.push(m);
      }
      if (bulbs.length) {
        const mat = glass(new THREE.MeshBasicMaterial({ color: '#5a4c40' }));
        const m = new THREE.Mesh(mergeGeometries(bulbs), mat);
        out.push(m);
        registerLamp({ glass: mat, glows: out.filter((o) => o.userData.wallLampGlow), order });
      }
      return out;
    },
  };
  return T;
}

// ---- vaults ---------------------------------------------------------------------------------------

function sector(ri, ro, a0, a1, depth) {
  const s = new THREE.Shape();
  s.absarc(0, 0, ro, a0, a1, false);
  s.absarc(0, 0, ri, a1, a0, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 2 });
  return g.translate(0, 0, -depth / 2);
}

// A striped rib across a barrel vault (room frame M: x across, centred, z along) at z, standing on corbels whose
// tops are at height `from` (at or above the spring, so the ribs can start clear of what stands on the walls).
export function rib(T, M, { r, spring, z, from = spring, depth = 0.34, proud = 0.13 }) {
  const a0 = Math.asin(Math.min(0.9, Math.max(0, from - spring) / r)), span = Math.PI - 2 * a0;
  const n = Math.max(9, Math.round((span * r) / 0.42) | 1);
  const R = mul(M, trs(0, spring, z));
  for (let i = 0; i < n; i++) {
    const g = sector(r - proud, r + 0.04, a0 + (span * i) / n, a0 + (span * (i + 1)) / n, depth);
    T.geo(g, R, i % 2 ? OCHRE : TERRACOTTA);
  }
  for (const s of [-1, 1]) {
    // the corbel: three courses, each stepping out further than the one below
    const wall = (y) => (y > spring ? Math.sqrt(Math.max(0, r * r - (y - spring) ** 2)) : r);
    [[0.07, proud + 0.06, depth + 0.1], [0.09, proud, depth], [0.1, proud * 0.6, depth * 0.78], [0.08, proud * 0.3, depth * 0.5]].reduce((top, [h, out, d], i) => {
      const x = wall(from);
      T.box(M, s * (x - out / 2 + 0.03), top - h / 2, z, out + 0.06, h, d, i % 2 ? CREAM : STONE);
      return top - h;
    }, from + 0.005);
  }
}

// ---- walls ----------------------------------------------------------------------------------------

// the stretches of 0..w left over by gaps [[a, b], ...]
function runs(w, gaps = []) {
  const out = [];
  let a = 0;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) { if (g0 - a > 0.04) out.push([a, Math.min(g0, w)]); a = Math.max(a, g1); }
  if (w - a > 0.04) out.push([a, w]);
  return out;
}

// Painted lower wall: skirting board, dado, walnut cap rail with a thin cream line under it.
export function dado(T, M, w, { h = 1.0, color = '#8aa084', gaps = [] } = {}) {
  for (const [a, b] of runs(w, gaps)) {
    const x = (a + b) / 2, l = b - a;
    T.box(M, x, h / 2, 0.012, l, h, 0.024, color);
    T.box(M, x, 0.08, 0.022, l, 0.16, 0.044, WALNUT);
    T.box(M, x, h - 0.075, 0.016, l, 0.05, 0.026, CREAM);
    T.box(M, x, h, 0.024, l, 0.055, FLAT - 0.002, WALNUT);
  }
}

// A stone string course: a thin moulding over a wider one, its top at height y.
export function stringCourse(T, M, w, y, { gaps = [], proud = 0.11 } = {}) {
  for (const [a, b] of runs(w, gaps)) {
    const x = (a + b) / 2, l = b - a;
    T.box(M, x, y - 0.03, proud / 2, l, 0.06, proud, STONE);
    T.box(M, x, y - 0.09, proud * 0.32, l, 0.07, proud * 0.64, CREAM);
    T.box(M, x, y - 0.155, proud * 0.16, l, 0.06, proud * 0.32, TERRACOTTA);
  }
}

// A round opening's (or a blind roundel's) striped stone ring, centre (x, y), inner radius r.
export function roundel(T, M, x, y, r, { ring = 0.2, proud = 0.05, n = 16 } = {}) {
  const R = mul(M, trs(x, y, 0));
  for (let i = 0; i < n; i++) T.geo(sector(r, r + ring, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2, proud * 2), R, i % 2 ? OCHRE : TERRACOTTA);
}

// A big wall clock in a roundel.
export function wallClock(T, M, x, y, r = 0.6) {
  roundel(T, M, x, y, r, { ring: 0.16, n: 24, proud: 0.06 });
  const face = mul(M, trs(x, y, 0.02));
  T.geo(new THREE.CylinderGeometry(r + 0.01, r + 0.01, 0.03, 32).rotateX(Math.PI / 2), face, CREAM);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, l = i % 3 ? 0.1 : 0.17;
    T.box(face, Math.sin(a) * (r - 0.05 - l / 2), Math.cos(a) * (r - 0.05 - l / 2), 0.02, i % 3 ? 0.03 : 0.05, l, 0.02, IRON, 0, 0, -a);
  }
  // ten past ten
  for (const [a, l, w] of [[-Math.PI / 3 + 0.08, r * 0.5, 0.06], [Math.PI / 3, r * 0.74, 0.042]]) T.box(face, Math.sin(a) * l * 0.45, Math.cos(a) * l * 0.45, 0.035, w, l, 0.02, IRON, 0, 0, -a);
  T.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12).rotateX(Math.PI / 2), mul(face, trs(0, 0, 0.045)), GOLD);
}

// Framed prints. `i` picks the picture (printSheet), h is the picture's height; they are 0.7 as wide.
export function framedPrint(T, M, x, y, h, i, { frame = WALNUT, tilt = 0 } = {}) {
  const w = h * 0.7, f = 0.05, F = mul(M, trs(x, y, 0, 0, 0, tilt));
  for (const s of [-1, 1]) {
    T.box(F, s * (w / 2 + f / 2), 0, 0.02, f, h + f * 2, 0.045, frame);
    T.box(F, 0, s * (h / 2 + f / 2), 0.02, w, f, 0.045, frame);
  }
  const g = plain(new THREE.PlaneGeometry(w, h)), uv = g.attributes.uv;
  const cu = i % COLS, cv = Math.floor(i / COLS) % ROWS;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, (cu + 0.01 + uv.getX(k) * 0.98) / COLS, 1 - (cv + 1 - (0.01 + uv.getY(k) * 0.98)) / ROWS);
  T.print(g, mul(F, trs(0, 0, 0.022)));
}

// Majolica plates on the wall: [[x, y, radius, colour], ...]
const GLAZE = ['#3f6e8a', '#d9a23a', '#4f7f5f', '#b4503a'];
export function plates(T, M, list) {
  list.forEach(([x, y, r, c = GLAZE[0]], i) => {
    const P = mul(M, trs(x, y, 0.02)), disc = (rad, z, col) => T.geo(new THREE.CylinderGeometry(rad, rad, 0.02, 20).rotateX(Math.PI / 2), mul(P, trs(0, 0, z)), col);
    disc(r, 0, CREAM); disc(r * 0.86, 0.006, c); disc(r * 0.6, 0.012, CREAM); disc(r * 0.3, 0.018, GLAZE[(i + 2) % 4]);
  });
}

// A wall lamp: brass plate, a curled arm, a globe that glows in the evening. No light of its own: the number
// of lights drawn never changes (lightslots.js), and its warm halo is enough.
export function wallLamp(T, M, x, y) {
  T.box(M, x, y, 0.015, 0.1, 0.24, 0.03, GOLD);
  T.box(M, x, y - 0.04, 0.09, 0.025, 0.025, 0.15, GOLD);
  T.box(M, x, y + 0.0, 0.16, 0.025, 0.1, 0.025, GOLD);
  T.geo(new THREE.CylinderGeometry(0.05, 0.03, 0.04, 10), mul(M, trs(x, y + 0.05, 0.16)), GOLD);
  T.bulb(M, x, y + 0.13, 0.16, 0.075);
  const halo = glowMesh('sprite', 1.1, 0.5, '#ffb85a');
  halo.userData.wallLampGlow = true;
  halo.position.set(x, y + 0.13, 0.2).applyMatrix4(M);
  T.out.push(halo);
}

// ---- the prints -----------------------------------------------------------------------------------
// Eight small pictures on one sheet, in flat poster shapes: no lettering, so nothing to be misread or to wait
// for the display font.
const COLS = 4, ROWS = 2;
let sheet = null;
function printSheet() {
  if (sheet) return sheet;
  const W = 210, H = 300, c = document.createElement('canvas');
  c.width = W * COLS; c.height = H * ROWS;
  const g = c.getContext('2d'), r = rng(4242);
  const circle = (x, y, rad, col, a0 = 0, a1 = Math.PI * 2) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, rad, a0, a1); g.fill(); };
  const hill = (y, amp, ph, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 6) g.lineTo(x, y + Math.sin(x / 46 + ph) * amp); g.lineTo(W, H); g.fill(); };
  const art = [
    () => { // sun over the crete senesi
      g.fillStyle = '#f0c98a'; g.fillRect(0, 0, W, H); circle(140, 95, 42, '#d9533a');
      hill(165, 16, 0, '#d99a4a'); hill(200, 14, 2, '#8a9a5b'); hill(240, 12, 4, '#4f7a5f');
      for (const x of [52, 68, 84]) { g.fillStyle = '#2f4e40'; g.beginPath(); g.ellipse(x, 172, 6, 26, 0, 0, 7); g.fill(); }
    },
    () => { // a record
      g.fillStyle = '#2f5a5a'; g.fillRect(0, 0, W, H); circle(105, 150, 86, '#1d1b1d');
      g.strokeStyle = '#4a4648'; g.lineWidth = 2; for (const q of [44, 56, 68, 78]) { g.beginPath(); g.arc(105, 150, q, 0, 7); g.stroke(); }
      circle(105, 150, 30, '#e8a23a'); circle(105, 150, 5, '#f4e9d2');
    },
    () => { // a lemon branch
      g.fillStyle = '#f4e9d2'; g.fillRect(0, 0, W, H); g.strokeStyle = '#6b4a2c'; g.lineWidth = 6; g.beginPath(); g.moveTo(20, 30); g.quadraticCurveTo(110, 60, 150, 250); g.stroke();
      for (const [x, y, a] of [[60, 80, 0.5], [120, 60, -0.4], [150, 130, 0.9], [90, 150, -0.7], [170, 200, 0.2]]) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = '#5d7f4a'; g.beginPath(); g.ellipse(0, 0, 34, 13, 0, 0, 7); g.fill(); g.restore(); }
      for (const [x, y] of [[80, 125], [128, 190], [70, 215]]) { g.fillStyle = '#e8b92e'; g.beginPath(); g.ellipse(x, y, 25, 33, 0.3, 0, 7); g.fill(); }
    },
    () => { // the tower
      g.fillStyle = '#7fa3b0'; g.fillRect(0, 0, W, H); circle(50, 60, 24, '#f4e9d2');
      g.fillStyle = '#b8623e'; g.fillRect(88, 70, 34, 190); g.fillStyle = '#f0dfbf'; g.fillRect(80, 56, 50, 30); for (let k = 0; k < 4; k++) g.fillRect(80 + k * 14, 44, 8, 14);
      g.fillStyle = '#a04f32'; g.fillRect(0, 200, W, 100); g.fillStyle = '#2f3a50'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(24 + k * 41, 250, 11, Math.PI, 0); g.fill(); g.fillRect(13 + k * 41, 250, 22, 30); }
    },
    () => { // half moons
      g.fillStyle = '#c4573a'; g.fillRect(0, 0, W, H);
      ['#f0dfbf', '#2f5a5a', '#e8a23a'].forEach((col, k) => { circle(70 + (k % 2) * 70, 75 + k * 75, 48, col, k % 2 ? Math.PI / 2 : -Math.PI / 2, k % 2 ? Math.PI * 1.5 : Math.PI / 2); });
    },
    () => { // cypresses at night
      g.fillStyle = '#2d3158'; g.fillRect(0, 0, W, H); circle(150, 66, 26, '#f0dfbf'); circle(162, 58, 24, '#2d3158');
      hill(215, 14, 1, '#4f6a72'); hill(250, 12, 3, '#2f4e40');
      for (const [x, h] of [[40, 90], [64, 70], [120, 100]]) { g.fillStyle = '#1f3a34'; g.beginPath(); g.ellipse(x, 225 - h / 2, 11, h / 2 + 10, 0, 0, 7); g.fill(); }
      for (let k = 0; k < 14; k++) circle(r() * W, r() * 130, 1.8, '#f0dfbf');
    },
    () => { // a guitar's rosette, in stripes
      g.fillStyle = '#e8c27a'; g.fillRect(0, 0, W, H); ['#7a4a30', '#f0dfbf', '#3f6e6a', '#f0dfbf', '#241d1a'].forEach((col, k) => circle(105, 175, 74 - k * 11, col));
      g.fillStyle = '#5a3d24'; g.fillRect(82, 0, 46, 104); g.fillStyle = '#f0dfbf'; for (let k = 0; k < 6; k++) g.fillRect(86 + k * 7.4, 0, 1.8, 300);
    },
    () => { // a checked tile
      const cols = ['#f0dfbf', '#3f6e8a', '#d9a23a', '#b4503a'];
      for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) { g.fillStyle = cols[(x + y) % 2 ? 0 : 1]; g.fillRect(x * 52.5, y * 50, 53, 51); circle(x * 52.5 + 26, y * 50 + 25, 15, cols[(x + y) % 2 ? 2 + (y % 2) : 0]); }
    },
  ];
  art.forEach((draw, i) => {
    g.save();
    g.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    draw();
    g.strokeStyle = '#f4e9d2'; g.lineWidth = 14; g.strokeRect(0, 0, W, H);  // the paper's margin
    g.restore();
  });
  sheet = new THREE.CanvasTexture(c);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 4;
  return sheet;
}
