// Search in the shop: the lights go down, a painted board to write on drops in, and the records that match step out of
// the dark onto ledges. The best one is already in your hand, large, with its buttons and the shelf it stands on; songs
// are on the two ledges beside it, albums, artists and playlists on the one below. Point at a record (or use the
// arrows) and it swaps into your hand; Enter plays it, Shift+Enter puts it next.
// An empty board shows what you looked for lately; one that finds nothing, what you may have meant.
// (The mini player keeps its own card: search.js. The sums are in ledges.js.)
//
//   createLedgeSearch({ music, onPlay, onNext, onOpenCollection, whereIs, onWalk, stock, onOpen })
//     onPlay(item, from)     from: where the record is on screen (suitcase receiveFromScreen)
//     onNext(item)           -> Promise<boolean>, or null when nothing is playing (then it is simply played)
//     whereIs(item)          -> onShelf()'s answer; onWalk(place) goes there
//     stock()                every record in the shop, for "did you mean"
import { setOverlayOpen } from './ui/sheet.js';
import { shortcuts } from './shortcuts.js';
import { injectTokens, prefersReducedMotion } from './ui/tokens.js';
import { cardGrain } from './ui/paper.js';
import { icon } from './ui/icons.js';
import { paintedCoverURL, coverLevel } from './coverpaint.js';
import { paintOffThread } from './coverworker.js';
import { safeArtUrl, artSizeOk, isMissingFrame } from './arturl.js';
import { settings } from './settings.js';
import { rng } from './rand.js';
import { fontReady } from './style.js';
import { arrange, near, places, rowPlaces, step, describe, byline, clock, kindWord, kindsLabel, idOf, STAGE } from './ledges.js';

const DEBOUNCE = 250;
const LATE_MS = 700;           // once one of the four answers is in, how long the others are waited for
const HOVER_MS = 90;           // passing over a record on the way to another does not pick it up
const CACHE_MAX = 60;
const COVER = 256;             // px a cover is painted at
const AT_ONCE = 5, KEPT = 60;  // covers fetched and painted at a time, and kept for when you write it again
const RECENT_KEY = 'sienna.recentSearches', RECENT = 5;
const KINDS = ['songs', 'albums', 'artists', 'playlists'];

const CSS = `
.lg { position: fixed; inset: 0; z-index: var(--sienna-z-list); overflow: hidden; visibility: hidden; opacity: 0; pointer-events: none;
  font-family: var(--sienna-font); font-weight: 700; color: var(--sienna-on-night); text-shadow: 0 2px 4px rgba(0, 0, 0, .65); user-select: none;
  background: radial-gradient(ellipse 60% 60% at 50% 45%, rgba(26, 16, 20, .66), rgba(16, 9, 13, .88));
  transition: opacity 170ms var(--sienna-ease-in), visibility 0s 170ms; }
.lg.show { visibility: visible; opacity: 1; pointer-events: auto; transition: opacity var(--sienna-dur-mid) var(--sienna-ease-out); }
/* the names of the shelves would read through the records */
body:has(.lg.show) .sl { opacity: 0; transition: opacity 170ms; }
.lg-stage { position: absolute; width: 1200px; height: 720px; }
.lg-stage > *, .lg-its > * { position: absolute; }
.lg button { font: inherit; color: inherit; background: none; border: 0; margin: 0; padding: 0; text-align: left; text-shadow: inherit; cursor: pointer; }
.lg button:focus { outline: none; }
.lg button:focus-visible { box-shadow: 0 0 0 2.5px #2b1c18, 0 0 0 5px #f0b44c; border-radius: 5px; }
.lg-pool { left: -80px; top: 28px; width: 608px; height: 568px; border-radius: 50%; opacity: .5; transition: opacity 400ms; pointer-events: none;
  background: radial-gradient(closest-side, rgba(255, 196, 110, .3), rgba(255, 190, 100, .1) 55%, transparent); }
.lg.has-hits .lg-pool { opacity: 1; }

/* the board */
.lg-board { left: 290px; top: 34px; width: 620px; box-sizing: border-box; padding: 11px 24px 13px; border-radius: 8px; display: flex; align-items: center; gap: 14px;
  background: var(--lg-strokes, none), var(--sienna-indigo); box-shadow: 0 5px 0 #181a33, 0 14px 26px rgba(0, 0, 0, .45); transform-origin: 50% -60px; }
.lg-board::before, .lg-board::after { content: ''; position: absolute; bottom: 100%; width: 3px; height: 1200px; background: #8a7156; }
.lg-board::before { left: 66px; } .lg-board::after { right: 66px; }
.lg-board > svg { flex: none; width: 32px; height: 32px; color: var(--sienna-paper); }
.lg-board input { flex: 1; min-width: 0; margin: 0; padding: 0 0 2px; border: 0; border-bottom: 2px solid rgba(248, 241, 226, .3); outline: 0; background: none;
  font: 700 44px/1.1 var(--sienna-font); color: var(--sienna-paper); caret-color: #f0b44c; text-shadow: inherit; user-select: text; }
.lg-board input::placeholder { color: #c3c2da; opacity: 1; }
.lg-board input::selection { background: #f0b44c; color: #2b2436; text-shadow: none; }
.lg .lg-rub { flex: none; min-width: 74px; padding: 8px 4px; font-size: 25px; line-height: 1; text-align: right; color: #c3c2da; }
.lg .lg-rub:hover { color: var(--sienna-paper); }
.lg.show .lg-board { animation: lg-drop 520ms cubic-bezier(.3, 1.3, .5, 1) both; }
.lg.show .lg-board.is-sway { animation: lg-sway 600ms both; }
@keyframes lg-drop { from { transform: translateY(-150px) rotate(-1.4deg); } }
@keyframes lg-sway { 20% { transform: rotate(1.6deg); } 50% { transform: rotate(-1.1deg); } 78% { transform: rotate(.5deg); } }

/* the ledges */
/* a board seen a little from above, with a rail along its front: the records stand behind the rail and lean on the wall */
.lg-ledge, .lg-rail { opacity: 0; transform: translateY(14px); pointer-events: none; transition: opacity 350ms, transform 500ms var(--sienna-ease-out); }
.lg-ledge { height: 25px; clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 11px, 100% 60px, 0 60px, 0 11px); 
  background: linear-gradient(rgba(20, 8, 4, .72), rgba(20, 8, 4, .3) 6px, rgba(20, 8, 4, .12) 11px), var(--lg-strokes, none), #96613a; }
.lg-rail { height: 16px; z-index: 20; border-radius: 2px 2px 3px 3px;
  background: linear-gradient(transparent 60%, rgba(30, 12, 4, .28)), var(--lg-strokes, none), #8a5630; box-shadow: inset 0 2px 0 #c89560, inset 0 3px 1px rgba(255, 214, 160, .18), 0 4px 0 #4b2c18, 0 -2px 4px rgba(20, 8, 4, .4), 0 14px 18px rgba(0, 0, 0, .55); }
.lg-ledge.is-out, .lg-rail.is-out { opacity: 1; transform: none; }
.lg .lg-label { left: 508px; padding: 2px 13px 4px; border-radius: 4px; font-size: 22px; line-height: 1.1; text-shadow: none; white-space: nowrap; max-width: 640px; overflow: hidden; text-overflow: ellipsis;
  color: var(--sienna-ink); background: var(--lg-grain, none), var(--sienna-kraft); box-shadow: 0 2px 0 #8d6a44; opacity: 0; transition: opacity 350ms; pointer-events: none; }
.lg-label.is-out { opacity: 1; }
.lg .lg-back { right: 28px; top: 128px; padding: 4px 8px; font-size: 24px; line-height: 1; color: #ffc766; }
.lg .lg-back:hover { color: #ffe0a6; }
.lg-back[hidden] { display: none; }

/* the records */
.lg-its { inset: 0; perspective: 1400px; pointer-events: none; transition: opacity 200ms; }
.lg.is-stale .lg-its, .lg.is-stale .lg-info { opacity: .55; }
.lg-slot { pointer-events: auto; cursor: pointer; transition: opacity 280ms; }
.lg-slot.is-gone { opacity: 0; pointer-events: none; }
.lg-gap { position: absolute; border-radius: 2px; background: var(--lg-grain, none), #5e4630; background-blend-mode: multiply; opacity: 0; transition: opacity 300ms; box-shadow: inset 0 0 0 2px rgba(0, 0, 0, .13); }
.lg-slot[data-kind="artist"] .lg-gap { border-radius: 50% 50% 3px 3px; }
.lg.has-hits .lg-slot.on .lg-gap { opacity: 1; }
.lg-t { position: absolute; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; transition: color 150ms; }
.lg-m { position: absolute; font: 400 var(--lg-small)/1.2 var(--sienna-serif); color: #d9c8a9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lg-slot.side .lg-t { font-size: 31px; line-height: 1; }
.lg-slot.side.long .lg-t { font-size: 26px; }
.lg-slot:not(.side) .lg-t { font: 700 max(19px, var(--lg-small))/1.16 var(--sienna-serif); text-align: center; }
.lg-slot:not(.side) .lg-m { text-align: center; }
.lg-slot.on .lg-t, .lg-slot:hover .lg-t { color: #ffc766; }
.lg mark { background: none; color: #ffc766; }
/* what a standing record does to the board: dark where it touches, and its shadow along the wood */
.lg-foot { position: absolute; height: 15px; border-radius: 50%; opacity: 0; transition: opacity 260ms; filter: blur(3px);
  background: radial-gradient(closest-side, rgba(12, 4, 2, .95) 55%, rgba(12, 4, 2, .5) 82%, transparent); }
.lg-slot.stands .lg-foot { opacity: 1; transition-delay: 240ms; }
.lg-rec { left: 0; top: 0; width: 300px; height: 300px; transform-origin: 50% 100%; border-radius: 3px; display: grid; place-items: center; overflow: visible; will-change: transform; z-index: 10;
  --lg-cast: 26px -10px 34px rgba(8, 2, 0, .75), 8px 0 10px rgba(8, 2, 0, .5);
  background: var(--lg-grain, none), var(--sienna-kraft); color: var(--sienna-ink); font-size: 150px; line-height: 1; text-shadow: none;
  box-shadow: var(--lg-cast); transition: transform 580ms var(--sienna-ease-out), opacity 300ms, box-shadow 400ms, z-index 0s 420ms; }
/* set down on the board: it drops, knocks once and is still */
.lg-rec.lands { transition: transform 620ms linear(0, .1 16%, .42 36%, 1 60%, .965 70%, 1 82%, .994 90%, 1), opacity 220ms, box-shadow 400ms; }
/* the light comes from above: a standing cover is darker towards its foot, and catches a little along its top edge */
.lg-rec::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; transition: opacity 400ms;
  background: linear-gradient(rgba(255, 236, 200, .16), transparent 7%, transparent 58%, rgba(18, 6, 2, .2) 84%, rgba(18, 6, 2, .62)); box-shadow: inset 0 3px 0 rgba(255, 240, 214, .28), inset -4px 0 0 rgba(18, 6, 2, .22); }
.lg-rec.artist::after { box-shadow: none; }
.lg-rec > canvas { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; }
.lg-rec.artist { border-radius: 50%; box-shadow: inset 0 0 0 17px #1d1613, 0 0 0 2px #423830, var(--lg-cast); }
.lg-rec.artist > canvas { inset: 17px; width: calc(100% - 34px); height: calc(100% - 34px); }
.lg-rec.playlist { box-shadow: 9px -7px 0 -1px #ead9b8, 10px -8px 0 0 #8d6a44, 18px -14px 0 -2px #d9b98a, var(--lg-cast); }
.lg-rec.is-big, .lg-rec.is-up { --lg-cast: 0 10px 20px rgba(0, 0, 0, .65), 0 0 0 transparent; }
.lg-rec.is-big { pointer-events: auto; cursor: pointer; z-index: 40; transition: transform 580ms var(--sienna-ease-out), opacity 300ms, box-shadow 400ms; }
.lg-rec.is-big::after { opacity: 0; }
.lg-vin { left: 78px; top: 164px; width: 254px; height: 254px; z-index: 39; border-radius: 50%; opacity: 0;
  background: radial-gradient(circle, #171210 0 2.6%, transparent 3%), conic-gradient(from 20deg, #fff0 0 8%, #fff2 13%, #fff0 19% 56%, #fff2 63%, #fff0 70%), repeating-radial-gradient(circle, #17120f 0 2px, #2e2620 2.6px 4px);
  box-shadow: 0 8px 18px rgba(0, 0, 0, .65); }
.lg-vin > canvas { position: absolute; left: 32%; top: 32%; width: 36%; height: 36%; border-radius: 50%; background: var(--sienna-kraft); box-shadow: 0 0 0 3px #0b0807; }
.lg-vin::after { content: ''; position: absolute; inset: 48.8%; border-radius: 50%; background: #171210; }

/* the one in your hand */
.lg-info { left: 70px; top: 444px; width: 400px; transition: opacity 200ms; }
.lg-info[inert] { opacity: 0; }
.lg-info h2 { margin: 0; padding-bottom: 4px; font: 700 48px/.96 var(--sienna-font); color: var(--sienna-paper); overflow-wrap: anywhere; text-wrap: balance;
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.lg-info.long h2 { font-size: 36px; }
.lg-kind { margin: 1px 0 12px; font: 400 max(21px, var(--lg-small))/1.2 var(--sienna-serif); color: #e2d2b4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lg-act { display: flex; gap: 10px; }
.lg .lg-act button { text-align: center; padding: 4px 16px 7px; border-radius: 6px; font-size: 28px; line-height: 1.15; white-space: nowrap; text-shadow: none; transition: transform 120ms, filter 120ms;
  background: var(--lg-grain, none), var(--sienna-paper-lo); color: var(--sienna-ink); box-shadow: 0 4px 0 #b29a72; }
.lg .lg-act button:first-child { padding-inline: 22px; background: var(--lg-strokes, none), var(--sienna-terracotta); color: var(--sienna-paper); box-shadow: 0 4px 0 #6b2a1c; }
.lg .lg-act button:hover { filter: brightness(1.08); } .lg .lg-act button:active { transform: translateY(3px); }
.lg .lg-act button:focus-visible { box-shadow: 0 0 0 2.5px #2b1c18, 0 0 0 5px #f0b44c; }
.lg-where { margin: 14px 0 0; font: 400 var(--lg-small)/1.25 var(--sienna-serif); color: #d9c8a9; }
.lg-where span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lg .lg-where button { padding: 0 2px 2px; font: 700 24px/1 var(--sienna-font); color: #ffc766; }
.lg .lg-where button:hover { color: #ffe0a6; }

.lg-say { left: 100px; right: 100px; top: 196px; text-align: center; opacity: 0; transition: opacity 300ms; pointer-events: none; }
.lg-say.is-out { opacity: 1; }
.lg-say b { display: block; font-size: 46px; line-height: 1.05; overflow-wrap: anywhere; }
.lg-say span { font: 400 max(21px, var(--lg-small))/1.3 var(--sienna-serif); color: #e2d2b4; }
.lg .lg-retry { left: 50%; top: 310px; transform: translateX(-50%); padding: 4px 22px 7px; border-radius: 6px; font-size: 28px; line-height: 1.15; text-shadow: none;
  background: var(--lg-strokes, none), var(--sienna-terracotta); color: var(--sienna-paper); box-shadow: 0 4px 0 #6b2a1c; }
.lg-retry[hidden] { display: none; }
.lg-keys { left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; gap: 18px; padding: 6px 16px; border-radius: 7px; background: rgba(14, 8, 12, .8); font: 400 var(--lg-small)/1.45 var(--sienna-serif); white-space: nowrap; text-shadow: none; pointer-events: none; }
.lg-keys kbd { padding: 0 8px; border-radius: 4px; background: var(--sienna-paper); color: var(--sienna-ink); font: 700 1em/1.45 var(--sienna-serif); }
.lg-toast { left: 50%; bottom: 12px; z-index: 60; transform: translate(-50%, 16px); padding: 5px 20px 8px; border-radius: 6px; background: var(--lg-grain, none), var(--sienna-paper); color: var(--sienna-indigo);
  font-size: 28px; line-height: 1.1; opacity: 0; transition: opacity 300ms, transform 300ms; white-space: nowrap; text-shadow: none; box-shadow: 0 4px 0 var(--sienna-edge); pointer-events: none; }
.lg-toast.show { opacity: 1; transform: translate(-50%, 0); }
@media (prefers-reduced-motion: reduce) { .lg *, .lg.show .lg-board { transition-duration: 1ms !important; transition-delay: 0s !important; animation: none !important; } }
`;

const el = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent?.append(e); return e; };
const button = (cls, parent, text, onClick) => { const b = el('button', cls, parent, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
const short = (t) => (t.length > 34 ? `${t.slice(0, 32).trimEnd()}…` : t);

// long dry strokes of a wide brush, for the board, the ledges and the red key
function paintStrokes() {
  const c = document.createElement('canvas');
  c.width = 420; c.height = 90;
  const g = c.getContext('2d'), r = rng(77);
  g.lineCap = 'round';
  for (let i = 0; i < 300; i++) {
    const x = r() * 420, y = r() * 90, w = 30 + r() * 130;
    g.strokeStyle = r() < 0.5 ? `rgba(255, 238, 205, ${0.02 + r() * 0.07})` : `rgba(30, 12, 20, ${0.03 + r() * 0.1})`;
    g.lineWidth = 0.6 + r() * 2;
    for (const ox of [0, -420]) { g.beginPath(); g.moveTo(x + ox, y); g.quadraticCurveTo(x + ox + w / 2, y + r() * 2 - 1, x + ox + w, y); g.stroke(); }
  }
  return c.toDataURL('image/png');
}
// As a blob: a data: url in a variable is copied into every style that uses it, and read again each time one changes.
const asBlob = async (data) => `url(${URL.createObjectURL(await (await fetch(data)).blob())})`;

// the letters you wrote, picked out in a name
function lettered(node, title, q) {
  const t = title || 'Untitled', at = q ? ` ${t}`.toLowerCase().search(new RegExp(`[^\\p{L}\\p{N}]${q.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u')) : -1;
  if (at < 0) { node.textContent = t; return; }
  node.replaceChildren(t.slice(0, at), el('mark', '', null, t.slice(at, at + q.length)), t.slice(at + q.length));
}

function loadRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter((it) => it && typeof it.title === 'string' && typeof it.kind === 'string').slice(0, RECENT) : [];
  } catch { return []; }
}

let ids = 0, openCount = 0;
export const searchOpen = () => openCount > 0;

export function createLedgeSearch({ music, onPlay, onNext = null, onOpenCollection = null, whereIs = () => null, onWalk = null, stock = () => [], onOpen = null }) {
  injectTokens();
  if (!document.getElementById('sienna-ledges')) { const s = el('style', '', document.head, CSS); s.id = 'sienna-ledges'; }
  const root = el('div', 'lg', document.body), stage = el('div', 'lg-stage', root);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Search');
  root.inert = true;
  asBlob(paintStrokes()).then((u) => root.style.setProperty('--lg-strokes', u), () => {});
  asBlob(cardGrain().slice(4, -1)).then((u) => root.style.setProperty('--lg-grain', u), () => {});
  el('div', 'lg-pool', stage);
  const ledges = [0, 1, 2, 3].map(() => el('div', 'lg-ledge', stage));
  const labels = [0, 1].map(() => el('div', 'lg-label', stage));
  const its = el('div', 'lg-its', stage), vin = el('div', 'lg-vin', its), label = el('canvas', '', vin);
  const rails = ledges.map(() => el('div', 'lg-rail', its));   // in among the records: they stand behind it
  its.setAttribute('role', 'listbox');
  its.setAttribute('aria-label', 'Search results');
  its.id = `lg-results-${++ids}`;
  const info = el('div', 'lg-info', stage), say = el('div', 'lg-say', stage);
  const sayTitle = el('b', '', say), sayText = el('span', '', say);
  say.setAttribute('role', 'status');
  const retry = button('lg-retry', stage, 'Try again', () => run());
  const back = button('lg-back', stage, 'Back', () => leaveArtist());
  const board = el('div', 'lg-board', stage);
  board.append(icon('search', { size: 32 }));
  const input = el('input', 'lg-input', board);
  Object.assign(input, { type: 'text', spellcheck: false, autocomplete: 'off', placeholder: 'What shall we look for?' });
  for (const [k, v] of Object.entries({ autocapitalize: 'off', 'aria-label': 'Search', role: 'combobox', 'aria-controls': its.id, 'aria-autocomplete': 'list', 'aria-expanded': 'false' })) input.setAttribute(k, v);
  const rub = button('lg-rub', board, 'Close', () => { if (input.value) lookFor(''); else close(); });
  const keys = el('div', 'lg-keys', stage), toast = el('div', 'lg-toast', stage);
  toast.setAttribute('role', 'status');

  // ---- what is on show ----
  // mode: 'empty' (lately) | 'looking' | 'hits' | 'none' | 'error'
  let mode = 'empty', items = [], spots = [], cur = -1, isOpen = false, opener = null;
  let seq = 0, timer = 0, shownFor = null, pendingEnter = null, artist = null, wanted = null, going = null, busy = false;
  let recent = loadRecent();
  const cache = new Map();     // what was written -> { found, all: every answer is in }
  const nodes = new Map();     // idOf(item) -> { slot, rec, ... }
  let account = 0;             // answers still on their way for the last one are not kept
  music.onAccount?.(() => { account++; cache.clear(); if (input.value.trim()) { seq++; shownFor = null; if (isOpen && !artist) run(); } recent = []; saveRecent(); if (isOpen && !input.value.trim()) run(); });   // another account: its own searches

  function saveRecent() {
    // a painted cover (data:) is not kept: it would fill the storage
    const kept = recent.map(({ kind, title, subtitle, art, browseId, play, duration }) => ({ kind, title, subtitle, art: art?.length < 2000 ? art : null, browseId, play, duration }));
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(kept)); } catch { /* not remembered */ }
  }
  function remember(item) {
    recent = [item, ...recent.filter((it) => idOf(it) !== idOf(item))].slice(0, RECENT);
    saveRecent();
  }

  // Covers: fetched a few at a time, the one in your hand first, and painted in the worker, so writing never waits.
  const pictures = new Map(), toPaint = [];
  let painting = 0;
  function picture(url) {
    const key = `${coverLevel()}|${url}`;
    if (!pictures.has(key)) {
      pictures.set(key, paintOffThread(url, COVER).then((done) => done?.bitmap ?? paintedCoverURL(url, COVER).then((src) => {
        if (!src) return null;
        const img = new Image();
        img.src = src;
        return img.decode().then(() => img, () => null);
      })));
      if (pictures.size > KEPT) pictures.delete(pictures.keys().next().value);
    }
    return pictures.get(key);
  }
  const print = (canvas, img) => {
    canvas.width = canvas.height = img ? COVER : 1;
    if (!img) return;
    const w = img.naturalWidth ?? img.width, h = img.naturalHeight ?? img.height, side = Math.min(w, h);
    canvas.getContext('2d').drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, COVER, COVER);
  };
  const wear = (n, img) => { n.img = img; print(n.art, img); if (held === n.id) print(label, img); };
  // The worker may be busy with a whole shelf: until it gets to this one, the picture is worn as it came.
  function plain(n) {
    const { art } = n.item, url = safeArtUrl(art);
    if (!url || n.img) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    img.decode().then(() => { if (n.live && !n.img && n.item.art === art && artSizeOk(img.naturalWidth, img.naturalHeight) && !isMissingFrame(img.naturalWidth, img.naturalHeight)) wear(n, img); }, () => {});
  }
  async function paintNext() {
    if (painting >= AT_ONCE || !toPaint.length) return;
    const n = toPaint.shift(), { art } = n.item;
    if (!n.live) { paintNext(); return; }
    painting++;
    const img = await picture(art);
    painting--;
    if (img && n.item.art === art) wear(n, img);
    paintNext();
  }
  const wantCover = (n) => {
    if (!n.item.art) return;
    plain(n);
    if (items[cur] && idOf(items[cur]) === n.id) toPaint.unshift(n); else toPaint.push(n);
    paintNext();
  };
  settings.on('covers', () => { for (const n of nodes.values()) wantCover(n); });

  function node(item) {
    const id = idOf(item);
    let n = nodes.get(id);
    if (n) {
      clearTimeout(n.leaving);
      n.live = true;
      if (n.item.art !== item.art) { n.item = item; wantCover(n); }
      n.item = item;
      return n;
    }
    const slot = el('div', 'lg-slot', its), rec = el('div', `lg-rec ${item.kind}`, its, [...(item.title || '?')][0].toUpperCase());
    slot.setAttribute('role', 'option');
    slot.id = `${its.id}-${++ids}`;
    slot.dataset.kind = item.kind;
    n = { id, item, slot, rec, art: el('canvas', '', rec), gap: el('span', 'lg-gap', slot), foot: el('span', 'lg-foot', slot), t: el('span', 'lg-t', slot), m: el('small', 'lg-m', slot), live: true, on: false, img: null };
    slot.classList.toggle('long', (item.title ?? '').length > 24);
    const mine = n;
    slot.addEventListener('click', () => {
      const i = items.findIndex((it) => idOf(it) === mine.id);
      if (i < 0) return;
      if (mode !== 'hits') lookFor(items[i].title, items[i]);
      else if (i === cur) play();
      else pick(i);
    });
    rec.addEventListener('click', () => { if (rec.classList.contains('is-big')) play(); });
    nodes.set(id, n);
    print(n.art, null);
    return n;
  }
  // x, y: its top left corner, size: its side; it turns about the middle of its foot. rx tips its top away from you, ry turns it
  const at3d = (x, y, z, size, r = 0, rx = 0, ry = 0) => `translate3d(${x + size / 2 - 150}px, ${y + size - 300}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotate(${r}deg) scale(${size / 300})`;
  const put = (e, x, y, w, h) => { e.style.left = `${x}px`; e.style.top = `${y}px`; if (w != null) e.style.width = `${w}px`; if (h != null) e.style.height = `${h}px`; };

  function draw() {
    const hits = mode === 'hits', q = hits && !artist ? input.value.trim() : '';
    const songs = hits ? items.filter((it) => it.kind === 'song').length : 0, others = items.length - songs;
    spots = hits ? places(songs, others) : rowPlaces(items.length);
    root.classList.toggle('has-hits', hits);
    const S = STAGE, ledge = (k, x, y, w, out) => {   // y: where the records' feet are, just behind the rail
      put(ledges[k], x, y - 14, w);
      put(rails[k], x, y - 4, w);
      for (const e of [ledges[k], rails[k]]) e.classList.toggle('is-out', !!out);
    };
    ledge(0, S.ledge.x, S.songs.y[0] + S.songs.size, S.ledge.w, hits && songs > 0);
    ledge(1, S.ledge.x, S.songs.y[1] + S.songs.size, S.ledge.w, hits && songs > 2);
    ledge(2, S.ledge.x, S.others.y + S.others.size, S.ledge.w, hits && others > 0);
    const wide = Math.max(items.length, 3) * S.row.w + 40;
    ledge(3, (S.w - wide) / 2, S.row.y + S.row.size, wide, !hits && items.length);
    labels[0].style.top = `${S.songs.y[0] - 32}px`;
    labels[1].style.top = `${S.others.y - 33}px`;
    labels[0].classList.toggle('is-out', songs > 0);
    labels[1].classList.toggle('is-out', hits && others > 0);
    if (songs) labels[0].textContent = artist ? `Songs by ${artist.item.title}` : 'Songs';
    if (hits && others) labels[1].textContent = artist ? `Records by ${artist.item.title}` : kindsLabel(items);
    back.hidden = !artist;

    const here = new Set(items.map(idOf));
    for (const n of nodes.values()) {
      if (here.has(n.id) || !n.live) continue;
      n.live = false;
      n.slot.classList.add('is-gone');
      n.slot.classList.remove('on');
      n.slot.removeAttribute('aria-selected');
      n.slot.classList.remove('stands');
      n.rec.classList.remove('is-big', 'is-up', 'lands');
      n.rec.style.transitionDelay = '0s';
      n.rec.style.opacity = 0;
      if (n.on) n.rec.style.transform = at3d(n.p.x, n.p.y - 34, 60, n.p.size, 3, -8);   // lifted off, not dropped through the board
      n.on = false;
      n.leaving = setTimeout(() => { n.slot.remove(); n.rec.remove(); nodes.delete(n.id); }, 600);
    }
    // newcomers are held over their places, then set down one after another
    const all = items.map(node), fresh = all.filter((n) => !n.on);
    fresh.forEach((n) => {
      const p = spots[all.indexOf(n)];
      n.rec.style.transition = n.slot.style.transition = 'none';
      n.rec.style.transform = at3d(p.x, p.y - 58, 90, p.size, -5, -16);
      n.rec.style.opacity = n.slot.style.opacity = 0;
    });
    if (fresh.length) void its.offsetWidth;
    fresh.forEach((n) => { n.rec.style.transition = n.slot.style.transition = ''; n.rec.classList.add('lands'); if (!n.img) wantCover(n); });
    items.forEach((item, i) => {
      const n = all[i], p = spots[i], { slot, rec } = n, big = hits && i === cur, lift = !hits && i === cur, wait = n.on ? 0 : i * 45;
      slot.classList.remove('is-gone');
      slot.classList.toggle('side', p.side);
      slot.classList.toggle('on', i === cur);
      slot.setAttribute('aria-selected', String(i === cur));
      slot.setAttribute('aria-label', [item.title, describe(item)].join(', '));
      put(slot, p.side ? p.x : p.x - (p.w - p.size) / 2, p.y, p.w, p.side ? p.size : p.size + 92);
      const x0 = p.side ? 0 : (p.w - p.size) / 2, round = item.kind === 'artist' ? p.size * 0.27 : -7;
      put(n.foot, x0 + round, p.size - 12, p.size - round * 2 + (round < 0 ? 6 : 0));   // (a round one touches only in the middle)
      slot.classList.toggle('stands', !big && !lift);
      put(n.gap, p.side ? 0 : (p.w - p.size) / 2, 6, p.size, p.size - 6);
      lettered(n.t, item.title, q);
      if (p.side) {
        const x = p.size + 20;
        put(n.t, x, -3, p.w - x);
        n.m.textContent = [clock(item.duration), byline(item)].filter(Boolean).join('  ');
        n.m.style.cssText = `left:${x}px;width:${p.w - x}px;bottom:15px`;
      } else {
        put(n.t, 0, p.size + 26, p.w);
        n.m.textContent = hits ? '' : kindWord(item);
        n.m.style.cssText = `left:0;width:${p.w}px;top:${p.size + 70}px`;
      }
      slot.style.transitionDelay = `${wait ? wait + 100 : 0}ms`;
      slot.style.opacity = '';
      rec.style.transitionDelay = `${wait}ms`;
      rec.style.opacity = 1;
      if (n.on) rec.classList.remove('lands');
      rec.classList.toggle('is-big', big);
      rec.classList.toggle('is-up', lift);
      // each leans on the wall by itself: no two quite alike, but every foot flat on the board
      const by = (i * 37) % 5 - 2;
      rec.style.transform = big ? at3d(S.big.x, S.big.y, 0, S.big.size, -1.2) : lift ? at3d(p.x, p.y - 18, 40, p.size, -2) : at3d(p.x + by, p.y, 0, p.size, 0, 9 + by, by * 2.5);
      n.on = true;
      n.p = p;
    });
    const now = items[cur];
    if (now) input.setAttribute('aria-activedescendant', nodes.get(idOf(now)).slot.id); else input.removeAttribute('aria-activedescendant');
  }

  // the record in your hand: its disc, name, buttons and shelf
  let held = null;
  function hold() {
    const item = mode === 'hits' ? items[cur] : null;
    info.inert = !item;
    if (!item) { held = null; vin.getAnimations().forEach((a) => a.cancel()); return; }
    if (held === idOf(item)) return;
    held = idOf(item);
    // the buttons are made anew: one that has the keyboard hands it on (to its like, or back to the writing)
    const had = info.contains(document.activeElement) ? document.activeElement.textContent : null;
    const n = nodes.get(held);
    print(label, n.img);
    vin.getAnimations().forEach((a) => a.cancel());
    const inside = 'translateX(0) rotate(-50deg)';
    vin.animate([{ transform: inside, opacity: 0 }, { transform: inside, opacity: 0, offset: 0.44 }, { transform: inside, opacity: 1, offset: 0.46 }, { transform: 'translateX(78px)', opacity: 1 }],
      { duration: prefersReducedMotion() ? 1 : 1000, easing: 'cubic-bezier(.3,.6,.25,1)', fill: 'both' });
    info.classList.toggle('long', (item.title ?? '').length > 20);
    info.replaceChildren();
    el('h2', '', info, item.title || 'Untitled');
    el('p', 'lg-kind', info, describe(item));
    const act = el('div', 'lg-act', info);
    button('', act, item.kind === 'artist' ? 'Play mix' : 'Play', () => play());
    if (item.kind !== 'artist' && onNext) button('', act, 'Play next', () => next());
    if (item.kind === 'artist' ? item.browseId : item.kind !== 'song' && onOpenCollection) button('', act, 'Open', () => open1(item));
    const place = whereIs(item);
    if (place) {
      const where = el('div', 'lg-where', info);
      el('span', '', where, place.exact ? `On the “${place.title}” shelf.` : `${place.item.title} is on the “${place.title}” shelf.`);
      if (onWalk) button('', where, 'Walk there', () => { remember(item); close(); onWalk(place); });
    }
    if (had !== null) ([...info.querySelectorAll('button')].find((b) => b.textContent === had) ?? input).focus({ preventScroll: true });
  }
  function pick(i) {
    if (i === cur || !items[i] || going) return;
    cur = i;
    draw();
    hold();
  }

  function words(title = '', text = '') {
    if (title) { sayTitle.textContent = title; sayText.textContent = text; }   // (on its way out it keeps its words)
    say.classList.toggle('is-out', !!title);
  }
  function hint(list) {
    keys.replaceChildren(...list.map(([k, what]) => { const s = el('span'); el('kbd', '', s, k); s.append(` ${what}`); return s; }));
  }
  function show(next, list = [], best = -1) {
    const was = mode;
    mode = next;
    items = list;
    cur = best;
    root.classList.remove('is-stale');
    retry.hidden = mode !== 'error';
    rub.textContent = input.value ? 'Rub out' : 'Close';
    const q = short(input.value.trim());
    if (mode === 'empty') words(items.length ? 'Left on the counter' : 'Write a name', items.length ? 'What you looked for lately. Pick one up, or start writing.' : 'A song, an album, an artist or a playlist: all at once.');
    else if (mode === 'looking') words('Looking…');
    else if (mode === 'error') words('Could not reach YouTube Music', 'Check the connection, then try again.');
    else if (mode === 'none') words(`Nothing on the shelves for “${q}”`, items.length ? 'Did you mean one of these?' : 'Check the spelling, or write a little less.');
    else words();
    if (mode === 'none' && was !== 'none' && !prefersReducedMotion()) { board.classList.remove('is-sway'); void board.offsetWidth; board.classList.add('is-sway'); }
    hint(mode === 'hits' ? [['↑ ↓ ← →', 'swap'], ['Enter', 'play'], ...(onNext ? [['Shift Enter', 'play next']] : []), ['Esc', artist ? 'back' : 'close']]
      : items.length ? [['← →', 'choose'], ['Enter', 'look it up'], ['Esc', 'close']] : [['Esc', 'close']]);
    input.setAttribute('aria-expanded', String(items.length > 0));
    held = null;
    draw();
    hold();
  }

  // ---- looking ----
  function showFound(q, found) {
    const { songs, others, best } = arrange(found, q);
    const all = [...songs, ...others], same = shownFor === q && cur >= 0 ? all.findIndex((it) => idOf(it) === idOf(items[cur])) : -1;
    const asked = wanted ? all.findIndex((it) => idOf(it) === wanted) : -1;
    shownFor = q;
    if (!all.length) show('none', near(q, stock()));
    else show('hits', all, same >= 0 ? same : asked >= 0 ? asked : all.indexOf(best));
    const enter = pendingEnter;
    pendingEnter = null;
    if (enter && mode === 'hits') (enter === 'next' ? next : play)();
  }
  async function run() {
    clearTimeout(timer);
    timer = 0;
    artist = null;
    const q = input.value.trim(), mine = ++seq;
    if (!q) { shownFor = null; pendingEnter = null; show('empty', recent); return; }
    const kept = cache.get(q);
    if (kept) { showFound(q, kept); return; }
    if (mode === 'hits') root.classList.add('is-stale'); else show('looking');
    const found = {}, whose = account;
    let failed = 0, first = null, out = false;
    const some = new Promise((r) => { first = r; });
    const asks = KINDS.map((kind) => Promise.resolve().then(() => music.search(q, kind)).then((list) => {
      found[kind] = list ?? [];
      if (found[kind].length) setTimeout(first, LATE_MS);
    }, () => { failed++; }).then(() => { if (out && mine === seq && isOpen && !artist && !going) showFound(q, found); }));   // a late one takes its place on the ledge
    await Promise.race([Promise.all(asks), some]);
    if (mine === seq && isOpen) {
      if (failed === KINDS.length) { pendingEnter = null; shownFor = null; show('error'); }
      else showFound(q, found);
      out = true;
    }
    await Promise.all(asks);
    if (!failed && whose === account) {
      cache.set(q, found);
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    }
  }
  function lookFor(text, item = null) {
    input.value = text;
    wanted = item ? idOf(item) : null;
    run();
    input.focus({ preventScroll: true });
  }
  input.addEventListener('input', () => {
    if (going) return;
    wanted = pendingEnter = null;
    clearTimeout(timer);
    rub.textContent = input.value ? 'Rub out' : 'Close';
    if (!input.value.trim() || cache.has(input.value.trim())) { run(); return; }
    seq++;
    if (artist) artist = null;
    if (mode === 'hits') root.classList.add('is-stale');
    timer = setTimeout(run, DEBOUNCE);
  });

  // ---- an artist's own records ----
  async function openArtist(item) {
    if (busy) return;
    const mine = ++seq, from = { items, cur };
    busy = true;
    root.classList.add('is-stale');
    const res = await music.artistSongs(item.browseId).catch(() => null);
    busy = false;
    if (mine !== seq || !isOpen) return;
    const list = res?.items ?? [];
    const songs = list.filter((it) => it.kind === 'song').slice(0, 4), others = list.filter((it) => it.kind !== 'song').slice(0, 6);
    if (!songs.length && !others.length) { root.classList.remove('is-stale'); tell(`Could not open ${short(item.title)}`); return; }
    artist = { item, from };
    show('hits', [...songs, ...others], 0);
  }
  function leaveArtist() {
    if (!artist) return;
    seq++;
    const { from } = artist;
    artist = null;
    show('hits', from.items, from.cur);
    input.focus({ preventScroll: true });
  }
  const open1 = (item) => {
    remember(item);
    if (item.kind === 'artist') { openArtist(item); return; }
    close();
    onOpenCollection(item);
  };

  // ---- playing ----
  let toastTimer = 0;
  function tell(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 1900);
  }
  // An artist plays as their mix (or from their best-known song), an album known only by its page from its first song.
  async function playable(item) {
    if (item.kind === 'artist') {
      const res = await music.artistSongs(item.browseId);
      const first1 = res?.items?.find((it) => it.play?.videoId);
      return res?.mix ? { ...item, play: res.mix } : first1 ?? null;
    }
    if (item.play?.videoId || item.play?.playlistId) return item;
    return (await music.albumSongs(item))?.[0] ?? null;
  }
  // The record slides out of its sleeve and goes to the suitcase, which is where the shop takes over.
  async function play() {
    const item = items[cur];
    if (mode !== 'hits' || !item || going || busy) return;
    const mine = (going = {});
    const ready = playable(item).catch(() => null);
    let slid = null;
    if (!prefersReducedMotion()) {
      const now = getComputedStyle(vin).transform;
      vin.getAnimations().forEach((a) => a.cancel());
      slid = vin.animate([{ transform: now === 'none' ? 'translateX(0)' : now, opacity: 1 }, { transform: `translateX(${STAGE.big.size * 0.95}px) rotate(60deg)`, opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'both' });
    }
    const [what] = await Promise.all([ready, slid?.finished.catch(() => {})]);
    if (going !== mine) return;
    going = null;
    if (!what) { held = null; hold(); tell(`Could not play ${short(item.title)}`); return; }
    const box = vin.getBoundingClientRect();
    remember(item);
    vin.getAnimations().forEach((a) => a.cancel());
    close();
    onPlay({ ...what, art: what.art || item.art }, { rect: { left: box.left, top: box.top, width: box.width, height: box.height }, yaw: 0, pitch: 0, instant: !slid });
  }
  async function next() {
    const item = items[cur];
    if (mode !== 'hits' || !item || going || busy || !onNext) return;
    if (item.kind === 'artist') { play(); return; }
    const done = onNext(item);
    if (!done) { play(); return; }           // nothing is playing: next is now
    busy = true;
    const ok = await Promise.resolve(done).catch(() => false);
    busy = false;
    if (ok) remember(item);
    if (isOpen) tell(ok ? `${short(item.title)} plays next` : `Could not put ${short(item.title)} next`);
  }

  // ---- hands ----
  input.addEventListener('blur', () => { if (isOpen) setTimeout(() => { if (isOpen && document.hasFocus() && !root.contains(document.activeElement)) input.focus({ preventScroll: true }); }, 0); });
  root.addEventListener('mousedown', (e) => { if (e.target !== input) e.preventDefault(); });   // the board keeps the keyboard
  root.addEventListener('click', (e) => { if (e.target === root || e.target === stage) close(); });
  // Only a hand that moves picks a record up: one that stepped up under a resting cursor stays where it is.
  let hx = null, hy = null, over = null, hover = 0;
  root.addEventListener('pointermove', (e) => {
    const still = hx === null || (Math.abs(e.clientX - hx) < 2 && Math.abs(e.clientY - hy) < 2);
    if (hx !== null && still) return;
    hx = e.clientX; hy = e.clientY;
    if (still) return;
    const slot = e.target.closest?.('.lg-slot') ?? null;
    if (slot === over) return;
    over = slot;
    clearTimeout(hover);
    if (slot) hover = setTimeout(() => { if (isOpen && over === slot) pick(items.findIndex((it) => nodes.get(idOf(it))?.slot === slot)); }, mode === 'hits' ? HOVER_MS : 0);
  });

  function onKey(e) {
    const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
    const go = plain && !e.shiftKey && { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (e.isComposing) return;               // the arrows and Enter are the input method's
    if (going) { e.preventDefault(); if (e.key === 'Escape') { going = null; held = null; hold(); } return; }
    if (go) {
      e.preventDefault();
      clearTimeout(hover);
      if (!root.classList.contains('is-stale')) pick(step(spots, cur, ...go));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (artist) leaveArtist(); else close();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const all = [input, ...info.inert ? [] : info.querySelectorAll('button'), ...[retry, back].filter((b) => !b.hidden), rub];
      all[(all.indexOf(document.activeElement) + (e.shiftKey ? -1 : 1) + all.length) % all.length].focus({ preventScroll: true });
    } else if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      if (e.repeat) return;
      const q = input.value.trim();
      if (!q || mode === 'none') { if (items[cur]) lookFor(items[cur].title, items[cur]); else if (q && q !== shownFor) { pendingEnter = 'play'; run(); } }
      else if (artist || (shownFor === q && mode === 'hits')) (e.shiftKey ? next : play)();
      else {                                 // not there yet: it plays as soon as it is
        pendingEnter = e.shiftKey ? 'next' : 'play';
        if (timer) run();
      }
    }
  }
  addEventListener('keydown', (e) => {
    if (!shortcuts.recording && shortcuts.matches('search', e)) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) (isOpen ? close : open)();
    } else if (isOpen) {
      e.stopPropagation();                   // nothing reaches the shop while it is open
      onKey(e);
    }
  }, true);
  for (const type of ['keyup', 'keypress']) root.addEventListener(type, (e) => e.stopPropagation());

  function fit() {
    const k = Math.min(innerWidth / STAGE.w, innerHeight / STAGE.h);
    stage.style.zoom = k;                    // (not a transform: the lettering stays crisp)
    stage.style.left = `${(innerWidth / k - STAGE.w) / 2}px`;
    stage.style.top = `${Math.min(60, (innerHeight / k - STAGE.h) / 2)}px`;
    root.style.setProperty('--lg-small', `${Math.max(18, 13 / k).toFixed(1)}px`);
  }
  addEventListener('resize', () => { if (isOpen) fit(); });

  function open() {
    if (isOpen) return;
    isOpen = true;
    openCount++;
    onOpen?.();
    opener = document.activeElement;
    fit();
    hx = over = null;
    board.classList.remove('is-sway');
    root.inert = false;
    root.classList.add('show');
    setOverlayOpen(root, true);
    input.focus({ preventScroll: true });
    input.select();
    run();
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    openCount--;
    seq++;
    clearTimeout(timer);
    clearTimeout(hover);
    clearTimeout(toastTimer);
    going = pendingEnter = artist = null;
    busy = false;
    setOverlayOpen(root, false);
    root.classList.remove('show');
    toast.classList.remove('show');
    input.setAttribute('aria-expanded', 'false');
    input.blur();
    root.inert = true;
    if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    opener = null;
  }

  const params = new URLSearchParams(location.search);
  if (params.has('search')) { input.value = params.get('search'); open(); }
  return {
    el: root, open, close, toggle: () => (isOpen ? close() : open()), isOpen: () => isOpen, ready: () => fontReady,
    get state() { return { mode, artist: artist?.item.title ?? null, stale: root.classList.contains('is-stale'), items: items.map((it) => `${it.kind}: ${it.title}`), held: items[cur]?.title ?? null, spots }; },   // for checks
  };
}
