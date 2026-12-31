// The shape of a lemon tree (src/lemontree.js planLemonTree): nothing floats, whatever the seed.
const test = require('node:test');
const assert = require('node:assert/strict');

const plan = async (seed) => (await import('../src/lemontree.js')).planLemonTree(seed);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('every piece of wood grows from another one, up from the soil', async () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { limbs } = await plan(seed);
    assert.ok(limbs[0].a[1] <= 0, 'the trunk starts in the soil');
    limbs.forEach((l, i) => { if (i) assert.ok(limbs.slice(0, i).some((k) => dist(k.b, l.a) < 1e-9), `seed ${seed} piece ${i}`); });
  }
});

test('every billow of leaves sits on the end of a branch, and every lemon hangs below its stalk by one', async () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { limbs, billows, lemons } = await plan(seed);
    assert.ok(billows.length >= 7 && lemons.length >= billows.length);
    for (const b of billows) assert.ok(limbs.some((l) => dist(l.b, b.p) < 1e-9));
    for (const f of lemons) {
      assert.ok(f.p[1] < f.from[1]);
      assert.ok(billows.some((b) => dist(b.p, f.from) < b.r));
    }
  }
});

test('the same seed is the same tree, another seed another one', async () => {
  assert.deepEqual(await plan(5), await plan(5));
  assert.notDeepEqual(await plan(5), await plan(6));
});
