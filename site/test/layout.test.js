import test from 'node:test';
import assert from 'node:assert/strict';
import { clamp, smoothstep, rand, scatter, dockFor, posterFor } from '../src/layout.js';

test('rand is deterministic and stays in 0..1', () => {
  for (let i = 0; i < 50; i++) {
    const v = rand(i, 3);
    assert.equal(v, rand(i, 3));
    assert.ok(v >= 0 && v < 1);
  }
});

test('smoothstep clamps and eases', () => {
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 2), 1);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(clamp(5, 0, 2), 2);
});

test('scatter keeps records apart and is the same every time', () => {
  const box = { x0: 1.2, x1: 3, y0: -1.6, y1: 1.6, z0: -2, z1: 0.4 };
  const a = scatter(16, box, () => 0.3, { room: 0.1, seed: 4, side: (i) => (i % 2 ? 1 : -1) });
  const b = scatter(16, box, () => 0.3, { room: 0.1, seed: 4, side: (i) => (i % 2 ? 1 : -1) });
  assert.deepEqual(a, b);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(a[i].x) >= 1.2 && Math.abs(a[i].x) <= 3, 'mirrored records keep clear of the middle');
    for (let j = i + 1; j < a.length; j++) {
      const d = Math.hypot(a[i].x - a[j].x, a[i].y - a[j].y, a[i].z - a[j].z);
      assert.ok(d >= 0.6, `records ${i} and ${j} are ${d.toFixed(2)} apart`);
    }
  }
});

test('the docked window fits beside the tour cards at every common size', () => {
  for (const [vw, vh] of [[1280, 720], [1440, 900], [1920, 1080], [1024, 768], [2560, 1300], [900, 700]]) {
    const copy = Math.min(410, vw * 0.31) + 46;
    const { s, x, y } = dockFor({ vw, vh, copy });
    const w = s * vw, h = s * (vh - 52);
    const left = vw + x - w, top = 52 + y, bottom = top + h;
    assert.ok(s > 0.3 && s <= 0.86, `${vw}x${vh}: scale ${s.toFixed(2)}`);
    assert.ok(left >= copy + 20, `${vw}x${vh}: clear of the cards (${left.toFixed(0)} >= ${copy + 20})`);
    assert.ok(top >= 52 + 50 && bottom <= vh - 20, `${vw}x${vh}: inside the view, under its own title bar`);
  }
});

test('the poster follows the clock', () => {
  assert.equal(posterFor(13), 'day');
  assert.equal(posterFor(6.5), 'dawn');
  assert.equal(posterFor(18.5), 'dusk');
  assert.equal(posterFor(23), 'night');
  assert.equal(posterFor(2), 'night');
  assert.equal(posterFor(26), 'night');
});
