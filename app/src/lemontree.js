// A potted lemon tree, the way they stand about in Tuscan courtyards: a crooked trunk that forks into a few
// limbs, each carrying its own billow of leaves with air between them, white blossom, and lemons hanging in
// ones, twos and threes under the leaves; in a rimmed terracotta pot hung with swags.
//
// planLemonTree works out the shape alone (no three), in units of the tree's `size` with the soil at the origin;
// lemonTree builds it with the instanced kit.
import * as THREE from 'three';
import { trs, mul } from './kit.js';
import { rod } from './details.js';
import { rng } from './rand.js';

const TAU = Math.PI * 2;
export const POT_H = 0.4, POT_R = 0.235; // of size: the pot's height, and its rim's radius
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// -> { limbs: [{ a, b, r }], billows: [{ p, r }], lemons: [{ from, p, s }] }
//    limbs: pieces of wood from a to b, r thick; billows: a clump of leaves at the end of a branch;
//    lemons: hanging from `from`, middle at p, s across
export function planLemonTree(seed) {
  const r = rng(seed * 31 + 7), limbs = [], billows = [], lemons = [];
  // wood between two points, bowed and kinked a little, thinner towards its end
  const grow = (a, b, r0, r1, kink, n = 3) => {
    let from = a;
    for (let i = 1; i <= n; i++) {
      const t = i / n, to = lerp(a, b, t);
      if (i < n) { to[0] += (r() - 0.5) * kink; to[2] += (r() - 0.5) * kink; }
      limbs.push({ a: from, b: to, r: r0 + (r1 - r0) * (t - 0.5 / n) });
      from = to;
    }
  };
  const turn = r() * TAU, lean = 0.07;
  const fork = [Math.cos(turn) * lean, 0.5 + r() * 0.06, Math.sin(turn) * lean];
  grow([0, -0.04, 0], fork, 0.04, 0.03, 0.08, 4);
  const leaves = (from, p, size, w) => { grow(from, p, w, w * 0.6, 0.05, 2); billows.push({ p, r: size }); };
  // the limbs: out and up all round, each forking once more
  const arms = 4;
  for (let i = 0; i < arms; i++) {
    const a = turn + ((i + 0.5 + (r() - 0.5) * 0.35) / arms) * TAU;
    const out = 0.15 + r() * 0.04, elbow = [fork[0] + Math.cos(a) * out, fork[1] + 0.15 + r() * 0.07, fork[2] + Math.sin(a) * out];
    grow(fork, elbow, 0.022, 0.016, 0.03, 2);
    // one billow low and wide, one higher and further in
    const lowA = a - 0.35 + r() * 0.2, lowOut = 0.3 + r() * 0.06;
    leaves(elbow, [Math.cos(lowA) * lowOut, 0.74 + r() * 0.1, Math.sin(lowA) * lowOut], 0.17 + r() * 0.03, 0.013);
    if (i % 2 === 0 || r() > 0.45) {
      const hiA = a + 0.45 + r() * 0.3, hiOut = 0.21 + r() * 0.06;
      leaves(elbow, [Math.cos(hiA) * hiOut, 0.96 + r() * 0.09, Math.sin(hiA) * hiOut], 0.165 + r() * 0.03, 0.013);
    }
  }
  leaves(fork, [fork[0] * 0.4, 1.07 + r() * 0.06, fork[2] * 0.4], 0.17 + r() * 0.03, 0.018);
  // the fruit: under and outside each billow, where it can be seen
  for (const b of billows) {
    const n = 1 + Math.floor(r() * 2.9), a = Math.atan2(b.p[2], b.p[0]) + (r() - 0.5) * 1.1;
    const from = add(b.p, [Math.cos(a) * b.r * 0.82, -b.r * 0.3, Math.sin(a) * b.r * 0.82]);
    for (let i = 0; i < n; i++) {
      const s = 0.078 + r() * 0.014, side = (i - (n - 1) / 2) * 0.085;
      const p = add(from, [-Math.sin(a) * side, -0.075 - (i % 2) * 0.045 - r() * 0.02, Math.cos(a) * side]);
      lemons.push({ from, p, s });
    }
  }
  return { limbs, billows, lemons };
}

const BARK = ['#6d5238', '#7b5f42', '#5e4630'], CLAY = ['#c4673d', '#b9603a', '#cb7446'], RIPE = ['#ffd92e', '#fbcf22', '#f6dc4a'];
const C = new THREE.Color(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), S = new THREE.Vector3();
const Q = new THREE.Quaternion(), B = new THREE.Matrix4(), L = new THREE.Matrix4();

// One leaf (kit.blade) from the point `at`, reaching along `dir`, its face towards `face`.
export function leaf(kit, M, at, dir, face, len, wide, color) {
  X.set(...dir).normalize();
  Y.set(...face).addScaledVector(X, -X.dot(Y.set(...face)));
  if (Y.lengthSq() < 1e-6) Y.set(X.y, -X.x, 0.01);
  Y.normalize();
  Z.crossVectors(X, Y);
  Q.setFromRotationMatrix(B.makeBasis(X, Y, Z));
  kit.blade.add(mul(M, L.compose(P.set(...at), Q, S.set(len, len, wide))), color);
}

// the pot: a turned body with a rolled rim (kit.urn), earth, and a garland pressed into its belly
function swagPot(kit, M, h, clay) {
  const R = POT_R, pale = C.set(clay).offsetHSL(0.012, -0.04, 0.12).clone();
  kit.urn.add(mul(M, trs(0, 0, 0, 0, 0, 0, R * 2, h, R * 2)), clay);
  kit.disc.add(mul(M, trs(0, h * 0.93, 0, 0, 0, 0, R * 1.7, 0.02, R * 1.7)), '#4a3526');
  const n = 5, at = (a, y, out) => [Math.cos(a) * out, y, Math.sin(a) * out];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, da = TAU / n, k = 4;
    let from = at(a0, h * 0.72, R * 0.93);
    kit.ball.add(mul(M, trs(...from, 0, 0, 0, 0.07, 0.07, 0.07)), pale);
    for (let j = 1; j <= k; j++) {
      const t = j / k, dip = 4 * t * (1 - t), to = at(a0 + da * t, h * (0.72 - 0.3 * dip), R * (0.92 - 0.09 * dip));
      rod(kit, M, from, to, 0.017, pale, 'rod');
      from = to;
    }
  }
}

export function lemonTree(kit, M, x, y, z, size, seed) {
  // a bigger tree has more leaves and fruit no bigger than they grow, not a small tree's blown up
  const fine = Math.min(1, (1.3 / size) ** 0.5);
  const T = mul(M, trs(x, y, z, 0, 0, 0, size, size, size)), G = mul(T, trs(0, POT_H * 0.93, 0));
  const { limbs, billows, lemons } = planLemonTree(seed), r = rng(seed + 101);
  swagPot(kit, T, POT_H, CLAY[Math.floor(r() * CLAY.length)]);

  for (const { a, b, r: w } of limbs) {
    const bark = BARK[Math.floor(r() * BARK.length)];
    rod(kit, G, a, b, w, bark, 'rod');
    kit.bead.add(mul(G, trs(...b, r() * 6, r() * 6, 0, w * 2.2, w * 2.2, w * 2.2)), bark); // the knuckle where two pieces meet
  }

  for (const { p, r: R } of billows) {
    // shade inside the billow, small enough that the leaves stand well clear of it
    kit.ball.add(mul(G, trs(...p, r() * 3, r() * 6, 0, R * 1.2, R, R * 1.2)), C.setHSL(0.3, 0.45, 0.16 + r() * 0.03).clone());
    const n = Math.round(38 / fine ** 1.7);
    for (let i = 0; i < n; i++) {
      // spread evenly over the billow (golden angle), so no side is bald, then roughened
      const u = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + r() * 0.9, k = Math.sqrt(1 - u * u);
      const d = [k * Math.cos(a), u, k * Math.sin(a)], deep = 0.45 + r() * 0.35;
      const out = deep + (1 - fine) * 0.35;
      const at = [p[0] + d[0] * R * out, p[1] + d[1] * R * out * 0.85, p[2] + d[2] * R * out];
      const dir = [d[0] + (r() - 0.5) * 0.9, d[1] * 0.75 + (r() - 0.5) * 0.7 - 0.12, d[2] + (r() - 0.5) * 0.9];
      const face = [d[0] * 0.5 + (r() - 0.5) * 0.5, 1, d[2] * 0.5 + (r() - 0.5) * 0.5];
      // sunlit on top and yellower where the growth is young, deep green below
      const lit = Math.max(0, Math.min(1, 0.45 + u * 0.4 + (p[1] - 0.85) * 0.5 + (r() - 0.5) * 0.35));
      const young = u > 0.3 && r() > 0.72;
      C.setHSL(young ? 0.24 : 0.315 - lit * 0.055, 0.5 + lit * 0.1, (young ? 0.4 : 0.19 + lit * 0.21));
      const len = R * (0.8 + r() * 0.3) * fine;
      leaf(kit, G, at, dir, face, len, len * 0.62, C.clone());
    }
    // blossom: a few small white stars among the top leaves
    if (r() > 0.35) {
      const a = r() * TAU, at = [p[0] + Math.cos(a) * R * 0.75, p[1] + R * 0.75, p[2] + Math.sin(a) * R * 0.75];
      for (let i = 0; i < 4; i++) {
        kit.bead.add(mul(G, trs(at[0] + (r() - 0.5) * 0.09, at[1] + (r() - 0.5) * 0.05, at[2] + (r() - 0.5) * 0.09, r() * 3, r() * 3, 0, 0.042, 0.03, 0.042)), i ? '#fffaf0' : '#f6dfe4');
      }
    }
  }

  for (const { from, p, s: grown } of lemons) {
    const s = grown * fine;
    rod(kit, G, from, [p[0], p[1] + s * 0.6, p[2]], 0.004, '#5f7a35');
    kit.lemon.add(mul(G, trs(...p, (r() - 0.5) * 0.7, r() * TAU, (r() - 0.5) * 0.7, s, s * 1.4, s)), RIPE[Math.floor(r() * RIPE.length)]);
  }
}
