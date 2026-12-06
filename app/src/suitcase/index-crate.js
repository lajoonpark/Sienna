// The shop's index: a small wooden record crate in the bottom-right corner, drawn in the
// suitcase's overlay scene (camera space, depth cleared, through the same paint) so it belongs to the picture
// the way the case does, instead of keys floating over it. In it stand die-cut divider cards, one per shelf
// and HOME at the front. Their tabs take turns left and right and each card stands a step taller than the one
// in front, so every name shows, read top to bottom from the back of the crate to the front.
//   under the cursor  the card rises a little and flips to dark espresso with paper lettering
//   the one you are at  terracotta card, paper lettering, standing a little proud
//   at a rack  the crate sinks until only its top tab peeks up; it comes back up under the cursor
// Restock and Settings are paper tags nailed to the crate's front rail.
//
//   const menu = createIndexCrate({ renderer, overlay, onGo, onHome })
//   menu.setSections([{ index, title }]) / setCurrent(index) / show(on, instant) / tilt(tx, ty)
//   menu.update(dt, cursorX01, atRack, heldRecordBox, framed)   every frame
//   menu.blockers() / over / box / rects()
//   menu.onTag = (id) => ...        'restock' | 'settings' pressed
//   menu.setTag('restock', { label, hot })   Restock's progress on its tag
// overlay: the in-shop player's { scene, camera } (suitcase/player.js), whose lights it shares.
// Keyboard and screen readers get real buttons, visually hidden; focusing one lifts its card.
import * as THREE from 'three';
import { painted, brushUV } from './model.js';
import { strokesTexture } from './paint.js';
import { fitObject, ndcBounds } from './fit.js';
import { createCrateWake } from './crate-wake.js';
import { crispText } from '../materials.js';
import { makeFitter } from '../ui/fit-words.js';
import { COLORS } from '../ui/tokens.js';
import { FONT, onLettering } from '../style.js';
import { iconPaths } from '../ui/icons.js';
import { COL } from './paint.js';

const AT_HOME = -1;
const MAX_SECTIONS = 10;

// ---- the crate, in the case's units (the case is 4.6 wide) ----
const CRATE = { w: 3.6, d: 1.9, wall: 0.95, front: 0.62, board: 0.09 };
const CARD = { w: 3.3, t: 0.04, lean: -0.1 };   // card stock, leaning back a little against the ones behind
const TAB = { w: 1.68, h: 0.58, shoulder: 0.12, round: 0.13 };
const STEP = 0.35;                              // how much taller each card stands than the one in front of it
const LANE = (CARD.w - TAB.w) / 2 - 0.06;      // tab centres: alternately this far left and right of the middle
const RISE = { hover: 0.1, current: 0.08 };    // in case units; same-lane tabs are 2 STEPs apart, so these stay clear

// ---- where it goes: bottom-right, mirroring the case ----
const YAW = -0.14;        // turned in toward the middle of the view
const PITCH = 0.42;       // tipped toward the viewer, a little less than the case: the names are read face-on
const WIDTH = { share: 0.25, min: 250, max: 380 };
const TOP_LIMIT = 0.42;   // the crate's top stays below this share of the height, counted from the top
const SINK = { peek: 1.25 };   // at a rack: how much of the crate still shows, in tab heights (the top tab peeks up)
const RATE = 9;

const TEX_W = 768;        // tab lettering canvas width; height follows the tab's proportions
// divider card stock, lighter warm manila than the crate; the two lanes alternate shades so each tab stands
// clear of the card behind it. Resting text is warm dark espresso; hover flips the card/tag to dark espresso
// with paper lettering so every state stays high-contrast and easy on the eyes.
const MANILA = ['#f3e6cc', '#e7d5b3'];
const INK = '#241b16';
const HOVER_STOCK = '#382921';
const stock = (card) => MANILA[card.lane < 0 ? 0 : 1];

// ---- paper tags tied to the crate's front rail (Restock, Settings) ----
// Each hangs from a brass nail by the eyelet at its left end and rests against the front boards, a little askew.
// Under the cursor it swings (a damped pendulum about the nail) and flips to dark espresso with paper lettering.
const TAGS = [
  { id: 'restock', label: 'Restock', icon: 'restock', describe: 'Refresh shelves from YouTube Music', x: -1.74, droop: -0.06 },
  { id: 'settings', label: 'Settings', icon: 'settings', x: 0.06, droop: 0.045 },
];
const TAG = { w: 1.62, h: 0.54, t: 0.025, clip: 0.18, hole: 0.055 };
const SWING = { k: 60, damp: 5.5, kick: 2.4 };

const smooth = (k) => k * k * (3 - 2 * k);

export function createIndexCrate({ renderer, overlay, onGo, onHome } = {}) {
  const { scene, camera: ocam } = overlay;
  const fit = makeFitter();
  const strokes = strokesTexture();
  const wood = (c) => { const m = painted(c, { map: strokes }); m.userData.brushed = true; return m; };
  const mats = { wood: wood('#7a4a28'), woodDark: wood('#5a341c') };
  const edgeMat = painted(COLORS.edge, { map: strokes });   // the cut edge of the card stock, darker than its face
  edgeMat.userData.brushed = true;

  const place = new THREE.Group();     // camera space
  place.rotation.set(PITCH, YAW, 0, 'XYZ');
  const lean = new THREE.Group();      // follows the cursor a little, like the case
  const body = new THREE.Group();      // sinks at a rack
  place.add(lean);
  lean.add(body);
  scene.add(place);
  place.visible = false;

  const box = (w, h, d, mat, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    brushUV(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    body.add(m);
    return m;
  };
  // ---- the crate: two boards a side with a gap between, a floor, corner posts ----
  const { w: CW, d: CD, wall: WH, front: FH, board: B } = CRATE;
  const crateParts = [];
  const slats = (len, h, along, at) => {
    const gap = 0.07, hh = (h - gap) / 2;
    for (const y of [hh / 2, hh + gap + hh / 2]) {
      crateParts.push(along === 'x' ? box(len, hh, B, mats.wood, 0, y, at) : box(B, hh, len, mats.wood, at, y, 0));
    }
  };
  slats(CW, FH, 'x', CD / 2 - B / 2);              // front: lower, so the front cards show
  slats(CW, WH, 'x', -CD / 2 + B / 2);             // back
  slats(CD - 2 * B, WH, 'z', -CW / 2 + B / 2);     // sides
  slats(CD - 2 * B, WH, 'z', CW / 2 - B / 2);
  crateParts.push(box(CW - 2 * B, B, CD - 2 * B, mats.woodDark, 0, B / 2, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    crateParts.push(box(0.12, sz > 0 ? FH : WH, 0.12, mats.woodDark, sx * (CW / 2 - 0.06), (sz > 0 ? FH : WH) / 2, sz * (CD / 2 - 0.06)));
  }

  // ---- the tags on the front rail ----
  const tagEdge = painted(COLORS.edge, { map: strokes });
  tagEdge.userData.brushed = true;
  const brassMat = wood(COL.brass);
  function tagShape() {
    const { w, h, clip: c, hole } = TAG;
    const p = new THREE.Shape();
    p.moveTo(c, -h / 2);
    p.lineTo(w, -h / 2);
    p.lineTo(w, h / 2);
    p.lineTo(c, h / 2);
    p.lineTo(0, h / 2 - c);
    p.lineTo(0, -h / 2 + c);
    p.closePath();
    const eye = new THREE.Path();
    eye.absarc(c + hole * 1.6, 0, hole, 0, Math.PI * 2, true);
    p.holes.push(eye);
    return p;
  }
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const tags = TAGS.map((def) => {
    const eyeX = TAG.clip + TAG.hole * 1.6;
    const pivot = new THREE.Group();              // the nail: the tag swings about it
    pivot.position.set(def.x + eyeX, FH - 0.22, CD / 2 + 0.02);   // the whole tag stays below the rail, clear of the HOME tab
    const geo = new THREE.ExtrudeGeometry(tagShape(), { depth: TAG.t, bevelEnabled: false, curveSegments: 10 });
    geo.translate(-eyeX, 0, 0);
    brushUV(geo);
    const mat = painted(COLORS.paper, { map: strokes });
    mat.userData.brushed = true;
    const mesh = new THREE.Mesh(geo, [mat, tagEdge]);
    pivot.add(mesh);
    const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), brassMat);
    nail.rotation.x = Math.PI / 2;
    nail.position.z = TAG.t + 0.02;
    pivot.add(nail);
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = Math.round(512 * TAG.h / TAG.w);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(TAG.w, TAG.h), crispText({ map: tex, alphaTest: 0.45 }));
    face.position.set(TAG.w / 2 - eyeX, 0, TAG.t + 0.005);
    pivot.add(face);
    body.add(pivot);
    // static hit plane at the tag's resting angle so the pendulum swing never moves the tag out from under the cursor
    const hitGroup = new THREE.Group();
    hitGroup.position.copy(pivot.position);
    hitGroup.rotation.z = def.droop;
    const hitMesh = new THREE.Mesh(new THREE.PlaneGeometry(TAG.w, TAG.h), hitMat);
    hitMesh.position.set(TAG.w / 2 - eyeX, 0, TAG.t + 0.006);
    hitGroup.add(hitMesh);
    body.add(hitGroup);
    const tag = { ...def, pivot, mesh, face, hitMesh, mat, tex, g: c.getContext('2d'), eyeX, text: def.label, hot: false, hover: false, focus: false, angle: 0, vel: 0, drawn: '' };
    mesh.userData.tag = tag;
    face.userData.tag = tag;
    hitMesh.userData.tag = tag;
    return tag;
  });

  // ---- the cards ----
  let cards = [];            // front (HOME) to back: { mesh, letter, mat, tex, g, label, index, lane, top, y, hover, focus }
  let sections = [];
  let current = AT_HOME;
  let hovered = null;
  let fontsOk = false;

  function cardShape(top, x0, x1) {
    const { h, shoulder: s, round: r } = TAB, w = CARD.w;
    const p = new THREE.Shape();
    p.moveTo(-w / 2, 0);
    p.lineTo(w / 2, 0);
    p.lineTo(w / 2, top);
    p.lineTo(x1 + s, top);
    p.quadraticCurveTo(x1, top, x1, top + s);
    p.lineTo(x1, top + h - r);
    p.quadraticCurveTo(x1, top + h, x1 - r, top + h);
    p.lineTo(x0 + r, top + h);
    p.quadraticCurveTo(x0, top + h, x0, top + h - r);
    p.lineTo(x0, top + s);
    p.quadraticCurveTo(x0, top, x0 - s, top);
    p.lineTo(-w / 2, top);
    p.closePath();
    return p;
  }

  function makeCard(label, index, i, n) {
    const lane = i % 2 === 0 ? -1 : 1;
    const top = FH + 0.06 + i * STEP;
    const cx = lane * LANE, x0 = cx - TAB.w / 2, x1 = cx + TAB.w / 2;
    const geo = new THREE.ExtrudeGeometry(cardShape(top, x0, x1), { depth: CARD.t, bevelEnabled: false, curveSegments: 6 });
    geo.translate(0, 0, -CARD.t / 2);
    brushUV(geo);
    const mat = painted(lane < 0 ? MANILA[0] : MANILA[1], { map: strokes });
    mat.userData.brushed = true;
    const mesh = new THREE.Mesh(geo, [mat, edgeMat]);
    // front (i = 0) near the front boards, back near the back ones
    const zFront = CD / 2 - B - 0.2, zBack = -CD / 2 + B + 0.16;
    const z = n > 1 ? zFront + (zBack - zFront) * (i / (n - 1)) : zFront;
    mesh.position.set(0, B, z);
    mesh.rotation.x = CARD.lean;
    // the lettering: a plane just in front of the tab's face
    const c = document.createElement('canvas');
    c.width = TEX_W;
    c.height = Math.round(TEX_W * TAB.h / TAB.w);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const letter = new THREE.Mesh(new THREE.PlaneGeometry(TAB.w, TAB.h), crispText({ map: tex, alphaTest: 0.45 }));
    letter.position.set(cx, top + TAB.h / 2, CARD.t / 2 + 0.006);
    mesh.add(letter);
    body.add(mesh);
    const card = { mesh, letter, mat, tex, g: c.getContext('2d'), label, index, lane, top, z, y: 0, hover: false, focus: false, drawn: '' };
    mesh.userData.card = card;
    letter.userData.card = card;
    return card;
  }

  // ---- lettering ----
  // The names are drawn twice over: into each tab's own texture (what the paint shows when the sharp layer stands
  // aside) and, normally, onto a see-through canvas over the crate at the screen's own resolution (sharpLayer
  // below), because the shop is drawn with fewer pixels than the screen and stretched, which blurs small words.
  const isHot = (x) => (x.id ? x.hot : x.index === current);
  const isLit = (x) => x.hover || x.focus;
  const inkOf = (x) => (isHot(x) || isLit(x) ? COLORS.paper : INK);
  const fillOf = (x) => (isHot(x) ? COLORS.terracotta : isLit(x) ? HOVER_STOCK : x.id ? COLORS.paper : stock(x));
  const fits = new Map();   // the fitter measures every way to break a name: keep what it found per size
  function fitted(text, base, maxW) {
    const key = `${text}|${Math.round(base)}|${Math.round(maxW)}|${FONT}`;
    let f = fits.get(key);
    if (!f) {
      if (fits.size > 400) fits.clear();
      f = fit(text, base, maxW);
      fits.set(key, f);
    }
    return f;
  }
  // A tab's name in the box (0, 0)-(W, H) of the current transform.
  function paintTab(g, W, H, card) {
    const ink = inkOf(card);
    // one size for every one-line name, so a short one ("Chill pop") does not shout over its neighbours;
    // longer names go to two lines first, then smaller (the fitter minds width only: height is capped here)
    const f = fitted(card.label, H * 0.62, W * 0.86);
    const lines = f.lines;
    const size = Math.min(f.size, (H * 0.88) / (lines.length * 0.98));
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${size}px ${FONT}`;
    const lh = size * 0.98, mid = H * 0.54;
    const y0 = mid - ((lines.length - 1) * lh) / 2;
    // Amatic is a thin hand: a stroke of the same ink under it gives it the weight of a marker on card
    g.strokeStyle = ink;
    g.lineWidth = Math.max(1, size * 0.045);
    g.lineJoin = 'round';
    lines.forEach((l, k) => { g.strokeText(l, W / 2, y0 + k * lh, W * 0.92); g.fillText(l, W / 2, y0 + k * lh, W * 0.92); });
  }
  // A tag's icon and word, right of its eyelet, in the box (0, 0)-(W, H).
  function paintTag(g, W, H, tag) {
    const ink = inkOf(tag);
    const x0 = (tag.eyeX + TAG.hole * 2.4) / TAG.w * W, right = W * 0.95;
    const ic = H * 0.52;
    g.save();
    g.translate(x0, (H - ic) / 2);
    g.scale(ic / 24, ic / 24);
    g.strokeStyle = ink;
    g.lineWidth = 2.4;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const d of iconPaths(tag.icon)) g.stroke(new Path2D(d));
    g.restore();
    const tx = x0 + ic + H * 0.12, maxW = right - tx;
    const { size, lines } = fitted(tag.text, H * 0.76, maxW);
    const sz = Math.min(size, (H * 0.86) / lines.length);
    g.font = `${sz}px ${FONT}`;
    g.fillStyle = ink;
    g.strokeStyle = ink;
    g.lineWidth = Math.max(1, sz * 0.04);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const y0 = H * 0.54 - ((lines.length - 1) * sz) / 2;
    lines.forEach((l, k) => { g.strokeText(l, tx, y0 + k * sz, maxW); g.fillText(l, tx, y0 + k * sz, maxW); });
  }

  // Letters the tab's texture for the card's state (and colours the card). Redrawn only when it changes.
  function letter(card) {
    card.mat.color.set(fillOf(card));
    if (!fontsOk) return;
    const key = `${card.label}|${inkOf(card)}|${FONT}`;
    if (key === card.drawn) return;
    card.drawn = key;
    const { g } = card, W = g.canvas.width, H = g.canvas.height;
    g.clearRect(0, 0, W, H);
    paintTab(g, W, H, card);
    card.tex.needsUpdate = true;
  }
  const letterAll = () => { cards.forEach(letter); tags.forEach(letterTag); };
  function letterTag(tag) {
    tag.mat.color.set(fillOf(tag));
    if (!fontsOk) return;
    const key = `${tag.text}|${inkOf(tag)}|${FONT}`;
    if (key === tag.drawn) return;
    tag.drawn = key;
    const { g } = tag, W = g.canvas.width, H = g.canvas.height;
    g.clearRect(0, 0, W, H);
    paintTag(g, W, H, tag);
    tag.tex.needsUpdate = true;
  }

  // ---- the sharp layer: every name again, at the screen's resolution, laid over its tab ----
  const sharp = document.createElement('canvas');
  sharp.setAttribute('aria-hidden', 'true');
  sharp.className = 'ic-sharp';
  sharp.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:var(--sienna-z-chrome);display:none;';
  document.body.appendChild(sharp);
  const sg = sharp.getContext('2d');
  let sharpBox = null, sharpSig = '', sharpOn = false, covered = false;
  const _c = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  // the plane's top-left, top-right and bottom-left corners in CSS px
  function quad(mesh, w, h, W, H) {
    const out = [];
    for (const [i, x, y] of [[0, -w / 2, h / 2], [1, w / 2, h / 2], [2, -w / 2, -h / 2]]) {
      const v = _c[i].set(x, y, 0).applyMatrix4(mesh.matrixWorld).project(ocam);
      out.push((v.x + 1) / 2 * W, (1 - v.y) / 2 * H);
    }
    return out;
  }
  function setSharp(on) {
    if (on === sharpOn) return;
    sharpOn = on;
    sharp.style.display = on ? '' : 'none';
    // the 3D lettering shows only while the sharp layer stands aside
    for (const c of cards) c.letter.visible = !on;
    for (const t of tags) t.face.visible = !on;
    sharpSig = '';
  }
  function sharpLayer() {
    const W = renderer.domElement.clientWidth || innerWidth, H = renderer.domElement.clientHeight || innerHeight;
    const on = fontsOk && !covered && place.visible && !!sharpBox && (shown || sunk < 0.999);
    setSharp(on);
    if (!on) return;
    place.updateWorldMatrix(true, true);
    ocam.updateMatrixWorld();
    const items = [...cards].reverse().map((c) => [c, quad(c.letter, TAB.w, TAB.h, W, H)])
      .concat(tags.map((t) => [t, quad(t.face, TAG.w, TAG.h, W, H)]));
    const dpr = Math.min(3, devicePixelRatio || 1);
    const sig = `${dpr}|${FONT}|${items.map(([x, q]) => `${x.label ?? x.text}${x.text ?? ''}${inkOf(x)}${q.map((n) => Math.round(n * 4)).join(',')}`).join(';')}`;
    if (sig === sharpSig) return;
    sharpSig = sig;
    const bw = Math.round((sharpBox.right - sharpBox.left) * dpr), bh = Math.round((sharpBox.bottom - sharpBox.top) * dpr);
    if (sharp.width !== bw || sharp.height !== bh) { sharp.width = bw; sharp.height = bh; } else sg.clearRect(0, 0, bw, bh);
    for (const [x, q] of items) {
      const ux = (q[2] - q[0]) * dpr, uy = (q[3] - q[1]) * dpr, vx = (q[4] - q[0]) * dpr, vy = (q[5] - q[1]) * dpr;
      const Lw = Math.hypot(ux, uy), Lh = Math.hypot(vx, vy);
      if (Lw < 4 || Lh < 4) continue;
      // local units are device pixels along the tab's own edges, so the words are drawn 1:1 with the screen
      sg.setTransform(ux / Lw, uy / Lw, vx / Lh, vy / Lh, (q[0] - sharpBox.left) * dpr, (q[1] - sharpBox.top) * dpr);
      if (x.id) paintTag(sg, Lw, Lh, x); else paintTab(sg, Lw, Lh, x);
    }
    sg.setTransform(1, 0, 0, 1, 0, 0);
  }

  function disposeCards() {
    for (const c of cards) {
      body.remove(c.mesh);
      c.mesh.geometry.dispose(); c.mat.dispose();
      c.letter.geometry.dispose(); c.letter.material.dispose(); c.tex.dispose();
    }
    cards = [];
    hovered = null;
  }

  function rebuild() {
    disposeCards();
    const list = [{ index: AT_HOME, title: 'Home' }, ...sections.slice(0, MAX_SECTIONS).reverse()];
    // the first shelf stands at the back (top of the stack), HOME at the front
    cards = list.map((s, i) => makeCard(s.title, s.index, i, list.length));
    buildA11y();
    letterAll();
    layout();
  }

  // ---- keyboard and screen readers: real buttons, out of sight ----
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Shelves');
  nav.className = 'ic-shelves';
  nav.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap;';
  document.body.appendChild(nav);
  function buildA11y() {
    nav.textContent = '';
    for (const card of [...cards].reverse()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = card.index === AT_HOME ? 'Home' : card.label;
      if (card.index === AT_HOME) b.setAttribute('aria-label', 'Back to the entrance');
      b.addEventListener('click', () => go(card));
      b.addEventListener('focus', () => { card.focus = true; letter(card); });
      b.addEventListener('blur', () => { card.focus = false; letter(card); });
      card.button = b;
      nav.appendChild(b);
    }
    syncA11y();
  }
  function syncA11y() {
    for (const c of cards) {
      if (!c.button) continue;
      if (c.index === current) c.button.setAttribute('aria-current', 'location'); else c.button.removeAttribute('aria-current');
      c.button.tabIndex = shown ? 0 : -1;
    }
    for (const t of tags) t.button.tabIndex = shown ? 0 : -1;
  }
  const go = (card) => { if (card.index === AT_HOME) onHome?.(); else onGo?.(card.index); };
  let onTag = null;
  let onLayout = null;   // after each layout (the player's caption keeps clear of the crate)
  const pressTag = (tag) => onTag?.(tag.id);
  const tagBox = document.createElement('div');
  tagBox.className = 'ic-tags';
  tagBox.style.cssText = nav.style.cssText;
  document.body.appendChild(tagBox);
  for (const tag of tags) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = tag.label;
    if (tag.describe) b.setAttribute('aria-description', tag.describe);
    b.addEventListener('click', () => pressTag(tag));
    b.addEventListener('focus', () => { tag.focus = true; tag.vel += SWING.kick; letterTag(tag); });
    b.addEventListener('blur', () => { tag.focus = false; letterTag(tag); });
    tag.button = b;
    tagBox.appendChild(b);
  }

  // ---- layout: fitted into the bottom-right corner ----
  let aspect = 0, fov = 0, viewW = 0, viewH = 0, baseY = 0, sinkWorld = 0, perNdc = 1;
  let rect = null;      // where it stands on screen, CSS px (unsunk)
  let sunkRect = null;  // where it stands on screen when sunk at a rack, CSS px
  const fitPoints = () => {
    const tall = (cards.length ? cards[cards.length - 1].top : FH) + TAB.h + 0.1;
    const pts = [];
    for (const x of [-CW / 2, CW / 2]) for (const z of [-CD / 2, CD / 2]) for (const y of [0, z < 0 ? Math.max(WH, tall) : FH]) pts.push(new THREE.Vector3(x, y, z));
    return pts;
  };
  function layout() {
    const W = renderer.domElement.clientWidth || innerWidth, H = renderer.domElement.clientHeight || innerHeight;
    const prevY = body.position.y;
    const margin = 0.055 * H + 4;
    const wpx = Math.min(WIDTH.max, Math.max(WIDTH.min, WIDTH.share * W));
    const hpx = Math.max(140, (1 - TOP_LIMIT) * H - margin);
    const r = { x0: 1 - (2 * (margin + wpx)) / W, x1: 1 - (2 * margin) / W, y0: -1 + (2 * margin) / H, y1: -1 + (2 * (margin + hpx)) / H };
    body.position.y = 0;
    const pts = fitPoints();
    // fitObject lines the bounds up on the rect's bottom-left corner and shrinks to fit; then slide it right
    fitObject({ object: place, points: pts, camera: ocam, rect: r });
    perNdc = Math.tan(THREE.MathUtils.degToRad(ocam.fov) / 2) * -place.position.z;
    let b = ndcBounds(pts, place, ocam);
    place.position.x += (r.x1 - b.x1) * perNdc * ocam.aspect;
    b = ndcBounds(pts, place, ocam);
    baseY = 0;
    rect = { left: ((b.x0 + 1) / 2) * W, right: ((b.x1 + 1) / 2) * W, top: ((1 - b.y1) / 2) * H, bottom: ((1 - b.y0) / 2) * H };
    // At a rack it sinks until only the top tab peeks over the window's bottom edge (SINK.peek tab heights).
    // Sinking runs straight down the crate's own upright, which is tipped toward the viewer.
    const tall = (cards.length ? cards[cards.length - 1].top : FH) + TAB.h + 0.1;
    const peekPx = TAB.h * SINK.peek * (rect.bottom - rect.top) / tall;
    const downPx = Math.max(0, H - peekPx - rect.top);
    // going down the tipped upright also goes away from the camera, so it moves less on screen than it travels:
    // start from the flat estimate and correct it against where the crate's top actually lands (a few steps)
    const topPt = [new THREE.Vector3(0, tall, -CD / 2)];
    const topAt = (d) => { body.position.y = -d; return ((1 - ndcBounds(topPt, body, ocam).y1) / 2) * H; };
    const top0 = topAt(0);
    sinkWorld = ((2 * downPx) / H * perNdc) / Math.cos(PITCH);
    for (let i = 0; i < 4 && downPx > 0; i++) {
      const moved = topAt(sinkWorld) - top0;
      if (moved <= 0) break;
      sinkWorld *= downPx / moved;
    }
    body.position.y = -sinkWorld;
    const sb = ndcBounds(pts, body, ocam);
    sunkRect = { left: ((sb.x0 + 1) / 2) * W, right: ((sb.x1 + 1) / 2) * W, top: ((1 - sb.y1) / 2) * H, bottom: ((1 - sb.y0) / 2) * H };
    body.position.y = prevY;
    // the sharp layer covers the crate, its tags and room for a card to rise, down to the window's bottom
    sharpBox = { left: Math.max(0, rect.left - 40), top: Math.max(0, rect.top - 40), right: Math.min(W, rect.right + 40), bottom: H };
    Object.assign(sharp.style, { left: `${sharpBox.left}px`, top: `${sharpBox.top}px`,
      width: `${sharpBox.right - sharpBox.left}px`, height: `${sharpBox.bottom - sharpBox.top}px` });
    sharpSig = '';
    aspect = ocam.aspect; fov = ocam.fov; viewW = W; viewH = H;
    onLayout?.();
  }

  // ---- pointer: capture phase on the window, like the case, so a press on a card never reaches the racks ----
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointer = null, pointerPx = null, onCanvas = false, pressed = null, swallow = false;
  let over = false;
  const setPointer = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    pointerPx = { x, y };
    pointer = ndc.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1).clone();
  };
  // what is under the pointer: { card } on a card, { tag } on a tag, { card: null, tag: null } on the crate's wood, null off it
  function hit() {
    if (!shown || !pointer || !onCanvas || clear > 0.5) return null;
    place.updateWorldMatrix(true, true);
    ocam.updateMatrixWorld();
    ray.setFromCamera(pointer, ocam);
    const targets = [...crateParts, ...cards.map((c) => c.mesh), ...tags.map((t) => t.hitMesh)];
    const h = ray.intersectObjects(targets, true)[0];
    if (!h) return null;
    return { card: h.object.userData.card ?? null, tag: h.object.userData.tag ?? null };
  }
  addEventListener('pointermove', (e) => {
    onCanvas = e.target === renderer.domElement;
    setPointer(e);
  }, true);
  addEventListener('pointerdown', (e) => {
    onCanvas = e.target === renderer.domElement;
    setPointer(e);
    swallow = false;
    const h = hit();
    if (!h) { pressed = null; return; }
    pressed = h.card ?? h.tag ?? 'wood';
    swallow = true;
    e.stopPropagation();
  }, true);
  addEventListener('pointerup', (e) => {
    if (!pressed) return;
    setPointer(e);
    const h = hit();
    if (pressed === h?.card && h.card) go(h.card);
    else if (pressed === h?.tag && h.tag) pressTag(h.tag);
    pressed = null;
  }, true);
  addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); } }, true);
  document.addEventListener('pointerleave', () => { pointer = null; pointerPx = null; onCanvas = false; });

  // ---- state ----
  let shown = false, sunk = 1, clear = 0, tiltX = 0, tiltY = 0, receded = false;
  let moving = false;
  const wake = createCrateWake();
  const fontReady = (document.fonts?.load(`64px ${FONT}`) ?? Promise.resolve()).catch(() => {});
  fontReady.then(() => { fontsOk = true; letterAll(); });
  onLettering(nav, () => { for (const c of cards) c.drawn = ''; for (const t of tags) t.drawn = ''; fits.clear(); sharpSig = ''; letterAll(); });

  function update(dt, _cursor01, recede, hold = null, aside = false) {
    receded = recede;
    const W = renderer.domElement.clientWidth || innerWidth, H = renderer.domElement.clientHeight || innerHeight;
    if (ocam.aspect !== aspect || ocam.fov !== fov || W !== viewW || H !== viewH) layout();
    const h = hit();
    // a held-up record over the crate: it gets out of the way entirely while the camera frames it
    const overlaps = !!hold && !!rect && rect.left < hold.r && rect.right > hold.l && rect.top < hold.b && rect.bottom > hold.t;
    const k = 1 - Math.exp(-RATE * Math.min(dt, 0.2));
    const prevClear = clear;
    clear += ((overlaps && aside ? 1 : 0) - clear) * k;
    const focused = cards.some((c) => c.focus) || tags.some((t) => t.focus);
    const wakeState = wake.update(dt, {
      shown, receded, focused, onCanvas, pointerPx, hitCrate: !!h,
      risenBox: rect, sunkBox: sunkRect, viewport: { width: W, height: H }, clear: clear > 0.5,
    });
    // while risen, keep racks behind die-cut notches from picking through the crate's footprint
    over = !!h || (shown && wakeState.awake && sunk < 0.5 && clear <= 0.5 && wakeState.inRisenBox);
    // wait until the crate is nearly risen before highlighting tabs or kicking tags as they glide past the cursor
    const thing = sunk < 0.15 ? (h?.card ?? h?.tag ?? null) : null;
    if (thing !== hovered) {
      const draw = (t) => (t.id ? letterTag(t) : letter(t));
      if (hovered) { hovered.hover = false; draw(hovered); }
      hovered = thing;
      if (thing) { thing.hover = true; draw(thing); if (thing.id) thing.vel += SWING.kick; }
      if (onCanvas) renderer.domElement.style.cursor = thing ? 'pointer' : '';
    }
    const target = wakeState.target;
    const prevSunk = sunk;
    sunk += (target - sunk) * k;
    if (Math.abs(target - sunk) < 1e-3) sunk = target;
    const s = smooth(sunk), cl = smooth(Math.min(1, clear));
    const down = sinkWorld * (shown ? s : 1) + sinkWorld * 0.6 * cl;
    body.position.y = baseY - down;
    place.visible = shown || sunk < 0.999;
    // each card: up a little under the cursor or the keyboard, the one you are at a little proud
    let any = Math.abs(prevSunk - sunk) > 1e-4 || Math.abs(prevClear - clear) > 1e-4;
    for (const c of cards) {
      const want = (c.hover || c.focus ? RISE.hover : 0) + (c.index === current ? RISE.current : 0);
      const ny = c.y + (want - c.y) * (1 - Math.exp(-14 * Math.min(dt, 0.2)));
      if (Math.abs(ny - c.y) > 1e-4) any = true;
      c.y = Math.abs(want - ny) < 1e-4 ? want : ny;
      c.mesh.position.y = B + c.y;
    }
    // the tags: a damped swing about the nail
    const st = Math.min(dt, 1 / 30);
    for (const t of tags) {
      t.vel += (-SWING.k * t.angle - SWING.damp * t.vel) * st;
      t.angle += t.vel * st;
      if (Math.abs(t.angle) < 1e-4 && Math.abs(t.vel) < 1e-3) { t.angle = 0; t.vel = 0; } else any = true;
      t.pivot.rotation.z = t.droop + t.angle;
    }
    lean.rotation.set(-tiltY * 0.03, tiltX * 0.06, 0);
    moving = any;
    sharpLayer();
  }

  return {
    ready: () => fontReady,
    setSections(list) {
      const next = list.map((s) => ({ index: s.index, title: String(s.title ?? '').trim() || 'Untitled' }));
      if (JSON.stringify(next) === JSON.stringify(sections)) return;
      sections = next;
      rebuild();
    },
    setCurrent(index) {
      current = index;
      letterAll();
      syncA11y();
    },
    show(on, instant = false) {
      if (on === shown) return;
      shown = on;
      if (instant) sunk = on ? 0 : 1;
      syncA11y();
    },
    tilt(tx, ty) { tiltX = tx; tiltY = ty; },
    // the tags: what pressing one does (id: 'restock' | 'settings'), and Restock's progress
    set onTag(fn) { onTag = fn; },
    set onLayout(fn) { onLayout = fn; },
    // true while something is painted over the whole picture (the intro's bars, a long trip's wipe): the sharp
    // lettering stands aside and the tabs show their painted lettering, which goes under the paint with the rest
    setCovered(on) { covered = !!on; },
    setTag(id, { label, hot = false } = {}) {
      const t = tags.find((x) => x.id === id);
      if (!t) return;
      t.text = label ?? t.label;
      t.hot = hot;
      t.button.textContent = t.text;
      letterTag(t);
    },
    update,
    // the crate's box on screen, for a held-up record to keep clear of
    blockers() {
      if (!shown || !rect || sunk > 0.5) return [];
      return [{ l: rect.left, t: rect.top, r: rect.right, b: rect.bottom }];
    },
    relayout: layout,
    get hovering() { return over; },
    get over() { return over; },
    get busy() { return moving; },
    get box() { return rect; },   // where the crate stands on screen (CSS px, risen), or null before its first layout
    // for checks: each tab on screen (CSS px), back to front, and the crate
    rects() {
      const W = renderer.domElement.clientWidth || innerWidth, H = renderer.domElement.clientHeight || innerHeight;
      const tabs = cards.map((c) => {
        c.letter.geometry.computeBoundingBox();
        const bb = c.letter.geometry.boundingBox;
        const pts = [];
        for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) pts.push(new THREE.Vector3(x, y, 0));
        const b = ndcBounds(pts, c.letter, ocam);
        return { label: c.label, index: c.index, current: c.index === current,
          left: ((b.x0 + 1) / 2) * W, right: ((b.x1 + 1) / 2) * W, top: ((1 - b.y1) / 2) * H, bottom: ((1 - b.y0) / 2) * H };
      }).reverse();
      const tagRects = tags.map((t) => {
        const pts = [];
        for (const x of [-TAG.w / 2, TAG.w / 2]) for (const y of [-TAG.h / 2, TAG.h / 2]) pts.push(new THREE.Vector3(x, y, 0));
        const b = ndcBounds(pts, t.face, ocam);
        return { id: t.id, label: t.text, left: ((b.x0 + 1) / 2) * W, right: ((b.x1 + 1) / 2) * W, top: ((1 - b.y1) / 2) * H, bottom: ((1 - b.y0) / 2) * H };
      });
      return { tabs, tags: tagRects, crate: rect };
    },
  };
}
