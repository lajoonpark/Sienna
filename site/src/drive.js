// Drives the real app in a frame of this page, the way a visitor would: a cursor of the page's own (the
// "ghost") moves over it, and every move, press and key is handed to the app as the events its own
// listeners take. Nothing in the app is faked or bypassed: the record lifts because a pointer is on it.
//
//   const drive = createDriver(iframe, ghostEl, { onUser, onIdle })
//   await drive.ready                      the app has drawn its first frame
//   drive.app                              the app's debug handle (__siennaDebug / __mini), drive.win, drive.doc
//   await drive.move(x, y, ms)             ease the ghost there (frame px); the app sees pointermoves
//   drive.press() / drive.release() / await drive.click()
//   drive.key('ArrowRight', { target, code, ctrlKey... })
//   await drive.touch(el)                  ease onto an element of the app's page, hover it and click it
//   drive.run(script)                      run an async (drive, pause) script; a new run() cancels the last.
//                                          pause(ms) waits, and throws once the script is cancelled
//   drive.stop()                           cancel the script and take the ghost away
//   drive.run(script, { force: true })     the same, taking the app back from the visitor
// The visitor always wins: the moment they press in the frame (embed/guard.js) the script is cancelled
// and onUser() is called; onIdle() once they have left the app alone for a while.
// passPress(app): should the press that takes over reach the app too? (the shop: while it walks in)
const CANCELLED = Symbol('cancelled');
const RESUME_OUT_MS = 3500, RESUME_STILL_MS = 12000;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createDriver(frame, ghost, { handle = '__siennaDebug', onUser = () => {}, onIdle = () => {}, passPress = () => false } = {}) {
  let win = null, doc = null, app = null;
  let run = 0, user = false, idleTimer = 0;
  const at = { x: -1, y: -1, on: false };
  let hovered = null, downOn = null;

  const ready = new Promise((resolve, reject) => {
    const t0 = performance.now();
    const look = () => {
      let w = null;
      try { w = frame.contentWindow; } catch { /* not ours to read */ }
      const h = w?.[handle];
      if (h && (handle !== '__siennaDebug' || h.pacer)) {
        win = w; doc = w.document; app = h;
        watchUser();
        resolve(h);
      } else if (w?.document?.querySelector?.('.ln-fatal')) reject(new Error('the app could not start its 3D graphics'));
      else if (performance.now() - t0 > 60000) reject(new Error('the app did not start'));
      else setTimeout(look, 80);
    };
    look();
  });

  // ---- the visitor ----
  function setGhost(on) { if (win) win.__siennaGhost = on ? { onUser: takeOver } : null; }
  function takeOver() {
    if (user) return false;
    const pass = !!passPress(app);
    user = true;
    cancel();
    setGhost(false);
    hide();
    onUser();
    waitIdle(RESUME_STILL_MS);
    return pass;
  }
  function waitIdle(ms) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (user) { user = false; if (document.activeElement === frame) frame.blur(); onIdle(); } }, ms);
  }
  function watchUser() {
    // their cursor in the frame keeps it theirs; out of it, the page takes over again after a moment
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
      win.addEventListener(type, (e) => { if (e.isTrusted && user) waitIdle(RESUME_STILL_MS); }, { capture: true, passive: true });
    }
    frame.addEventListener('pointerleave', () => { if (user) waitIdle(RESUME_OUT_MS); });
    frame.addEventListener('pointerenter', () => { if (user) waitIdle(RESUME_STILL_MS); });
  }

  // ---- the ghost ----
  const size = () => ({ w: frame.clientWidth, h: frame.clientHeight });
  function show() { ghost.classList.add('on'); }
  function hide() {
    ghost.classList.remove('on', 'down');
    if (hovered) { hovered.classList.remove('is-hover'); hovered = null; }
    if (at.on && doc) send(doc, 'pointerleave', { bubbles: false });
    at.on = false;
  }
  function under(x, y) { return doc.elementFromPoint(x, y) ?? doc.body; }
  function send(target, type, more = {}) {
    const init = { clientX: at.x, clientY: at.y, screenX: at.x, screenY: at.y, bubbles: true, cancelable: true, composed: true,
      pointerId: 77, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: downOn ? 1 : 0, view: win, ...more };
    const Ev = /^pointer/.test(type) ? win.PointerEvent : win.MouseEvent;
    target.dispatchEvent(new Ev(type, init));
  }
  function place(x, y) {
    at.x = x; at.y = y; at.on = true;
    ghost.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    const el = downOn ?? under(x, y);
    // the kit's keys and caps light up under a cursor by :hover, which only a real one sets
    const key = el.closest?.('.ui-key, .ui-stamp, .crate-tab') ?? null;
    if (key !== hovered) { hovered?.classList.remove('is-hover'); key?.classList.add('is-hover'); hovered = key; }
    send(el, 'pointermove');
    send(el, 'mousemove');
  }

  const token = () => run;
  const alive = (mine) => { if (mine !== run) throw CANCELLED; };
  function pauseFor(mine) {
    return (ms) => new Promise((resolve, reject) => setTimeout(() => (mine === run ? resolve() : reject(CANCELLED)), ms));
  }
  function frameTick(mine) {
    return new Promise((resolve, reject) => requestAnimationFrame(() => (mine === run ? resolve() : reject(CANCELLED))));
  }

  async function move(x, y, ms = 600) {
    const mine = token();
    const { w, h } = size();
    x = Math.min(w - 2, Math.max(2, x)); y = Math.min(h - 2, Math.max(2, y));
    if (!at.on) {
      // it comes in from the nearest edge rather than appearing on the spot
      const fromLeft = x < w / 2;
      at.x = fromLeft ? -20 : w + 20; at.y = Math.min(h - 40, y + 90);
    }
    show();
    const x0 = at.x, y0 = at.y, t0 = performance.now();
    // a hand does not move in a straight line: a slight bow, a little more on a long way
    const bow = Math.min(46, Math.hypot(x - x0, y - y0) * 0.12) * (x > x0 ? -1 : 1);
    for (;;) {
      const t = Math.min(1, (performance.now() - t0) / Math.max(1, ms)), e = ease(t);
      place(x0 + (x - x0) * e, y0 + (y - y0) * e + Math.sin(Math.PI * e) * bow);
      if (t >= 1) break;
      await frameTick(mine);
    }
    alive(mine);
  }
  function press() {
    downOn = under(at.x, at.y);
    ghost.classList.add('down');
    send(downOn, 'pointerdown', { buttons: 1 });
    send(downOn, 'mousedown', { buttons: 1 });
  }
  function release({ click = true } = {}) {
    const el = downOn ?? under(at.x, at.y);
    downOn = null;
    ghost.classList.remove('down');
    send(el, 'pointerup');
    send(el, 'mouseup');
    if (click) send(el, 'click', { detail: 1 });
  }
  async function click(hold = 90) {
    const mine = token();
    press();
    await pauseFor(mine)(hold);
    release();
  }
  // target: the element the key goes to (the app's menus listen on the thing that has the keyboard, and
  // nothing takes it while the page drives, see embed/guard.js)
  function key(k, { target = null, ...more } = {}) {
    const init = { key: k, code: more.code ?? k, bubbles: true, cancelable: true, composed: true, view: win, ...more };
    target ??= doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : doc.body;
    target.dispatchEvent(new win.KeyboardEvent('keydown', init));
    target.dispatchEvent(new win.KeyboardEvent('keyup', init));
  }
  async function touch(el, { ms = 700, hold = 110 } = {}) {
    const mine = token();
    if (!el?.isConnected) return false;
    const r = el.getBoundingClientRect();
    await move(r.left + r.width * 0.55, r.top + r.height * 0.55, ms);
    await pauseFor(mine)(160);
    await click(hold);
    return true;
  }

  function cancel() { run++; if (downOn) { try { release({ click: false }); } catch { /* the frame went away */ } } }

  const api = {
    ready,
    get app() { return app; },
    get win() { return win; },
    get doc() { return doc; },
    get user() { return user; },
    get at() { return at; },
    size, move, press, release, click, key, touch, hide,
    // the ghost is there already (the mini player opens under the cursor): no way in from the edge
    enter(x, y) { show(); place(x, y); },
    wheel(el, dy, dx = 0) { el.dispatchEvent(new win.WheelEvent('wheel', { deltaY: dy, deltaX: dx, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true, view: win })); },
    // Run a script; whatever ran before is cancelled first. It is not started while the visitor has the app
    // (unless forced: they have scrolled on, and the page takes it back).
    run(script, { force = false } = {}) {
      cancel();
      if (force && user) { user = false; clearTimeout(idleTimer); if (document.activeElement === frame) frame.blur(); }
      if (user || !app) return;
      const mine = token();
      setGhost(true);
      Promise.resolve().then(() => script(api, pauseFor(mine))).catch((e) => { if (e !== CANCELLED) console.warn('[sienna] demo', e); });
    },
    stop() { cancel(); setGhost(false); hide(); },
  };
  return api;
}
