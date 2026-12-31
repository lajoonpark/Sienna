// The album gatefold. Press an album or a playlist on any rack and its sleeve comes off the shelf, stops in
// front of you and opens on its spine: the record waits in its pocket on the left, the songs are printed on
// the right. Point at a song and the record edges out of the pocket; press it and the record goes to the
// suitcase (that song plays, then the album carries on from there, inside its own playlist) while the sleeve
// folds shut and goes back to its place on the rack.
//
//   createSpread({ camera, music, onPlay }) -> spread
//     spread.open(album, sleeve)   sleeve: the rack's Sleeve it comes off (racks/common.js), or null (search):
//                                  then it comes up from below. The songs come from music.albumSongs
//     spread.prefetch(album)       fetch ahead (on hover), so the page is printed by the time it opens
//     spread.close({ away })       shut it and send it home; away: its rack is no longer in front of you
//     spread.isOpen, spread.loaded (its songs are in), spread.busy (something still moving), spread.hovered
//     onPlay(item, from, cover)    item: a song, or the album itself; from: where the record is on screen
//                                  (suitcase receiveFromScreen); cover: its label
// It is made of DOM boxes in CSS 3D, not of meshes: the lettering has to be as crisp as print, a playlist has
// to scroll, and a reader has to find its way round. The CSS perspective is the camera's own lens, so the
// sleeve that lifts off the rack is on screen exactly where the painted one was (gatefold.js has the sums).
import * as THREE from 'three';
import { safeArtUrl } from './arturl.js';
import { getCover, springTo } from './racks/common.js';
import { injectTokens, prefersReducedMotion } from './ui/tokens.js';
import { cardGrain } from './ui/paper.js';
import { injectCrateCss, renderHints } from './ui/crate.js';
import { injectVeilCss } from './ui/veil.js';
import { keyButton } from './ui/key.js';
import { inkButton, stamp } from './ui/inputs.js';
import { icon } from './ui/icons.js';
import { smoothWheel } from './ui/smooth-scroll.js';
import { setOverlayOpen, sheetOpen } from './ui/sheet.js';
import { filterCollectionSongs } from './collection-filter.js';
import { boardColour, byLine, countText, cssPose, eyeDistance, gateLayout, gateTargets, mixPose, poseMatrix, rowAir, songBy, timeText } from './gatefold.js';

const FLY_W = 11.5, OPEN_W = 7.8, OPEN_Z = 0.86;   // springs: the flight, and the hinge (a leaf of card: it swings a hair past)
const HINGE = 176;                      // degrees; not quite flat, so the left leaf still stands off the table
const BACK = 0.62;                      // it stands back by this share of a page while the leaf swings past you
const PEEK_MS = 230;                    // the record leaving its pocket before the suitcase takes it
const FIND_FROM = 16;                   // this many songs get a line to find one in
const FIRST_ROWS = 40;                  // printed at once; the rest once it has opened

const CSS = `
.gf { position: fixed; inset: 0; z-index: var(--sienna-z-list); overflow: hidden; color: var(--sienna-ink);
  -webkit-user-select: none; user-select: none; --gf-air: 5px; }
.gf:focus, .gf-list:focus { outline: none; }
.gf-veil { position: absolute; inset: 0; opacity: 0; transition: opacity 420ms var(--sienna-ease-out); }
.gf.is-open .gf-veil { opacity: 1; }
.gf:not(.is-open) { pointer-events: none; }
.gf:not(.is-open, .is-played) .gf-face { pointer-events: auto; cursor: pointer; }
.gf.is-played .gf-face { pointer-events: none; }
.gf-scene { position: absolute; inset: 0; pointer-events: none; transform-style: flat; }
.gf-book { position: absolute; width: var(--gf-page); height: var(--gf-page); transform-style: preserve-3d; }
.gf.is-moving .gf-book, .gf.is-moving .gf-front { will-change: transform; }
.gf-leaf { position: absolute; inset: 0; transform-style: preserve-3d; --th: 6px; }
.gf-front { transform-origin: 0 50% 0; }
.gf-face { position: absolute; inset: 0; backface-visibility: hidden; border-radius: 1px 3px 3px 1px; }
.gf-face::after { content: ''; position: absolute; inset: 0; border-radius: inherit; background: #1a0f16; opacity: var(--shade, 0); pointer-events: none; }
.gf-cover { transform: translateZ(var(--th)); overflow: hidden; background: var(--sienna-paper-lo); }
.gf-cover canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.gf-back-side { transform: rotateY(180deg) translateZ(var(--th)); background: var(--sienna-kraft) var(--sienna-grain); }
.gf-edge { position: absolute; background: var(--sienna-edge); }
.gf-edge.t, .gf-edge.b { left: 0; right: 0; height: var(--th); }
.gf-edge.t { top: 0; transform-origin: 50% 0; transform: rotateX(90deg); }
.gf-edge.b { bottom: 0; transform-origin: 50% 100%; transform: rotateX(-90deg); }
.gf-edge.r { top: 0; bottom: 0; right: 0; width: var(--th); transform-origin: 100% 50%; transform: rotateY(90deg); }
.gf-back .gf-edges { position: absolute; inset: 0; transform-style: preserve-3d; transform: translateZ(calc(-1 * var(--th))); }
.gf-front .gf-edges { position: absolute; inset: 0; transform-style: preserve-3d; }
.gf-spine { position: absolute; top: 0; bottom: 0; left: -6px; width: 12px; background: var(--gf-spine, var(--sienna-edge)); }
.gf-shadow { position: absolute; inset: 0; transform: translateZ(-16px); border-radius: 6px; pointer-events: none;
  box-shadow: 0 26px 54px rgba(12, 5, 8, 0.6), 0 8px 16px rgba(12, 5, 8, 0.42); }
.gf-shadow.wide { left: -100%; }

/* ---- the left leaf: the record in its pocket ---- */
.gf-inside { transform: rotateY(180deg); border-radius: 3px 1px 1px 3px; background: var(--gf-board); pointer-events: auto; }
.gf-wash, .gf-wash canvas { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; overflow: hidden; }
.gf-wash canvas { opacity: 0.42; mix-blend-mode: soft-light; }
.gf-wash::before { content: ''; position: absolute; inset: 0; background: var(--sienna-grain); mix-blend-mode: soft-light; opacity: 0.8; }
.gf-wash::after { content: ''; position: absolute; inset: 0;
  background: linear-gradient(to left, rgba(10, 4, 8, 0.5), rgba(10, 4, 8, 0.12) 5%, transparent 13%),
    radial-gradient(120% 90% at 30% 0%, rgba(255, 236, 206, 0.13), transparent 60%); }
.gf-disc { position: absolute; left: 22%; top: 6.5%; width: 56%; aspect-ratio: 1; border-radius: 50%; border: 0; padding: 0; background: none;
  box-shadow: 0 8px 18px rgba(8, 3, 6, 0.5); transition: translate 420ms cubic-bezier(0.3, 1.32, 0.45, 1); }
.gf-disc.is-out { translate: 0 -11%; }
.gf-disc.is-going { translate: 0 -74%; transition: translate ${PEEK_MS}ms cubic-bezier(0.5, 0, 0.7, 0.6); }
/* handed over: the shop's own record is behind the leaf until that has swung clear, so this one stays a moment */
.gf-disc.is-gone { translate: 0 -74%; opacity: 0; transition: opacity 120ms 70ms linear; }
.gf-grooves { position: absolute; inset: 0; border-radius: 50%; display: grid; place-items: center;
  transition: rotate 700ms var(--sienna-ease-out);
  background: radial-gradient(circle, transparent 0 62%, rgba(255, 236, 214, 0.05) 62.4% 63%, transparent 63.4% 80%, rgba(255, 236, 214, 0.05) 80.4% 81%, transparent 81.4%),
    repeating-radial-gradient(circle, #221a1a 0 1.6px, #352a29 1.6px 2.6px); }
.gf-grooves canvas { width: 37%; height: 37%; border-radius: 50%; box-shadow: 0 0 0 1.5px rgba(10, 5, 8, 0.7); }
.gf-grooves::after { content: ''; position: absolute; width: 3.4%; aspect-ratio: 1; border-radius: 50%; background: #120d12; }
.gf-sheen { position: absolute; inset: 0; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255, 238, 218, 0.2);
  background: conic-gradient(from 20deg, transparent 0 8%, rgba(255, 236, 214, 0.22) 14%, transparent 21% 58%, rgba(255, 236, 214, 0.16) 65%, transparent 73%);
  mask-image: radial-gradient(circle, transparent 0 19%, #000 19.5%); }
.gf-pocket { position: absolute; left: 19%; top: 18.5%; width: 62%; aspect-ratio: 1; background: var(--sienna-paper-lo);
  box-shadow: 0 -3px 9px rgba(8, 3, 6, 0.42), 0 7px 16px rgba(8, 3, 6, 0.4); border-radius: 2px; }
.gf-pocket canvas { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; }
/* the thumb cut in the pocket's mouth is only a lit lip: the card is thick enough to catch the light */
.gf-pocket::before { content: ''; position: absolute; inset: 0 0 auto; height: 2px; z-index: 1; background: rgba(255, 244, 222, 0.55); }
.gf-name { position: absolute; left: 7%; right: 7%; top: 82.4%; bottom: 2.4%; display: flex; flex-direction: column; justify-content: center;
  text-align: center; color: var(--sienna-on-night); text-shadow: 0 1px 4px rgba(8, 3, 6, 0.6); }
.gf-name h2 { margin: 0; font: 700 var(--gf-title)/0.98 var(--sienna-font); display: -webkit-box; -webkit-box-orient: vertical;
  -webkit-line-clamp: 2; overflow: hidden; padding: 0 .15em .06em; text-wrap: balance; }
.gf-name h2.is-long { font-size: calc(var(--gf-title) * 0.72); }
.gf-name p { margin: 2px 0 0; font: italic var(--sienna-text-sm)/1.25 var(--sienna-serif); color: var(--sienna-on-night-2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---- the right leaf: the songs ---- */
.gf-page { display: flex; flex-direction: column; box-sizing: border-box; padding: 16px 12px 8px 30px; pointer-events: auto;
  background: linear-gradient(to right, rgba(70, 42, 24, 0.34), rgba(70, 42, 24, 0.1) 3.5%, transparent 10%), var(--sienna-grain), var(--sienna-paper); }
.gf-top { flex: none; display: flex; align-items: center; gap: var(--sienna-space-2); padding: 0 4px 0 0; }
.gf-top .ui-stamp { margin-left: auto; flex: none; }
.gf-line { flex: none; display: flex; align-items: center; gap: var(--sienna-space-3); margin: 8px 6px 0 0; min-height: 28px;
  padding-bottom: 4px; border-bottom: 2px solid var(--sienna-indigo); font: var(--sienna-text-sm)/1.3 var(--sienna-serif); color: var(--sienna-ink-2); }
.gf-count { flex: none; }
.gf-find { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: flex-end; gap: 5px; color: var(--sienna-indigo); }
.gf-find input { width: min(100%, 168px); min-width: 0; box-sizing: border-box; border: 0; border-radius: 5px; padding: 2px 8px 3px; background: var(--sienna-paper-lo);
  box-shadow: inset 0 1px 2px rgba(84, 58, 32, 0.28); font: var(--sienna-text-sm)/1.3 var(--sienna-serif); color: var(--sienna-ink); outline: 0; caret-color: var(--sienna-terracotta); }
.gf-find input:focus { box-shadow: inset 0 1px 2px rgba(84, 58, 32, 0.28), 0 0 0 2px var(--sienna-terracotta); }
.gf-find input::placeholder { color: var(--sienna-ink-3); opacity: 1; }
.gf-scroll { position: relative; flex: 1; min-height: 0; }
.gf-list { position: absolute; inset: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 3px 6px 14px 0;
  scrollbar-width: thin; scrollbar-color: var(--sienna-scroll-thumb) transparent; }
/* the page runs on: its foot fades while there is more below */
.gf-scroll.has-more .gf-list { mask-image: linear-gradient(to bottom, #000 calc(100% - 38px), transparent calc(100% - 2px)); }
.gf-row { position: relative; display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; column-gap: 10px; align-items: baseline;
  padding: var(--gf-air) 8px calc(var(--gf-air) + 1px) 0; border-bottom: 1px solid rgba(43, 36, 54, 0.12); cursor: pointer; color: var(--sienna-ink);
  content-visibility: auto; contain-intrinsic-size: auto calc(var(--gf-row) * 1.07 + 2 * var(--gf-air) + 2px); }
.gf-row[hidden] { display: none; }
.gf-n, .gf-len { font: var(--sienna-text-sm)/1 var(--sienna-serif); font-variant-numeric: lining-nums tabular-nums; color: var(--sienna-ink-3); }
.gf-n { text-align: right; }
.gf-t { font: 700 var(--gf-row)/1.02 var(--sienna-font); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  overflow: hidden; overflow-wrap: anywhere; padding-bottom: .05em; }
.gf-a { font: var(--sienna-text-xs)/1.2 var(--sienna-serif); color: var(--sienna-ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.gf-row.is-now { color: var(--sienna-indigo); }
.gf-row.is-now .gf-n { font-size: var(--sienna-text-md); color: var(--sienna-indigo); }
.gf-row.is-on { color: var(--sienna-terracotta); background: rgba(166, 68, 47, 0.09); border-radius: 4px; }
.gf-row.is-on :is(.gf-n, .gf-len) { color: var(--sienna-terracotta); }
.gf-list.is-keys:focus .gf-row.is-on { box-shadow: inset 0 0 0 2px var(--sienna-terracotta); }
.gf-note { display: grid; gap: var(--sienna-space-3); justify-items: center; align-content: center; height: 78%; text-align: center; padding: 0 var(--sienna-space-5);
  font: var(--gf-row)/1.15 var(--sienna-font); color: var(--sienna-ink-2); }
.gf-note small { font: var(--sienna-text-sm)/1.4 var(--sienna-serif); }
.gf-ghost { height: calc(var(--gf-row) * 1.07 + 2 * var(--gf-air) + 1px); border-bottom: 1px solid rgba(43, 36, 54, 0.12); display: flex; align-items: center; padding-left: 40px;
  animation: gf-wait 1.3s ease-in-out infinite alternate; }
.gf-ghost::before { content: ''; width: var(--w); height: 9px; border-radius: 5px; background: rgba(43, 36, 54, 0.13); }
@keyframes gf-wait { from { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) { .gf-ghost { animation: none; } }
.gf-hints { position: absolute; left: 0; right: 0; opacity: 0; transition: opacity var(--sienna-dur-mid) var(--sienna-ease-out); pointer-events: none; }
.gf.is-open.is-still .gf-hints { opacity: 1; }
.gf.is-calm { opacity: 0; transition: opacity 160ms; } .gf.is-calm.is-open { opacity: 1; }
`;

const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; parent?.append(e); return e; };
let ids = 0;

export function createSpread({ camera, music, onPlay }) {
  // playlistId -> { songs: Promise<songs>, at }. Kept as long as the main process keeps its own answer
  // (LIST_TTL_MS in electron/ytm.cjs), then asked for again: a playlist you add songs to is not stuck
  // at what it held when it was first opened.
  const cache = new Map();
  const CACHE_MS = 10 * 60 * 1000, CACHE_MAX = 60;
  music.onAccount?.(() => cache.clear());   // another account: its own playlists
  let st = null;            // the album in front of you
  const leaving = new Set();                // ones still on their way home
  let frame = 0, at = 0;
  let nowId = music.state?.videoId ?? null;

  const keyOf = (album) => album?.play?.playlistId ?? album?.browseId ?? null;
  function fetchSongs(album) {
    const k = keyOf(album);
    if (!k || !music.albumSongs) return Promise.resolve([]);
    const hit = cache.get(k);
    if (hit && performance.now() - hit.at < CACHE_MS) return hit.songs;
    const entry = { songs: Promise.resolve(music.albumSongs(album)).then((s) => s ?? [], () => []), at: performance.now() };
    cache.delete(k);
    cache.set(k, entry);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);   // the oldest goes
    entry.songs.then((s) => { if (!s.length && cache.get(k) === entry) cache.delete(k); }); // try again next time
    return entry.songs;
  }

  function injectCss() {
    injectTokens(); injectCrateCss(); injectVeilCss(); cardGrain();
    if (document.getElementById('sienna-gatefold')) return;
    const style = el('style'); style.id = 'sienna-gatefold'; style.textContent = CSS; document.head.append(style);
  }

  // The cover as the rack shows it (the same painted picture), on every face that carries it. The 512 px one is
  // in already for a record that was under the cursor; otherwise the faces fill in when it lands.
  function dress(sp) {
    const big = getCover(sp.album.art, 512), small = getCover(sp.album.art);   // (only the small ones know their colour)
    let painted = false;
    const paint = (src = big.tex.image) => {
      if (sp.gone || !(src?.width > 1)) return;
      const k = Math.min(src.width, src.height), x = (src.width - k) / 2, y = (src.height - k) / 2;
      for (const c of sp.covers) c.getContext('2d').drawImage(src, x, y, k, k, 0, 0, c.width, c.height);
      tint();
    };
    const tint = () => {
      sp.root.style.setProperty('--gf-board', boardColour(small.color));
      if (small.color) sp.root.style.setProperty('--gf-spine', `#${small.color.getHexString()}`);
    };
    paint();
    // not painted yet: the plain picture until it is, rather than a blank sleeve
    const url = safeArtUrl(sp.album.art);
    if (url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { if (!painted) paint(img); };
      img.src = url;
    }
    big.loaded.then(() => { painted = true; paint(); });
    small.loaded.then(() => { if (painted) paint(); else tint(); });
    sp.label = null;
  }
  // the record's label shows the song you are pointing at, in a playlist whose songs have covers of their own
  function labelFor(sp, song) {
    const art = song?.art && song.art !== sp.album.art ? song.art : null;
    if (sp.label === art) return;
    sp.label = art;
    clearTimeout(sp.labelTimer); clearTimeout(sp.goneTimer);
    sp.labelTimer = setTimeout(() => {
      const c = getCover(art ?? sp.album.art, art ? 256 : 512);
      const put = () => {
        if (sp.gone || sp.label !== art) return;
        // (a 256 px cover's canvas is let go of once it is on the GPU, see slim() in racks/common.js)
        const img = c.tex.image?.width > 1 ? c : getCover(art ?? sp.album.art, 512);
        const draw = () => { if (!sp.gone && sp.label === art && img.tex.image?.width > 1) sp.disc.label.getContext('2d').drawImage(img.tex.image, 0, 0, 128, 128); };
        if (img === c) draw(); else img.loaded.then(draw);
      };
      c.loaded.then(put);
    }, 90);
  }

  // ---- building one ----
  function build(album) {
    injectCss();
    const id = `gf-${++ids}`, sp = { album, songs: null, shown: [], rows: [], sel: -1, covers: [], fly: 0, open: 0, want: true, still: false, gone: false, turns: 0 };
    const root = sp.root = el('div', 'gf');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', `${id}-name`);
    const veil = el('div', 'gf-veil sienna-veil', root);
    veil.addEventListener('pointerdown', (e) => { e.preventDefault(); close(); });
    // caught on its way home, it turns round and opens again (whatever part of it you press)
    root.addEventListener('click', (e) => { if (leaving.has(sp)) { e.stopPropagation(); open(album); } }, true);
    const scene = sp.scene = el('div', 'gf-scene', root);
    const book = sp.book = el('div', 'gf-book', scene);
    const face = (cls, parent) => el('div', `gf-face ${cls}`, parent);
    const cover = (parent, px) => { const c = el('canvas', '', parent); c.width = c.height = px; sp.covers.push(c); return c; };
    const edges = (leaf) => { const g = el('div', 'gf-edges', leaf); for (const k of ['t', 'b', 'r']) el('div', `gf-edge ${k}`, g); };
    sp.shadow = [el('div', 'gf-shadow', book), el('div', 'gf-shadow wide', book)];
    sp.spine = el('div', 'gf-spine', book);

    const back = el('div', 'gf-leaf gf-back', book);
    face('gf-back-side', back); edges(back);
    const page = sp.page = face('gf-page', back);

    const front = sp.front = el('div', 'gf-leaf gf-front', book);
    edges(front);
    sp.cover = face('gf-cover', front); cover(sp.cover, 512);
    const inside = sp.inside = face('gf-inside', front);
    cover(el('div', 'gf-wash', inside), 24);   // the cover's own light and dark, far out of focus
    const disc = el('div', 'gf-disc', inside); disc.setAttribute('aria-hidden', 'true');
    const grooves = el('div', 'gf-grooves', disc), label = cover(grooves, 128);
    el('div', 'gf-sheen', disc);
    sp.disc = { el: disc, grooves, label };
    cover(el('div', 'gf-pocket', inside), 512);
    const name = el('div', 'gf-name', inside), h = el('h2', '', name);
    h.id = `${id}-name`; h.textContent = album.title || 'Untitled';
    h.classList.toggle('is-long', h.textContent.length > 22);
    const by = byLine(album);
    if (by) el('p', '', name).textContent = by;

    const top = el('div', 'gf-top', page);
    const tracks = album.kind === 'playlist' ? 'Play all' : 'Play the album';
    sp.playKey = keyButton(tracks, { tone: 'hot', icon: 'play', onClick: () => pick(sp, null) });
    sp.shuffleKey = inkButton('Shuffle', { size: 'sm', icon: 'shuffle', disabled: true, onClick: () => shuffle(sp) });
    top.append(sp.playKey, sp.shuffleKey, stamp('close', { label: 'Close', tooltip: 'Close (Esc)', tooltipPos: 'bottom', onClick: () => close() }));
    const line = el('div', 'gf-line', page);
    sp.count = el('div', 'gf-count', line); sp.count.setAttribute('role', 'status'); sp.count.textContent = 'reading the sleeve…';
    sp.find = el('label', 'gf-find', line); sp.find.hidden = true; sp.find.style.display = 'none';
    sp.find.append(icon('search', { size: 18 }));
    const input = sp.input = el('input', '', sp.find);
    input.type = 'text'; input.placeholder = 'find a song'; input.setAttribute('aria-label', 'Find a song'); input.spellcheck = false; input.autocomplete = 'off';
    input.addEventListener('input', () => filter(sp));
    sp.scroll = el('div', 'gf-scroll', page);
    const list = sp.list = el('div', 'gf-list', sp.scroll);
    list.id = `${id}-songs`; list.tabIndex = 0; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Songs'); list.setAttribute('aria-busy', 'true');
    sp.stopScroll = smoothWheel(list);
    const more = () => sp.scroll.classList.toggle('has-more', list.scrollTop + list.clientHeight < list.scrollHeight - 12);
    sp.more = more;
    list.addEventListener('scroll', more, { passive: true });
    // the cursor chooses only when it really moves: a list scrolling under it, or the page swinging in, does not
    let cx = null, cy = null;
    list.addEventListener('pointermove', (e) => {
      const moved = cx !== null && (e.clientX !== cx || e.clientY !== cy), r = moved && e.target.closest?.('.gf-row');
      cx = e.clientX; cy = e.clientY;
      if (r) select(sp, +r.dataset.i, false);
    });
    list.addEventListener('pointerleave', () => { if (document.activeElement !== input && !sp.byKeys) select(sp, -1, false); });
    list.addEventListener('click', (e) => { const r = e.target.closest?.('.gf-row'); if (r) pick(sp, sp.songs[+r.dataset.i]); });
    inside.addEventListener('click', (e) => { if (e.target.closest('.gf-pocket, .gf-disc')) pick(sp, sp.songs?.[sp.sel] ?? null); });

    const hints = sp.hints = el('div', 'gf-hints', root);
    renderHints(el('div', 'crate-hints', hints), [['↑ ↓', 'choose'], ['Enter', 'play'], ['Esc', 'close']]);
    return sp;
  }

  function place(sp) {
    const w = innerWidth, h = innerHeight, L = gateLayout(w, h);
    sp.L = L;
    sp.eye = eyeDistance(camera.fov, h);
    const s = sp.root.style;
    s.setProperty('--gf-page', `${L.page}px`); s.setProperty('--gf-row', `${L.row}px`); s.setProperty('--gf-title', `${L.title}px`);
    sp.scene.style.perspective = `${sp.eye}px`;
    sp.scene.style.perspectiveOrigin = `${w / 2}px ${h / 2}px`;
    sp.book.style.left = `${L.left}px`; sp.book.style.top = `${L.top}px`;
    sp.hints.style.top = `${L.top + L.page + 16}px`;
    // the page's own place, from the middle of the window
    sp.mid = { x: L.left + L.page / 2 - w / 2, y: L.top + L.page / 2 - h / 2 };
    air(sp); sp.more();
    draw(sp);
  }

  // ---- the songs ----
  const air = (sp) => sp.root.style.setProperty('--gf-air', `${rowAir(sp.L, sp.songs?.length)}px`);
  function print(sp, songs) {
    sp.songs = songs;
    sp.list.setAttribute('aria-busy', 'false');
    sp.list.replaceChildren();
    sp.rows = [];
    if (!songs.length) {
      sp.count.textContent = 'no track list';
      const note = el('div', 'gf-note', sp.list);
      note.append('The songs on this one would not load', Object.assign(el('small'), { textContent: 'You can still put it on.' }),
        inkButton('Try again', { size: 'sm', onClick: () => load(sp) }));
      return;
    }
    sp.count.textContent = countText(songs);
    sp.shuffleKey.setDisabled(songs.length < 2);
    if (songs.length >= FIND_FROM) { sp.find.hidden = false; sp.find.style.display = ''; }
    air(sp);
    addRows(sp, FIRST_ROWS);
    markNow(sp);
    sp.shown = songs.map((_, i) => i);
    sp.more();
    if (sp.still) finishRows(sp);
    // the song that is playing is on this record: open at it
    const now = songs.findIndex((s) => s.play?.videoId === nowId);
    if (now > 0) { finishRows(sp); requestAnimationFrame(() => { if (!sp.gone) sp.rows[now]?.scrollIntoView({ block: 'center' }); }); }
  }
  function addRows(sp, upTo) {
    const f = document.createDocumentFragment();
    for (let i = sp.rows.length; i < Math.min(upTo, sp.songs.length); i++) {
      const s = sp.songs[i], row = el('div', 'gf-row', f), n = el('div', 'gf-n', row), words = el('div', '', row), len = timeText(s.duration), by = songBy(s, sp.album);
      row.id = `${sp.list.id}-${i}`; row.dataset.i = i; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', 'false');
      row.setAttribute('aria-posinset', i + 1); row.setAttribute('aria-setsize', sp.songs.length);
      n.textContent = i + 1;
      el('div', 'gf-t', words).textContent = s.title || 'Untitled';
      if (by) el('div', 'gf-a', words).textContent = by;
      el('div', 'gf-len', row).textContent = len;
      sp.rows.push(row);
    }
    sp.list.append(f);
  }
  const finishRows = (sp) => { if (sp.songs && sp.rows.length < sp.songs.length) { addRows(sp, Infinity); markNow(sp); sp.more(); } };
  function markNow(sp) {
    sp.rows.forEach((row, i) => {
      const on = sp.songs[i].play?.videoId === nowId && !!nowId;
      if (row.classList.contains('is-now') === on) return;
      row.classList.toggle('is-now', on);
      row.firstChild.textContent = on ? '♪' : i + 1;
      if (on) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
    });
  }
  function filter(sp) {
    finishRows(sp);
    const keep = new Set(filterCollectionSongs(sp.songs, sp.input.value));
    sp.shown = [];
    sp.songs.forEach((s, i) => { const on = keep.has(s); sp.rows[i].hidden = !on; if (on) sp.shown.push(i); });
    sp.count.textContent = sp.input.value.trim() ? `${sp.shown.length} of ${sp.songs.length}` : countText(sp.songs);
    sp.list.scrollTop = 0;
    sp.byKeys = true;
    select(sp, sp.input.value.trim() ? sp.shown[0] ?? -1 : -1, false);
    sp.more();
  }
  // i: the song pointed at (-1 none). The record edges out of its pocket and turns a little under each new one.
  function select(sp, i, scroll) {
    if (sp.sel === i || sp.picking) return;
    const was = sp.rows[sp.sel], row = sp.rows[i];
    was?.classList.remove('is-on'); was?.setAttribute('aria-selected', 'false');
    sp.sel = row ? i : -1;
    sp.list.classList.toggle('is-keys', !!sp.byKeys);
    sp.disc.el.classList.toggle('is-out', !!row);
    labelFor(sp, row ? sp.songs[i] : null);
    if (!row) { sp.list.removeAttribute('aria-activedescendant'); return; }
    row.classList.add('is-on'); row.setAttribute('aria-selected', 'true');
    sp.list.setAttribute('aria-activedescendant', row.id);
    sp.disc.grooves.style.rotate = `${(sp.turns += 34)}deg`;
    if (scroll) { sp.stopScroll(); row.scrollIntoView({ block: 'nearest' }); }
  }
  function step(sp, by) {
    if (!sp.songs?.length) return;
    finishRows(sp);
    const here = sp.shown.indexOf(sp.sel), last = sp.shown.length - 1;
    const to = here < 0 ? (by > 0 ? 0 : last) : Math.max(0, Math.min(last, here + by));
    sp.byKeys = true;
    if (sp.shown[to] !== undefined) select(sp, sp.shown[to], true);
  }

  // ---- open, play, close ----
  async function load(sp) {
    sp.count.textContent = 'reading the sleeve…'; sp.list.setAttribute('aria-busy', 'true');
    sp.list.replaceChildren(...[46, 58, 34, 62, 41, 52].map((w, i) => {   // lines waiting for their songs
      const g = el('div', 'gf-ghost');
      g.style.setProperty('--w', `${w}%`); g.style.animationDelay = `${i * 110}ms`;
      return g;
    }));
    const songs = await fetchSongs(sp.album);
    if (!sp.gone) print(sp, songs);
  }

  // where the sleeve hangs now, in CSS 3D; null: nowhere you can see
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
  function rackPose(sp) {
    const mesh = sp.sleeve?.mesh;
    if (!mesh?.parent || sp.away) return null;
    camera.updateWorldMatrix(true, false); mesh.updateWorldMatrix(true, false);
    _m.copy(camera.matrixWorld).invert().multiply(mesh.matrixWorld).decompose(_p, _q, _s);
    return _p.z < -0.25 ? cssPose({ p: _p, q: _q, size: sp.sleeve.size * _s.x }, sp.L.page, sp.eye) : null;
  }
  // with no rack to come from or go to, it comes up out of the dark below, lying back
  const belowPose = (sp) => ({ x: 0, y: innerHeight * 0.86, z: -sp.eye * 0.35, q: { x: Math.sin(0.55), y: 0, z: 0, w: Math.cos(0.55) } });

  function draw(sp) {
    const { page } = sp.L, f = sp.fly, o = Math.max(0, sp.open), shut = 1 - Math.min(1, o);
    // open, the fold is in the middle of the window; shut, the sleeve is
    const rest = { x: sp.mid.x - (page / 2) * shut, y: sp.mid.y, z: 0, q: { x: 0, y: 0, z: 0, w: 1 } };
    const p = f > 0.9995 ? rest : mixPose(sp.home, rest, f);
    p.z -= Math.sin(Math.PI * Math.min(1, o)) * page * BACK;
    p.x -= sp.mid.x; p.y -= sp.mid.y;            // the box is laid out where it rests
    sp.book.style.transform = f > 0.9995 && shut < 0.0005 ? 'none' : poseMatrix(p);
    sp.front.style.transform = `rotateY(${(-HINGE * o).toFixed(3)}deg)`;
    sp.spine.style.transform = `translateZ(${(6 * shut - 6).toFixed(2)}px) rotateY(${(-90 * shut).toFixed(2)}deg)`;
    // light: each face darkens as it turns away from you, and the leaf shades the page as it swings over it
    const turn = Math.sin((Math.min(1, o) * Math.PI));
    // (near the rack, the light of the shop is on it: a painted sleeve is that much darker than a bright page)
    sp.cover.style.setProperty('--shade', (0.5 * Math.min(1, o * 2) + 0.2 * Math.max(0, 1 - f * 2.5)).toFixed(3));
    sp.inside.style.setProperty('--shade', (0.55 * shut).toFixed(3));
    sp.page.style.setProperty('--shade', (0.42 * shut + 0.1 * turn).toFixed(3));
    sp.shadow[0].style.opacity = (f * Math.max(0, 1 - o * 1.8)).toFixed(3);
    sp.shadow[1].style.opacity = (f * Math.max(0, o * 1.8 - 0.8)).toFixed(3);
    // over the last of the way home the painted sleeve on the rack takes its place again
    const seen = sp.want ? (sp.fromRack ? 1 : Math.min(1, f * 7)) : Math.min(1, f / 0.09);
    sp.book.style.opacity = seen < 1 ? seen.toFixed(3) : '';
    if (!sp.want && sp.sleeve && f < 0.09) sp.sleeve.away = false;
  }

  function advance(sp, dt) {
    const go = gateTargets(sp.want, sp.fly, sp.open);
    springTo(sp, 'fly', go.fly, dt, FLY_W, 1, 0);
    springTo(sp, 'open', go.open, dt, sp.want ? OPEN_W : OPEN_W * 1.15, sp.want ? OPEN_Z : 1, 0);
    if (!sp.want) {     // home is wherever the sleeve hangs by now
      const to = rackPose(sp) ?? belowPose(sp);
      sp.home = sp.fly > 0.98 ? to : mixPose(sp.home, to, 1 - Math.exp(-12 * dt));
    }
    const there = sp.want && Math.abs(1 - sp.fly) < 6e-4 && Math.abs(1 - sp.open) < 6e-4 && Math.abs(sp.openV) < 0.01;
    if (there) { sp.fly = sp.open = 1; sp.flyV = sp.openV = 0; }
    setStill(sp, there);
    draw(sp);
    if (!sp.want && sp.fly < 0.006) remove(sp);
  }
  function setStill(sp, on) {
    if (sp.still === on) return;
    sp.still = on;
    sp.root.classList.toggle('is-still', on); sp.root.classList.toggle('is-moving', !on);
    if (on) finishRows(sp);
  }
  function tick(now) {
    const dt = Math.min(0.045, Math.max(0, (now - at) / 1000));
    at = now; frame = 0;
    for (const sp of [...leaving, ...(st ? [st] : [])]) if (!sp.still && !sp.frozen) advance(sp, dt);
    run();
  }
  function run() {
    if (frame || ![...leaving, st].some((sp) => sp && !sp.still && !sp.frozen)) return;
    if (performance.now() - at > 200) at = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function remove(sp) {
    if (sp.gone) return;
    sp.gone = true; sp.still = true;
    if (sp.sleeve) sp.sleeve.away = false;
    clearTimeout(sp.labelTimer);
    leaving.delete(sp);
    sp.stopScroll();
    sp.root.remove();
  }

  function open(album, sleeve = null) {
    if (st && keyOf(st.album) === keyOf(album)) return;
    // pressed again while it is still going home: it turns round
    const back = [...leaving].find((sp) => keyOf(sp.album) === keyOf(album) && !sp.away && !sp.picking);
    close();
    if (back) {
      leaving.delete(back);
      clearTimeout(back.goneTimer); back.still = false;
      back.want = true; if (back.sleeve) back.sleeve.away = true;
      st = back;
    } else {
      const sp = st = build(album);
      sp.sleeve = sleeve;
      document.body.append(sp.root);
      sp.home = { x: 0, y: 0, z: 0, q: { x: 0, y: 0, z: 0, w: 1 } };
      place(sp);
      const from = rackPose(sp);
      sp.fromRack = !!from;
      sp.home = from ?? belowPose(sp);
      if (sleeve) sleeve.away = true;       // the painted one is off the rack (racks/common.js)
      dress(sp);
      load(sp);
      if (prefersReducedMotion()) { sp.fly = sp.open = 1; sp.root.classList.add('is-calm'); }
      draw(sp);
      void sp.root.offsetWidth;             // so the lights go down from up
      sp.root.classList.add('is-moving');
    }
    st.opener = document.activeElement;
    st.root.classList.add('is-open');
    setOverlayOpen(api, true);
    st.list.focus({ preventScroll: true });
    if (st.fly === 1 && st.open === 1) setStill(st, true);
    run();
  }

  function close({ away = false } = {}) {
    if (away) for (const sp of leaving) sp.away = true;
    if (!st) return;
    const sp = st;
    if (sp.picking?.hand) sp.picking.hand();    // it was on its way out of the pocket: off it goes
    if (st !== sp) return;                       // (which closed it)
    st = null;
    sp.want = false; sp.away = away; sp.frozen = false;
    sp.root.classList.remove('is-open');
    if (sp.root.contains(document.activeElement)) { document.activeElement.blur(); if (sp.opener !== document.body) sp.opener?.focus?.({ preventScroll: true }); }
    setOverlayOpen(api, false);
    if (prefersReducedMotion()) { if (sp.sleeve) sp.sleeve.away = false; sp.goneTimer = setTimeout(() => remove(sp), 170); sp.still = true; leaving.add(sp); return; }
    setStill(sp, false);
    leaving.add(sp);
    run();
  }

  // song null: the whole album, from the top
  function pick(sp, song, extra = null) {
    if (sp !== st || sp.picking) return;
    // (an album known only by its page, as search finds them, has nothing to play itself: from its first song)
    const base = song ?? (sp.album.play?.videoId || sp.album.play?.playlistId ? sp.album : sp.songs[0] ?? sp.album), item = extra ? { ...base, play: { ...(base.play ?? {}), ...extra } } : base;
    const cover = getCover(item.art || sp.album.art, 512).tex; // the platter shows the song's own cover
    let done = false;
    const hand = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const box = sp.disc.el.getBoundingClientRect(), r = { left: box.left, top: box.top, width: box.width, height: box.height };
      sp.disc.el.classList.add('is-gone');
      sp.picking = {};
      sp.root.classList.add('is-played');
      close();
      onPlay?.(item, { rect: r, yaw: 180 - HINGE, pitch: 0, instant: prefersReducedMotion() }, cover);
    };
    sp.picking = { hand };
    sp.disc.el.classList.add('is-going');
    // straight away when there is nothing to see: calm, or the sleeve has hardly opened
    const timer = setTimeout(hand, PEEK_MS);
    if (prefersReducedMotion() || sp.open < 0.6) hand();
  }
  function shuffle(sp) {
    const pool = sp.shown.length ? sp.shown : sp.songs.map((_, i) => i);
    pick(sp, sp.songs[pool[Math.floor(Math.random() * pool.length)]], { shuffle: true });
  }

  // ---- keys: before the shop's own (main.js), which would walk off or turn the volume ----
  addEventListener('keydown', (e) => {
    const sp = st;
    if (!sp || sheetOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    const from = document.activeElement;
    if (from && from !== document.body && !sp.root.contains(from)) return;   // search opened over it
    const typing = from === sp.input, onList = !from || from === document.body || from === sp.list || typing;
    const eat = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') { eat(); if (typing && sp.input.value) { sp.input.value = ''; filter(sp); } else close(); return; }
    if (e.key === 'Tab') {
      eat();
      const stops = [sp.playKey, sp.shuffleKey, sp.root.querySelector('.gf-top .ui-stamp'), ...(sp.find.hidden ? [] : [sp.input]), sp.list].filter((x) => !x.disabled);
      stops[(stops.indexOf(from) + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus({ preventScroll: true });
      return;
    }
    const jump = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8, ...(typing ? {} : { Home: -1e6, End: 1e6 }) }[e.key];
    if (jump) { eat(); step(sp, jump); return; }
    if (e.key === 'Enter' && onList) { eat(); if (!e.repeat) pick(sp, sp.songs?.[sp.sel] ?? null); return; }
    if (typing) { e.stopPropagation(); return; }
    if (e.key === '/' && !sp.find.hidden) { eat(); sp.input.focus(); return; }
    if (e.key === ' ' && !onList) e.stopPropagation();     // it presses the button it is on, and only that
  }, true);
  addEventListener('pointermove', () => { if (st) st.byKeys = false; }, true);
  addEventListener('resize', () => { for (const sp of [...leaving, st]) if (sp) place(sp); });
  music.onState?.((s) => { const id = s.videoId ?? null; if (id === nowId) return; nowId = id; if (st?.songs) markNow(st); });

  const api = {
    open,
    close,
    fetch: fetchSongs,
    prefetch: (album) => { fetchSongs(album); },
    get isOpen() { return !!st; },
    get loaded() { return !!st?.songs; },
    get busy() { return !!frame || !!st?.picking; },
    get hovered() { return st?.sel ?? -1; },
    get state() { return st; }, // debug / checks
    // for screenshots: hold it at a moment of its opening (fly, open: 0..1), or let it land; song k pointed at
    seek({ fly = 1, open: o = 1, song = null } = {}) {
      if (!st) return;
      st.fly = fly; st.open = o; st.flyV = st.openV = 0; st.frozen = fly < 1 || o < 1;
      if (!st.frozen) setStill(st, true);
      draw(st);
      if (song != null) select(st, song, true);
    },
  };
  return api;
}
