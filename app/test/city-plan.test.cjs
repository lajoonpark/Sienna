const test = require('node:test');
const assert = require('node:assert/strict');

test('the town keeps out of the shop, off its square and out of its light', async () => {
  const { planHouses, ROOMS, OPEN, WALLS, TREES, WALL_TOP, overlaps } = await import('../src/city-plan.js');
  const houses = planHouses(), box = (h) => [h.x0, h.x1, h.z0, h.z1];
  assert.ok(houses.length > 60);
  assert.ok(WALL_TOP < 3.35, 'the walls end under the height the roof is cut at');
  for (const h of houses) {
    assert.ok(h.eave > 6 && h.ridge > h.eave, 'as tall as the shop with its roof on');
    // 0.387: how far a metre leans up the picture when the camera is far off (VIEW in roof-map.js), the most it can
    if (h.x0 >= 12 && h.z0 < 0 && h.z1 > -31.4) assert.ok(h.x0 - (h.eave - WALL_TOP) * 0.387 > 13, 'a house over the lane leans in front of the shelves');
    for (const room of [...ROOMS, ...OPEN]) assert.ok(!overlaps(box(h), room), `a house at ${box(h)} stands in ${room}`);
  }
  houses.forEach((a, i) => houses.slice(i + 1).forEach((b) => assert.ok(!overlaps(box(a), box(b)), `${box(a)} runs into ${box(b)}`)));
  for (const w of WALLS) for (const room of ROOMS.slice(0, 4)) assert.ok(!overlaps(w, room), `a wall ${w} covers ${room}`);
  for (const [x, z] of TREES) for (const h of houses) assert.ok(!(x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1), `a tree at ${x}, ${z} grows through a roof`);
  assert.deepEqual(planHouses(), houses, 'the same town every time');
});
