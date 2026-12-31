// The names on the plan of the shop (src/plan-labels.js) never cover each other or leave the picture.
const test = require('node:test');
const assert = require('node:assert/strict');

// the racks as they stand on the plan in a 1200 x 680 window, and the longest names a shelf is likely to have
const RACKS = [[327, 258], [398, 259], [386, 335], [416, 122], [457, 322], [599, 192], [519, 394], [850, 479], [1003, 332], [389, 403], [351, 556]];
const box = (s, p) => ({ l: p.x - s.w / 2, r: p.x + s.w / 2, t: p.y - s.h / 2, b: p.y + s.h / 2 });
const hits = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

for (const [W, H] of [[800, 560], [1024, 640], [1280, 720], [1920, 1080], [2560, 1080]]) {
  for (const count of [1, 4, 11]) {
    test(`${count} names at ${W}x${H}: inside, apart, clear of the title`, async () => {
      const { placeLabels } = await import('../src/plan-labels.js');
      const k = Math.min(W / 1200, H / 680);
      const spots = RACKS.slice(0, count).map(([x, y], i) => ({ x: x * k + (W - 1200 * k) / 2, y: y * k + (H - 680 * k) / 2, w: 90 + (i * 37) % 130, h: 36 }));
      const bounds = { l: 16, t: 16, r: W - 16, b: H - 16 }, title = { l: 0, t: 0, r: 260, b: 80 };
      const at = placeLabels(spots, bounds, { avoid: [title] });
      const boxes = spots.map((s, i) => box(s, at[i]));
      boxes.forEach((b, i) => {
        assert.ok(b.l >= bounds.l - 0.01 && b.r <= bounds.r + 0.01 && b.t >= bounds.t - 0.01 && b.b <= bounds.b + 0.01, `label ${i} leaves the picture`);
        assert.ok(!hits(b, title), `label ${i} covers the title`);
        for (let j = i + 1; j < boxes.length; j++) assert.ok(!hits(b, boxes[j]), `labels ${i} and ${j} overlap`);
      });
    });
  }
}
