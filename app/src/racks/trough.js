// Station 0, the crate-digging table in the hall: sleeves stand in a long trough leaning in a row
// with their spines to you; slide the cursor along it and the one under it lifts out with a neighbour
// each side, fanned like a hand of cards, all three facing you. The one under the cursor is always the
// middle one and wears the paper tag with the name: move left and the fan travels left, the right one
// dropping back into the row as a new one rises on the left. Click to play it.
import * as THREE from 'three';
import { rng } from '../rand.js';
import { createRackCore, addBox, WOOD, SLEEVE, THICK, springTo } from './common.js';
import { FAN, fanPose, moveFan } from './fan.js';

const TABLE_H = 0.78;
const LEN = 2.1;               // trough length
const BASE = TABLE_H + 0.03;   // sleeves stand on the trough floor
const REST_YAW = 1.3;          // mostly edge-on, a sliver of cover showing
const { LIFT } = FAN;

function buildTable(g) {
  const { dark: wood, top, light: trough } = WOOD;
  addBox(g, [2.4, 0.05, 0.62], top, [0, TABLE_H - 0.025, 0]);
  for (const x of [-1.1, 1.1]) for (const z of [-0.24, 0.24]) addBox(g, [0.07, TABLE_H - 0.05, 0.07], wood, [x, (TABLE_H - 0.05) / 2, z]);
  addBox(g, [2.3, 0.1, 0.02], wood, [0, TABLE_H - 0.1, 0.29]); // apron (the sign hangs here)
  addBox(g, [2.25, 0.03, 0.5], wood, [0, 0.18, 0]);            // low shelf
  // the trough: floor, a low lip in front, a taller back and rounded ends
  addBox(g, [LEN, 0.03, 0.42], trough, [0, TABLE_H + 0.015, -0.02]);
  addBox(g, [LEN, 0.07, 0.02], trough, [0, TABLE_H + 0.05, 0.19]);
  addBox(g, [LEN, 0.17, 0.02], trough, [0, TABLE_H + 0.1, -0.23]);
  for (const s of [-1, 1]) addBox(g, [0.025, 0.22, 0.44], trough, [s * (LEN / 2 + 0.012), TABLE_H + 0.11, -0.02]);
}

export function createTroughRack({ onPick }) {
  const core = createRackCore({ onPick, sign: { w: 1.2, h: 0.15 }, together: true });
  const rest = new THREE.Matrix4();
  const fan = { at: 0, to: 0, on: 0 }; // where along the row the raised records are, and how far up

  return core.contract({
    setup(c) {
      buildTable(c.root);
      c.sign.mesh.position.set(0, TABLE_H - 0.1, 0.302);
      c.tag.mesh.position.set(0.02, -SLEEVE / 2 - 0.03, THICK / 2 + 0.004);
      c.tag.mesh.rotation.z = 0.035;
    },

    items(c, items) {
      const n = items.length;
      const spacing = Math.min(0.085, (LEN - 0.3) / Math.max(1, n - 1));
      const x0 = -((n - 1) * spacing) / 2 - 0.03;
      const r = rng(n * 31 + (c.shelf?.title?.length ?? 0));
      c.sleeves.forEach((s, i) => {
        s.x = x0 + i * spacing + (r() - 0.5) * 0.01;
        s.yaw = REST_YAW + (r() - 0.5) * 0.08;
        s.roll = (r() - 0.5) * 0.05;
        // thin slab through the middle of the row, a little past the ends: the record you point at is the one you
        // see there (in front of the row it was the next one along, seen from the side)
        const a = i === 0 ? -0.12 : 0, b = i === n - 1 ? 0.12 : 0;
        const y0 = BASE - 0.05, y1 = BASE + SLEEVE + LIFT + 0.12;
        rest.makeTranslation(s.x + (b + a) / 2, (y0 + y1) / 2, -0.02);
        c.picker.add(i, rest, [spacing / 2 + (b - a) / 2, (y1 - y0) / 2, 0.012]);
      });
    },

    // Three up at once, centred on the record under the cursor. The cursor is always read against the
    // row (the fan never catches it), so a straight move sideways scrolls through the records instead of
    // stopping on the fan. At either end of the row there is no neighbour to raise on that side.
    //
    // The fan is one thing that travels along the row, not three records each on their own way: `fan.at` is
    // where it is (in records, 4.5 is halfway from the fourth to the fifth) and a record's pose depends only on how
    // far it is from there. So the order never changes, and every in-between pose is one that was made to fit:
    // that is what keeps them from passing through each other, however fast the cursor goes (sweep-check).
    layout(c, dt, camera, hovered) {
      moveFan(fan, c.sleeves[hovered] ? hovered : -1, dt, springTo);
      c.pull.fresh = fan.on < 0.9;
      const last = c.sleeves.length - 1;
      const at = Math.max(0, Math.min(last, fan.at)), i0 = Math.floor(at), f = at - i0;
      const mid = last < 0 ? 0 : c.sleeves[i0].x * (1 - f) + c.sleeves[Math.min(last, i0 + 1)].x * f;
      c.sleeves.forEach((s, i) => {
        const m = s.mesh, q = fanPose({ d: i - at, on: fan.on, x: s.x, yaw: s.yaw, roll: s.roll, mid, lift: s.lift });
        s.held = q.F;
        s.along = q.out;   // how much of the fan's own slide under the cursor it takes (keepUnderCursor)
        m.position.set(q.x, BASE + SLEEVE / 2 + q.y + 0.045 * s.peek + 0.06 * Math.sin(s.bump * Math.PI) + s.drop * 0.7, q.z);
        m.rotation.set(q.rx, q.ry, q.rz);
      });
    },
  });
}
