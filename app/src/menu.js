// Section buttons: the shelf titles ("Quick picks", "Listen again"...) as keys (ui/key.js). Up to five
// stand on the left edge of the screen and up to five on the right, vertically centred, each stack
// turned in toward the middle and tilting after the cursor. The section you are in is held down,
// terracotta. A HOME key sits top-left whenever you are not home.
// With BUTTON_LOOK 'tabs' they are a record crate's divider tabs instead, standing in from the window's
// edges: the one you are at is the card's own stock and stands further in.
import { keyButton, BUTTON_LOOK } from './ui/key.js';
import { SPACE, TYPE, injectTokens } from './ui/tokens.js';
import { FONT, onLettering } from './style.js';

const PER_SIDE = 5;

const CSS = `
.mn { position: fixed; z-index: var(--sienna-z-chrome); pointer-events: none; opacity: 0; transition: opacity var(--sienna-dur-slow) ease; user-select: none; perspective: 900px; }
.mn.show { opacity: 1; }
.mn.l { left: 1.8vw; perspective-origin: 20% 50%; }
.mn.r { right: 1.8vw; perspective-origin: 80% 50%; }
.mn.h { left: 2.6vw; top: 3.4vh; perspective-origin: 20% 50%; transition: opacity var(--sienna-dur-mid) ease; }
.mn .stack { transform-style: preserve-3d; will-change: transform; display: flex; flex-direction: column; gap: 5px; }
.mn.l .stack, .mn.h .stack { align-items: flex-start; transform-origin: 0% 50%; }
.mn.r .stack { align-items: flex-end; transform-origin: 100% 50%; }
.mn .ui-key { pointer-events: auto; padding-left: .62em; padding-right: .62em; }
.mn.h:not(.show) button { pointer-events: none; }
.mn.l .ui-key-label { text-align: left; }
.mn.r .ui-key-label { text-align: right; }
/* at a station the columns step back (smaller, nearer the edge, half faded) and let the cursor reach the racks */
.mn.l button, .mn.r button { opacity: var(--rec, 1); }
.mn.faded button { pointer-events: none; }
/* BUTTON_LOOK 'tabs': divider tabs standing in from the window's edges */
[data-buttons="tabs"] .mn.l, [data-buttons="tabs"] .mn.h { left: 0; }
[data-buttons="tabs"] .mn.r { right: 0; }
[data-buttons="tabs"] .mn .stack { gap: 7px; }
[data-buttons="tabs"] .mn .ui-key { --tab-out: 0px; margin: 0; padding: .2em .8em .24em; border-radius: 0 .34em .34em 0;
  background: var(--sienna-grain, none), var(--sienna-kraft); background-blend-mode: normal; color: var(--sienna-ink);
  box-shadow: inset 9px 0 9px -8px rgba(62, 36, 16, 0.55), 0 2px 0 var(--sienna-edge), 0 5px 9px rgba(24, 18, 36, 0.3);
  transform: translateX(var(--tab-out));
  transition: transform var(--sienna-dur-mid) var(--sienna-ease-pop), background-color var(--sienna-dur-fast), color var(--sienna-dur-fast); }
[data-buttons="tabs"] .mn.l .ui-key, [data-buttons="tabs"] .mn.h .ui-key { padding-left: 1.05em; margin-left: -.5em !important; }
[data-buttons="tabs"] .mn.r .ui-key { border-radius: .34em 0 0 .34em; padding-right: 1.05em; margin-right: -.5em !important;
  box-shadow: inset -9px 0 9px -8px rgba(62, 36, 16, 0.55), 0 2px 0 var(--sienna-edge), 0 5px 9px rgba(24, 18, 36, 0.3); }
[data-buttons="tabs"] .mn .ui-key::before { display: none; }
[data-buttons="tabs"] .mn .ui-key:not(:disabled):hover { --tab-out: .34em; background-color: #d2ae80; color: var(--sienna-terracotta); }
[data-buttons="tabs"] .mn.r .ui-key:not(:disabled):hover { --tab-out: -.34em; }
[data-buttons="tabs"] .mn .ui-key.is-on { --tab-out: .5em; background-color: var(--sienna-paper); color: var(--sienna-indigo); }
[data-buttons="tabs"] .mn.r .ui-key.is-on { --tab-out: -.5em; }
[data-buttons="tabs"] .mn .ui-key:not(:disabled):active { --tab-out: .16em; }
[data-buttons="tabs"] .mn.r .ui-key:not(:disabled):active { --tab-out: -.16em; }
`;
const TABS = BUTTON_LOOK === 'tabs';

// How the words of one title fit: one line if it fits (shrinking a little), else two balanced lines,
// else smaller type on up to three; the last resort cuts the end with an ellipsis. Measured with the
// real lettering font so nothing ever overflows its key.
export function makeFitter() {
  const g = document.createElement('canvas').getContext('2d');
  const width = (s, size) => { g.font = `${size}px ${FONT}`; return g.measureText(s).width; };
  // split the words into n lines as evenly as possible (shortest longest-line)
  const split = (words, n, size) => {
    if (n === 1) return [words.join(' ')];
    let best = null, bestW = Infinity;
    const rec = (from, left, acc) => {
      if (left === 1) {
        const lines = [...acc, words.slice(from).join(' ')];
        const w = Math.max(...lines.map((l) => width(l, size)));
        if (w < bestW) { bestW = w; best = lines; }
        return;
      }
      for (let i = from + 1; i <= words.length - left + 1; i++) rec(i, left - 1, [...acc, words.slice(from, i).join(' ')]);
    };
    rec(0, Math.min(n, words.length), []);
    return best;
  };
  // Shelf titles come from YouTube Music: a very long one would cost a lot of measuring (every way to
  // split it into lines is tried), and at most three lines of it ever show, so only its start is fitted.
  const MAX_CHARS = 120, MAX_WORDS = 24;
  return function fit(text, base, maxW) {
    const all = String(text ?? '');
    let words = all.slice(0, MAX_CHARS).split(/\s+/).filter(Boolean);
    const cutShort = all.length > MAX_CHARS || words.length > MAX_WORDS;
    if (words.length > MAX_WORDS) words = words.slice(0, MAX_WORDS);
    if (cutShort && words.length) words[words.length - 1] += '…';
    const ok = (lines, size) => lines.every((l) => width(l, size) <= maxW);
    for (const [k, n] of [[1, 1], [0.92, 1], [0.84, 1], [1, 2], [0.92, 2], [0.84, 2], [0.76, 2], [0.68, 3], [0.6, 3]]) {
      const size = Math.round(base * k);
      const lines = split(words, n, size);
      if (lines && ok(lines, size)) return { size, lines };
    }
    // last resort: smallest type, up to three lines, the end cut with an ellipsis
    const size = Math.round(base * 0.6);
    const cut = (t) => { while (t.length > 1 && width(`${t}…`, size) > maxW) t = t.slice(0, -1); return `${t}…`; };
    const lines = [];
    let line = '';
    let i = 0;
    for (; i < words.length && lines.length < 3; i++) {
      const next = line ? `${line} ${words[i]}` : words[i];
      if (width(next, size) <= maxW) { line = next; continue; }
      if (line) { lines.push(line); line = ''; i--; continue; }
      lines.push(cut(words[i])); // one word wider than the stroke
      i = words.length;
    }
    if (line && lines.length < 3) lines.push(line);
    if (i < words.length && lines.length) lines[lines.length - 1] = cut(lines[lines.length - 1].replace(/…$/, ''));
    return { size, lines };
  };
}

export function createMenu({ onGo, onHome, getAvoid = () => null } = {}) {
  injectTokens();
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const box = (cls) => {
    const el = document.createElement('div');
    el.className = `mn ${cls}`;
    const stack = document.createElement('div');
    stack.className = 'stack';
    el.appendChild(stack);
    document.body.appendChild(el);
    return { el, stack, scale: 1, k: 1, w: 0 }; // k: 1 = full size, 0 = stepped back
  };
  const L = box('l'), R = box('r'), H = box('h');
  const fit = makeFitter();

  let sections = [];       // [{ index, title }]
  let current = -1;
  let shown = false;
  let tiltX = 0, tiltY = 0;
  let over = 0;
  let receded = false;
  const buttons = [];      // { el, side, label, index, ... }
  // (also when a word stops taking the pointer under a still cursor: no pointerleave comes then)
  const leave = (b) => { if (b.in) { b.in = false; over = Math.max(0, over - 1); } };

  function makeButton(parent, label, onClick) {
    const el = keyButton(label, { size: 'lg', onClick: (e) => {
      e.stopPropagation();
      if (e.detail) el.blur();
      onClick();
    } });
    const b = { el, side: parent, label, fontPx: 0, lines: [], away: 0, out: false, inert: false, in: false, home: null };
    el.addEventListener('pointerenter', () => { if (!b.in) { b.in = true; over++; } });
    el.addEventListener('pointerleave', () => leave(b));
    parent.stack.appendChild(el);
    return b;
  }
  const home = makeButton(H, 'Home', () => onHome?.());
  home.el.setAttribute('aria-label', 'Back to the entrance');
  home.indent = 0;

  // ---- layout: fit the words, then place the stacks clear of the player on the left ----
  const fontReady = (document.fonts?.load(`${SPACE[8]}px ${FONT}`) ?? Promise.resolve()).catch(() => {});
  let fontsOk = false;
  fontReady.then(() => { fontsOk = true; layout(); });
  onLettering(L.el, () => layout()); // Settings > Lettering: fit the words again in the new face

  function setLabel(b, text, base, maxW) {
    const { size, lines } = fit(text, base, maxW);
    b.el.setLabel(lines, { fontPx: size });
    b.el.setAttribute('aria-label', b === home ? 'Back to the entrance' : text);
  }

  function layout() {
    if (!fontsOk) return;
    const vw = innerWidth, vh = innerHeight;
    const base = Math.min(SPACE[8], Math.max(TYPE.lg, vh * 0.045));
    const maxW = Math.min(250, Math.max(140, vw * 0.17));
    for (const b of buttons) setLabel(b, b.label, base, maxW);
    setLabel(home, 'Home', base, maxW);
    // staggered: a hand-set look, not a column (divider tabs all start at the window's edge)
    const nudge = TABS ? [0] : [0, 0.3, 0.1, 0.4];
    for (const side of [L, R]) {
      side.stack.querySelectorAll('button').forEach((el, i) => {
        const px = Math.round(nudge[i % nudge.length] * base * 0.8);
        el.style.marginLeft = side === L ? `${px}px` : '';
        el.style.marginRight = side === R ? `${px}px` : '';
      });
    }

    // the home word: top-left; the left stack must start below it
    const homeBottom = vh * 0.034 + home.el.offsetHeight + 8;
    // the player's room on screen: any box with left / top / right (/ bottom); the left menu stays above it
    const raw = getAvoid();
    const avoid = raw ? { left: raw.left, top: raw.top, right: raw.right ?? raw.left + (raw.width ?? 0), width: (raw.right ?? raw.left + (raw.width ?? 0)) - raw.left } : null;
    const place = (side, avoidRect) => {
      const H0 = side.stack.offsetHeight;
      if (!H0) { side.scale = 1; return { H0: 0, c: vh / 2 }; }
      const w0 = side.stack.offsetWidth;
      side.w = w0;
      const inset = TABS ? 0 : vw * 0.018;
      const left = side === L ? inset : vw - inset - w0;
      let lo = side === L ? homeBottom : 12, hi = vh - 12;
      if (avoidRect && avoidRect.width && left < avoidRect.right + 8 && left + w0 > avoidRect.left - 8) hi = Math.min(hi, avoidRect.top - 14);
      const s = Math.min(1, Math.max(0.5, (hi - lo) / H0));
      const c = Math.min(Math.max(vh / 2, lo + (s * H0) / 2), hi - (s * H0) / 2);
      side.scale = s;
      return { H0, c };
    };
    const pl = place(L, avoid), pr = place(R, null);
    // both columns share one height and centre, so the pair reads as one composition
    const s = Math.min(L.scale, R.scale);
    L.scale = R.scale = s;
    const c = pl.H0 ? pl.c : pr.c;
    for (const [side, p] of [[L, pl], [R, pr]]) side.el.style.top = `${c - (p.H0 || 0) / 2}px`;
    apply();
  }

  function rebuild() {
    for (const b of buttons) { b.el.destroy(); b.el.remove(); }
    buttons.length = 0;
    over = 0;
    const list = sections.slice(0, PER_SIDE * 2);
    const nL = Math.min(PER_SIDE, Math.ceil(list.length / 2));
    list.forEach((sec, i) => {
      const side = i < nL ? L : R;
      const b = makeButton(side, sec.title, () => onGo?.(sec.index));
      b.index = sec.index;
      buttons.push(b);
    });
    syncCurrent();
    layout();
  }

  function syncCurrent() {
    for (const b of buttons) b.el.setCurrent(b.index === current);
    H.el.classList.toggle('show', shown && current !== -1);
  }

  // ---- tilt: turned in toward the middle of the screen, like the player's stack ----
  function apply() {
    const tx = tiltX, ty = tiltY;
    // stepped back: 0.7 size, slid a little toward the screen edge (the scale origin is already the edge)
    const back = (side) => ({ sc: side.scale * (0.7 + 0.3 * side.k), slide: (1 - side.k) * side.w * 0.07 });
    const bl = back(L), br = back(R);
    if (TABS) {
      // divider tabs stand flat against the window's edge: they only get smaller, they do not lean or slide off it
      L.stack.style.transform = `scale(${bl.sc})`;
      R.stack.style.transform = `scale(${br.sc})`;
      H.stack.style.transform = '';
      return;
    }
    L.stack.style.transform = `translateX(${-bl.slide}px) scale(${bl.sc}) rotateY(${30 + tx * 10}deg) rotateX(${-ty * 8}deg) rotateZ(${-2 - tx * 1.5}deg)`;
    R.stack.style.transform = `translateX(${br.slide}px) scale(${br.sc}) rotateY(${-30 + tx * 10}deg) rotateX(${-ty * 8}deg) rotateZ(${2 - tx * 1.5}deg)`;
    H.stack.style.transform = `rotateY(${30 + tx * 10}deg) rotateX(${-ty * 8}deg) rotateZ(${-2 - tx * 1.5}deg)`;
  }

  // keep clear of whatever the player takes up on the left (it can change size)
  let avoidSig = '';
  const sig = () => { const r = getAvoid(); return r ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right ?? r.left + r.width)}` : ''; };
  setInterval(() => { const s = sig(); if (s !== avoidSig) { avoidSig = s; layout(); } }, 400);
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });

  return {
    ready: () => fontReady,
    setSections(list) {
      const key = JSON.stringify(list.map((s) => [s.index, s.title]));
      if (key === JSON.stringify(sections.map((s) => [s.index, s.title]))) return;
      sections = list.map((s) => ({ index: s.index, title: String(s.title ?? '').trim() || 'Untitled' }));
      rebuild();
    },
    setCurrent(index) { current = index; syncCurrent(); },
    show(on, instant = false) {
      shown = on;
      for (const side of [L, R, H]) {
        if (instant) side.el.style.transition = 'none';
        if (side !== H) side.el.classList.toggle('show', on);
      }
      syncCurrent();
    },
    tilt(tx, ty) { tiltX = tx; tiltY = ty; apply(); },
    // Called every frame. `recede`: step the columns back (at a station or in flight). They come back
    // to full when the cursor is within 16% of their screen edge or over them. x01: cursor x in 0..1 or null.
    // `hold`: a held-up record's box on screen ({ l, t, r, b } px) or null; side words it overlaps (where
    // they stood when last measured by blockers()) let the cursor through to it at once, so a press on the
    // record never lands on a button. `aside`: the camera has framed the record; the words it still
    // overlaps then slide off to their edge and fade, until the record goes down.
    update(dt, x01, recede, hold = null, aside = false) {
      receded = recede;
      const ke = 1 - Math.exp(-12 * Math.min(dt, 0.2)); // ~0.25 s
      for (const side of [L, R]) {
        const near = x01 != null && (side === L ? x01 < 0.16 : x01 > 0.84);
        const full = !receded || near || over > 0;
        side.k += ((full ? 1 : 0) - side.k) * ke;
        side.el.style.setProperty('--rec', String(0.5 + 0.5 * side.k));
        side.el.classList.toggle('faded', !full); // faded words let the cursor through to the racks
      }
      for (const b of buttons) {
        // where the word sits while it is in place, measured every frame a record is up: steerClear (blockers)
        // stops measuring once the record is framed, and the side can still grow over it (cursor near the edge)
        if (!b.away) b.home = hold ? b.el.getBoundingClientRect() : null;
        const h = b.home, inert = !!hold && !!h && h.left < hold.r && h.right > hold.l && h.top < hold.b && h.bottom > hold.t;
        const out = inert && aside;
        b.out = out;
        if (inert !== b.inert) { b.inert = inert; b.el.style.pointerEvents = inert ? 'none' : ''; if (inert) leave(b); }
        b.away += ((out ? 1 : 0) - b.away) * ke;
        if (!out && b.away < 1e-3) b.away = 0;
        b.el.style.translate = b.away ? `${(b.side === L ? -1 : 1) * b.away * (h?.width ?? 0) * 1.2}px 0` : '';
        b.el.style.opacity = b.away ? String((0.5 + 0.5 * b.side.k) * (1 - b.away)) : '';
      }
      apply();
    },
    // Boxes on screen ({ l, t, r, b } px) a held-up record should keep clear of: the side words still in
    // place and the home word. Measures them now (only call it while a record is held up).
    blockers() {
      const list = [];
      const add = (r) => { if (r.width && r.height) list.push({ l: r.left, t: r.top, r: r.right, b: r.bottom }); };
      if (shown) for (const b of buttons) if (!b.away && !b.out) add((b.home = b.el.getBoundingClientRect()));
      if (H.el.classList.contains('show')) add(home.el.getBoundingClientRect());
      return list;
    },
    relayout: layout,
    get hovering() { return over > 0; },
    // for tests: where everything ended up
    rects() {
      const r = (b) => b.el.getBoundingClientRect();
      return { left: buttons.filter((b) => b.side === L).map(r), right: buttons.filter((b) => b.side === R).map(r), home: r(home) };
    },
  };
}
