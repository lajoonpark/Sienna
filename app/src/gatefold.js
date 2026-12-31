// The sums behind the album gatefold (spread.js), without the DOM: how big it opens in a window, where a
// record sleeve hanging in the shop is in CSS 3D space, how the hinge and the flight follow each other, and
// what the track list says.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// One page of the gatefold is a square of `page` px; open, two of them stand side by side about the middle.
// It leaves room below for its line of keys and the tucked suitcase and crate.
// (lean: the left leaf stands a little off the table, so it comes out this much larger than its page)
export const GATE = { min: 300, max: 760, side: 24, lean: 1.06, top: 26, foot: 92 };
export function gateLayout(w, h) {
  const page = Math.floor(clamp(Math.min((w / 2 - GATE.side) / GATE.lean, h - GATE.top - GATE.foot), GATE.min, GATE.max));
  const spare = h - page - GATE.foot - GATE.top;
  return {
    page,
    left: Math.round(w / 2),                                      // the fold
    top: Math.max(8, Math.round(GATE.top + Math.max(0, spare) * 0.55)),
    row: Math.round(clamp(page * 0.046, 21, 32)),                  // lettering of a song, px
    title: Math.round(clamp(page * 0.076, 28, 54)),               // and of the album's name
  };
}

// Space above and below a song, px: a short record's few songs spread over the page, a long one's stand close
export const rowAir = ({ page, row }, songs = 0) => Math.round(clamp(((page - 150) / Math.max(1, songs) - row * 1.25) / 2, 5, 12));

// How far the eye is from the window's glass, in CSS px, for the camera's lens (vertical fov in degrees):
// with this as the CSS perspective, a box in CSS 3D and a mesh in the shop line up on screen.
export const eyeDistance = (fov, h) => h / 2 / Math.tan((fov * Math.PI) / 360);

// A sleeve `size` metres across, posed in the camera's space (p: position, looking down -z; q: quaternion),
// as a square of `page` px in CSS 3D about the middle of the window. No scaling: it stands as far back as it
// has to for `page` px to be its real size, so bringing it to z = 0 is only carrying it nearer.
export function cssPose({ p, q, size }, page, eye) {
  const k = page / size;
  return { x: p.x * k, y: -p.y * k, z: eye + p.z * k, q: { x: -q.x, y: q.y, z: -q.z, w: q.w } };   // CSS y points down
}

export function mixPose(a, b, t) {
  const dot = a.q.x * b.q.x + a.q.y * b.q.y + a.q.z * b.q.z + a.q.w * b.q.w, s = dot < 0 ? -1 : 1;
  const mix = (m, n) => m + (n - m) * t;
  const q = { x: mix(a.q.x, s * b.q.x), y: mix(a.q.y, s * b.q.y), z: mix(a.q.z, s * b.q.z), w: mix(a.q.w, s * b.q.w) };
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  for (const c of 'xyzw') q[c] /= l;
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), q };
}

export function poseMatrix({ x, y, z, q }) {
  const { x: a, y: b, z: c, w: d } = q, n = (v) => (Math.abs(v) < 1e-6 ? 0 : +v.toFixed(5));
  return `matrix3d(${[
    1 - 2 * (b * b + c * c), 2 * (a * b + c * d), 2 * (a * c - b * d), 0,
    2 * (a * b - c * d), 1 - 2 * (a * a + c * c), 2 * (b * c + a * d), 0,
    2 * (a * c + b * d), 2 * (b * c - a * d), 1 - 2 * (a * a + b * b), 0,
    x, y, z, 1,
  ].map(n).join(',')})`;
}

// What the flight (0 on the rack, 1 in front of you) and the hinge (0 shut, 1 open) are each heading for: it is
// on its way before it opens, and nearly shut before it sets off home. Any moment of one can turn into the other.
export function gateTargets(want, fly, open) {
  return want ? { fly: 1, open: fly > 0.4 ? 1 : 0 } : { fly: open > 0.42 ? 1 : 0, open: 0 };
}

export const timeText = (s) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '');

// "14 songs, 52 minutes" (only the count when some lengths are missing)
export function countText(songs) {
  const n = songs.length, what = `${n} ${n === 1 ? 'song' : 'songs'}`;
  if (!n || songs.some((s) => !(s.duration > 0))) return what;
  const min = Math.max(1, Math.round(songs.reduce((a, s) => a + s.duration, 0) / 60)), h = Math.floor(min / 60), m = min % 60;
  const part = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  return `${what}, ${h ? part(h, 'hour') + (m ? ` ${m} min` : '') : part(m, 'minute')}`;
}

// "Album • Mira Sol" -> "Mira Sol" (the kind goes without saying on an album you are holding)
export function byLine(item) {
  const parts = String(item?.subtitle ?? '').split(' • ').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1 && /^(album|single|ep|playlist|mix)$/i.test(parts[0])) parts.shift();
  return parts.join(', ');
}

// A song's own line under its title: its artist, when that is not simply the album's
export const songBy = (song, album) => (song.subtitle && !(album?.subtitle ?? '').includes(song.subtitle) ? song.subtitle : '');

// The inside of the sleeve is printed in the cover's own colour, deep enough for paper-coloured lettering.
// rgb 0..1 -> a CSS colour
export function boardColour(c) {
  if (!c) return 'hsl(16 38% 24%)';
  const { r, g, b } = c, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1) || 1) : 0;
  const h = !d ? 24 : hi === r ? ((g - b) / d + 6) % 6 * 60 : hi === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return `hsl(${Math.round(h)} ${Math.round(clamp(s, 0.12, 0.46) * 100)}% ${Math.round(clamp(l * 0.5, 0.17, 0.25) * 100)}%)`;
}
