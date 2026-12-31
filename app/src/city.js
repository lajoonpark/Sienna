// The town round the shop, as Whole shop shows it from above (roof-map.js; where things are: city-plan.js): tiled
// roofs, lanes, the piazza at the door, and the tops of the shop's own walls. It is made the first time the plan is
// asked for and is in the scene only while that is drawn, so the shop's brush strokes never hear of it.
// Two parts: the town, on a layer of its own (TOWN) so that it can be drawn whole before the shop is drawn cut, and
// the tops of the shop's walls, which are the shop's.
//   const city = createCity();  scene.add(city.root);  city.night(0..1)
import * as THREE from 'three';
import { createKit, trs, mul } from './kit.js';
import { flagstones, PALETTES } from './masonry.js';
import { rod, pottedPlant } from './details.js';
import { cafeSet, bicycle, scooter, bench } from './props.js';
import { toon } from './materials.js';
import { glowMesh } from './env.js';
import { rng } from './rand.js';
import { planHouses, WALLS, WALL_TOP, TREES, LAMPS } from './city-plan.js';

export const TOWN = 3;                    // the layer
const TILE = 1.75;                       // the roofs' tiles, over life size: at their own they are lost under the paint
const SHADE = 0.8;                       // the town is a little quieter than the shop, which is what you came for
const WALL = ['#d8a878', '#e0c190', '#cf9068', '#dcc8a8', '#c98f6a'];
// The plan is drawn without the sun (roof-map.js: with the roof off it fell on the floors in stray patches), so the
// roofs' light and shade is in their colours: the afternoon comes from the street end, over the shop's left shoulder.
const SUN = new THREE.Vector3(-0.62, 0, 0.5);
const I = new THREE.Matrix4();
const C = new THREE.Color();
const shade = (c, k = 1) => C.set(c).multiplyScalar(SHADE * k).clone();

// a box from corner to corner, with sharp edges
const box = (kit, x0, x1, y0, y1, z0, z1, c) => kit.slat.add(trs((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0), c);

// a window with its shutters, or a door, in a wall's frame: x along it, z out of it
function opening(kit, panes, M, x, y, w, h, r, shutter) {
  kit.slat.add(mul(M, trs(x, y + h / 2, 0.03, 0, 0, 0, w + 0.2, h + 0.2, 0.06)), shade('#e6d7bb'));
  (r() < 0.45 ? panes : kit.slat).add(mul(M, trs(x, y + h / 2, 0.05, 0, 0, 0, w, h, 0.06)), panes && shade('#5d6872'));
  kit.slat.add(mul(M, trs(x, y - 0.1, 0.1, 0, 0, 0, w + 0.34, 0.08, 0.22)), shade('#d9c8a8'));
  for (const s of [-1, 1]) kit.slat.add(mul(M, trs(x + s * (w * 0.75 + 0.06), y + h / 2, 0.08, 0, 0, 0, w * 0.5, h, 0.06)), shutter);
}

function house(kit, panes, h) {
  const r = rng(h.seed), { eave, ridge } = h;
  const wall = shade(WALL[Math.floor(h.tone * WALL.length)]);
  box(kit, h.x0 + 0.02, h.x1 - 0.02, 0, eave, h.z0 + 0.02, h.z1 - 0.02, wall);
  // its windows, on the sides that can be seen from up there: the one facing down the picture and the one facing its middle
  const shutter = shade(['#3f6e6a', '#5b7a4e', '#7a4a34', '#4d6580'][Math.floor(r() * 4)]);
  const right = (h.z0 + h.z1) / 2 < -15;
  for (const [M, w] of [
    [trs(h.x1 - 0.02, 0, h.z1, 0, Math.PI / 2, 0), h.z1 - h.z0],
    right ? [trs(h.x0, 0, h.z1 - 0.02, 0, 0, 0), h.x1 - h.x0] : [trs(h.x1, 0, h.z0 + 0.02, 0, Math.PI, 0), h.x1 - h.x0],
  ]) {
    const n = Math.max(1, Math.floor(w / 2.1));
    for (let i = 0; i < n; i++) for (const y of [0.9, 3.4, eave - 1.75]) opening(kit, panes, M, ((i + 0.5) * w) / n, y, 0.72, y < 3 ? 1.5 : 1.25, r, shutter);
  }
  // in the roof's own frame: u along the ridge, v down a slope
  const alongX = h.along === 'x';
  const len = alongX ? h.x1 - h.x0 : h.z1 - h.z0, half = (alongX ? h.z1 - h.z0 : h.x1 - h.x0) / 2;
  const F = trs((h.x0 + h.x1) / 2, 0, (h.z0 + h.z1) / 2, 0, alongX ? Math.PI / 2 : 0, 0);   // local z: the ridge
  const pitch = Math.atan2(ridge - eave, half), slope = Math.hypot(half, ridge - eave) + 0.16;
  // under the ridge, so that a gable is not open to the sky
  for (const k of [0.25, 0.5, 0.75]) kit.slat.add(mul(F, trs(0, eave + (ridge - eave) * k / 2 - 0.06, 0, 0, 0, 0, half * 2 * (1 - k) - 0.3, (ridge - eave) * k - 0.08, len - 0.06)), wall);
  const hue = 0.032 + h.tone * 0.028, sat = 0.42 + r() * 0.16, light = 0.36 + r() * 0.12;
  const wide = 0.23 * TILE, long = 0.62 * TILE;
  for (const s of [-1, 1]) {
    // S: origin on the ridge, local z down the slope, local x along the ridge
    const S = mul(F, mul(trs(0, ridge, 0, 0, s * Math.PI / 2, 0), trs(0, 0, 0, pitch, 0, 0)));
    kit.slat.add(mul(S, trs(0, -0.06, slope / 2, 0, 0, 0, len, 0.05, slope)), shade(C.setHSL(hue, sat, light * 0.55)));
    const lit = 1.02 + 0.3 * new THREE.Vector3(0, 0, 1).transformDirection(S).setY(0).normalize().dot(SUN);
    const cols = Math.max(2, Math.round(len / wide)), rows = Math.max(2, Math.round(slope / long));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const old = r() < 0.08 ? 0.75 : 1;
      kit.tile.add(mul(S, trs((i + 0.5) * (len / cols) - len / 2, -0.07, (j + 0.5) * (slope / rows), 0.05, (r() - 0.5) * 0.05, Math.PI, (len / cols) / 0.24, 1.25, slope / rows + 0.08)),
        shade(C.setHSL(hue + (r() - 0.5) * 0.02, sat, (light + (r() - 0.5) * 0.11) * old), lit));
    }
  }
  kit.rod.add(mul(F, trs(0, ridge + 0.01, 0, Math.PI / 2, 0, 0, 0.2, len, 0.2)), shade(C.setHSL(hue, sat, light * 0.9)));
  // a chimney part of the way down, or a skylight, or nothing
  const s = r() < 0.5 ? -1 : 1, v = half * (0.45 + r() * 0.25), u = (r() - 0.5) * (len - 1.6), y = ridge - v * Math.tan(pitch);
  const what = r();
  if (what < 0.55) {
    const top = y + 0.95;
    kit.slat.add(mul(F, trs(s * v, (y + top) / 2 - 0.1, u, 0, 0, 0, 0.55, top - y + 0.2, 0.7)), shade('#d9bf98'));
    kit.slat.add(mul(F, trs(s * v, top, u, 0, 0, 0, 0.7, 0.06, 0.86)), shade('#a8603f'));
    kit.slat.add(mul(F, trs(s * v, top + 0.035, u, 0, 0, 0, 0.3, 0.02, 0.44)), '#2c211d');
  } else if (what < 0.75) {
    const S = mul(F, mul(trs(0, ridge, 0, 0, s * Math.PI / 2, 0), trs(0, 0, 0, pitch, 0, 0)));
    kit.slat.add(mul(S, trs(s * u, 0.1, v, 0, 0, 0, 0.95, 0.06, 1.15)), shade('#6b4a2e'));
    kit.slat.add(mul(S, trs(s * u, 0.14, v, 0, 0, 0, 0.75, 0.04, 0.95)), shade('#9fb9c4'));
  }
}

function tree(kit, x, z, seed) {
  const r = rng(seed + 900);
  rod(kit, I, [x, 0, z], [x, 1.6, z], 0.09, shade('#5a3d24'));
  for (let i = 0; i < 80; i++) {
    const a = r() * Math.PI * 2, up = r(), d = Math.sqrt(r()) * 1.15 * Math.sqrt(1 - up * up * 0.8), k = 0.42 + r() * 0.25;
    kit.leaf.add(trs(x + Math.cos(a) * d, 1.5 + up * 1.3, z + Math.sin(a) * d, r(), r() * 3, r(), k, k * 0.6, k), shade(C.setHSL(0.25 + r() * 0.06, 0.34, 0.24 + up * 0.13 + r() * 0.06)));
  }
}

export function createCity() {
  const root = new THREE.Group(), town = new THREE.Group(), tops = new THREE.Group(), kit = createKit(), shop = createKit();
  const glazing = [], panes = { add: (m) => glazing.push(m) };
  // the ground: paving where it can be made out, plain further off, and dark along the foot of every house
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), toon(shade('#8b7a70')));
  ground.position.set(0, -0.9, 0);       // (under the shop's lower floors)
  town.add(ground);
  const quiet = { flag: { add: (m, c) => kit.flag.add(m, shade(c, 0.86)) } };
  const pave = (x0, x1, z0, z1, seed, p = PALETTES.grey) => town.add(flagstones(quiet, { x0, x1, z0, z1, seed, gutter: false, pal: p }));
  pave(-5.4, 5.4, 0.1, 4.6, 12, PALETTES.rose);
  pave(-2.6, 2.6, 4.6, 34, 11);
  pave(-15, -12, -50, 34, 13);
  pave(12.6, 16, -34.6, 34, 14);
  pave(22.2, 25, -50, 34, 18);
  pave(-12, 12.6, -34.6, -31.4, 15);
  pave(-3, -0.4, -50, -34.6, 16);
  pave(8, 10.6, -50, -34.6, 17);

  const houses = planHouses();
  for (const h of houses) {
    house(kit, panes, h);
    box(kit, h.x0 - 0.35, h.x1 + 0.35, 0.09, 0.1, h.z0 - 0.35, h.z1 + 0.35, shade('#6d5c58'));
  }
  // (the walls on the lane go down to the ground: they are seen from outside)
  WALLS.forEach(([x0, x1, z0, z1]) => box(shop, x0, x1, x0 >= 11.8 ? -0.85 : WALL_TOP - 0.05, WALL_TOP, z0, z1, '#cdb692'));
  // the stacks' two lamps hang just under the cut, and from above their lit shades were yellow discs: a cap on each
  for (const x of [5.8, 9.5]) shop.disc.add(trs(x, WALL_TOP, -13, 0, 0, 0, 0.6, 0.05, 0.6), '#5a3d24');

  TREES.forEach(([x, z], i) => tree(kit, x, z, i));
  cafeSet(kit, trs(-3.9, 0, 2.7, 0, 0.3, 0), 81, '#c4673d');
  cafeSet(kit, trs(-3.3, 0, 1.1, 0, -0.4, 0), 82, null);
  bench(kit, trs(4.6, 0, 2.2, 0, -Math.PI / 2, 0));
  bicycle(kit, trs(4.0, 0, 0.6, 0, Math.PI / 2 + 0.15, 0));
  scooter(kit, trs(1.9, 0, 7.4, 0, -0.3, 0), '#d1342c');
  scooter(kit, trs(-13, 0, -14.6, 0, 0.2, 0), '#e8d6b0');
  scooter(kit, trs(20.1, 0, -20, 0, 2.9, 0), '#6a9ab0');
  for (const s of [-1, 1]) pottedPlant(kit, I, s * 1.55, 0, 0.6, 1.4, 560 + s, 'lemon');

  const globe = new THREE.MeshBasicMaterial(), ball = new THREE.SphereGeometry(0.16, 12, 8);
  const pools = LAMPS.map(([x, z]) => {
    rod(kit, I, [x, 0, z], [x, 2.6, z], 0.05, '#2b2a2e');
    const lamp = new THREE.Mesh(ball, globe);
    lamp.position.set(x, 2.7, z);
    town.add(lamp);
    const pool = glowMesh('plane', 5.5, 0.7), halo = glowMesh('sprite', 1.5, 0.45);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, 0.14, z);
    halo.position.set(x, 2.7, z);
    town.add(pool, halo);
    return [pool, halo];
  }).flat();
  // about half the windows have somebody in after dark
  const glass = new THREE.MeshBasicMaterial();
  const lit = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glass, glazing.length);
  glazing.forEach((m, i) => lit.setMatrixAt(i, m));
  town.add(lit);
  kit.flush(town, { lod: false });
  shop.flush(tops, { lod: false });
  root.add(town, tops);
  town.traverse((o) => o.layers.set(TOWN));
  // it is not in the sun's shadow map, and what is there of the street would fall across it
  root.traverse((o) => { o.castShadow = o.receiveShadow = false; });
  root.name = 'city';
  return {
    root,
    night(k) {
      glass.color.set(k > 0.5 ? '#e9ad5c' : '#56616b');
      globe.color.set(k > 0.5 ? '#ffe2a8' : '#d8cdb4');
      for (const g of pools) { g.visible = k > 0.02; g.material.opacity = g.userData.glowOpacity * k; }
    },
  };
}
