// The in-shop player: the suitcase drawn small in the bottom-left corner of the shop view, in an
// overlay scene that lives in camera space and is drawn after the world with the depth cleared
// (so it never clips into walls) but through the same watercolour pass (so it is painted like
// the rest). Beside it, the paper caption (title, artist, a progress line to click). It listens to
// the player state, the pointer and the wheel by itself.
//
//   const player = createPlayer({ renderer, painter, music, camera })
//   player.overlay                 { scene, camera }: pass to painter.render(scene, camera, t, player.overlay)
//   player.update(dt, t)           every frame, before rendering
//   player.show(on, instant)       fades the caption in and flicks the lid open the first time
//   player.receive(disc)           a record was picked: { matrixWorld, cover } (see racks/)
//   player.dispense(cover)         a song with no sleeve (search): the drawer in the case slides out with the record (tray.js)
//   player.tuck(on)                at a rack: tuck the case away (lid shuts, it sinks into the corner) so it never
//                                  covers records; it comes back up while the cursor is on it or a record flies in
//   player.wake(s)                 come up now and stay up s seconds (a pick: the record is about to fly in)
//   player.over                    true while the pointer is over the case (keep racks from hovering through it)
//   player.avoidRect()             the case and its caption as a box on screen in CSS px (the tour's notes keep clear of it)
import * as THREE from 'three';
import { createSuitcase } from '../suitcase.js';
import { createCaption } from '../controls.js';
import { renderOverlay } from '../watercolour.js';
import { fitObject, ndcBounds } from './fit.js';
import { createFlights } from './flight.js';
import { createRecordTray } from './tray.js';
import { createCaseHover, isNearCaption } from './tuck.js';
import { searchOpen } from '../ledge-search.js';
import { listenForCoverPickSkip } from '../ui/cover-pick-input.js';

// The case sits in the bottom-left corner, upright: the same three-quarter view as the small window
// (the deck seen from about 40 degrees up, the front edge level), with a small turn in toward the
// middle. The case is off to one side of the camera, so perspective already shows it from the right;
// PITCH only has to tip it to the mini's elevation, and no roll is added. Its width follows the view
// (about a quarter of it, clamped), and its top stays at or below half the view's height.
const YAW = 0.12;      // a small inward turn: the front edge tilts about 4 degrees
const PITCH = 0.5;     // tips the deck towards the viewer; with the off-axis view this is a ~40 degree elevation
const WIDTH = { share: 0.235, min: 260, max: 420 };
const TOP_LIMIT = 0.5;
const GAP = 14;        // between the case and its caption
// Tucked away: the lid shuts first, then the case sinks until only a strip of the closed case peeks up
// from the bottom edge (sink = share of the open case's height on screen). It wakes when the cursor
// touches it (the strip, or the whole case while it is up) and whenever a record is on its way in.
const TUCK = { delay: 0.35, shutFirst: 0.3, sink: 0.62, rate: 8, hold: 0.9 };
// While the drawer is out (search pick or queue) the case rises by this share of its height on screen, so the full drawer
// and its records clear the bottom edge of the picture.
const DRAWER_RISE = 0.36;

export function createPlayer({ renderer, painter, music, camera, onQueue = null, onLyrics = null }) {
  const scene = new THREE.Scene();
  const ocam = new THREE.PerspectiveCamera(camera.fov, camera.aspect, camera.near, camera.far);
  const overlay = { scene, camera: ocam, render: (r = renderer) => renderOverlay(r, overlay) };

  const suitcase = createSuitcase({ music, ground: 'paper', big: true });   // bigger controls: the case is small
  const place = new THREE.Group();               // puts the case in camera space
  place.rotation.set(PITCH, YAW, 0, 'XYZ');   // swivel about the case's own upright, then tip it towards the viewer
  place.add(suitcase.root);
  scene.add(place);
  const flights = createFlights({ scene, suitcase, camera, view: ocam });
  listenForCoverPickSkip(() => !searchOpen() && flights.finishScreenPick());   // (in search, Enter and a press are for the next record)
  const tray = createRecordTray({ suitcase, kit: suitcase.recordKit, camera, overlayScene: scene, view: ocam, onDisc: (d) => flights.receive(d) });
  const points = suitcase.fitPoints();

  const caption = createCaption({
    variant: 'shop',
    onSeek: (s) => music.command('seek', s),
    onCommand: (name, arg) => music.command(name, arg),
    onQueue,
    onLyrics,
  });

  let shown = false, opened = false;
  let rightBound = null;   // () => CSS px the caption must end before, or null
  place.visible = false;
  suitcase.close({ instant: true });

  // ---- where it goes: lower-left, width from the view, top below TOP_LIMIT of the height ----
  let aspect = 0, fov = 0, viewH = 0;
  let box = { x0: -1, x1: -0.6, y0: -0.9, y1: -0.4 };     // the case's wanted box, NDC
  let caseRect = null;                                     // where it ended up, CSS px
  let baseY = 0, sinkWorld = 0, riseWorld = 0;                            // the fitted height in camera space, and how far a full tuck lowers it
  const centre = new THREE.Vector2();
  function layout() {
    const W = renderer.domElement.clientWidth || innerWidth, H = renderer.domElement.clientHeight || innerHeight;
    ocam.fov = camera.fov; ocam.aspect = camera.aspect; ocam.near = camera.near; ocam.far = camera.far;
    ocam.updateProjectionMatrix();
    const margin = 0.055 * H + 4;                          // the painter leaves a ragged paper border round the picture
    const wpx = Math.min(WIDTH.max, Math.max(WIDTH.min, WIDTH.share * W));
    const hpx = Math.max(120, (1 - TOP_LIMIT) * H - margin);
    box = { x0: -1 + (2 * margin) / W, x1: -1 + (2 * (margin + wpx)) / W, y0: -1 + (2 * margin) / H, y1: -1 + (2 * (margin + hpx)) / H };
    fitObject({ object: place, points, camera: ocam, rect: box });
    centre.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
    aspect = camera.aspect; fov = camera.fov; viewH = H;
    const b = ndcBounds(points, place, ocam);
    baseY = place.position.y;
    const perNdc = Math.tan(THREE.MathUtils.degToRad(ocam.fov) / 2) * -place.position.z;
    sinkWorld = (b.y1 - b.y0) * TUCK.sink * perNdc;
    riseWorld = (b.y1 - b.y0) * DRAWER_RISE * perNdc;
    caseRect = {
      left: ((b.x0 + 1) / 2) * W, right: ((b.x1 + 1) / 2) * W,
      top: ((1 - b.y1) / 2) * H, bottom: ((1 - b.y0) / 2) * H,
    };
    // the caption sits just right of the case, its bottom edge level with the case's
    // ...and stops short of whatever stands in the other corner (the shelves' names)
    const edge = Math.min(W - margin, rightBound?.() ?? Infinity);
    caption.dock({ left: caseRect.right + GAP, bottom: H - caseRect.bottom, maxWidth: Math.min(440, edge - caseRect.right - GAP * 2) });
  }
  layout();
  // the box the painter keeps at full quality while the camera travels (watercolour.js), CSS px
  overlay.hiRect = () => caseRect && {
    left: caseRect.left - 24, right: caseRect.right + 24, top: caseRect.top - 40, bottom: caseRect.bottom + 24,
  };

  music.onState((s) => {
    suitcase.setState(s);
    caption.setState(s);
  });

  // ---- pointer: window-level and in the capture phase, so a press on the case never reaches the racks ----
  const ndc = new THREE.Vector2();
  let pointer = null;        // last pointer position in NDC
  let pointerPx = null;      // last pointer position in CSS px
  let over = false;
  let swallowClick = false;
  const onCanvas = (e) => e.target === renderer.domElement;
  const onCaption = (e) => e.target instanceof Node && caption.el.contains(e.target);
  const toNdc = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    return ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  };
  const cursor = () => { if (onCanvasLast) renderer.domElement.style.cursor = suitcase.cursor(); };
  let onCanvasLast = false;
  let onCaptionLast = false;
  function syncOver() {
    const prev = over;
    if (!shown || !pointer || !onCanvasLast) {
      suitcase.hover(null);
      over = false;
    } else if (suitcase.dragging) {
      over = true;
    } else if (sunk > 0.3) {
      // Tucked down: keep controls inert while still blocking hovers on records behind the visible strip.
      suitcase.hover(null);
      over = suitcase.touches(pointer, ocam);
    } else {
      over = suitcase.hover(pointer, ocam).over;
    }
    if (over || prev) cursor();
  }
  addEventListener('pointermove', (e) => {
    onCanvasLast = onCanvas(e) || suitcase.dragging;
    onCaptionLast = onCaption(e);
    pointer = toNdc(e).clone();
    pointerPx = { x: e.clientX, y: e.clientY };
    if (!shown) return;
    if (suitcase.dragging) { suitcase.pointerDrag(ndc, ocam); cursor(); return; }
    syncOver();
  }, true);
  addEventListener('pointerdown', (e) => {
    onCanvasLast = onCanvas(e) || suitcase.dragging;
    onCaptionLast = onCaption(e);
    pointer = toNdc(e).clone();
    pointerPx = { x: e.clientX, y: e.clientY };
    swallowClick = false;      // a drag that ended elsewhere never produced a click
    if (!shown || !onCanvas(e) || sunk > 0.3) return;
    if (suitcase.pointerDown(toNdc(e), ocam)) { swallowClick = true; e.stopPropagation(); }
    cursor();
  }, true);
  addEventListener('pointerup', () => { suitcase.pointerUp(); cursor(); }, true);
  addEventListener('pointercancel', () => suitcase.pointerUp(), true);
  addEventListener('blur', () => suitcase.pointerUp());   // released outside the window: do not leave a drag stuck
  addEventListener('click', (e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); } }, true);
  document.addEventListener('pointerleave', () => {
    pointer = null;
    pointerPx = null;
    onCanvasLast = false;
    onCaptionLast = false;
    over = false;
    suitcase.hover(null);
  });
  // scroll over the case = volume (the shop's own scroll-for-volume keeps working elsewhere)
  addEventListener('wheel', (e) => {
    if (!shown || !over || !onCanvas(e) || searchOpen()) return;
    suitcase.wheel(e.deltaY, e.deltaMode);
    e.stopPropagation();
  }, { capture: true, passive: true });

  // ---- tucking away ----
  let tuckWanted = false, away = 0, hold = 0, sunk = 0, lidShut = false, risen = 0, captionTucked = false;
  const caseHover = createCaseHover();
  // Wakes when the cursor is ON the case (the strip that peeks up while tucked, or the whole case
  // while it is up, a ray against its real shape so records in the corner stay reachable). Once open,
  // hovering the visible paper caption beside it (or crossing the gap to it) keeps it awake.
  function near() {
    if (caseHover.update(pointerPx, !!pointer && onCanvasLast, () => suitcase.touches(pointer, ocam))) return true;
    if (!pointer) return false;
    return isNearCaption({
      captionTucked,
      onCaption: onCaptionLast,
      onCanvas: onCanvasLast,
      pointerPx,
      captionRect: caption.rect(),
      caseRect,
    });
  }
  function tuckStep(dt) {
    if (flights.active || tray.active) hold = TUCK.hold; else hold = Math.max(0, hold - dt);
    const wake = !tuckWanted || !shown || hold > 0 || suitcase.dragging || near();
    away = wake ? 0 : away + dt;
    const tucking = away > TUCK.delay;
    if (tucking && !lidShut) { lidShut = true; suitcase.close(); }
    // down only once the lid has had time to shut; back up first, then the lid opens
    const target = tucking && away > TUCK.delay + TUCK.shutFirst ? 1 : 0;
    sunk += (target - sunk) * (1 - Math.exp(-dt * TUCK.rate));
    if (Math.abs(target - sunk) < 1e-3) sunk = target;
    if (!tucking && lidShut && sunk < 0.35 && opened) { lidShut = false; suitcase.open(); }
    risen += ((tray.active ? 1 : 0) - risen) * (1 - Math.exp(-dt * TUCK.rate));
    const e = sunk * sunk * (3 - 2 * sunk);
    place.position.y = baseY - sinkWorld * e + riseWorld * risen * risen * (3 - 2 * risen);
    captionTucked = e > 0.05;
    caption.tuck(captionTucked);
  }

  let lastWall = performance.now();
  function update(dt, t) {
    // wall-clock step: a slow frame must not stretch a flight (the record would hang in mid-air under software rendering)
    const now = performance.now();
    dt = Math.min(1, Math.max(dt, (now - lastWall) / 1000));
    lastWall = now;
    if (camera.aspect !== aspect || camera.fov !== fov || (renderer.domElement.clientHeight || innerHeight) !== viewH) layout();
    if (pointer) {
      // lean toward the cursor, relative to where the case sits (the whole screen is its range)
      suitcase.lean((pointer.x - centre.x) / 1.6, -(pointer.y - centre.y) / 1.3);
      caption.tilt(pointer.x, -pointer.y);
    }
    tuckStep(dt);
    suitcase.update(dt);
    syncOver();
    tray.update(dt);
    flights.update(dt);
    caption.setScrub(suitcase.scrubbing ? suitcase.progress : null);
  }

  // Live CSS-px bounding box of the visible suitcase, for sharpTag to stand aside before text renders over it.
  const _boxV = new THREE.Vector3();
  function caseBox() {
    if (!place.visible) return null;
    const W = renderer.domElement.clientWidth || innerWidth;
    const H = renderer.domElement.clientHeight || innerHeight;
    const { caseRoot } = suitcase.parts;
    caseRoot.updateWorldMatrix(true, true);
    ocam.updateMatrixWorld();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const visit = (o) => {
      if (!o.visible) return;
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox;
        for (let k = 0; k < 8; k++) {
          _boxV.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z)
            .applyMatrix4(o.matrixWorld)
            .applyMatrix4(ocam.matrixWorldInverse);
          if (_boxV.z >= -ocam.near) continue;
          _boxV.applyMatrix4(ocam.projectionMatrix);
          x0 = Math.min(x0, _boxV.x); x1 = Math.max(x1, _boxV.x);
          y0 = Math.min(y0, _boxV.y); y1 = Math.max(y1, _boxV.y);
        }
      }
      for (const c of o.children) visit(c);
    };
    visit(caseRoot);
    if (!(x0 < x1 && y0 < y1)) return null;
    const pad = 10;
    return {
      left: ((x0 + 1) / 2) * W - pad,
      right: ((x1 + 1) / 2) * W + pad,
      top: ((1 - y1) / 2) * H - pad,
      bottom: ((1 - y0) / 2) * H + pad,
    };
  }

  const screenBox = () => ({
    left: 0, top: 0,
    width: renderer.domElement.clientWidth || innerWidth,
    height: renderer.domElement.clientHeight || innerHeight,
  });
  const drawerScreenPos = () => tray.screenSpan(ocam, screenBox());

  return {
    overlay,
    suitcase,
    update,
    receive: (disc) => flights.receive(disc),
    receiveFromScreen(from, cover) {
      tray.closeHold();
      hold = Math.max(hold, TUCK.hold);
      flights.receiveFromScreen(from, renderer.domElement.getBoundingClientRect(), cover);
    },
    dispense(cover) { hold = Math.max(hold, TUCK.hold); tray.run(cover); },
    openDrawer(covers = [], options) { hold = Math.max(hold, 4); return tray.openHold(covers, options); },
    setDrawerCovers(covers = []) { tray.setStackCovers(covers); },
    closeDrawer() { tray.closeHold(); },
    drawerScreenPos,
    drawerSleeves: (texture) => tray.sleevesOn({ view: ocam, box: screenBox, texture }),
    tray,
    // The caption and case appear together; the lid flicks open the first time (instant for screenshots).
    show(on, instant = false) {
      shown = on;
      place.visible = on;
      caption.show(on, instant);
      if (on && !opened) { opened = true; suitcase.open({ instant }); }
    },
    // The room the player takes on screen, in CSS px (a DOMRect-like box): the case and its caption, for
    // the tour's notes to keep clear of.
    avoidRect() {
      const c = caption.rect();
      const left = caseRect.left, bottom = caseRect.bottom;
      const right = Math.max(caseRect.right, c?.right ?? 0), top = Math.min(caseRect.top, c?.top ?? Infinity);
      return { left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top };
    },
    caseBox,
    // fn() -> CSS px x the caption must stay left of (the names' left edge); lays out again now
    keepCaptionLeftOf(fn) { rightBound = fn; layout(); },
    relayout: () => layout(),
    tuck(on) { tuckWanted = on; },
    wake(seconds = 2.5) { hold = Math.max(hold, seconds); },
    get tucked() { return sunk; },
    get over() { return over || suitcase.dragging; },
    get flying() { return flights.active; },
    flightDuration: flights.duration,
    freezeFlight: (p) => flights.freezeAt(p),
    flights,
    ready: () => Promise.all([suitcase.ready(), caption.ready()]),
  };
}
