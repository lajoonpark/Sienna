// The records that float round the download: the app's own record (app/src/suitcase/model.js
// createRecordKit, the one that lands on the suitcase's platter, grooves, ring, spindle and all), each with
// one of the page's sleeves on its label. They drift about a place of their own on either side of the copy,
// turn slowly, shy away from the cursor, scatter from a click and never pass through each other (collide.js).
//   createVinyls(canvas) -> { dispose }
import * as THREE from 'three';
import { createRecordKit } from '../../app/src/suitcase/model.js';
import { LAYOUT } from '../../app/src/tonearm.js';
import { coverArt } from './demo/covers.js';
import { ARTISTS } from './demo/catalogue.js';
import { resolve } from './collide.js';
import { scatter, rand, clamp } from './layout.js';

const N = 18;
const TITLES = ['Lemon Hours', 'Slow Piazza', 'Night Garden', 'Velvet Tapes', 'Paper Moon', 'Harbour Lights', 'Sunday Waltz', 'Copper Rooms',
  'Linen Weather', 'Swallow Songs', 'Olive Echoes', 'Blue Letters', 'Marble Balcony', 'Ember Static', 'Quiet Gold', 'Fig Bloom', 'Terracotta Tide', 'Moon Waltz'];
const BG = '#1d140e';

export function createVinyls(canvas) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 16, 30);   // the furthest ones (about 19 away) only a little
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0, 15);
  scene.add(new THREE.HemisphereLight('#fff1dc', '#5a3a26', 2.4));
  const sun = new THREE.DirectionalLight('#ffe2b8', 3.2);
  sun.position.set(-4, 6, 9);
  scene.add(sun);

  const kit = createRecordKit();
  const loader = new THREE.TextureLoader();
  const R = LAYOUT.recordRadius;

  // where each one lives: both sides of the copy, nearer and further
  const size = (i) => 0.55 + rand(i, 7) * 0.5;
  const homes = scatter(N, { x0: 3.4, x1: 8.2, y0: -4.2, y1: 4.2, z0: -4, z1: 1.6 }, (i) => size(i) * R, { side: (i) => (i % 2 ? 1 : -1), seed: 5, room: 0.25 });
  const recs = homes.map((home, i) => {
    const tex = loader.load(coverArt(400 + i * 13, TITLES[i], ARTISTS[i % ARTISTS.length]));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const { group } = kit.build(tex);
    const s = home.r / R;
    group.scale.setScalar(s);
    const pivot = new THREE.Group();   // faces the camera, leant a little; the record turns inside it
    pivot.add(group);
    group.rotation.x = Math.PI / 2;    // label up -> label toward the camera
    scene.add(pivot);
    const tilt = { x: (rand(i, 11) - 0.5) * 0.9, y: (rand(i, 12) - 0.5) * 1.1 };
    return {
      pivot, group, home, tilt, s, phase: rand(i, 13) * 10, spin: (0.18 + rand(i, 14) * 0.3) * (i % 3 ? 1 : -1),
      body: { kind: 'disk', p: new THREE.Vector3(home.x, home.y, home.z), n: new THREE.Vector3(0, 0, 1), r: home.r, h: 0.02 * s, w: 1, v: new THREE.Vector3() },
    };
  });

  // the copy is in the middle: on a narrow window the records spread to the edges, smaller
  let spread = 1;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    spread = clamp(camera.aspect / 1.78, 0.55, 1.3);
    draw();
  }

  // the cursor, as a point on the plane of each record
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let pointer = null;
  const at = (z, out) => { plane.constant = -z; return ray.ray.intersectPlane(plane, out); };
  const section = canvas.parentElement;
  section.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointer = true;
    wake();
  });
  section.addEventListener('pointerleave', () => { pointer = null; });
  section.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, button, pre')) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const rec of recs) {
      if (!at(rec.body.p.z, hit)) continue;
      const dx = rec.body.p.x - hit.x, dy = rec.body.p.y - hit.y, d = Math.hypot(dx, dy) || 1;
      const k = 14 / (1 + d * d * 0.25);
      rec.body.v.x += (dx / d) * k; rec.body.v.y += (dy / d) * k; rec.body.v.z += (rand(d * 100, 3) - 0.3) * k * 0.5;
      rec.spin *= 1 + k * 0.4;
    }
    wake();
  });

  const memory = new Map();
  const e = new THREE.Euler(), n = new THREE.Vector3();
  let t = 0, last = 0, raf = 0, visible = false;
  function step(dt) {
    t += dt;
    if (pointer) ray.setFromCamera(ndc, camera);
    for (const rec of recs) {
      const b = rec.body, h = rec.home;
      // its place, drifting a little
      const hx = h.x * spread + Math.sin(t * 0.31 + rec.phase) * 0.35, hy = h.y + Math.sin(t * 0.43 + rec.phase * 1.7) * 0.3, hz = h.z;
      b.v.x += (hx - b.p.x) * 3.2 * dt; b.v.y += (hy - b.p.y) * 3.2 * dt; b.v.z += (hz - b.p.z) * 3.2 * dt;
      // the cursor pushes it away
      if (pointer && at(b.p.z, hit)) {
        const dx = b.p.x - hit.x, dy = b.p.y - hit.y, d = Math.hypot(dx, dy), reach = b.r * 1.9;
        if (d < reach) { const k = ((reach - d) / reach) ** 2 * 26 * dt; b.v.x += (dx / (d || 1)) * k; b.v.y += (dy / (d || 1)) * k; }
      }
      const damp = Math.exp(-2.6 * dt);
      b.v.multiplyScalar(damp);
      b.p.addScaledVector(b.v, dt);
      rec.spin += ((rec.spin > 0 ? 0.25 : -0.25) - rec.spin) * (1 - Math.exp(-0.8 * dt));
      rec.group.rotation.y += rec.spin * dt;
      // it leans toward the way it is going, and back
      e.set(rec.tilt.x + b.v.y * -0.05 + Math.sin(t * 0.5 + rec.phase) * 0.06, rec.tilt.y + b.v.x * 0.05, 0);
      rec.pivot.quaternion.setFromEuler(e);
      b.n.copy(n.set(0, 0, 1).applyQuaternion(rec.pivot.quaternion));
    }
    resolve(recs.map((r) => r.body), { margin: 0.04, iterations: 3, memory });
    for (const rec of recs) rec.pivot.position.copy(rec.body.p);
  }
  function draw() { renderer.render(scene, camera); }
  function loop(ms) {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(0.05, last ? (ms - last) / 1000 : 1 / 60);
    last = ms;
    step(dt);
    draw();
    raf = requestAnimationFrame(loop);
  }
  function wake() { if (visible && !raf && !reduced) { last = 0; raf = requestAnimationFrame(loop); } }

  // settle the first frame where they live
  for (let i = 0; i < 40; i++) step(1 / 30);
  resize();
  addEventListener('resize', resize);
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) { if (reduced) draw(); else wake(); } }, { threshold: 0 });
  io.observe(canvas);

  return {
    dispose() {
      io.disconnect();
      removeEventListener('resize', resize);
      cancelAnimationFrame(raf);
      renderer.dispose();
    },
  };
}
