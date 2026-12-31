// Station 2, the gallery's left wing: records leaning against the wall on a low painted plinth,
// face out, side by side in up to three tiers (a run of about 2.8 m for 24 records).
// The back tier stands on the top step with its upper edge resting on the wall; each tier in front
// is lower and lies back further, leaning on the one behind, so every cover shows from above.
// Hover lifts a record out over the run and turns it toward you.
import * as THREE from 'three';
import { rng } from '../rand.js';
import { createRackCore, addBox, paint, WOOD, THICK } from './common.js';
import { mustWait } from './turns.js';

const FLICK = 0.5;        // rad a front-tier record tips forward to let the one behind it out

const ss = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const WALL = -0.2;       // local z of the wall face
const PER_ROW = 8;
const TILTS = { 1: [0.2], 2: [0.2, 0.75], 3: [0.18, 0.6, 1.0] };
const STEP_Y = { 1: [0.1], 2: [0.15, 0], 3: [0.16, 0.08, 0] };   // height each tier stands at
const WASH = ['#4f7a74', '#b4503a', '#d9a64a'];
// a little bigger than a real LP so covers read from the rail; bigger still when there are few
const RUN = 2.8, BETWEEN = 0.028;   // length of the plinth's run; clear space between two records side by side
const rowsFor = (n) => Math.min(3, Math.ceil(n / PER_ROW));
const pitchFor = (n) => { const m = Math.ceil(n / rowsFor(n)); return n <= 3 ? 0.62 : Math.min(n <= PER_ROW ? 0.46 : 0.4, RUN / m); };
// (side by side with a hair between them: overlapping like a hand of cards, one could not come out without
// going through the edge of the next)
const sizeFor = (n) => Math.min(n <= 3 ? 0.5 : n <= PER_ROW ? 0.42 : 0.37, pitchFor(n) - BETWEEN);

export function createFloorleanRack({ onPick }) {
  let sz = sizeFor(24);
  const core = createRackCore({ onPick, sign: { w: 1.4, h: 0.19 }, tag: { w: 0.36, h: 0.106 }, sleeve: (n) => { sz = sizeFor(n); return { size: sz, thick: 0.016 }; } });
  const deco = new THREE.Group();
  const rest = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let tierTop = [];         // per tier: the top edge height of its records when tipped forward

  // the plinth: nested steps against the wall, one per tier that stands above the floor
  function plinth(width, feet, ys) {
    deco.removeFromParent();
    deco.clear();
    feet.forEach((f, k) => {
      if (ys[k] <= 0) return;
      const d = f + 0.07 - WALL;
      addBox(deco, [width, ys[k] - 0.02, d], paint(WASH[k % 3]), [0, (ys[k] - 0.02) / 2, WALL + d / 2]);
      addBox(deco, [width + 0.04, 0.02, d + 0.03], WOOD.pale, [0, ys[k] - 0.01, WALL + d / 2 + 0.015]);
    });
    core.root.add(deco);
  }

  const column = (a, b, w) => Math.abs(a.rx - b.rx) < sz * w;
  const inFront = (s, b) => s.row > b.row && column(s, b, 1.05);

  return core.contract({
    waits: (c, s) => c.sleeves.some((f) => inFront(f, s) && f.flick < 0.6) || mustWait(c.sleeves, s, (a, b) => column(a, b, 1.2), 0.12),

    setup(c) {
      c.tag.mesh.rotation.z = 0.035;
      c.sign.mesh.position.set(0, 0.84, WALL + 0.012);
    },

    items(c, items) {
      const n = items.length;
      c.tag.mesh.position.set(0.02, -sz / 2 - 0.03, THICK / 2 + 0.004);
      const rows = rowsFor(n);
      const perRow = Math.ceil(n / rows);
      const tilts = TILTS[rows], ys = STEP_Y[rows];
      const r = rng(n * 13 + 1);
      const pitch = pitchFor(n);
      const half = sz / 2;
      // each tier's top edge touches the face of the tier behind it (the first one touches the wall)
      const feet = [];
      tilts.forEach((t, k) => {
        if (k === 0) feet.push(WALL + 0.008 + sz * Math.sin(t));
        else {
          const topY = ys[k] + sz * Math.cos(t);
          const pt = tilts[k - 1];
          feet.push(feet[k - 1] - (topY - ys[k - 1]) * Math.tan(pt) + THICK * 1.2 + sz * Math.sin(t));
        }
      });
      tierTop = tilts.map((t, k) => ys[k] + sz * Math.cos(Math.max(0, t - FLICK)));
      const widest = (perRow - 1) * pitch + sz;
      plinth(widest + 0.3, feet, ys);
      c.sleeves.forEach((s, i) => {
        const row = Math.floor(i / perRow), col = i % perRow;
        const inRow = row === rows - 1 ? n - row * perRow : perRow;
        const t = tilts[row] + (r() - 0.5) * 0.03;
        const x = (col - (inRow - 1) / 2) * pitch + (r() - 0.5) * 0.004;
        const foot = feet[row];
        s.tilt = t; s.rx = x;
        s.liftRate = 0.75;
        s.ry = ys[row] + half * Math.cos(t) + 0.008;
        s.rz = foot - half * Math.sin(t);
        s.roll = (r() - 0.5) * 0.024;
        s.yawRest = (r() - 0.5) * 0.03;
        s.frontZ = feet[rows - 1];
        s.row = row; s.lastRow = row === rows - 1;
        e.set(-t, s.yawRest, s.roll, 'YXZ');
        q.setFromEuler(e);
        rest.compose(v.set(s.rx, s.ry, s.rz), q, one);
        c.picker.add(i, rest, [Math.max(half, pitch / 2), half + 0.012, THICK / 2 + 0.016]);
      });
    },

    // A back-tier record is boxed in by the tier in front (whose tops rest on its face): those records
    // tip forward on their feet, like flicking through a bin, it rises straight up out from behind them
    // (standing up straighter as it goes, so its top edge comes off the record or the wall it leaned on), comes
    // forward over them and only then sinks to where you look at it. A front-tier record just comes away from
    // the one it leans on and turns.
    layout(c, dt, camera, hovered) {
      const cam = c.camLocal;
      const kf = 1 - Math.exp(-18 * dt);
      for (const s of c.sleeves) {   // back tier first
        // (and with it the ones in front of a tipped one, which leans on it)
        // tipped for as long as the one behind is out, not only while it is hovered: it still has to come home
        s.tips = c.sleeves.some((b, i) => (i === hovered || b.lift > 0.02 || b.tips) && inFront(s, b));
        s.flick = (s.flick ?? 0) + ((s.tips ? 1 : 0) - (s.flick ?? 0)) * kf;
      }
      c.sleeves.forEach((s) => {
        const half = s.size / 2, L = s.lift, m = s.mesh;
        s.along = ss((L - 0.22) / 0.4);   // no sliding sideways under the cursor until it is out from between the others
        // at rest (or tipped forward about its foot)
        const t = s.tilt - FLICK * s.flick;
        const fy = s.ry - half * Math.cos(s.tilt), fz = s.rz + half * Math.sin(s.tilt);
        const hoverY = s.ry + (0.42 - s.ry) * 0.6, hoverZ = s.frontZ + 0.14;
        const near = 0.03 * s.peek + 0.06 * Math.sin(s.bump * Math.PI);
        let tilt = t, T;
        if (s.lastRow) {
          T = ss((L - 0.2) / 0.8);
          const y = fy + half * Math.cos(t), z = fz - half * Math.sin(t), k = ss(L);
          m.position.set(s.rx, y + (hoverY - y) * k, z + (hoverZ - z) * k);
        } else {
          const up = ss(L / 0.5), over = ss((L - 0.36) / 0.44), down = ss((L - 0.66) / 0.34);
          T = ss((L - 0.4) / 0.6);
          tilt = t * (1 - up) + 0.03 * up;
          const top = Math.max(fy, tierTop[s.row + 1] + 0.05);     // its foot clears the tops in front
          const y = fy + (top - fy) * up + half * Math.cos(tilt), z = fz - half * Math.sin(tilt);
          m.position.set(s.rx, y + (hoverY - y) * down, z + (hoverZ - z) * over);
        }
        m.position.y += near + s.drop * 0.7;
        m.position.z += 0.05 * s.peek;
        // turn the face toward the camera (it is looking down onto the run)
        const face = -Math.atan2(cam.y - m.position.y, Math.max(0.3, cam.z - m.position.z));
        m.rotation.set(-tilt * (1 - T) + face * T, s.yawRest * (1 - T), s.roll * (1 - T));
        m.scale.setScalar(1 + 0.05 * T);
      });
    },
  });
}
