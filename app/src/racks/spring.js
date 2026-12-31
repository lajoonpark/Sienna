// A spring toward `target` on obj[key] (velocity kept in obj[key + 'V']): soft start, no first-frame
// jump. z < 1 overshoots a little (lively), z = 1 settles without overshoot. `floor` clamps the low end
// (a record must never sink into its slot). Sub-stepped so it stays stable at low frame rates.
export function springTo(obj, key, target, dt, w, z = 1, floor = -Infinity) {
  const vk = key + 'V';
  let x = obj[key] ?? 0, v = obj[vk] ?? 0;
  const h = Math.min(dt, 1 / 30), n = Math.max(1, Math.ceil(h * 120));
  for (let i = 0; i < n; i++) {
    const st = h / n;
    v += (w * w * (target - x) - 2 * z * w * v) * st;
    x += v * st;
  }
  if (dt > 1 / 30) x += (target - x) * (1 - Math.exp(-14 * (dt - 1 / 30))); // a big hitch: catch up
  if (x < floor) { x = floor; v = Math.max(0, v); }
  obj[key] = x; obj[vk] = v;
  return x;
}
