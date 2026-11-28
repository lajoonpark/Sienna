// Pure layout maths for the page (no three.js, no DOM), shared with the Node tests.

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Deterministic 0..1 random per (record, channel), so the page is the same on every visit.
export function rand(i, channel) {
  const x = Math.sin(i * 127.1 + channel * 311.7 + 17.3) * 43758.5453;
  return x - Math.floor(x);
}

// Records scattered through a box with no two closer than their sizes allow (they drift a little on
// top of this, `room` keeps space for that). box: { x0, x1, y0, y1, z0, z1 }, size(i) -> radius.
// side(i): -1 / 1 mirrors x for that record (x0..x1 is then the distance from the middle).
// Deterministic for a given box. Returns [{ x, y, z, r }].
export function scatter(n, box, size, { room = 0.6, seed = 1, tries = 400, side = null } = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = size(i);
    let best = null, bestGap = -Infinity;
    for (let k = 0; k < tries; k++) {
      const u = rand(i * 977 + k, seed), v = rand(i * 977 + k, seed + 1), w = rand(i * 977 + k, seed + 2);
      let x = lerp(box.x0, box.x1, u);
      if (side) x = side(i) * lerp(box.x0, box.x1, u);
      const p = { x, y: lerp(box.y0, box.y1, v), z: lerp(box.z0, box.z1, w), r };
      let gap = Infinity;
      for (const q of out) gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) - p.r - q.r - room);
      if (gap >= 0) { best = p; break; }
      if (gap > bestGap) { bestGap = gap; best = p; }
    }
    out.push(best);
  }
  return out;
}

// The shop's window fills the page under the bar at the top; for the tour it shrinks toward the right
// to leave a column for the tour's cards. Where it ends up, for a view vw x vh:
//   { s, x, y }: its scale (about its top right corner) and how far that corner moves, in px.
// nav: the bar's height; copy: the cards' column (its left gap and width); bar: the window's own title bar.
export function dockFor({ vw, vh, nav = 52, copy = 456, bar = 50, gap = 34, edge = 24 }) {
  const w = vw, h = vh - nav;
  const roomW = vw - copy - gap - edge, roomH = vh - nav - bar - edge * 2;
  const s = clamp(Math.min(roomW / w, roomH / h), 0.3, 0.86);
  return { s, x: -edge, y: bar + edge + Math.max(0, (roomH - s * h) / 2) };
}

// Which picture of the shop's opening shot stands in while the app loads: the one nearest the hour.
export function posterFor(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5.5 || h >= 20.5) return 'night';
  if (h < 8) return 'dawn';
  if (h >= 17) return 'dusk';
  return 'day';
}
