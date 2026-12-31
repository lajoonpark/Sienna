// The album gatefold's sums (src/gatefold.js): it fits every window, lines up with the shop, and says the right things.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/gatefold.js');

test('gatefold: both pages, the leaning leaf and the line of keys fit from 900x600 up', async () => {
  const { gateLayout, GATE } = await load();
  for (const [w, h] of [[900, 600], [1024, 700], [1280, 760], [1920, 1080], [2560, 1300], [900, 1200]]) {
    const { page, left, top } = gateLayout(w, h);
    assert.ok(page >= GATE.min && page <= GATE.max, `${w}x${h}: ${page}`);
    assert.ok(left - page * GATE.lean >= 0 && left + page <= w, `${w}x${h} across`);
    assert.ok(top - page * (GATE.lean - 1) / 2 >= 0 && top + page + 50 <= h, `${w}x${h} down`);
  }
});

test('gatefold: a sleeve in the shop and its box in CSS 3D are in the same place on screen, at the same size', async () => {
  const { eyeDistance, cssPose } = await load();
  const fov = 42, h = 800, eye = eyeDistance(fov, h), size = 0.31, page = 560;
  const p = { x: 0.4, y: -0.2, z: -2.3 }, pose = cssPose({ p, q: { x: 0, y: 0, z: 0, w: 1 }, size }, page, eye);
  const px = h / 2 / Math.tan((fov * Math.PI) / 360) / -p.z;      // screen px per metre at that depth
  const k = eye / (eye - pose.z);                                  // what CSS perspective does to a box at z
  assert.ok(Math.abs(pose.x * k - p.x * px) < 1e-6 && Math.abs(pose.y * k + p.y * px) < 1e-6);
  assert.ok(Math.abs(page * k - size * px) < 1e-6);
});

test('gatefold: poses mix along the short way round, and lie flat at the end', async () => {
  const { mixPose, poseMatrix } = await load();
  const a = { x: 0, y: 0, z: 0, q: { x: 0, y: 0, z: 0, w: 1 } }, b = { x: 10, y: 20, z: 30, q: { x: 0, y: 0, z: 0, w: -1 } };
  const m = mixPose(a, b, 0.5);
  assert.deepEqual([m.x, m.y, m.z, Math.abs(m.q.w)], [5, 10, 15, 1]);
  assert.equal(poseMatrix(a), 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)');
});

test('gatefold: it opens once it is on its way, and is nearly shut before it goes home', async () => {
  const { gateTargets } = await load();
  assert.deepEqual(gateTargets(true, 0.1, 0), { fly: 1, open: 0 });
  assert.deepEqual(gateTargets(true, 0.7, 0), { fly: 1, open: 1 });
  assert.deepEqual(gateTargets(false, 1, 1), { fly: 1, open: 0 });
  assert.deepEqual(gateTargets(false, 1, 0.2), { fly: 0, open: 0 });
});

test('gatefold: times, counts, who it is by, and the air between songs', async () => {
  const { timeText, countText, byLine, songBy, rowAir, gateLayout } = await load();
  assert.equal(timeText(245), '4:05');
  assert.equal(timeText(0), '');
  assert.equal(countText([{ duration: 60 }]), '1 song, 1 minute');
  assert.equal(countText([{ duration: 3600 }, { duration: 3720 }]), '2 songs, 2 hours 2 min');
  assert.equal(countText([{ duration: 60 }, {}]), '2 songs');
  assert.equal(byLine({ subtitle: 'Album • Mira Sol' }), 'Mira Sol');
  assert.equal(byLine({}), '');
  assert.equal(songBy({ subtitle: 'Mira Sol' }, { subtitle: 'Album • Mira Sol' }), '');
  assert.equal(songBy({ subtitle: 'Lio & Bea' }, { subtitle: 'Playlist' }), 'Lio & Bea');
  const L = gateLayout(1280, 760);
  assert.ok(rowAir(L, 4) > rowAir(L, 20) && rowAir(L, 200) === 5);
});
