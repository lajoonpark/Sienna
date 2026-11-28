// The landing page. Its centre is the app itself: the shop window (shop.html) runs the real app, fills the
// page under the bar and, as you scroll into the tour, steps aside into a window beside the tour's cards,
// where each card has the page show that part of the shop off with a cursor of its own (drive.js,
// scenes.js). Further down, the real mini player opens over a pretend desktop (minidesk.js), and the real
// records float round the download (vinyls.js). The type, colours, keys and cards are the app's own
// (app/src/ui/): nothing here is a copy of what the app looks like.
import { FONTS } from '../../app/src/style.js';
import { settings } from '../../app/src/settings.js';
import { injectTokens } from '../../app/src/ui/tokens.js';
import { keyButton } from '../../app/src/ui/key.js';
import { segmented } from '../../app/src/ui/inputs.js';
import { paperSurface } from '../../app/src/ui/paper.js';
import { shortcuts } from '../../app/src/shortcuts.js';
import { createDriver } from './drive.js';
import { createScenes } from './scenes.js';
import { createMiniDesk } from './minidesk.js';
import { dockFor, posterFor, clamp, smoothstep } from './layout.js';
import './style.css';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const root = document.documentElement;
const params = new URLSearchParams(location.search);
injectTokens();

// ---- the lettering: nothing is shown in a stand-in face (style.css hides the top until it is in) ----
const fontsIn = () => root.classList.add('fonts-in');
Promise.all([
  document.fonts.load(`700 64px ${getComputedStyle(root).getPropertyValue('--sienna-font') || '"Amatic SC"'}`),
  document.fonts.load('400 18px Alegreya'), document.fonts.load('600 18px Alegreya'),
]).then(fontsIn, fontsIn);
setTimeout(fontsIn, 1500);

// ---- live, or pictures of it ----
// The live app needs WebGL 2 (the watercolour's own extensions it checks itself, and shows its own note
// if they are missing). A phone, a data saver or ?still gets the same page with pictures of the app.
function canRunLive() {
  if (params.has('still')) return false;
  if (params.has('live')) return true;
  if (navigator.connection?.saveData) return false;
  if (matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px)').matches) return false;
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}
const live = canRunLive();
root.classList.add(live ? 'is-live' : 'is-still');

const hourNow = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
const askedHour = params.has('hour') ? Number(params.get('hour')) : null;
const stage = $('.stage'), poster = $('.poster'), shopFrame = $('.stage .live'), shopGhost = $('.stage .ghost');
poster.src = `/shots/intro-${posterFor(askedHour ?? hourNow())}.jpg`;

// ---- the kit: keys and cards ----
for (const el of $$('.hero-card, .chapter .card, .mini-copy, .cards .card')) paperSurface(el, { elevation: el.matches('.hero-card, .mini-copy') ? 'lift' : 'rest' });

$('[data-nav-cta]').replaceWith(keyButton('Download', { size: 'sm', tone: 'hot', href: '#download' }));
$('[data-hero-actions]').append(
  keyButton('Get Sienna', { size: 'lg', tone: 'hot', href: '#download' }),
  keyButton('Take the tour', { size: 'lg', tone: 'paper', href: '#shop-tour' }),
);

// a shortcut as keycaps, Control Option K, in the words of this computer (shortcuts.js)
function keycaps(el, name) {
  el.replaceChildren(...shortcuts.label(name).split(' + ').map((k) => Object.assign(document.createElement('kbd'), { textContent: k })));
  return [...el.children];
}
for (const el of $$('[data-keys]')) keycaps(el, el.dataset.keys);

// Settings > Lettering, as in the app: the page and both frames change with it (they share the settings)
const lettering = segmented(Object.entries(FONTS).map(([key, f]) => ({ value: key, label: f.label, font: f.family })), {
  value: FONTS[settings.get('font')] ? settings.get('font') : 'amatic', role: 'radio', label: 'Lettering',
  onChange: (key) => settings.set('font', key),
});
$('[data-lettering]').append(lettering.el);
settings.on('font', (key) => lettering.setValue(key));

// ---- download ----
const note = $('.download .note');
const say = (text) => { note.textContent = ''; requestAnimationFrame(() => { note.textContent = text; }); };
const OS = [['macOS', 'mac'], ['Windows', 'win'], ['Linux', 'linux']];
const mine = /Mac/.test(navigator.platform) ? 'mac' : /Win/.test(navigator.platform) ? 'win' : /Linux/.test(navigator.platform) ? 'linux' : null;
$('[data-download-actions]').append(
  keyButton('Read the code on GitHub', { size: 'lg', tone: 'hot', href: 'https://github.com/lajoonpark/Sienna', target: '_blank' }),
  ...OS.map(([label, os]) => {
    const k = keyButton(label, { size: 'md', tone: 'paper', onClick: () => {
      say(`The ${label} build is not out yet: the first release is still being pressed. Run it from source above, or star the repo to hear when it is.`);
    } });
    if (os === mine) k.classList.add('is-mine');
    return k;
  }),
);
// the floating records are three.js and the app's record parts: only fetched once the page gets near them
new IntersectionObserver((seen, io) => {
  if (!seen.some((e) => e.isIntersecting)) return;
  io.disconnect();
  if (live) import('./vinyls.js').then(({ createVinyls }) => createVinyls($('.download canvas.vinyls'))).catch((e) => console.warn('[sienna] vinyls', e));
}, { rootMargin: '800px 0px' }).observe($('.download'));

// ---- the mini player ----
const mini = createMiniDesk({
  section: $('#mini'), desk: $('[data-desk]'), win: $('[data-mini-window]'),
  keys: keycaps($('[data-mini-keys]'), 'mini'), actions: $('[data-mini-actions]'), note: $('[data-mini-note]'), live,
});

// ---- the shop, live ----
let shop = null, scenes = null, scene = null;

// the hours: the shop's sky is the sky where you are; these hold it at another hour
let hourChoice = 'now';
function hourOf(choice) {
  if (choice === 'now') return null;
  const t = shop?.app?.timeOfDay?.sunTimes?.() ?? { rise: 6.4, set: 19.6 };
  return { dawn: t.rise + 0.25, noon: 13, dusk: t.set + 0.35, night: 23 }[choice];
}
function setHour(choice) {
  hourChoice = choice;
  const h = hourOf(choice);
  shop?.app?.timeOfDay?.setHour?.(h);
  shop?.app?.pacer?.kick(3000);
  mini.setHour(h);
}
if (live) {
  const hours = segmented([['Now', 'now'], ['Dawn', 'dawn'], ['Noon', 'noon'], ['Dusk', 'dusk'], ['Night', 'night']], {
    value: 'now', role: 'radio', label: 'The hour in the shop', onChange: setHour,
  });
  $('[data-hours]').append(hours.el);
}

const noteEl = $('[data-note]'), barNote = $('[data-bar-note]');
const NOTES = {
  loading: 'Opening the shop…',
  intro: 'Walking in from the street. Click to skip.',
  demo: 'Live: the page is showing the shop off. Click in it to take over.',
  user: 'It is yours: hover a record, click it.',
};
function status(kind) {
  noteEl.textContent = NOTES[kind];
  barNote.textContent = kind === 'user' ? 'Yours: hover a record, click it' : kind === 'demo' ? 'Live, showing itself off' : '';
}
status('loading');

function stillMode() {
  root.classList.remove('is-live');
  root.classList.add('is-still');
  poster.src = '/shots/home.jpg';
  for (const ch of $$('.chapter')) {
    const card = $('.card', ch);
    if ($('.still', card)) continue;
    const img = Object.assign(document.createElement('img'), { className: 'still', src: `/shots/${ch.dataset.chapter}.jpg`, alt: '', loading: 'lazy', decoding: 'async' });
    $('.tab', card).after(img);
  }
  mini.still();
}

if (!live) stillMode();
else {
  const shopQuery = new URLSearchParams();
  for (const k of ['hour', 'font']) if (params.has(k)) shopQuery.set(k, params.get(k));
  shopFrame.src = `/shop.html${shopQuery.size ? `?${shopQuery}` : ''}`;
  shop = createDriver(shopFrame, shopGhost, {
    onUser: () => status('user'),
    onIdle: () => { status('demo'); scene = null; pickScene(); },
    // the press that takes over reaches the app while it walks in (any click skips the walk)
    passPress: (app) => app?.state?.phase === 'intro',
  });
  let failed = false;
  const fail = (e) => {
    if (failed) return;
    failed = true;
    console.warn('[sienna] the live shop is not running here:', e?.message ?? e);
    shop.stop();
    shopFrame.remove();
    stillMode();
  };
  const timeout = setTimeout(() => { if (!shop.app) fail(new Error('the app took too long to start')); }, 45000);
  shop.ready.then((app) => {
    clearTimeout(timeout);
    if (failed) return;
    scenes = createScenes(shop);
    if (hourChoice !== 'now') setHour(hourChoice);
    // fade in once a frame has been drawn over the poster
    requestAnimationFrame(() => requestAnimationFrame(() => shopFrame.classList.add('on')));
    stage.dataset.phase = 'intro';
    status('intro');
    const watch = setInterval(() => {
      const s = app.state;
      if (s.introDone && s.phase !== 'intro') {
        clearInterval(watch);
        stage.dataset.phase = 'home';
        if (!shop.user) status('demo');
        pickScene();
      }
    }, 120);
    pickScene();
  }, fail);
}

// ---- scrolling: the window docks beside the tour, and each card has its own scene ----
const chapters = $$('.chapter');
let onScreen = true;
function layout() {
  const card = $('.chapter .card');
  const copy = card ? card.getBoundingClientRect().right : 456;
  const d = dockFor({ vw: innerWidth, vh: innerHeight, nav: 52, copy, bar: 50 });
  stage.style.setProperty('--dock-s', d.s.toFixed(4));
  stage.style.setProperty('--dock-x', `${d.x.toFixed(1)}px`);
  stage.style.setProperty('--dock-y', `${d.y.toFixed(1)}px`);
}
function onScroll() {
  if (root.classList.contains('is-still')) return;
  const vh = innerHeight;
  const dock = smoothstep(0, 1, clamp(scrollY / (vh * 0.55), 0, 1));
  stage.style.setProperty('--dock', dock.toFixed(4));
  root.style.setProperty('--dock', dock.toFixed(4));
  stage.classList.toggle('is-docked', dock > 0.6);
  // the card nearest the middle of the view is the one being read
  let best = null, bestD = Infinity;
  if (dock > 0.5) {
    for (const ch of chapters) {
      const r = $('.card', ch).getBoundingClientRect();
      const dd = Math.abs((r.top + r.bottom) / 2 - vh / 2);
      if (dd < bestD) { bestD = dd; best = ch; }
    }
  }
  for (const ch of chapters) ch.classList.toggle('on', ch === best);
  pickScene();
}
function pickScene() {
  if (!scenes || !onScreen) return;
  const on = chapters.find((ch) => ch.classList.contains('on'))?.dataset.chapter ?? null;
  // still walking in from the street: the top of the page lets it walk; a card of the tour cuts it short
  if (shop.app.state.phase === 'intro' && !on) return;
  const want = on ?? 'attract';
  if (want === scene) return;
  scene = want;
  shop.run(scenes[want], { force: !!on });
  if (!shop.user && stage.dataset.phase === 'home') status('demo');
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { layout(); onScroll(); });
layout();
onScroll();
// the card column's width is only right once the lettering is in
document.fonts.ready.then(() => { layout(); onScroll(); });

// Off screen, the shop draws nothing and the page drives nothing (the frame would otherwise go on drawing
// at its idle rate: the app only stops by itself for a hidden window).
new IntersectionObserver(([e]) => {
  onScreen = e.isIntersecting;
  if (!shop?.app) return;
  if (onScreen) { shop.app.pacer.start(); scene = null; pickScene(); }
  else { shop.stop(); shop.app.pacer.stop(); scene = null; }
}, { threshold: 0 }).observe($('.shop'));
