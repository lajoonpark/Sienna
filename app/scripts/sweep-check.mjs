// Do records pass through each other when the cursor sweeps along a rack? pass-check lifts one record at a
// time with no cursor; here a pointer runs over the records' resting spots, there and back at a few speeds, and
// every step (1/60 s, no drawing) each pair of sleeves is tested as oriented boxes, shrunk by SKIN so sleeves
// that only touch do not count, minus the pairs already touching at rest.
//   node scripts/sweep-check.mjs [stations=0,...,9] [ms per record=60,140,400] [records]   (SIENNA_PORT; SWEEP_SHOW=1 lists the moments)
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { glArgs } from './safe.mjs';
const stations = (process.argv[2] ?? '0,1,2,3,4,5,6,7,8,9').split(',').map(Number);
const speeds = (process.argv[3] ?? '60,140,400').split(',').map(Number);
const count = Number(process.argv[4]) || 0;   // refill the rack with this many records (0: as its shelf is)
const port = Number(process.env.SIENNA_PORT) || 5246;
const server = await createServer({ server: { port, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await chromium.launch({ args: glArgs() });
const page = await b.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${port}/index.html?shelves=10&at=0&wc=0&tour=0`);
await page.waitForFunction(() => window.__siennaDebug?.state.settled, null, { timeout: 60000 });
let total = 0;
for (const at of stations) {
  const out = await page.evaluate(async ({ at, speeds, show, count }) => {
    const { OBB } = await import('/node_modules/three/examples/jsm/math/OBB.js');
    const d = window.__siennaDebug, T = d.THREE;
    d.nav.jump(at);
    await new Promise((r) => setTimeout(r, 500));   // the camera follows on the next frames
    for (let t0 = performance.now(); performance.now() - t0 < 8000 && !(d.state.settled && d.nav.at === at && d.rack?.core.sleeves.length);) await new Promise((r) => setTimeout(r, 50));
    const rack = d.rack, core = rack.core;
    if (count) rack.setShelf({ ...core.shelf, items: Array.from({ length: count }, (_, i) => ({ ...core.shelf.items[i % core.shelf.items.length] })) });
    const cam = d.camera.clone();
    d.camera.updateWorldMatrix(true, false);
    cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false;
    cam.matrixWorld.copy(d.camera.matrixWorld); cam.matrixWorldInverse.copy(d.camera.matrixWorldInverse);
    d.camera.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale); cam.updateMatrix();
    const SKIN = 0.004;
    // racks that go by the clock (the crate's fan stays open a moment) get the one the steps make
    const realNow = performance.now.bind(performance); let clock = realNow(); performance.now = () => clock;
    const step = (p) => { clock += 1000 / 60; for (const s of core.sleeves) s.appear = 1; rack.update(1 / 60, cam, p, true); core.root.updateMatrixWorld(true); };
    for (let i = 0; i < 120; i++) step(null);
    const box = (s) => { const e = s.mesh.matrixWorld, o = new OBB(); o.halfSize.set(s.size / 2 - SKIN, s.size / 2 - SKIN, Math.max(5e-4, s.thick / 2 - SKIN)); return o.applyMatrix4(e); };
    const pairs = () => {
      const bs = core.sleeves.map((s) => (s.mesh.visible ? box(s) : null)), hit = [];
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        if (bs[i] && bs[j] && bs[i].center.distanceTo(bs[j].center) < 0.46 && bs[i].intersectsOBB(bs[j])) hit.push(`${i}-${j}`);
      }
      return hit;
    };
    const rest = new Set(pairs());
    const v = new T.Vector3();
    // the crate: pointing at it sends all its records up, and it is those the cursor runs over
    const crate = core.sleeves[0]?.cr, open = () => {
      crateAt(v); for (let f = 0; f < 150; f++) { step(new T.Vector2(v.x, v.y)); lookOn?.(); }
    };
    const crateAt = (o) => o.setFromMatrixPosition(crate.box).applyMatrix4(core.root.matrixWorld).project(cam);
    let lookOn = null;
    if (crate) open();
    const spots = crate ? core.sleeves.map((s) => { v.setFromMatrixPosition(s.floatM).applyMatrix4(core.root.matrixWorld).project(cam); return new T.Vector2(v.x, v.y); }) : core.sleeves.map((s, i) => [i, s]).filter(([, s]) => s.mesh.visible).map(([i, s]) => {
      // a point that picks record i at rest: its middle, or near it
      for (const [ax, ay] of [[0, 0], [0, 0.3], [0, -0.3], [0.3, 0], [-0.3, 0], [0.4, 0.4], [-0.4, 0.4]]) {
        s.mesh.localToWorld(v.set(ax * s.size, ay * s.size, 0)); v.project(cam);
        const p = new T.Vector2(v.x, v.y);
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && rack.pickHover(p, cam) === i) return p;
      }
      return null;
    }).filter(Boolean);
    const lines = [], where = [];
    let total = 0;
    for (const ms of speeds) {
      const seen = new Map();
      const path = [...spots, ...spots.slice().reverse()];
      const n = Math.max(1, Math.round(ms / 1000 * 60));
      let frames = 0;
      const watch = () => {
        frames++;
        for (const p of pairs()) {
          if (rest.has(p)) continue;
          if (show && where.length < 24) where.push(`${ms} ms ${p} hovering ${core.hovered}, lifts ${p.split('-').map((i) => core.sleeves[i].lift.toFixed(2)).join(' ')}`);
          seen.set(p, (seen.get(p) ?? 0) + 1);
        }
      };
      if (crate) { for (let f = 0; f < 90; f++) step(null); lookOn = watch; open(); }
      for (let k = 0; k < path.length - 1; k++) for (let f = 0; f < n; f++) { step(path[k].clone().lerp(path[k + 1], f / n)); watch(); }
      for (let f = 0; f < 60; f++) { step(null); watch(); }
      const sum = [...seen.values()].reduce((a, c) => a + c, 0);
      total += sum;
      lines.push(`${ms} ms/record: ${sum} pair-frames through each other in ${frames} frames, ${seen.size} pairs ${[...seen].sort((a, c) => c[1] - a[1]).slice(0, 12).map(([p, c]) => `${p}x${c}`).join(' ')}`);
    }
    performance.now = realNow;
    return { lines: lines.concat(where), total, n: spots.length, rest: rest.size };
  }, { at, speeds, count, show: !!process.env.SWEEP_SHOW });
  total += out.total;
  console.log(`station ${at} (${out.n} records hovered, ${out.rest} pairs touch at rest)\n  ${out.lines.join('\n  ')}`);
}
console.log(`TOTAL ${total}`);
await b.close(); await server.close();
process.exitCode = total ? 1 : 0;
