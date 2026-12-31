// Whole shop: the roof comes off and you see every room from above, with each shelf's name where its rack stands.
// Point at a name (or a rack) and the lights stay on over it; click and you drop in there.
//
// The picture is the shop itself, drawn once when it is asked for: the real rooms with the records that are out
// today, in today's light. From then on it is a still, so moving over it costs nothing, and the shop underneath
// is not drawn while the plan covers it (`covering`).
//   roof       cut at CUT metres by tilting the camera's near plane level (Lengyel's oblique near plane) instead of
//              with a clipping plane: that would be part of every shader, and compile them all again
//   town       (layer `town`) drawn first and whole, by a camera that cuts nothing; the shop goes over it, which is
//              right as long as no house stands between it and the camera (city-plan.js)
//   paint      one Kuwahara pass over the still, which flattens it into dabs; covers and signs (alpha 0) stay sharp
//
//   const roof = createRoofMap({ renderer, scene, town, stations, home, before, onGo, onTool })
//   roof.setSections([{ index, title }]) / setCurrent(index) / open() / close() / isOpen / covering / busy
//   settled(): resolves once the racks show all their covers; before(day, night): makes everything there is to see visible; returns what puts it back
import * as THREE from 'three';
import { GLOW_LAYER } from './materials.js';
import { placeLabels } from './plan-labels.js';
import { injectTokens } from './ui/tokens.js';
import { cardGrain } from './ui/paper.js';
import { icon } from './ui/icons.js';

const AT_HOME = -1;
const CUT = 3.35;                       // metres: over the bookcases, just into the records on the gallery
const VIEW = new THREE.Vector3(0.36, 0.93, 0.0).normalize();   // from over the glasshouse side, so walls show a face
const FOV = 26;
// what has to be in the picture: the corners of the rooms (shop.js)
const CORNERS = [[-5.4, 0, -0.5], [-5.4, 3.3, -0.5], [-5.4, 3.3, -10.5], [12.6, 0, -3], [12.6, -0.6, -10.5], [12, 1.2, -24], [-4.5, 0, -31], [-4.5, 3, -31], [12, 0, -31]];
const DAY = 1.5;                        // the sky's light on the plan is at least this strong, at night too
const MS = 700;

const quadVertex = 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }';
const paintFragment = /* glsl */ `
uniform sampler2D tPlan;
uniform vec2 texel;
varying vec2 vUv;
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 at(vec2 uv) { return toSRGB(clamp(texture2D(tPlan, uv).rgb, 0.0, 1.0)); }
void main() {
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
  for (int j = 0; j <= RADIUS; j++) for (int i = 0; i <= RADIUS; i++) {
    vec2 o = vec2(float(i), float(j)) * texel;
    vec3 a = at(vUv + vec2(-o.x, -o.y)); m[0] += a; s[0] += a * a;
    vec3 b = at(vUv + vec2( o.x, -o.y)); m[1] += b; s[1] += b * b;
    vec3 c = at(vUv + vec2(-o.x,  o.y)); m[2] += c; s[2] += c * c;
    vec3 d = at(vUv + vec2( o.x,  o.y)); m[3] += d; s[3] += d * d;
  }
  float n = float((RADIUS + 1) * (RADIUS + 1)), w = 0.0;
  vec3 col = vec3(0.0);
  for (int k = 0; k < 4; k++) {
    vec3 mean = m[k] / n, v = abs(s[k] / n - mean * mean);
    float q = 1.0 / (1e-5 + pow(sqrt(v.r + v.g + v.b) * 12.0, 6.0));
    col += mean * q; w += q;
  }
  float sharp = clamp(1.0 - texture2D(tPlan, vUv).a, 0.0, 1.0);
  gl_FragColor = vec4(mix(col / w, at(vUv), sharp), 1.0);
}`;

const CSS = `
.rm { position: fixed; inset: 0; z-index: calc(var(--sienna-z-tour) + 5); overflow: hidden; visibility: hidden; opacity: 0;
  background: var(--rm-ground); font-family: var(--sienna-font); font-weight: 700; user-select: none; }
.rm.open { visibility: visible; opacity: 1; }
.rm-plan { position: absolute; inset: 0; width: 100%; height: 100%; }
.rm-dim { position: absolute; inset: 0; background: rgba(38, 20, 30, .66); opacity: 0; pointer-events: none; transition: opacity 220ms;
  -webkit-mask: radial-gradient(circle var(--r) at var(--x) var(--y), transparent 55%, #000 100%);
  mask: radial-gradient(circle var(--r) at var(--x) var(--y), transparent 55%, #000 100%); }
.rm.pointing .rm-dim { opacity: 1; }
.rm-over { position: absolute; inset: 0; opacity: 0; transition: opacity 200ms var(--sienna-ease-out); }
.rm.named .rm-over { opacity: 1; transition-duration: 340ms; }
/* the houses' windows behind the title: a little shade for it */
.rm-over::before { content: ''; position: absolute; left: 0; top: 0; width: 460px; height: 190px; pointer-events: none; background: radial-gradient(farthest-side at 30% 30%, rgba(30, 14, 18, .72), transparent); }
.rm-lines { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.rm-lines path { fill: none; stroke: #2d3158; stroke-width: 2.5; stroke-linecap: round; transition: stroke 160ms; }
.rm-lines circle { fill: #f8f1e2; stroke: #2d3158; stroke-width: 3; transition: fill 160ms, stroke 160ms; }
.rm-lines .on path, .rm-lines .on circle { stroke: #e2714f; }
.rm-lines .on circle { fill: #e2714f; }
.rm.night .rm-lines path { stroke: #cfd3f0; }
.rm button { font: inherit; border: 0; margin: 0; cursor: pointer; }
.rm:focus, .rm button:focus { outline: none; }
.rm button:focus-visible { box-shadow: 0 0 0 2.5px #f8f1e2, 0 0 0 6px #e2714f; }
.rm-spot { position: absolute; width: 88px; height: 88px; padding: 0; border-radius: 50%; background: none; transform: translate(-50%, -50%); }
.rm-name { position: absolute; box-sizing: border-box; max-width: min(15em, 34vw); padding: .16em .55em .24em; border-radius: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  transform: translate(-50%, -50%); font-size: var(--rm-size, 27px) !important; line-height: 1.08 !important; color: var(--sienna-paper);
  background: var(--sienna-grain, none), var(--sienna-indigo); background-blend-mode: soft-light;
  box-shadow: 0 3px 0 #171a35, 0 7px 14px rgba(40, 24, 16, .35);
  transition: background-color 150ms, transform 200ms var(--sienna-ease-out); }
.rm-name.on, .rm-name[aria-current] { background-color: var(--sienna-terracotta); box-shadow: 0 3px 0 #5e2417, 0 7px 14px rgba(40, 24, 16, .35); }
.rm-name.on { transform: translate(-50%, -50%) scale(1.09); z-index: 2; }
.rm-title { position: absolute; left: 40px; top: 30px; margin: 0; font-size: 44px; line-height: 1; font-weight: 700; color: var(--sienna-on-night); text-shadow: 0 2px 3px rgba(30, 14, 18, .75), 0 0 18px rgba(30, 14, 18, .7); }
.rm-tools { position: absolute; right: 34px; top: 26px; display: flex; gap: 12px; }
.rm-tools button { display: flex; align-items: center; gap: .4em; padding: .22em .72em .3em; font-size: 25px; line-height: 1.1; border-radius: 4px; color: var(--sienna-indigo);
  background: var(--sienna-grain, none), var(--sienna-paper); box-shadow: 0 3px 0 var(--sienna-edge), 0 6px 12px rgba(40, 24, 16, .3); transition: color 140ms, transform 140ms; }
.rm-tools button:hover { color: var(--sienna-terracotta); transform: translateY(-1px); }
.rm-tools .is-hot { color: var(--sienna-terracotta); }
`;

const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.appendChild(e); return e; };
const svg = (tag, attrs, parent) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };

export function createRoofMap({ renderer, scene, town, stations, home, before, settled = null, onGo, onTool, onOpen = null, onChange = null }) {
  injectTokens();
  cardGrain();
  el('style', '', document.head).textContent = CSS;
  const root = el('div', 'rm', document.body);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'The whole shop from above');
  root.tabIndex = -1;
  root.inert = true;
  const plan = el('canvas', 'rm-plan', root), dim = el('div', 'rm-dim', root), over = el('div', 'rm-over', root);
  const lines = svg('svg', { class: 'rm-lines', 'aria-hidden': 'true' }, over);
  const title = el('h2', 'rm-title', over);
  title.textContent = 'Where to?';
  const toolsEl = el('div', 'rm-tools', over);
  const tools = new Map([['restock', 'Restock', 'restock'], ['settings', 'Settings', 'settings'], ['back', 'Back', null]].map(([id, label, ic]) => {
    const b = el('button', '', toolsEl);
    b.type = 'button';
    if (ic) b.appendChild(icon(ic, { size: 20 }));
    const word = el('span', '', b);
    word.textContent = label;
    b.addEventListener('click', () => (id === 'back' ? close() : onTool?.(id)));
    return [id, { b, word, label }];
  }));

  // ---- the still ----
  const cam = new THREE.PerspectiveCamera(FOV, 1, 1, 400);
  cam.layers.enable(GLOW_LAYER);
  const v = new THREE.Vector3(), corners = CORNERS.map((c) => new THREE.Vector3(...c));
  let W = 0, H = 0;

  // stand far enough off, along VIEW, for the rooms to fill the space between the title and the bottom edge
  function aim() {
    W = innerWidth; H = innerHeight;
    cam.aspect = W / H;
    cam.up.set(-1, 0, 0);                     // the street on the left, the garden on the right
    cam.updateProjectionMatrix();
    const at = new THREE.Vector3(3.6, 0, -15.5);
    const want = { l: 44, r: W - 44, t: 96, b: H - 30 };
    let far = 60;
    for (let i = 0; i < 10; i++) {
      cam.position.copy(at).addScaledVector(VIEW, far);
      cam.lookAt(at);
      cam.updateMatrixWorld();
      const b = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
      for (const c of corners) { const p = toPx(c); b.l = Math.min(b.l, p.x); b.r = Math.max(b.r, p.x); b.t = Math.min(b.t, p.y); b.b = Math.max(b.b, p.y); }
      const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * far) / H;
      const e = cam.matrixWorld.elements;
      at.addScaledVector(v.set(e[0], e[1], e[2]), ((b.l + b.r) / 2 - (want.l + want.r) / 2) * perPx);
      at.addScaledVector(v.set(e[4], e[5], e[6]), -((b.t + b.b) / 2 - (want.t + want.b) / 2) * perPx);
      far *= Math.max((b.r - b.l) / (want.r - want.l), (b.b - b.t) / (want.b - want.t));
    }
  }
  const toPx = (p) => { v.copy(p).project(cam); return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H }; };

  // Everything over CUT is in front of the near plane, everything under it well inside the far one.
  function levelNear() {
    const keep = cam.projectionMatrix.clone();
    const p = new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT).applyMatrix4(cam.matrixWorldInverse);
    // depth = a * (metres under the cut) - w has to stay under w: the lowest floor is about 5 m under it
    const nearest = cam.position.y / 1.35, a = (2 * nearest) / 8;
    const e = cam.projectionMatrix.elements;
    e[2] = p.normal.x * a; e[6] = p.normal.y * a; e[10] = p.normal.z * a + 1; e[14] = p.constant * a;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    return () => { cam.projectionMatrix.copy(keep); cam.projectionMatrixInverse.copy(keep).invert(); };
  }

  const tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: quadVertex, fragmentShader: paintFragment, defines: { RADIUS: 3 }, depthTest: false, depthWrite: false,
    uniforms: { tPlan: { value: null }, texel: { value: new THREE.Vector2() } },
  }));
  tri.frustumCulled = false;
  const quad = new THREE.Scene().add(tri), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let drawing = 0;
  async function draw() {
    const mine = ++drawing;
    aim();
    const k = Math.min(devicePixelRatio || 1, 2, 2560 / W, renderer.capabilities.maxTextureSize / W);
    const w = Math.round(W * k), h = Math.round(H * k);
    const raw = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType });
    const done = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    const ground = scene.background?.isColor ? scene.background.clone() : new THREE.Color('#f3cd92');
    const hsl = ground.getHSL({});
    root.classList.toggle('night', hsl.l < 0.45);
    root.style.setProperty('--rm-ground', ground.getStyle());
    const target = renderer.getRenderTarget(), sky = scene.background, { autoClear } = renderer;
    let upright = null, back = null, drawn = false;
    try {
      back = before?.(DAY, root.classList.contains('night') ? 1 : 0);
      renderer.setRenderTarget(raw);
      const { mask } = cam.layers;
      cam.layers.set(town);
      renderer.render(scene, cam);
      cam.layers.mask = mask;
      upright = levelNear();
      scene.background = null;                // (a background is painted even without autoClear)
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, cam);
      renderer.autoClear = autoClear;
      tri.material.uniforms.tPlan.value = raw.texture;
      tri.material.uniforms.texel.value.set(1 / w, 1 / h);
      renderer.setRenderTarget(done);
      renderer.render(quad, flat);
      drawn = true;
    } finally {
      upright?.();
      scene.background = sky;
      renderer.autoClear = autoClear;
      cam.layers.set(0); cam.layers.enable(GLOW_LAYER);
      back?.();
      renderer.setRenderTarget(target);
      if (!drawn) { raw.dispose(); done.dispose(); }
    }
    const px = new Uint8Array(w * h * 4);
    try { await renderer.readRenderTargetPixelsAsync(done, 0, 0, w, h, px); } finally { raw.dispose(); done.dispose(); }
    if (mine !== drawing) return false;
    plan.width = w; plan.height = h;
    plan.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0);
    return true;
  }

  // Records still coming in when it was drawn (a cover loading, a restock): draw it again when they are there.
  let fresh = 0;
  async function refresh() {
    const mine = ++fresh, t0 = performance.now();
    await settled?.();
    if (performance.now() - t0 < 60) return;      // they were all there already
    await new Promise((r) => setTimeout(r, 400)); // (a rack shows itself a moment after its covers)
    if (mine === fresh && state === 'open' && await draw()) { point(null); name(); }
  }

  // ---- the names ----
  let sections = [], items = [], current = AT_HOME;
  function name() {
    const on = items.find((it) => it.b === document.activeElement)?.index;   // made anew: the one with the keyboard keeps it
    for (const it of items) { it.b.remove(); it.spot.remove(); it.g.remove(); }
    root.style.setProperty('--rm-size', `${Math.max(20, Math.min(30, W / 46, H / 25)).toFixed(1)}px`);
    items = [{ index: AT_HOME, title: 'Home' }, ...sections].map(({ index, title: words }) => {
      const st = index === AT_HOME ? null : stations[index];
      const p = toPx(st ? v.set(st.pos.x, Math.min(CUT - 0.05, st.pos.y + 0.9), st.pos.z).clone() : v.set(home.pos.x, 0, home.pos.z).clone());
      const spot = el('button', 'rm-spot');
      spot.type = 'button'; spot.tabIndex = -1; spot.setAttribute('aria-hidden', 'true');
      spot.style.left = `${p.x}px`; spot.style.top = `${p.y}px`;
      over.insertBefore(spot, lines);
      const b = el('button', 'rm-name', over);
      b.type = 'button'; b.textContent = words; b.title = words; b.dataset.index = index;
      if (index === current) b.setAttribute('aria-current', 'location');
      const g = svg('g', {}, lines);
      const it = { index, b, spot, g, p, path: svg('path', {}, g), dot: svg('circle', { r: 6, cx: p.x, cy: p.y }, g) };
      for (const t of [b, spot]) {
        t.addEventListener('click', () => drop(it));
        t.addEventListener('pointerenter', () => point(it));
        t.addEventListener('pointerleave', () => point(null));
      }
      b.addEventListener('focus', () => { if (b.matches(':focus-visible')) point(it); });
      b.addEventListener('blur', () => point(null));
      return it;
    });
    const size = items.map((it) => ({ w: it.b.offsetWidth, h: it.b.offsetHeight + 3 }));
    const clear = (r) => ({ l: r.left - 8, t: r.top - 8, r: r.right + 8, b: r.bottom + 8 });
    const at = placeLabels(items.map((it, i) => ({ ...it.p, ...size[i] })), { l: 16, t: 16, r: W - 16, b: H - 18 },
      { avoid: [clear(title.getBoundingClientRect()), clear(toolsEl.getBoundingClientRect())] });
    items.forEach((it, i) => {
      it.at = at[i];
      it.b.style.left = `${at[i].x}px`; it.b.style.top = `${at[i].y}px`;
      const { p } = it, a = at[i];
      it.path.setAttribute('d', `M${a.x} ${a.y} Q${(a.x + p.x) / 2 + 8} ${(a.y + p.y) / 2 - 8} ${p.x} ${p.y}`);
    });
    items.find((it) => it.index === on)?.b.focus({ preventScroll: true });
  }
  function point(it) {
    root.classList.toggle('pointing', !!it);
    for (const o of items) { o.b.classList.toggle('on', o === it); o.g.classList.toggle('on', o === it); }
    if (!it) return;
    dim.style.setProperty('--x', `${it.p.x}px`);
    dim.style.setProperty('--y', `${it.p.y}px`);
    dim.style.setProperty('--r', `${Math.max(110, W * 0.1)}px`);
  }

  // ---- lifting it off and dropping in ----
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let state = 'shut';           // 'shut' | 'lifting' | 'open' | 'dropping'
  let covering = false, moves = [], opener = null;   // opener: what had the keyboard, if it was being steered by it
  const set = (s) => { state = s; onChange?.(); };
  const stopMoves = () => { for (const m of moves) m.cancel(); moves = []; };
  // the plan swells about a rack until you are in it (or the other way round); `half` once the shop shows through
  function swell(it, up, half) {
    stopMoves();
    const ms = calm() ? 1 : MS;
    plan.style.transformOrigin = `${it?.p.x ?? W / 2}px ${it?.p.y ?? H / 2}px`;
    const near = { transform: 'scale(5.4)' }, off = { transform: 'none' };
    const opt = { duration: ms, fill: 'both', easing: up ? 'cubic-bezier(.16,.72,.2,1)' : 'cubic-bezier(.6,.04,.7,.7)' };
    const a = plan.animate(up ? [near, off] : [off, near], opt);
    const b = root.animate(up ? [{ opacity: 0 }, { opacity: 1, offset: 0.28 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], { duration: ms, fill: 'both' });
    moves = [a, b];
    const t = setTimeout(() => half?.(), ms * (up ? 0.3 : 0.5));
    return Promise.all([a.finished, b.finished]).then(() => true, () => { clearTimeout(t); return false; });
  }

  async function open() {
    if (state !== 'shut') return;
    opener = document.activeElement?.matches(':focus-visible') ? document.activeElement : null;
    onOpen?.();
    set('lifting');
    let ok = false;
    try { ok = await draw(); } catch (err) { console.warn('could not draw the shop from above', err); }
    if (!ok) { set('shut'); return; }
    name();
    root.classList.add('open');
    root.inert = false;
    const here = items.find((i) => i.index === current) ?? items[0];
    const names = setTimeout(() => root.classList.add('named'), calm() ? 0 : MS * 0.45);
    root.focus({ preventScroll: true });      // the keys start from where you are; nothing is lit until one is pressed
    if (!await swell(here, true, () => { covering = true; })) { clearTimeout(names); return; }
    stopMoves();
    set('open');
    refresh();
  }
  async function leave(it, go) {
    if (state === 'shut' || state === 'dropping') return;
    set('dropping');
    root.inert = true;
    root.classList.remove('named');
    point(null);
    if (go) onGo(it.index);                   // you are moved there at once, out of sight
    covering = true;
    await swell(it, false, () => { covering = false; });
    root.classList.remove('open', 'pointing');
    stopMoves();
    covering = false;
    drawing++;
    plan.width = plan.height = 1;             // a window's worth of pixels: not kept while it is shut
    if (opener?.isConnected && !go) opener.focus({ preventScroll: true });
    else document.activeElement?.blur?.();
    set('shut');
  }
  const drop = (it) => leave(it, it.index !== current);
  function close() { if (state === 'open' || state === 'lifting') leave(items.find((i) => i.index === current) ?? items[0], false); }

  // before the shop's own keys, and the tour's: while it is open they are the plan's
  addEventListener('keydown', (e) => {
    if (state === 'shut' || e.metaKey || e.ctrlKey || e.altKey || !root.classList.contains('open')) return;
    if (document.activeElement && document.activeElement !== document.body && !root.contains(document.activeElement)) return; // a sheet over it has the keys
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key] ?? (e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0);
    if (e.key === 'Escape') { if (!e.repeat) close(); }
    else if (step) {
      const all = [...items.map((i) => i.b), ...[...tools.values()].map((t) => t.b)];
      let i = all.indexOf(document.activeElement);
      if (i < 0) i = items.findIndex((it) => it.index === current);
      all[(i + step + all.length) % all.length]?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat && document.activeElement !== root && root.contains(document.activeElement)) document.activeElement.click();
    } else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  let resized = 0;
  addEventListener('resize', () => {
    if (state !== 'open') { if (state === 'lifting') close(); return; }
    clearTimeout(resized);
    resized = setTimeout(async () => { if (state === 'open' && await draw()) { point(null); name(); } }, 160);
  });

  return {
    el: root,
    open, close,
    setSections(list) { sections = list.map((s) => ({ index: s.index, title: String(s.title ?? '').trim() || 'Untitled' })); if (state === 'open') { name(); refresh(); } },
    setCurrent(index) { current = index; },
    setTool(id, { label, hot = false } = {}) {
      const t = tools.get(id);
      if (!t) return;
      t.word.textContent = label ?? t.label;
      t.b.classList.toggle('is-hot', hot);
    },
    get isOpen() { return state !== 'shut'; },
    get state() { return state; },
    get covering() { return covering; },      // nothing of the shop shows: it need not be drawn
    get busy() { return state === 'lifting' || state === 'dropping'; },
    get items() { return items.map((i) => ({ index: i.index, x: i.p.x, y: i.p.y })); },   // for checks
  };
}
