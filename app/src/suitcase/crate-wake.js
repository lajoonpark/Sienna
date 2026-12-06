// Wake / sink hysteresis for the index crate (suitcase/index-crate.js).
//
// When standing at a rack the crate sinks until only its top tab peeks up at the bottom-right.
// Waking uses the small peeking footprint (a real 3D hit or the bottom-right peek strip) so records
// above it stay reachable; staying awake uses a static box enclosing both the risen and sunk crate
// all the way to the bottom-right edges, plus a brief grace delay before sinking. Because the keep
// box never moves as the crate rises, sinks or tilts, a stationary pointer near any edge, die-cut
// notch or bottom margin can never flip wake/sink back and forth.

function inside(pt, box) {
  return !!pt && !!box && pt.x >= box.left && pt.x <= box.right && pt.y >= box.top && pt.y <= box.bottom;
}

export function crateBoxes(risenBox, sunkBox, viewport) {
  const W = viewport?.width ?? 0;
  const H = viewport?.height ?? 0;
  if (!risenBox || W <= 0 || H <= 0) return { wakeBox: null, keepBox: null };
  const minLeft = Math.min(risenBox.left, sunkBox?.left ?? risenBox.left);
  const minTop = Math.min(risenBox.top, sunkBox?.top ?? risenBox.top);
  const peekTop = Math.min((sunkBox?.top ?? H) - 10, H * 0.88);
  return {
    wakeBox: {
      left: Math.max(0, minLeft - 8),
      top: Math.max(0, peekTop),
      right: W,
      bottom: H,
    },
    keepBox: {
      left: Math.max(0, minLeft - 24),
      top: Math.max(0, minTop - 24),
      right: W,
      bottom: H,
    },
  };
}

export function createCrateWake({ sinkDelay = 0.28 } = {}) {
  let awake = false;
  let away = 0;
  let parked = false;
  let lastPx = null;

  function reset() {
    awake = false;
    away = 0;
    parked = false;
    lastPx = null;
  }

  function update(dt, {
    shown = false,
    receded = false,
    focused = false,
    onCanvas = false,
    pointerPx = null,
    hitCrate = false,
    risenBox = null,
    sunkBox = null,
    viewport = null,
    clear = false,
  } = {}) {
    if (!shown) {
      reset();
      return { awake: false, target: 1, inRisenBox: false };
    }

    const inPointer = !!pointerPx && onCanvas;
    const moved = !inPointer || !lastPx || lastPx.x !== pointerPx.x || lastPx.y !== pointerPx.y;
    lastPx = inPointer ? { x: pointerPx.x, y: pointerPx.y } : null;

    const inRisenBox = inPointer && inside(pointerPx, risenBox);

    if (!receded) {
      awake = true;
      away = 0;
      parked = false;
      return { awake: true, target: 0, inRisenBox };
    }

    if (clear && !focused) {
      awake = false;
      away = 0;
      parked = false;
      return { awake: false, target: 1, inRisenBox: false };
    }

    const { wakeBox, keepBox } = crateBoxes(risenBox, sunkBox, viewport);
    const inKeep = inPointer && inside(pointerPx, keepBox);
    const inWake = inPointer && (hitCrate || inside(pointerPx, wakeBox));

    if (!awake) {
      if (focused || inWake) {
        awake = true;
        away = 0;
        parked = hitCrate;
      }
    } else {
      if (moved && !hitCrate) parked = false;
      const stay = focused || hitCrate || inKeep || parked;
      if (stay) {
        away = 0;
      } else {
        away += Math.min(Math.max(dt, 0), 0.2);
        if (away >= sinkDelay) {
          awake = false;
          away = 0;
          parked = false;
        }
      }
    }

    return { awake, target: awake ? 0 : 1, inRisenBox };
  }

  return { update, reset };
}
