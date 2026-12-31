const test = require('node:test');
const assert = require('node:assert/strict');

// The record table: a fan of three travels along a row of records standing edge-on (src/racks/fan.js). Every pose
// it can be in is tried as oriented boxes: no two records may overlap in any of them.
const N = 18, SPACING = 0.085, SIZE = 0.31, THICK = 0.014, SKIN = 0.004;
const row = Array.from({ length: N }, (_, i) => ({ x: (i - (N - 1) / 2) * SPACING + Math.sin(i * 7.1) * 0.005, yaw: 1.3 + Math.sin(i * 3.3) * 0.04, roll: Math.sin(i * 5.7) * 0.025 }));

async function shop() {
  const THREE = await import('three');
  const { OBB } = await import('three/examples/jsm/math/OBB.js');
  const { fanPose, moveFan } = await import('../src/racks/fan.js');
  const { springTo } = await import('../src/racks/spring.js');
  const poses = (at, on) => {
    const i0 = Math.min(N - 2, Math.floor(at)), f = at - i0, mid = row[i0].x * (1 - f) + row[i0 + 1].x * f;
    return row.map((r, i) => fanPose({ d: i - at, on, ...r, mid }));
  };
  const overlaps = (ps) => {
    const boxes = ps.map((p) => {
      const o = new OBB();
      o.halfSize.set(SIZE / 2 - SKIN, SIZE / 2 - SKIN, THICK / 2 - SKIN);
      return o.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz)), new THREE.Vector3(1, 1, 1)));
    });
    const hit = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if ((ps[i].F > 0 || ps[j].F > 0) && boxes[i].intersectsOBB(boxes[j])) hit.push([i, j]);
    return hit;
  };
  return { poses, overlaps, moveFan, springTo };
}

test('the fan can stand anywhere along the row, and come up at any record, without records overlapping', async () => {
  const { poses, overlaps } = await shop();
  for (let at = 7; at <= 9; at += 0.04) assert.deepEqual(overlaps(poses(at, 1)), [], `travelling, at ${at.toFixed(2)}`);
  for (let on = 0; on <= 1; on += 0.04) assert.deepEqual(overlaps(poses(8, on)), [], `coming up, ${on.toFixed(2)}`);
});

test('three are up at once, the middle one in front, and the rest stay in the row', async () => {
  const { poses } = await shop();
  const p = poses(8, 1);
  assert.deepEqual(p.map((q, i) => (q.F > 0 ? i : -1)).filter((i) => i >= 0), [7, 8, 9]);
  assert.ok(p[8].z > p[7].z && p[8].z > p[9].z);
  assert.ok(p[9].x - p[8].x < SIZE, 'they overlap a little, like a hand of cards');
});

test('whatever the cursor does, no frame has records passing through each other', async () => {
  const { poses, overlaps, moveFan, springTo } = await shop();
  // hovered record, for this many frames
  const plays = [
    [[4, 60], [5, 60], [6, 4], [7, 4], [8, 4], [9, 40], [-1, 40]],      // slow, then quick
    [[4, 5], [12, 60], [-1, 3], [3, 40], [-1, 8], [16, 50], [-1, 40]],  // jumps before it is up or down
    [[0, 30], [17, 60], [-1, 40]],
    // left at every moment of coming up and of setting off for the next one
    ...Array.from({ length: 30 }, (_, k) => [[4, 12], [5, k], [-1, 60], [6, k], [9, 2], [-1, 80]]),
  ];
  for (const play of plays) {
    const fan = { at: 0, to: 0, on: 0 };
    let t = 0;
    for (const [hovered, frames] of play) for (let f = 0; f < frames; f++, t++) {
      moveFan(fan, hovered, 1 / 60, springTo);
      const at = Math.max(0, Math.min(N - 1, fan.at));
      assert.deepEqual(overlaps(poses(at, fan.on)), [], `frame ${t}, at ${at.toFixed(2)}, up ${fan.on.toFixed(2)}`);
    }
    assert.ok(fan.on < 0.02, 'all back in the row at the end');
  }
});

test('a hovered record waits only for one that is still out and in its way', async () => {
  const { mustWait } = await import('../src/racks/turns.js');
  const a = { lift: 0, x: 0 }, b = { lift: 0.8, x: 0.3 }, far = { lift: 0.8, x: 3 };
  const clash = (p, q) => Math.abs(p.x - q.x) < 0.5;
  assert.equal(mustWait([a, b, far], a, clash), true);
  b.lift = 0.2;
  assert.equal(mustWait([a, b, far], a, clash), false);
});
