// Where the names go on the plan of the shop (roof-map.js): each near its own rack, inside the picture, and never
// over another name. No DOM and no three here, so test/plan-labels.test.cjs can try every window size.
//
//   placeLabels(spots, bounds, { avoid }) -> [{ x, y }] the middle of each label
//     spots:  [{ x, y, w, h }] the rack on the picture, and the size of its label (px)
//     bounds: { l, t, r, b } the labels stay inside;  avoid: [{ l, t, r, b }] kept clear (the title, the buttons)
const GAP = 8;                 // px kept between two labels
const RACK = 20;               // a label covers no rack: this much round each spot is kept clear
const RINGS = [46, 66, 90, 120, 156, 200, 250, 310];
const TURNS = 20;

const overlap = (a, b, pad = 0) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l) + pad) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t) + pad);
const boxAt = (s, x, y) => ({ l: x - s.w / 2, r: x + s.w / 2, t: y - s.h / 2, b: y + s.h / 2 });
const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

export function placeLabels(spots, bounds, { avoid = [] } = {}) {
  const clampX = (s, x) => Math.min(bounds.r - s.w / 2, Math.max(bounds.l + s.w / 2, x));
  const clampY = (s, y) => Math.min(bounds.b - s.h / 2, Math.max(bounds.t + s.h / 2, y));
  // every place a label could go, and what it costs there whatever the others do
  const choices = spots.map((s) => {
    const out = [];
    for (const r of RINGS) for (let k = 0; k < TURNS; k++) {
      const a = (k / TURNS) * Math.PI * 2;
      const x = clampX(s, s.x + Math.cos(a) * (r + s.w * 0.36)), y = clampY(s, s.y + Math.sin(a) * r);
      const box = boxAt(s, x, y);
      let cost = Math.hypot(x - s.x, y - s.y);
      for (const p of spots) cost += overlap(box, { l: p.x - RACK, r: p.x + RACK, t: p.y - RACK, b: p.y + RACK }) * 0.6;
      for (const o of avoid) cost += overlap(box, o, GAP) * 6;
      out.push({ x, y, box, cost });
    }
    return out.sort((a, b) => a.cost - b.cost);
  });
  const at = choices.map((c) => c[0]);
  const clash = (i, c) => {
    let cost = c.cost;
    for (let j = 0; j < spots.length; j++) {
      if (j === i) continue;
      const o = overlap(c.box, at[j].box, GAP);
      if (o > 0) cost += 400 + o * 6;
      if (cross(spots[i], c, spots[j], at[j])) cost += 120;   // two leader lines crossing read as a swap
    }
    return cost;
  };
  // each label in turn takes its best place given the others, until none wants to move
  for (let round = 0; round < 12; round++) {
    let moved = false;
    for (let i = 0; i < spots.length; i++) {
      let best = at[i], cost = clash(i, best);
      for (const c of choices[i]) {
        if (c.cost >= cost) break;          // sorted: nothing further on can be better
        const k = clash(i, c);
        if (k < cost - 1e-6) { best = c; cost = k; }
      }
      if (best !== at[i]) { at[i] = best; moved = true; }
    }
    if (!moved) break;
  }
  return at.map(({ x, y }) => ({ x, y }));
}
