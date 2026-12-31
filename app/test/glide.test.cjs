const test = require('node:test');
const assert = require('node:assert');
const load = () => import('../src/ui/glide.js');

test('the wheel comes to rest on its target without passing it, whatever the frame rate', async () => {
  const { glideStep } = await load();
  const run = (dt) => { const s = { x: 0, v: 0 }; let far = 0; for (let t = 0; t < 1.2; t += dt) far = Math.max(far, glideStep(s, 1, dt, 13).x); return [s.x, far]; };
  for (const dt of [1 / 144, 1 / 60, 1 / 20]) {
    const [x, far] = run(dt);
    assert.ok(Math.abs(x - 1) < 1e-3 && far <= 1 + 1e-9, `${x} ${far}`);
  }
});

test('a throw lands on a whole place: a flick on the next one at least, a hard one several on, never past the ends', async () => {
  const { landing } = await load();
  assert.equal(landing(3.2, 0, 9), 3);
  assert.equal(landing(3.1, 1.5, 9), 4);
  assert.equal(landing(3.9, -1.5, 9), 3);
  assert.equal(landing(3, 9, 9), 6);
  assert.equal(landing(8, 40, 9), 9);
  assert.equal(landing(1, -40, 9), 0);
});

test('a mouse notch turns whole records, a trackpad adds up', async () => {
  const { wheelPlaces } = await load();
  assert.equal(wheelPlaces(100, 130), 1);
  assert.equal(wheelPlaces(120, 130), 1);
  assert.equal(wheelPlaces(-240, 130), -2);
  assert.equal(wheelPlaces(13, 130), 0.1);
});

test('solveRising finds the place under the finger', async () => {
  const { solveRising } = await load();
  assert.ok(Math.abs(solveRising((x) => x * x * x, 8, -10, 10) - 2) < 1e-4);
});
