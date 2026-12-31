// How a wheel of records moves under the hand: a critically damped spring (it starts softly, keeps the speed
// it is thrown with and comes to rest without a wobble), and the sums for flings and wheel notches.

// One step of the spring: state is { x, v } in places and places per second, w its rate.
export function glideStep(state, target, dt, w) {
  const d = state.x - target, c = state.v + w * d, e = Math.exp(-w * dt);
  state.x = target + (d + c * dt) * e;
  state.v = (state.v - w * c * dt) * e;
  return state;
}

// Where a throw comes to rest: how far the speed carries it, always on a whole place, and at least on the next
// one in its direction if it was a real flick.
const CARRY = 0.36, FLICK = 0.9, FARTHEST = 9;   // seconds; places per second; places
export function landing(x, v, last) {
  const carry = Math.max(-FARTHEST, Math.min(FARTHEST, v * CARRY));
  let to = Math.round(x + carry);
  if (v > FLICK) to = Math.max(to, Math.floor(x) + 1);
  else if (v < -FLICK) to = Math.min(to, Math.ceil(x) - 1);
  return Math.max(0, Math.min(last, to));
}

// How many places a wheel event turns. A mouse notch (one big delta) is always a whole number of records;
// a trackpad's small deltas add up smoothly.
export function wheelPlaces(pixels, perPlace) {
  const size = Math.abs(pixels);
  return size >= 80 ? Math.sign(pixels) * Math.max(1, Math.round(size / 120)) : pixels / perPlace;
}

// The x at which a rising function reaches `y`, looked for between lo and hi.
export function solveRising(fn, y, lo, hi) {
  for (let i = 0; i < 26; i++) {
    const mid = (lo + hi) / 2;
    if (fn(mid) < y) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function createGlide({ read, write, epsilon = 0.003 }) {
  const state = { x: 0, v: 0 };
  let frame = 0, at = 0, target = 0, rate = 13;
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    state.v = 0;
  }
  function tick(now) {
    const mine = frame;
    glideStep(state, target, Math.min(0.05, Math.max(0, (now - at) / 1000)), rate);
    at = now;
    const there = Math.abs(target - state.x) < epsilon && Math.abs(state.v) < 0.05;
    if (there) state.x = target;
    write(state.x);
    if (frame !== mine) return;        // stopped or sent on by what write() set off
    if (there) stop();
    else frame = requestAnimationFrame(tick);
  }
  return {
    // v: the speed it starts with (places per second); left out, it keeps the speed it has
    to(next, { v, w = 13 } = {}) {
      target = next; rate = w;
      if (v != null) state.v = v;
      if (frame) return;
      state.x = read();
      at = performance.now();
      frame = requestAnimationFrame(tick);
    },
    stop,
    get target() { return frame ? target : null; },
  };
}
