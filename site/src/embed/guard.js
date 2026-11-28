// What a frame of the landing page needs before the app in it starts (embed/shop.js, embed/mini.js).
//
// The page shows the app off by itself with a cursor of its own (site/src/drive.js). While it does,
// window.__siennaGhost is set (to { onUser }) and the visitor's real cursor is kept out of the app: it is
// often lying over the frame while they read or scroll, and would otherwise hover a record of its own and
// fight the demo. A press in the frame hands the app over: onUser(e) is told, and from the next gesture on
// everything reaches the app untouched. (That press itself only reaches the app if onUser says so: the
// demo's cursor was hovering something else, so it would land on the wrong record.)
const POINTER = ['pointermove', 'pointerdown', 'pointerup', 'pointerover', 'pointerout', 'pointerleave', 'pointercancel',
  'mousemove', 'mousedown', 'mouseup', 'click'];

export function guardFrame({ keepWheel = () => false } = {}) {
  let eating = false;   // the rest of the press that took the app over
  const guard = (e) => {
    if (!e.isTrusted) return;
    const ghost = window.__siennaGhost;
    if (ghost) {
      if (e.type === 'pointerdown') {
        eating = ghost.onUser?.(e) !== true;
        if (!eating) return;
      }
      e.stopImmediatePropagation();
    } else if (eating) {
      if (e.type === 'pointerdown') { eating = false; return; }
      if (e.type === 'pointermove' || e.type === 'mousemove') return;
      if (e.type === 'click') eating = false;
      e.stopImmediatePropagation();
    }
  };
  for (const type of POINTER) addEventListener(type, guard, true);

  // The wheel scrolls the landing page. In the app it is the volume, which would turn with every scroll
  // past it. A menu that is open keeps the wheel (a list, the record wheel), and a sideways swipe still
  // turns the spinner rack; but never while the page is driving the app: a menu the demo opened must not
  // swallow the visitor's scroll.
  addEventListener('wheel', (e) => {
    if (!e.isTrusted) return;
    if (!window.__siennaGhost && (keepWheel() || Math.abs(e.deltaX) > Math.abs(e.deltaY))) return;
    e.stopImmediatePropagation();
  }, { capture: true, passive: true });

  // Nothing in the app takes the keyboard while the page is driving it: a menu the demo opens would pull
  // the visitor's typing, and their Space bar, into the frame.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function focusUnlessGhost(...args) { if (!window.__siennaGhost) focus.apply(this, args); };
}
