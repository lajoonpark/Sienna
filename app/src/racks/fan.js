// The record table's fan (trough.js): the pose of one record in the row, given where along the row the fan is and
// how far up it is. No three in here, so the poses in between can be tried one by one (test/racks-fan.test.cjs): a
// record's place depends on nothing but these numbers, so if no pose on the way overlaps, nothing ever does.
export const FAN = {
  LIFT: 0.3, FORWARD: 0.26, TILT_BACK: -0.26,
  GAP: 0.285,        // how far a neighbour stands from the middle record
  PASS_GAP: 0.172,   // ... and from the middle line as two of them change places (over half a sleeve)
  TURN_GAP: 0.345,   // ... and while they turn, before they close up
  STEP_BACK: 0.055,  // each neighbour stands this much further back than the middle one
  RISE: 0.36,        // joining the fan: straight up this far first (a sleeve and a bit), clear of the row
  OVER: 0.075,       // the first three: this much up, over the trough's front lip ...
  PULL: 0.33,        // ... and this far out toward you, edge-on like a book off a shelf, before they turn
  ROW_Z: -0.02,
};
const EDGE_ON = 0.4;   // how far up the first three are when they begin to leave their slots
const ss = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Two ways out of the row. The first three (the fan coming up where the cursor lands) slide out forward, low, so
// the hovered one never leaves the cursor. Once the fan stands there, the way out is through the fan, so a record
// joining it as it travels goes up behind the others and comes forward among them.
//
// d: how far this record is from the fan's middle, in records (signed). on: 0 down .. 1 up. x, yaw, roll: how it
// stands in the row. mid: where along the table the fan's middle is. lift: its own hover lift.
// -> x, y (above its resting height), z, rx, ry, rz; F (0..1: how far out of the row); out (0..1: how much a part of
// the fan it is)
export function fanPose({ d, on, x, yaw, roll, mid, lift = 0 }) {
  const side = Math.sign(d), far = Math.abs(d), near = Math.min(1, far);
  const F = on * Math.max(0, Math.min(1, 2 - far));
  // across: two records changing places are level with each other halfway, so they are a sleeve apart there and
  // draw together again as one goes in front
  const open = near < 0.5 ? near * 2 * FAN.PASS_GAP : FAN.PASS_GAP + (near - 0.5) * 2 * (FAN.GAP - FAN.PASS_GAP);
  // spread: from its place in the row to its place in the fan. T: round to face you. out: into line. down: to the
  // fan's height. Each caller's steps overlap, so a record never stops between them.
  const pose = (spread, T, out, down, x0, y0, z0) => {
    const place = mid + side * (open + (FAN.TURN_GAP - FAN.GAP) * near * (1 - out));
    return {
      x: x0 * (1 - spread) + place * spread,
      y: y0 * (1 - down) + (FAN.LIFT * (1 - 0.12 * near) + 0.03 * lift) * down,
      z: z0 * (1 - out) + (FAN.ROW_Z + FAN.FORWARD + 0.03 * lift - FAN.STEP_BACK * near) * out,
      rx: FAN.TILT_BACK * T,
      ry: yaw * (1 - T) - side * near * 0.12 * T,
      rz: roll * (1 - T) - side * near * 0.07 * T,
    };
  };
  const joining = (f) => pose(ss((f - 0.24) / 0.36), ss((f - 0.38) / 0.42), ss((f - 0.5) / 0.5), ss((f - 0.66) / 0.34),
    x, FAN.RISE * ss(f / 0.42), FAN.ROW_Z);
  const first = (f) => {
    const pull = FAN.PULL * ss((f - 0.08) / 0.42);
    return pose(ss((f - 0.4) / 0.34), ss((f - 0.48) / 0.4), ss((f - 0.6) / 0.4), ss((f - 0.5) / 0.5),
      x - Math.cos(yaw) * pull, FAN.OVER * ss(f / 0.22), FAN.ROW_Z + Math.sin(yaw) * pull);
  };
  if (far >= 2) return { ...joining(0), F: 0, out: 0 };
  if (far <= 1) return { ...first(on), F, out: ss((on - 0.26) / 0.24) };
  // hardly out yet: each still slides in its own slot, so it does not matter which three they are
  if (on <= EDGE_ON) return { ...first(F), F, out: 0 };
  // the fan sets off while it has a hair still to rise: what is left of that fades out over the first of the way
  const q = joining(2 - far), k = 1 - ss((far - 1) / 0.3);
  if (k > 0 && on < 1) {
    const a = first(on), b = first(1);
    for (const key in q) q[key] += (a[key] - b[key]) * k;
  }
  return { ...q, F, out: ss((2 - far - 0.5) / 0.5) };
}

// Where the fan is (at), where it is going (to) and how far up it is (on), one frame on. hovered: the record under
// the cursor, -1 for none. It travels while it is up, and while it has hardly started (the cursor often crosses a
// neighbour on its way in, or the camera's swing puts the next one under it); half-raised between two records is the
// one state its poses do not fit in. So it comes up past there, and goes down, only standing squarely on a record,
// and if another one further along is wanted by then, it goes down first and comes up again there.
const SLIDE = 14, SLIDE_LOW = 34, UP = 17, DOWN = 17, READY = 0.91, SQUARE = 0.06, FAR = 1.5;
export function moveFan(fan, hovered, dt, springTo) {
  if (hovered >= 0) {
    if (fan.on < 0.02) { fan.at = hovered; fan.atV = 0; }
    fan.to = hovered;
  } else fan.to = Math.round(fan.at);
  const off = Math.abs(fan.to - fan.at), square = off < SQUARE, low = fan.on < EDGE_ON - 0.02;
  if (low && off > FAR) fan.back = true;
  if (square || fan.on > READY || fan.on < 0.02) fan.back = false;
  // once it has set off it stays up until it gets there
  fan.going = !square && (fan.going || fan.on > READY);
  const to = fan.going ? 1 : hovered < 0 || fan.back ? 0 : low && !square ? EDGE_ON - 0.06 : 1;
  springTo(fan, 'on', to, dt, to > fan.on ? UP : DOWN, 1, 0);
  if (low && !square) fan.on = Math.min(fan.on, EDGE_ON - 0.021); // (its own speed must not carry it past)
  if (square || fan.going || (low && !fan.back)) springTo(fan, 'at', fan.to, dt, low ? SLIDE_LOW : SLIDE);
  else fan.atV = 0;
}
