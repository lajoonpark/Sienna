// The shop's navigation: the names of the shelves in plain lettering down the right side of the picture. One click
// on a name and you walk there. Home first, then the shelves; Whole shop (the roof comes off, src/roof-map.js),
// Restock and Settings under them.
//   in the hall   every name shows
//   at a rack     the names fade to small brush marks at the edge, so the records have the room; bringing the
//                 cursor to that edge brings them back. The marks take no clicks: a record under them still does
//
//   const menu = createShelfList({ canvas, onGo, onHome })
//   menu.setSections([{ index, title }]) / setCurrent(index) / show(on)
//   menu.update(atRack)                      every frame (cheap: it only touches the page when something changed)
//   menu.onTool = (id) => ...                'roof' | 'restock' | 'settings' pressed
//   menu.setTool('restock', { label, hot })  Restock's progress on its name
//   menu.box / blockers() / rects()
// still: for screenshots, nothing fades or lingers.
// canvas: the shop's picture. The cursor calls the names back only from there, never from a sheet over it.
import { injectTokens } from './tokens.js';
import { icon } from './icons.js';
import { fontReady } from '../style.js';

const AT_HOME = -1;
const EDGE = 46;          // px from the right edge that call the names back at a rack
const DWELL = 90;         // ...once the cursor has stayed that long (ms): on its way out of the window it does not count
const LINGER = 260;       // ms after the cursor leaves the names before they fade
const ARRIVE = 1100;      // ms the names stay after setting off, so you see which one lit up
const TOOLS = [
  { id: 'roof', label: 'Whole shop', icon: 'roof', describe: 'See every shelf from above' },
  { id: 'restock', label: 'Restock', icon: 'restock', describe: 'Refresh shelves from YouTube Music' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const CSS = `
.sl { --sl-row: 44px; --sl-w: min(360px, 34vw); position: fixed; right: 0; top: 0; bottom: 0; width: var(--sl-w);
  z-index: var(--sienna-z-chrome); display: flex; flex-direction: column; justify-content: center;
  box-sizing: border-box; padding: 0 clamp(20px, 2.8vw, 40px) 0 0; pointer-events: none; user-select: none;
  font-family: var(--sienna-font); color: #fbf3e2; opacity: 0; visibility: hidden;
  transition: opacity 320ms var(--sienna-ease-out), visibility 0s 320ms; }
.sl.show { opacity: 1; visibility: visible; transition: opacity 320ms var(--sienna-ease-out); }
/* the evening side of the picture: what the names are read against */
.sl::before { content: ''; position: absolute; inset: 0 0 0 -220px; pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(26, 16, 14, .34) 42%, rgba(26, 16, 14, .78) 82%);
  transition: opacity 340ms var(--sienna-ease-out); }
.sl-shelves, .sl-tools { position: relative; display: flex; flex-direction: column; align-items: flex-end; }
.sl-tools { margin-top: calc(var(--sl-row) * .42); }
.sl button { position: relative; display: flex; align-items: center; justify-content: flex-end; gap: 14px;
  box-sizing: border-box; max-width: 100%; height: var(--sl-row); margin: 0; padding: 0 0 0 26px; border: 0; background: none;
  color: inherit; font: 700 calc(var(--sl-row) * .73)/1 var(--sienna-font); text-align: right; white-space: nowrap;
  cursor: pointer; pointer-events: auto; -webkit-tap-highlight-color: transparent; }
.sl button:focus { outline: none; }
.sl-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; padding: .12em .1em .16em .1em; border-radius: 5px;
  text-shadow: 0 1px 9px rgba(20, 10, 8, .65); transition: opacity 260ms, transform 340ms var(--sienna-ease-out), color 140ms; }
/* the brush mark at the edge: out of sight beside a name, all that is left of it at a rack */
.sl-mark { flex: none; width: 0; height: 5px; margin-left: -14px; border-radius: 4px 7px 3px 6px; background: #fbf3e2; opacity: 0;
  box-shadow: 0 1px 5px rgba(20, 10, 8, .6);
  transition: width 340ms var(--sienna-ease-out), margin 340ms var(--sienna-ease-out), opacity 260ms, background 200ms; }
.sl button:hover .sl-name, .sl button:focus-visible .sl-name { transform: translateX(-7px); color: #ffd487; }
.sl button:focus-visible .sl-name { box-shadow: 0 0 0 2.5px #ffd487; }
.sl [aria-current] .sl-name { color: #ffb48a; }
.sl [aria-current] .sl-mark { width: 24px; margin-left: 0; opacity: 1; background: #e2714f; }
.sl-tools button { height: calc(var(--sl-row) * .8); gap: 9px; font-size: calc(var(--sl-row) * .56); color: #efdfc4; }
.sl-tools .ui-icon { flex: none; width: 1em; height: 1em; filter: drop-shadow(0 1px 4px rgba(20, 10, 8, .6)); transition: opacity 260ms; }
.sl-tools .is-hot .sl-name { color: #ffb48a; }
.sl.rest::before { opacity: 0; }
.sl.rest button { pointer-events: none; }
.sl.rest .sl-name { opacity: 0; transform: translateX(16px); }
.sl.rest .sl-mark { width: 17px; margin-left: 0; opacity: .82; }
.sl.rest [aria-current] .sl-mark { width: 32px; opacity: 1; }
.sl.rest .ui-icon { opacity: 0; }
.sl.still, .sl.still *, .sl.still::before { transition: none !important; }
`;

export function createShelfList({ canvas, onGo, onHome, still = false } = {}) {
  injectTokens();
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const root = document.createElement('nav');
  root.className = still ? 'sl still' : 'sl';
  root.setAttribute('aria-label', 'Shelves');
  const shelvesEl = root.appendChild(Object.assign(document.createElement('div'), { className: 'sl-shelves' }));
  const toolsEl = root.appendChild(Object.assign(document.createElement('div'), { className: 'sl-tools' }));
  document.body.appendChild(root);

  let sections = [], rows = [];
  let current = AT_HOME, shown = false, atRack = false, resting = false;
  let called = false;        // the cursor (or a key) has brought the names back at a rack
  let dismissed = false;     // a name was just pressed: they fade although the cursor is still there
  let holdUntil = 0, dwell = 0, linger = 0, box = null;
  let onTool = null, onLayout = null;

  function makeButton(label, press) {
    const b = document.createElement('button');
    b.type = 'button';
    const name = b.appendChild(Object.assign(document.createElement('span'), { className: 'sl-name', textContent: label }));
    b.addEventListener('click', (e) => {
      // a press with the mouse lets go of the focus again, so Space and the arrows stay the player's
      if (e.detail) b.blur();
      press();
    });
    return { el: b, name };
  }
  const mark = (b) => b.el.appendChild(Object.assign(document.createElement('i'), { className: 'sl-mark' }));

  const tools = TOOLS.map((def) => {
    const b = makeButton(def.label, () => onTool?.(def.id));
    b.el.dataset.tool = def.id;
    b.el.prepend(icon(def.icon, { size: 20 }));
    if (def.describe) b.el.setAttribute('aria-description', def.describe);
    toolsEl.appendChild(b.el);
    return { ...def, ...b };
  });

  function rebuild() {
    shelvesEl.textContent = '';
    rows = [{ index: AT_HOME, title: 'Home' }, ...sections].map(({ index, title }) => {
      const b = makeButton(title, () => {
        if (index !== current) { called = false; dismissed = true; holdUntil = performance.now() + ARRIVE; }
        if (index === AT_HOME) onHome?.(); else onGo?.(index);
      });
      b.el.dataset.index = index;
      if (index === AT_HOME) b.el.setAttribute('aria-description', 'Back to the entrance');
      mark(b);
      shelvesEl.appendChild(b.el);
      return { ...b, index, title };
    });
    layout();
    sync();
  }

  // Every row fits the window's height; a name too long for the column is set smaller, and only then cut short.
  function layout() {
    const units = rows.length + 0.42 + TOOLS.length * 0.8;
    const row = Math.max(22, Math.min(46, (innerHeight - 128) / units));
    root.style.setProperty('--sl-row', `${row.toFixed(2)}px`);
    for (const r of rows) r.name.style.fontSize = '';
    const over = rows.map((r) => r.name.scrollWidth / Math.max(1, r.name.clientWidth));   // read all, then write
    rows.forEach((r, i) => {
      if (over[i] > 1.001) r.name.style.fontSize = `${(100 * Math.max(0.66, 0.97 / over[i])).toFixed(1)}%`;
      r.el.title = over[i] > 1.47 ? r.title : '';
    });
    measure();
    onLayout?.();
  }
  function measure() {
    const all = [...rows, ...tools].map((r) => r.el.getBoundingClientRect());
    box = all.length ? { left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: innerWidth, bottom: Math.max(...all.map((r) => r.bottom)) } : null;
  }
  function sync() {
    for (const r of rows) {
      if (r.index === current) r.el.setAttribute('aria-current', 'location'); else r.el.removeAttribute('aria-current');
    }
  }

  // ---- the cursor at the edge ----
  const clearTimers = () => { clearTimeout(dwell); clearTimeout(linger); dwell = linger = 0; };
  addEventListener('pointermove', (e) => {
    if (!shown || !box) return;
    if (dismissed && e.clientX < innerWidth - EDGE && !root.contains(e.target)) dismissed = false;
    const inRows = e.clientY > box.top - 30 && e.clientY < box.bottom + 30;
    if (called) {
      const on = e.clientX > box.left - 24 && inRows;
      if (on) { clearTimeout(linger); linger = 0; }
      else linger ||= setTimeout(() => { linger = 0; called = false; }, LINGER);
      return;
    }
    const near = !dismissed && !e.buttons && e.target === canvas && e.clientX > innerWidth - EDGE && inRows;
    if (!near) { clearTimeout(dwell); dwell = 0; }
    else dwell ||= setTimeout(() => { dwell = 0; called = true; }, DWELL);
  });
  document.addEventListener('pointerleave', () => { clearTimers(); called = false; dismissed = false; });
  root.addEventListener('focusin', () => { if (root.querySelector(':focus-visible')) called = true; });
  root.addEventListener('focusout', (e) => { if (!root.contains(e.relatedTarget)) called = false; });
  addEventListener('resize', layout);
  const ready = fontReady.then(layout);

  rebuild();
  return {
    ready: () => ready,
    setSections(list) {
      const next = list.map((s) => ({ index: s.index, title: String(s.title ?? '').trim() || 'Untitled' }));
      if (JSON.stringify(next) === JSON.stringify(sections)) return;
      sections = next;
      rebuild();
    },
    setCurrent(index) {
      if (index !== current && !still) holdUntil = performance.now() + ARRIVE;   // (Tab walks too: show where to)
      current = index;
      sync();
    },
    show(on) {
      if (on === shown) return;
      shown = on;
      root.classList.toggle('show', on);
      if (on) layout();
    },
    update(rack) {
      atRack = rack;
      const rest = atRack && !called && performance.now() >= holdUntil;
      if (rest !== resting) { resting = rest; root.classList.toggle('rest', rest); }
    },
    set onTool(fn) { onTool = fn; },
    set onLayout(fn) { onLayout = fn; },
    setTool(id, { label, hot = false } = {}) {
      const t = tools.find((x) => x.id === id);
      if (!t) return;
      t.name.textContent = label ?? t.label;
      t.el.classList.toggle('is-hot', hot);
    },
    relayout: layout,
    // what stands over the picture: nothing once the names have faded (for a held-up record, and the checks)
    blockers: () => (shown && !resting && box ? [{ l: box.left, t: box.top, r: box.right, b: box.bottom }] : []),
    get resting() { return resting; },
    get box() { return box; },   // the names' box on screen (CSS px) while they show
    // for checks: every name on screen (CSS px), top to bottom
    rects() {
      const of = (r, more) => { const q = r.name.getBoundingClientRect(); return { label: r.name.textContent, left: q.left, right: q.right, top: q.top, bottom: q.bottom, cut: r.name.scrollWidth > r.name.clientWidth + 1, ...more }; };
      return {
        names: rows.map((r) => of(r, { index: r.index, current: r.index === current })),
        tools: tools.map((t) => of(t, { id: t.id })),
        box,
      };
    },
  };
}
