import * as THREE from 'three';
import { buildStreet } from './street.js';
import { createIntroLight } from './introlight.js';
import { lampWake } from './env.js';
import { buildShop, streetHidden, hallHidden, inHall } from './shop.js';
import { updateLod } from './kit.js';
import { createLightSlots } from './lightslots.js';
import { WATERCOLOUR, FONT } from './style.js';
import { createWatercolour, renderOverlay } from './watercolour.js';
import { createSky } from './sky.js';
import { leanShadowMap } from './shadowmap.js';
import { createSharpTag } from './tagsharp.js';
import { toon, crisp, crispText, unpinned, GLOW_LAYER } from './materials.js';
import { createTimeOfDay } from './timeofday.js';
import { createRack } from './racks/index.js';
import { getCover, setCoverUploader, restoreCovers, trimCovers, coverStats } from './racks/common.js';
import { warmUp } from './warmup.js';
import { STATIONS, HOME, assignShelves } from './stations.js';
import { createNav, AT_HOME, paintViews, introBars, BASE_FOV, DOOR_SWING } from './nav.js';
import { createShelfList } from './ui/shelf-list.js';
import { createRoofMap } from './roof-map.js';
import { createCity, TOWN } from './city.js';
import { createLedgeSearch } from './ledge-search.js';
import { onShelf } from './ledges.js';
import { createSettingsPanel } from './settings-panel.js';
import { createTour } from './tour.js';
import { createCameraTilt } from './camera-tilt.js';
import { createFocusCamera } from './focus-camera.js';
import { settings } from './settings.js';
import { createPacer } from './pacer.js';
import { createFpsTicket } from './fps.js';
import { createQuality } from './quality.js';
import { createMusic } from './music.js';
import { createPlayer } from './suitcase/player.js';
import { startSong } from './suitcase.js';
import { createSpread } from './spread.js';
import { createCollectionList } from './collection-list.js';
import { isLikedCollection } from './collection-filter.js';
import { createLiner, showWebGLError } from './liner.js';
import { queueStackArts, queuePick } from './queue-pick.js';
import { onOverlay } from './ui/sheet.js';
import { setLamp } from './ui/veil.js';
import { injectTokens } from './ui/tokens.js';
import './fonts.js';

injectTokens();

const params = new URLSearchParams(location.search);
const shotMode = params.has('shot');

// Hardware 2x2 PCF comparison is 1 texture sample per pixel instead of Three r187's 5-tap Vogel disk (?pcf=5 keeps 5).
if (params.get('pcf') !== '5') {
  const fiveTap = [
    '\t\t\t\tvec2 texelSize = vec2( 1.0 ) / shadowMapSize;',
    '\t\t\t\tvec2 radius = shadowRadius * texelSize;',
    '\t\t\t\tfloat phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;',
    '\t\t\t\tshadow = (',
    '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +',
    '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +',
    '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +',
    '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +',
    '\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )',
    '\t\t\t\t) * 0.2;',
  ].join('\n');
  const next = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
    fiveTap,
    '\t\t\t\tshadow = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );',
  );
  // three's chunk changed (an upgrade): keep its own 5-tap shadows rather than not start
  if (next === THREE.ShaderChunk.shadowmap_pars_fragment) console.warn('[sienna] shadowmap_pars_fragment: 5-tap PCF pattern not found, keeping 5-tap shadows');
  else THREE.ShaderChunk.shadowmap_pars_fragment = next;
}

// painted: the scene is antialiased in its own target, the screen only gets a full-screen quad.
// The screen keeps its picture between frames (preserveDrawingBuffer), so the painter can repaint just the
// part of it that changed: the suitcase's corner, the boiling border (watercolour.js, `Still frames`).
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: !WATERCOLOUR, preserveDrawingBuffer: shotMode || WATERCOLOUR });
} catch (err) {
  showWebGLError(err);
  throw err;
}
// Settings > Performance > Sharpness, lowered while the Mac is warm or frames are slow (quality.js)
const quality = createQuality();
renderer.setPixelRatio(quality.pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
// PCF, not PCFSoft: three r18x swaps PCFSoft for PCF at the first shadow render, which changed every
// shader's cache key then and made the whole scene compile twice (once more mid-intro)
renderer.shadowMap.type = THREE.PCFShadowMap;
// The sun's 4096 px shadow map is a second full render of the scene. It is redrawn only when
// something that casts it changes: the sun moves, the door opens, records lift at a rack (see updateShadows).
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
document.body.appendChild(renderer.domElement);
const painter = WATERCOLOUR ? createWatercolour(renderer, { isLight: () => quality.level === 'light' }) : null;
setCoverUploader(renderer); // painted covers go to the GPU in small slices, before a rack shows them

const scene = new THREE.Scene();
const skyColor = new THREE.Color('#f4c98a');
scene.background = skyColor;
scene.fog = new THREE.Fog('#f1cf9b', 18, 52);

const camera = new THREE.PerspectiveCamera(BASE_FOV, innerWidth / innerHeight, 0.1, 120);
camera.layers.enable(GLOW_LAYER);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

// Light: warm low sun for the street, soft sky fill. Interior lamps live in shop.js.
const hemi = new THREE.HemisphereLight('#d6dcf2', '#b08a70', 1.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffc27a', 2.3);
// shadows cover the whole street and the shop behind it, so the vaults keep the sun out
sun.position.set(-20, 16, 30);
sun.target.position.set(0, 0, -1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 110 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
// The sun's shadow map is made lean, at the first shadow draw (updateShadows): see shadowmap.js.
const sunShadowMap = () => leanShadowMap(renderer, sun, {
  depth32: params.get('shadow32') === '1',
  dropColour: params.get('shadowColour') !== '1',
});

const sky = createSky();
scene.add(sky.dome);

const street = buildStreet({ signFont: FONT });
const introLight = createIntroLight(street.root); // intro-only door spill, sun beams, grade (introlight.js)
scene.add(street.root);
// The street cannot be seen from the stacks, the glasshouse, the terrace or the garden (shop.js: walls all
// round), but from there it lies in the view behind those walls whenever you look back toward the front of
// the shop, and drawing it cost ~10 ms a frame (RX 550). So it is not drawn there, once the brush strokes are
// in (they are placed with the whole scene to be seen). Likewise the hall from inside the stacks, the
// glasshouse and the terrace. Where exactly: streetHidden / hallHidden in shop.js.
let streetCull = false;
const shop = buildShop();
scene.add(shop);
// furniture that a station's rack replaces: shown until a rack stands there
const furniture = shop.userData.stationFurniture ?? {};
// only the lamps that can light what you see are on (lightslots.js)
const lightSlots = createLightSlots(scene, params.has('lights') ? { slots: Number(params.get('lights')) } : {}); // ?lights=N: N slots
if (params.has('allLights')) for (const l of lightSlots.lights) l.visible = true;
const timeOfDay = createTimeOfDay({ scene, sun, hemi, sky });

// ---- where the camera is: intro -> home -> station (nav.js) ----
// ?at=home / ?at=N start settled there with no intro; ?fly=from,to,p freezes a flight at fraction p.
const stationArg = (s) => (s === 'home' ? AT_HOME : Number.isInteger(Number(s)) && Number(s) >= 0 && Number(s) < STATIONS.length ? Number(s) : null);
const flyArg = params.get('fly')?.split(',');
const flySpec = flyArg && flyArg.length === 3 && stationArg(flyArg[0]) !== null && stationArg(flyArg[1]) !== null
  ? { from: stationArg(flyArg[0]), to: stationArg(flyArg[1]), p: Number(flyArg[2]) } : null;
const startAt = flySpec ? flySpec.from : params.has('at') ? stationArg(params.get('at')) : null;
const nav = createNav({ home: HOME, stations: STATIONS, startAt });
if (flySpec) nav.freeze(flySpec.from, flySpec.to, flySpec.p);
const pinned = params.get('cam')?.split(',').map(Number); // ?cam=x,y,z,tx,ty,tz pins the camera
let curT = 0;

// ---- music: the racks, the list of shelves and YouTube Music (or the fake store) ----
const music = createMusic();
let player = {};
let playingId = null;
let playingPaused = false;
const racks = STATIONS.map(() => null); // created when a station first gets a shelf
const placed = new Map();               // station index -> { key, title }: what each rack shows
let hoverArg = params.has('hover') ? Number(params.get('hover')) : null;

function pick(item, index, disc) {
  if (disc) startSong(music, suitcase.suitcase, item); else music.play(item);
  // the vinyl flies from the sleeve to the suitcase's platter: disc = { matrixWorld, cover }
  void index;
  if (disc) suitcase.receive(disc);
}

function ensureRack(i) {
  if (racks[i]) return racks[i];
  const st = STATIONS[i];
  const rack = createRack(st.style, { onPick: pick });
  rack.root.position.copy(st.pos);
  rack.root.rotation.y = st.rotY;
  rack.setPlaying(playingId, playingPaused);
  rack.root.visible = false; // shown by buildRack once its shaders are ready
  scene.add(rack.root);
  racks[i] = rack;
  return rack;
}

// Lyrics (liner notes), Up next and the offline/error status banner
const liner = createLiner({
  music,
  onQueueOpen: ({ showStack, sleeves }) => {
    pacer?.kick();
    suitcase.wake(4);
    const initialCovers = player?.art ? [getCover(player.art, 256).tex] : [];
    return suitcase.openDrawer(initialCovers, { showStack, sleeves });
  },
  onQueueCovers: (items) => {
    const covers = queueStackArts(items).map((art) => getCover(art, 256).tex);
    if (covers.length) suitcase.setDrawerCovers(covers);
  },
  onQueueClose: () => {
    pacer?.kick();
    suitcase.closeDrawer();
  },
  getDrawerPos: () => suitcase.drawerScreenPos(),
  drawerSleeves: () => suitcase.drawerSleeves((art) => getCover(art, 256).tex),
  onPickQueue: (it, idx, from) => {
    pacer?.kick();
    const { play, queueIndex } = queuePick(it, idx);
    if (play) startSong(music, suitcase.suitcase, { play });
    else music.command('queueIndex', queueIndex);
    const cover = getCover(it.art, 512).tex;
    if (from) suitcase.receiveFromScreen(from, cover);
    else suitcase.dispense(cover);
  },
});
// the suitcase record player in the bottom-left corner (drawn in an overlay pass, subscribes to the player state itself)
const suitcase = createPlayer({
  renderer, painter, music, camera,
  onQueue: () => liner.openQueue(),
  onLyrics: () => liner.openLyrics(player),
});
// the lights go down behind any menu, left thin on the suitcase
onOverlay((open) => { if (open) setLamp(suitcase.drawerScreenPos()); });
// a hovered record never floats up underneath the suitcase or its caption
// the names of the shelves down the right side, with Whole shop, Restock and Settings under them (ui/shelf-list.js)
const menu = createShelfList({ canvas: renderer.domElement, still: shotMode, onGo: (i) => nav.go(i), onHome: () => nav.go(AT_HOME) });
let city = null; // the town round it, made the first time it is looked at (city.js)
// Whole shop: the roof comes off (roof-map.js). Made before the tour, so its Esc comes first
const roof = createRoofMap({
  renderer, scene, town: TOWN, stations: STATIONS, home: HOME,
  // everything under the roof shows, with the town round it instead of the street, and without the sky's dome and the
  // haze; the sky's light is at least a day's
  before(day, night) {
    if (!city) {   // (first: if it cannot be made, nothing has been changed yet)
      city = createCity();
      scene.traverse((o) => { if (o.isLight) o.layers.enable(TOWN); });   // the same lights on it: the same shaders
    }
    const { hall } = shop.userData, { fog } = scene;
    const was = [street.root.visible, hall?.visible, sky.dome.visible, fog.near, fog.far, hemi.intensity, sun.intensity];
    street.root.visible = sky.dome.visible = false;
    if (hall) hall.visible = true;
    city.night(night);
    scene.add(city.root);
    fog.near = 1e3; fog.far = 1e4;
    hemi.intensity = Math.max(day, hemi.intensity) * (night ? 1 : 1.25);
    sun.intensity = 0;   // through the windows of a shop with no roof it is only patches from nowhere
    return () => {
      scene.remove(city.root);
      [street.root.visible, , sky.dome.visible, fog.near, fog.far, hemi.intensity, sun.intensity] = was;
      if (hall) hall.visible = was[1];
    };
  },
  onGo: (i) => nav.jump(i),
  // the racks' covers are painted a few at a time: the plan is drawn again once they are all in
  settled: () => Promise.all(racks.map((r) => r?.ready())),
  onTool: (id) => tool(id),
  onOpen: () => { spread.close({ away: true }); collectionList.close(); },
  onChange: () => pacer?.kick(),
});
// heading to a rack: make its hover covers while the camera flies (see prewarm in racks/common.js)
function warm() { if (nav.at !== AT_HOME) racks[nav.at]?.prewarm((tex) => renderer.initTexture(tex)); }
// pressing an album or playlist takes its sleeve off the rack and opens it in front of you (src/spread.js); the
// record goes from its pocket to the suitcase like any picked record
const spread = createSpread({
  camera,
  music,
  onPlay: (item, from, cover) => {
    startSong(music, suitcase.suitcase, item);
    suitcase.receiveFromScreen(from, cover);
    suitcase.wake();
  },
});
// Liked music, too long to print on a sleeve, opens the searchable list with Shuffle
const collectionList = createCollectionList({
  music,
  onPlay: (item) => {
    startSong(music, suitcase.suitcase, item);
    suitcase.dispense(getCover(item.art, 512).tex);
  },
  onShuffle: (item) => {
    const shuffledItem = { ...item, play: { ...(item.play ?? {}), shuffle: true } };
    startSong(music, suitcase.suitcase, shuffledItem);
    suitcase.dispense(getCover(item.art, 512).tex);
  },
});
// sleeve: the one on the rack it comes off, or null (picked in search)
function openCollection(item, sleeve = null) {
  pacer?.kick();
  if (isLikedCollection(item)) {
    spread.close();
    collectionList.open(item, () => music.albumSongs(item));
  } else {
    collectionList.close();
    spread.open(item, sleeve);
  }
}
nav.onChange(() => { if (shownRecord?.index !== nav.at) letGoOfShown(); menu.setCurrent(nav.at); roof.setCurrent(nav.at); warm(); spread.close({ away: true }); collectionList.close(); });
menu.setCurrent(nav.at);
roof.setCurrent(nav.at);
// the search bar (Control+Option+J by default, Settings > Shortcuts) must exist before the key handlers below are registered
// (ledge-search.js: the matching records step up onto ledges, and the one you play goes to the suitcase from there)
const onRacks = () => [...placed].filter(([i]) => racks[i]).map(([index, { title }]) => ({ index, title, items: racks[index].core.sleeves.map((s) => s.item) }));
let pickedAt = -Infinity;
// (a first record still on its way to the platter is not playing yet, but the next one goes after it all the same)
async function playNext(item) {
  for (let i = 0; !player.videoId && i < 40; i++) await new Promise((r) => setTimeout(r, 250));
  return !!player.videoId && music.playNext(item);
}
const search = createLedgeSearch({
  music,
  onPlay: (item, from) => {
    pickedAt = performance.now();
    startSong(music, suitcase.suitcase, item);
    suitcase.receiveFromScreen(from, getCover(item.art, 512).tex);
    suitcase.wake();
  },
  onNext: (item) => (player.videoId || performance.now() - pickedAt < 10000 ? playNext(item) : null),
  onOpenCollection: (item) => openCollection(item, null),
  whereIs: (item) => onShelf(item, onRacks()),
  onWalk: walkTo,
  stock: () => onRacks().flatMap((sh) => sh.items),
  // (their keys and their search box would fight this one for the keyboard)
  onOpen: () => { spread.close(); roof.close(); collectionList.close(); liner.close(); },
});
// Walk there: off to that shelf, where the record is held up until you move the cursor
let shownRecord = null;
function walkTo({ index, record }) {
  pacer?.kick();
  if (nav.at !== index) nav.go(index);
  shownRecord = { index, record };
  hoverArg = record;
}
function letGoOfShown() {
  if (!shownRecord) return;
  shownRecord = null;
  hoverArg = null;
  for (const r of racks) if (r) r.forceHover = null;
}
// Settings (Cmd+, or its name under the shelves), and Restock
const settingsPanel = createSettingsPanel({
  music,
  onTour: () => tour.restart(),
  onRestock: () => loadShelves({ force: true }),
  onClose: liner.restoreQueueFocusAfterSettings,
});
// the now-playing caption beside the case stops short of the names
suitcase.keepCaptionLeftOf(() => menu.box?.left ?? null);
menu.onLayout = () => suitcase.relayout();
const tool = (id) => {
  if (id === 'roof') roof.open();
  else if (id === 'settings') settingsPanel.toggle();
  else settingsPanel.restock();
};
menu.onTool = tool;
settingsPanel.onRestockState((s) => { menu.setTool('restock', s); roof.setTool('restock', s); });
// the first-run tour (src/tour.js): paper notes in the shop once the intro reaches home on a new install
const tour = createTour({
  music,
  goHome: () => nav.go(AT_HOME),
  isSearchOpen: () => search.isOpen() || collectionList.isOpen(),
  playerBox: () => suitcase.avoidRect(),
});
// covers that were repaired in the background: let the racks reload them
music.onArt?.((item) => racks.forEach((r) => r?.refreshArt?.(item)));
music.onState((s) => {
  player = s;
  tour.setState(s);
  playingId = s.adPlaying ? null : s.videoId;
  playingPaused = !s.adPlaying && !!s.videoId && s.playerState !== 1 && s.playerState !== 3;
  racks.forEach((r) => r?.setPlaying(playingId, playingPaused));
});

// Which shelf is on which rack. Shelves arrive in pages: later pages only fill racks that are still
// empty and never move a shelf that is already out, so nothing flickers or reshuffles. A rack is
// only repainted when its shelf really changed (same title and records = left alone).
const shelfKey = (sh) => `${sh.title}\n${sh.items.length}\n${sh.items.slice(0, 4).map((i) => i.play?.videoId ?? i.play?.playlistId ?? i.title).join(',')}`;
let shelves = [];
let shelvesLoaded = false;

// ---- shadow map refresh (renderer.shadowMap.autoUpdate is off) ----
// Every frame while the door swings or records move (hover lift, pick, a shelf dropping in), at
// SHADOW_HZ; otherwise only when the sun has moved a little (it creeps with the real clock).
const SHADOW_HZ = 20;
let shadowOwed = false, shadowBusyUntil = 0, shadowLastAt = -1, shadowDoor = -1, shadowHover = -2;
const shadowSun = new THREE.Vector3(), shadowSunOn = { v: null };
const shadowsBusy = (sec = 1.2) => { shadowBusyUntil = Math.max(shadowBusyUntil, curT + sec); };
function updateShadows(t) {
  const door = nav.doorOpen(t), hov = currentRack()?.hovered ?? -1;
  // the door swinging during the intro redraws shadows only once it has stopped (a 4096 map at 20 Hz
  // was a big share of the push-in's frame drops); a door moving later (a skip) still updates live
  // During the intro nothing else redraws it either: racks filling in (the shelves often arrive
  // mid push-in) are owed one redraw, done when the intro ends.
  let doorDone = false;
  if (door !== shadowDoor) { shadowDoor = door; if (!nav.intro) shadowsBusy(0.2); else doorDone = door >= 1; }
  if (hov !== shadowHover) { shadowHover = hov; shadowsBusy(); }
  const sunMoved = sun.position.distanceToSquared(shadowSun) > 0.05 * 0.05 || sun.castShadow !== shadowSunOn.v;
  let due = t < shadowBusyUntil && t - shadowLastAt >= 1 / SHADOW_HZ;
  if (nav.intro) { if (due) shadowOwed = true; due = doorDone; }
  else if (shadowOwed) { due = true; shadowOwed = false; }
  if (sunMoved || due || shadowLastAt < 0) {
    sunShadowMap();   // the first draw, or the sun is back after the night
    renderer.shadowMap.needsUpdate = true;
    shadowLastAt = t;
    shadowSun.copy(sun.position); shadowSunOn.v = sun.castShadow;
  }
}

// Building a rack (sleeves, tags, covers) and compiling its shaders is spread across frames so no frame
// does more than one step (create -> setShelf -> warmUp); a built rack stays hidden until its shaders
// have compiled. Reveal bakes are queued and run one at a time via readRenderTargetPixelsAsync once the
// intro is over and the camera is settled. Screenshots (?shot) build and bake straight away.
const fillJobs = new Map(); // station index -> { shelf, step }
let fillGen = 0;            // bumps when a station is refilled or cleared, so a stale reveal is dropped
const fillGens = new Map();
const bakeQueue = [];
let baking = false, bakeTimer = 0;
function pumpBakes() {
  if (baking || bakeTimer || !bakeQueue.length || !bakeQueue[0].ready || !nav.introDone || !nav.settled || suitcase.suitcase.lidMoving) return;
  // run on its own task so the bake's renders never stack onto a frame()
  bakeTimer = setTimeout(() => {
    bakeTimer = 0;
    if (baking || !bakeQueue.length || !bakeQueue[0].ready || !nav.introDone || !nav.settled || suitcase.suitcase.lidMoving) return;
    baking = true;
    const { view } = bakeQueue.shift();
    painter.bakeStrokesAsync(scene, [view]).finally(() => {
      baking = false;
      pacer?.kick();
      pumpBakes();
    });
  }, 0);
}
function fill(i, shelf) {
  const key = shelfKey(shelf);
  if (placed.get(i)?.key === key) return;
  placed.set(i, { key, title: shelf.title });
  fillJobs.set(i, { shelf, step: 'create' });
  if (shotMode) runFillJob(Infinity);
}
function revealRack(i) {
  const rack = racks[i];
  const gen = ++fillGen;
  fillGens.set(i, gen);
  const view = { pos: STATIONS[i].cam.pos, target: STATIONS[i].cam.target };
  // reserve the queue slot now so bakes keep rack build order even if warmUp resolves out of order
  const entry = !shotMode && painter ? { view, ready: false } : null;
  if (entry) bakeQueue.push(entry);
  const reveal = () => {
    if (fillGens.get(i) !== gen) {
      if (entry) { const idx = bakeQueue.indexOf(entry); if (idx >= 0) bakeQueue.splice(idx, 1); }
      return;
    }
    rack.root.visible = true;
    shadowsBusy(2); // the records drop in
    if (i === nav.at) warm();
    if (furniture[STATIONS[i].id]) furniture[STATIONS[i].id].visible = false;
    // the new rack's frame gets its own strokes (queued until settled after the intro)
    if (shotMode) painter?.bakeStrokes(scene, [view]);
    else if (entry) { entry.ready = true; pumpBakes(); }
  };
  if (shotMode || rack.root.visible) { reveal(); return; } // a refill of a rack on show swaps in place
  rack.root.visible = false;
  const ready = warmUp(renderer, rack.root, camera, scene, painter?.target ?? null);
  Promise.race([ready, new Promise((r) => setTimeout(r, 1500))]).then(reveal, reveal);
}
function runFillJob(n = 1) {
  for (const [i, job] of fillJobs) {
    if (n-- <= 0) return;
    if (shotMode) {
      fillJobs.delete(i);
      ensureRack(i).setShelf(job.shelf);
      revealRack(i);
      continue;
    }
    if (job.step === 'create') {
      ensureRack(i);
      job.step = 'shelf';
    } else if (job.step === 'shelf') {
      racks[i].setShelf(job.shelf);
      job.step = 'warm';
    } else {
      fillJobs.delete(i);
      revealRack(i);
    }
  }
}
function clearStation(i) {
  fillJobs.delete(i);
  fillGens.delete(i);
  if (racks[i]) racks[i].root.visible = false;
  shadowsBusy(0.2);
  if (furniture[STATIONS[i].id]) furniture[STATIONS[i].id].visible = true;
  placed.delete(i);
}
function placeShelves(all, { first = false, prune = false } = {}) {
  const want = new Map(assignShelves(all).map((a) => [a.index, a.shelf]));
  if (first) {
    for (const [i, shelf] of want) fill(i, shelf);
  } else {
    const shown = new Set([...placed.values()].map((p) => p.key));
    const leftovers = [];
    for (const [i, shelf] of want) {
      if (shown.has(shelfKey(shelf))) continue;
      if (!placed.has(i)) fill(i, shelf); else leftovers.push(shelf);
    }
    for (const shelf of leftovers) {
      const free = STATIONS.findIndex((s, k) => !placed.has(k) && (shelf.librarySlot ? s.librarySlot === shelf.librarySlot : !s.librarySlot));
      if (free >= 0) fill(free, shelf);
    }
  }
  if (prune) {
    const keys = new Set(all.map(shelfKey));
    for (const [i, p] of [...placed]) if (!keys.has(p.key)) clearStation(i);
  }
  const sections = [...placed.keys()].sort((a, b) => a - b);
  nav.setSections(sections);
  const names = sections.map((i) => ({ index: i, title: placed.get(i).title }));
  menu.setSections(names);
  roof.setSections(names);
  // standing at a station whose shelf went away: back to the entrance
  if (prune && nav.at !== AT_HOME && !placed.has(nav.at) && !params.has('at') && !flySpec) nav.go(AT_HOME);
}

// ?shelves=8 (fake store only): pad the shelf list with copies under other titles, to try all 8 main stations
const EXTRA_TITLES = ['Your library', 'Similar to Lemon Hours', 'Anything else'];
function padShelves(list) {
  const want = Number(params.get('shelves')) || 0;
  if (music.real || want <= list.length) return list;
  const out = list.slice();
  const base = list.filter((s) => !s.librarySlot);
  for (let k = 0; out.filter((s) => !s.librarySlot).length < want && k < EXTRA_TITLES.length; k++) {
    const src = base[(k + 1) % base.length];
    if (src) out.push({ title: EXTRA_TITLES[k], items: src.items.slice().reverse().slice(0, 12 + k * 3) });
  }
  return out;
}

// Station preferences must win ("Quick picks" belongs on the crate table), so the shelves are placed
// ONCE, when every page is in, or when the camera first reaches home (the racks are not visible
// before that), or straight away when a ?at shot starts: whichever comes first. Anything that
// arrives after that only fills empty stations (no reshuffling).
const SHELF_PAGES = 3;
let everPlaced = false;       // the very first placement has happened
let placedThisLoad = false;   // this load has been placed (later pages then only fill free stations)
function placeFirst() {
  if (everPlaced || !shelves.length) return;
  placeShelves(padShelves(shelves), { first: true });
  everPlaced = placedThisLoad = true;
}
let loadSeq = 0;
async function loadShelves({ force = false } = {}) {
  const my = ++loadSeq;
  placedThisLoad = false;
  let failed = false;
  if (force) {
    for (const [i] of [...placed]) clearStation(i);
  }
  try {
    // Load Home shelves and Library Room shelves (Your playlists + Saved albums) together in parallel
    const libPromise = music.library
      ? music.library().catch((e) => { console.warn('could not load library shelves', e); return { shelves: [] }; })
      : Promise.resolve({ shelves: [] });
    let page = await music.shelves();
    if (my !== loadSeq) return { ok: true };
    const homeList = page.shelves.slice();
    let libList = [];
    shelves = [...homeList];
    liner.setStatus(null);
    // Attach library shelves as soon as they arrive
    libPromise.then((res) => {
      if (my !== loadSeq) return;
      libList = (res?.shelves ?? []).slice();
      shelves = [...homeList, ...libList];
      if (placedThisLoad) placeShelves(padShelves(shelves));
    });
    if (!everPlaced && startAt !== null) {
      const libRes = await libPromise;
      if (my !== loadSeq) return { ok: true };
      libList = (libRes?.shelves ?? []).slice();
      shelves = [...homeList, ...libList];
      placeFirst(); // ?at shot: no intro to wait for
    }
    for (let i = 1; i < SHELF_PAGES && page.next; i++) {
      page = await music.shelves(page.next);
      if (my !== loadSeq) return { ok: true };
      homeList.push(...page.shelves);
      shelves = [...homeList, ...libList];
      if (placedThisLoad) placeShelves(padShelves(shelves));
    }
    const libRes = await libPromise;
    if (my !== loadSeq) return { ok: true };
    libList = (libRes?.shelves ?? []).slice();
    shelves = [...homeList, ...libList];
  } catch (e) {
    if (my !== loadSeq) return { ok: false };
    failed = true;
    console.warn('could not load shelves', e);
    const offline = !navigator.onLine;
    liner.setStatus(
      offline ? 'You appear to be offline — shelves will restock when you reconnect.' : 'Could not reach YouTube Music to stock the shelves.',
      () => { music.retry?.(); loadShelves({ force: true }); },
      offline ? (force ? 'restock' : 'offline') : 'error',
    );
  } finally {
    if (my === loadSeq) {
      if (shelves.length) {
        placeShelves(padShelves(shelves), { first: !placedThisLoad, prune: true });
        everPlaced = placedThisLoad = true;
      } else if (!failed) {
        liner.setStatus('YouTube Music returned no shelves right now.', () => { music.retry?.(); loadShelves({ force: true }); });
      }
      shelvesLoaded = true;
    }
  }
  return { ok: !failed };
}
loadShelves();
music.onAccount(() => loadShelves({ force: true }));   // signed in, out or switched: that account's shelves
// The hidden player says when it is in trouble (offline, crashed, YouTube Music not answering) and when it
// is well again; it retries by itself meanwhile (electron/ytm.cjs).
function playerStatus(st) {
  if (!st?.ok) {
    liner.setStatus(st?.error || 'Connection to YouTube Music was interrupted.',
      () => { music.retry?.(); loadShelves({ force: true }); }, st?.offline ? 'offline' : 'error');
  } else if (!shelves.length) {
    liner.setStatus(null);
    loadShelves({ force: true });
  } else {
    liner.setStatus(null);
  }
}
music.onStatus?.(playerStatus);
// It may have been in trouble before this page was there to be told (Sienna started offline, the shop
// window reopened): ask once. Only trouble is news here; the shelves are already on their way.
Promise.resolve(music.status?.()).then((st) => { if (st && !st.ok) playerStatus(st); }).catch(() => {});
addEventListener('online', () => {
  liner.setStatus(null);
  if (!shelves.length) { music.retry?.(); loadShelves({ force: true }); }
});
addEventListener('offline', () => {
  liner.setStatus('You appear to be offline — playback may pause until you reconnect.', () => { music.retry?.(); loadShelves({ force: true }); }, 'offline');
});
// Periodic shelf restock every 45 minutes while settled at the entrance.
setInterval(() => {
  if (!document.hidden && nav.at === AT_HOME && nav.settled && navigator.onLine) loadShelves();
}, 45 * 60 * 1000);
// Covers that have left the racks (a restock, a search, a queue that moved on) are let go of now and then,
// so a shop left open all day does not keep every picture it ever showed (racks/common.js trimCovers).
const dropOldCovers = (opts = {}) => trimCovers({
  roots: [scene, suitcase.overlay.scene],
  keep: racks.flatMap((r) => r?.core.sleeves.map((sl) => sl.small) ?? []),
  ...opts,
});
setInterval(() => dropOldCovers(), 5 * 60 * 1000);
// Application menu actions (Settings, About, Restock, Home, Library Room).
music.app?.onMenu?.((action) => {
  if (action === 'settings') settingsPanel.open();
  else if (action === 'about') settingsPanel.open('about');
  else if (action === 'restock') settingsPanel.restock();
  else if (action === 'home') nav.go(AT_HOME);
  else if (action === 'library') {
    const idx = STATIONS.findIndex((s) => s.room === 'library' && placed.has(STATIONS.indexOf(s)));
    if (idx >= 0) nav.go(idx);
  }
});

// for tests and the devtools console (not exposed in packaged production builds)
if (!window.sienna || window.sienna.isDev) window.__siennaDebug = {
  renderer,
  painter,
  get scene() { return scene; },
  get lastFrame() { return { t: curT }; }, // the moment last drawn (scripts/cache-check.mjs repaints it whole)
  get pacer() { return pacer; },
  quality,
  lightSlots,
  timeOfDay,
  camera,
  // run n undrawn frames of dt seconds each (checks that time motion where drawing is slow: scripts/reframe-check.mjs)
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) frame(curT + dt, dt, false); },
  get tilt() { return tilt; }, // the cursor's lean (x, y eased toward tx, ty): checks pin it (scripts/pop-check.mjs)
  THREE, // checks (scripts/spinner-clip-check.mjs)
  cull: { streetHidden, hallHidden, inHall }, // scripts/route-check.mjs: nothing is hidden from inside the hall
  // ms per render step, GPU work included (each step waits for the GPU); shadows: also redraw the shadow map
  profile({ shadows = false, runs = 3 } = {}) {
    const gl = renderer.getContext(), px = new Uint8Array(4);
    const out = {};
    for (let r = 0; r < runs; r++) {
      let last = performance.now();
      const seen = new Map(); // a step name met twice in one frame (the suitcase's own wash) is timed as name#2
      const sync = (name) => {
        renderer.setRenderTarget(null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const now = performance.now();
        const n = (seen.get(name) ?? 0) + 1;
        seen.set(name, n);
        if (n > 1) name = `${name}#${n}`;
        (out[name] ??= []).push(now - last);
        last = now;
      };
      if (shadows) renderer.shadowMap.needsUpdate = true;
      painter?.invalidate(); // time a whole frame, not what is left of one when nothing has changed
      sync('start');
      const t0 = last;
      if (painter) painter.render(scene, camera, curT, suitcase.overlay, sync);
      else renderer.render(scene, camera);
      sync('end');
      (out.total ??= []).push(performance.now() - t0);
    }
    delete out.start; delete out.end;
    const res = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
    for (const [k, v] of Object.entries(out)) res[k] = +Math.min(...v).toFixed(1);
    return res;
  },
  get shelves() { return shelves; },
  covers: { trim: dropOldCovers, stats: coverStats }, // scripts/covers-check.mjs
  get player() { return player; },
  get rack() { return racks[nav.at >= 0 ? nav.at : 0] ?? racks.find(Boolean); }, // the rack you are at
  racks,
  music,
  spread,
  nav,
  menu,
  roof,
  search,
  liner,
  collectionList,
  suitcase,
  tour,
  get stations() { return STATIONS.map((s, i) => ({ index: i, id: s.id, style: s.style, shelf: placed.get(i)?.title ?? null })); },
  get state() { return { phase: nav.phase, at: nav.at, settled: nav.settled, flying: nav.flying, progress: nav.progress, introDone: nav.introDone, sections: nav.sections }; },
  get focus() { return { ...focus }; },
  get camOffset() { return focus.offP.toArray(); },
  get tucked() { return suitcase.tucked; },
  // the swing about the hovered record; pivotPx = where the pivot is on screen (it should not move)
  get orbit() {
    const v = rig.localToWorld(focus.pivot.clone()).project(camera);
    return { yaw: focus.yaw, pitch: focus.pitch, aimed: focus.aimed, pivotPx: [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] };
  },
  // hold record k up on the rack you are at (null = back to the cursor), like ?hover=k
  setHover(k) { hoverArg = k ?? null; if (k == null) for (const r of racks) if (r) r.forceHover = null; },
  go: (i) => nav.go(i),
  home: () => nav.go(AT_HOME),
  jump: (i) => nav.jump(i),
};

// ---- cursor tilt ----
const tilt = createCameraTilt();
let pointer = null; // normalised device coords, for picking records
addEventListener('pointermove', (e) => {
  pointerPx.x = e.clientX; pointerPx.y = e.clientY;
  const x = (e.clientX / innerWidth) * 2 - 1, y = (e.clientY / innerHeight) * 2 - 1;
  tilt.tx = THREE.MathUtils.clamp(x, -1, 1);
  tilt.ty = THREE.MathUtils.clamp(y, -1, 1);
  if (nav.settled && !search.isOpen()) letGoOfShown();
  // words and buttons drawn over the picture do not pick records through them
  pointer = e.target === renderer.domElement ? new THREE.Vector2(x, -y) : null;
});
const pointerPx = { x: 0, y: 0 };

// ---- the camera swings round the record you are on: focus-camera.js ----
const focusCam = createFocusCamera({
  camera, rig, tilt, nav, racks, pointerPx,
  blockers: () => menu.blockers(),
  isPinned: () => !!pinnedPose,
  hoverForced: () => hoverArg !== null,
});
const { focus } = focusCam;
document.addEventListener('pointerleave', () => { pointer = null; focus.freeze = null; });
const currentRack = () => (nav.settled && nav.at !== AT_HOME ? racks[nav.at] : null);
// any click during the intro skips to home
addEventListener('pointerdown', () => { if (nav.intro) nav.skipIntro(curT); });
// a pick wakes the tucked suitcase straight away, so it is up with the lid open before the record arrives
// (not when the press was a drag that turned the rack)
const canSpread = (it) => !!it && (it.kind === 'album' || it.kind === 'playlist') && !!(it.play?.playlistId || it.browseId);

renderer.domElement.addEventListener('click', () => {
  if (grabbed) { grabbed = false; return; }
  if (nav.intro) return;
  shadowsBusy(1.5);
  if (spread.isOpen) { spread.close(); return; }   // (its veil takes the clicks; this is for the moment before)
  const rack = currentRack();
  const s = rack && rack.core.control < 0 ? rack.core.sleeves[rack.hovered] : null;
  if (canSpread(s?.item) && !s.picking) { s.bump = 1; openCollection(s.item, s); return; }
  if (rack?.click()) suitcase.wake();
});
// grab and turn a rack by hand (the spinner): press on it and drag; past a few px it is a drag, not a click
const DRAG_PX = 4;
let grab = null, grabbed = false;
const ndcOf = (e) => new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
renderer.domElement.addEventListener('pointerdown', (e) => {
  grabbed = false;
  const rack = currentRack();
  if (nav.intro || e.button !== 0 || !rack?.grab(ndcOf(e), camera)) return;
  grab = { rack, x: e.clientX, y: e.clientY, moving: false, id: e.pointerId };
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!grab) return;
  if (!grab.moving && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) <= DRAG_PX) return;
  if (!grab.moving) { grab.moving = true; renderer.domElement.style.cursor = 'grabbing'; }
  if (focus.freeze?.key >= 0) focus.freeze = null;
  grab.rack.dragTo(ndcOf(e), camera);
});
const letGo = () => {
  if (!grab) return;
  grab.rack.release();
  grabbed = grab.moving;
  renderer.domElement.style.cursor = '';
  grab = null;
};
renderer.domElement.addEventListener('pointerup', letGo);
renderer.domElement.addEventListener('pointercancel', letGo);

// ---- keys ----
// Space play/pause, arrows back/skip and volume, L like, Tab / Shift+Tab next / previous section,
// Esc home. Scroll = volume (a sideways scroll turns the spinner instead). Nothing fires while typing (the search bar).
const typing = (e) => {
  const t = e.target;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};
const searchOpen = () => search.isOpen() || collectionList.isOpen();
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);
addEventListener('keydown', (e) => {
  if (typing(e) || searchOpen() || roof.isOpen || liner.isQueueCarouselOpen()) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (nav.intro) {
    if (MODIFIER_KEYS.has(e.key)) return;
    nav.skipIntro(curT);
    if (e.key === 'Tab' || e.key === 'Escape') { e.preventDefault(); return; }
  }
  const cmd = { ' ': 'toggle', ArrowRight: 'next', ArrowLeft: 'previous', l: 'like', L: 'like', m: 'mute', M: 'mute' }[e.key];
  if (cmd) { e.preventDefault(); music.command(cmd); return; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    music.command('volume', (player.volume ?? 70) + (e.key === 'ArrowUp' ? 5 : -5));
  } else if (e.key === 'Tab') {
    e.preventDefault();
    nav.step(e.shiftKey ? -1 : 1);
  } else if (e.key === 'Escape') {
    // one step back at a time: the album, the rack, and from the entrance the whole shop
    if (spread.isOpen) spread.close(); else if (nav.at !== AT_HOME) nav.go(AT_HOME); else if (!e.repeat) roof.open();   // (held down it would lift the roof on and off)
  }
});
// scroll keeps its own running volume (player state lags a few hundred ms behind).
// Scrolling down turns it down (Lajoon's ask; with macOS natural scrolling that is the finger moving down).
let wheelVol = null, wheelIdle = 0;
addEventListener('wheel', (e) => {
  if (settingsPanel.isOpen() || search.isOpen() || collectionList.isOpen() || spread.isOpen || roof.isOpen || liner.isOpen()) return; // the wheel scrolls sheets/slips then, never the volume
  // mostly sideways (trackpad swipe): a rack that turns by hand takes it, and the volume stays put
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    if (currentRack()?.wheel(e.deltaX) && focus.freeze?.key >= 0) focus.freeze = null;
    return;
  }
  wheelVol = Math.min(100, Math.max(0, (wheelVol ?? player.volume ?? 70) + e.deltaY * 0.05));
  music.command('volume', wheelVol);
  clearTimeout(wheelIdle);
  wheelIdle = setTimeout(() => { wheelVol = null; }, 600);
}, { passive: true });

const lookM = new THREE.Matrix4(), _look = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const pinPose = (a) => (a ? { pos: new THREE.Vector3(...a.slice(0, 3)), target: new THREE.Vector3(...a.slice(3, 6)) } : null);
let pinnedPose = pinPose(pinned);

let lastT = 0;
let hoverOn = -1;
let trayDone = false;
let pickDone = false;
// the frame-rate readout in the corner (Settings > Frame rate, or ?fps=1): fps.js
const fps = createFpsTicket();

const FOVEA = params.has('fovea') ? Number(params.get('fovea')) : 0.45; // reach of full detail, share of the height
// ?foveaAt=x,y pins where you look (uv, y up) for screenshots, e.g. 0.1,0.15 = on the suitcase
const FOVEA_AT = params.get('foveaAt')?.split(',').map(Number) ?? null;
let barsK = 1; // the bars' last value, so a skip mid-way never makes them jump back up
let lastWallAt = 0, lastGapMs = 0;
function frame(t, dtOverride, draw = true) {
  const wallNow = performance.now();
  lastGapMs = lastWallAt ? wallNow - lastWallAt : 0;
  lastWallAt = wallNow;
  // wall-clock time: a slow frame rate must not stretch flights, so allow a long step (nav and racks cope)
  const dt = dtOverride ?? Math.min(0.25, Math.max(0, t - lastT));
  lastT = curT = t;
  // lamps wake one by one as the intro's camera nears them (env.js lampWake); last frame's camera z
  lampWake.camZ = nav.intro && !pinnedPose ? nav.pose.pos.z : null;
  const sunNow = timeOfDay.update(t);
  const pose = nav.update(t, dt);
  if (!everPlaced && nav.introDone) placeFirst(); // the camera reached home before the last page came in
  const moving = nav.intro || nav.phase === 'fly';
  if (fillJobs.size && (!moving || lastGapMs < 95)) runFillJob();
  pumpBakes();
  const c = pinnedPose ?? pose;
  rig.position.copy(c.pos);
  // the intro's lens (nav.js SHOT) widens to BASE_FOV; a pinned ?cam keeps the normal one
  const fov = pinnedPose ? BASE_FOV : pose.fov ?? BASE_FOV;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  const hideStreet = streetCull && !nav.intro && streetHidden(c.pos);
  if (street.root.visible === hideStreet) street.root.visible = !hideStreet;
  const hideHall = streetCull && !nav.intro && hallHidden(c.pos, _look.subVectors(c.target, c.pos));
  if (shop.userData.hall && shop.userData.hall.visible === hideHall) shop.userData.hall.visible = !hideHall;
  // Matrix4.lookAt uses the camera convention (looks down -z); Object3D.lookAt on a group would face the other way.
  rig.quaternion.setFromRotationMatrix(lookM.lookAt(c.pos, c.target, UP));
  for (const { pivot, side } of street.leaves) pivot.rotation.y = side * -nav.doorOpen(t) * DOOR_SWING;
  // the tilt holds while a rack record is up: turning the camera under it would slide the record across
  // the rack (keepUnderCursor keeps it on the spot where the hover began), as if the cursor were carrying
  // it.
  const atRack = currentRack();
  // Input can wake a frame from idle. Don't apply that whole idle gap to a fresh cursor target.
  tilt.step(dtOverride ?? Math.min(dt, 1 / 24), !spread.isOpen && (atRack?.hovered ?? -1) >= 0);
  const rackPointer = !suitcase.over && !roof.isOpen && !spread.isOpen && !collectionList.isOpen() ? pointer : null;
  const hoverHit = focusCam.update(dt, atRack, rackPointer);
  focusCam.place();

  // ?hover=N holds record N up on the rack you are at (a pinned ?cam counts as the table)
  const hoverAt = pinnedPose && nav.at === AT_HOME ? 0 : nav.settled ? nav.at : -1;
  if (hoverArg !== null && hoverAt !== hoverOn) {
    if (racks[hoverOn]) racks[hoverOn].forceHover = null;
    hoverOn = hoverAt;
  }
  if (hoverArg !== null && racks[hoverOn] && hoverOn >= 0) racks[hoverOn].forceHover = hoverArg;
  // only the rack you are standing at reacts to the cursor, and only once the flight has settled
  racks.forEach((rack, i) => {
    if (!rack || !rack.root.visible) return;
    const active = (nav.settled && nav.at === i) || (!!pinnedPose && i === hoverAt);
    rack.update(dt, camera, active ? rackPointer : null, active, focusCam.pickCamera(), rack === atRack ? hoverHit : null);
  });
  // the record the camera is on, where it is on screen now (steerClear works from it next frame)
  focusCam.held = atRack && !pinnedPose && !spread.isOpen && focus.aimed >= 0 && atRack.hovered === focus.aimed ? atRack.screenBox(camera) : null;
  // an album or playlist under the cursor: fetch its songs now, so its page is printed by the time the sleeve opens
  const hovItem = currentRack()?.core.sleeves[currentRack().hovered]?.item;
  if (canSpread(hovItem)) spread.prefetch(hovItem);

  const ui = nav.introDone || !!pinnedPose;
  suitcase.tuck(!!currentRack() && !pinnedPose); // at a rack the case tucks down out of the records' way
  if (tour.wantsPlayer) suitcase.wake(0.5); // ...but not while the tour's note is telling you about it
  suitcase.show(ui, shotMode); // the lid flicks open the first time, when the intro reaches home
  suitcase.update(dt, t);
  menu.show(ui);
  tour.update(ui && !pinnedPose, tilt.x, tilt.y, nav.at === AT_HOME);
  const uiTiltX = THREE.MathUtils.clamp(tilt.x - focus.yaw * 2.2, -1.2, 1.2);
  const uiTiltY = THREE.MathUtils.clamp(tilt.y + focus.pitch * 2.2, -1.2, 1.2);
  liner.tilt(uiTiltX, uiTiltY);
  menu.update(!pinnedPose && nav.at !== AT_HOME);
  if (!draw) return;
  updateLod(camera); // far squares of bricks and flagstones as plain boxes (kit.js)
  if (!params.has('allLights')) lightSlots.update(camera, dt); // ?allLights keeps every lamp on (to compare)
  updateShadows(t);
  if (painter) {
    // cheaper paint while the camera travels (?motion=1 pins it on, to compare in screenshots)
    painter.setMotion?.(params.get('motion') === '1' || ((nav.intro || nav.phase === 'fly') && !pinnedPose));
    // painted cinema bars while the intro plays; a skip wipes them off with the flight home
    painter.setBars?.(pinnedPose ? 0 : nav.intro ? introBars(t) : nav.phase === 'fly' && !nav.introDone ? Math.min(barsK, Math.max(0, 1 - nav.progress / 0.6)) : 0);
    barsK = painter.bars ?? 0;
    // a long trip's cut hides under a paint wipe (nav.js JUMP)
    painter.setWipe?.(pinnedPose ? 0 : nav.wipe, nav.wipeSeed);
    const il = introLight.update({ cine: barsK, door: nav.doorOpen(t), camZ: c.pos.z, sunE: sunNow.e });
    painter.setGrade?.(il.grade, il.vignette);
    painter.setBoilHeld?.(!!pacer?.deep);
    // full paint detail around where you look (the eased cursor), cheaper toward the corners (?fovea=0: off)
    if (FOVEA_AT) painter.setFovea?.(FOVEA_AT[0], FOVEA_AT[1], FOVEA);
    else painter.setFovea?.((tilt.x + 1) / 2, 1 - (tilt.y + 1) / 2, FOVEA);
    updateSharpTag(ui);
    const whole = painter.stats.full;
    painter.render(scene, camera, t, suitcase.overlay);
    // something changed while nothing was moving (a cover arrived): full rate for a moment. Not for the sun's
    // creep: that one frame is all there is to it, every 5 s all day, and waking for each kept a still shop
    // looking at itself 16 times a second instead of 2.
    if (painter.stats.full !== whole && pacer?.deep && !timeOfDay.stepped) pacer.kick();
  } else { updateSharpTag(ui); renderer.render(scene, camera); renderOverlay(renderer, suitcase.overlay); }
}

// The words on the name tag under the cursor, at the screen's own resolution (tagsharp.js). They lie over the
// whole picture, so it stands aside for anything the picture would pass in front of the tag: a record being picked
// or flying to the suitcase, the suitcase in hand, the list, and a trip's bars or paint wipe.
const sharpTag = createSharpTag();
const sharpTags = [];
const tagOccluders = () => {
  const box = suitcase.caseBox();
  return box ? [box] : null;
};
function updateSharpTag(ui) {
  const rack = currentRack(), core = rack?.core;
  const covered = !ui || suitcase.over || suitcase.flying || suitcase.tray.moving || collectionList.isOpen() || spread.isOpen
    || !!core?.sleeves[core.hovered]?.picking || (painter?.bars ?? 0) > 0
    || (!pinnedPose && nav.wipe > 0.001 && nav.wipe < 1.999);
  sharpTags.length = 0;
  if (!covered) sharpTags.push(core?.tag);
  if (sharpTag.update(camera, sharpTags, tagOccluders)) painter?.invalidate();
}

addEventListener('resize', () => {
  renderer.setPixelRatio(quality.pixelRatio()); // (a move to a screen with another pixel ratio)
  renderer.setSize(innerWidth, innerHeight);
  painter?.setSize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
// Sharpness changed, or the cool-down stepped in or out: the same picture with more or fewer pixels
quality.onChange(() => {
  const r = quality.pixelRatio();
  if (renderer.getPixelRatio() !== r) {
    renderer.setPixelRatio(r);
    renderer.setSize(innerWidth, innerHeight);
    painter?.setSize();
  }
  pacer?.kick();
});

// ---- frame pacing (see pacer.js): full rate only while something moves ----
let pacer = null;
const camWas = new THREE.Matrix4();
function watchCamera() {
  // the camera still easing (cursor tilt, hover orbit, zoom) counts as movement
  const a = camera.matrixWorld.elements, b = camWas.elements;
  for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-5) { pacer?.kick(); break; }
  camWas.copy(camera.matrixWorld);
}
for (const ev of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup']) addEventListener(ev, () => pacer?.kick(), { passive: true, capture: true });
document.addEventListener('pointerleave', () => pacer?.kick());
for (const k of ['covers', 'fps', 'maxFps']) settings.on(k, () => pacer?.kick());
// back on screen, or the GPU context was lost and restored: paint the whole frame, whatever the painter remembers
document.addEventListener('visibilitychange', () => painter?.invalidate());
// A picked song waits for its record to land and the arm to drop. If the window is hidden or closed before
// then, no frame will ever get it there: start the song this instant instead (not "once it has loaded": a closing
// page could not wait for that, and hiding comes first when a window closes).
const startCuedNow = () => suitcase.suitcase.startNow({ wait: false });
document.addEventListener('visibilitychange', () => { if (document.hidden) startCuedNow(); });
addEventListener('pagehide', startCuedNow);
renderer.domElement.addEventListener('webglcontextrestored', () => { painter?.invalidate(); renderer.shadowMap.needsUpdate = true; restoreCovers(); });

// Deterministic time for screenshots: ?shot, then window.__seek(seconds).
// brush strokes get placed from every spot the camera visits (nothing in the old looks pays for this)
// (kept between runs: the second start reads them back instead of ~3 s of placing, see strokecache.js)
const strokesIn = painter?.bakeStrokesCached(scene, paintViews(HOME, STATIONS)) ?? Promise.resolve();
strokesIn.then(() => { streetCull = true; });

if (shotMode) {
  // let shelves, covers and fonts arrive, then settle all animation (big dt) before the frame is captured
  const waitFor = async (cond, ms) => { const t0 = performance.now(); while (!cond() && performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 50)); };
  window.__pin = (a) => { pinnedPose = pinPose(a); }; // [x, y, z, tx, ty, tz]: another ?cam without loading again
  window.__seek = async (t) => {
    await strokesIn;
    await waitFor(() => shelvesLoaded, 20000);
    await new Promise((r) => setTimeout(r, 300));
    await Promise.all([suitcase.ready(), menu.ready(), ...racks.map((r) => r?.ready())]);
    menu.relayout();
    frame(t, 10);
    await new Promise((r) => setTimeout(r, 100)); // tag and sign textures are drawn a tick later
    await Promise.all(racks.map((r) => r?.ready()));
    frame(t, 10);
    // ?at=0&hover=4&pick=0.5: click the held-up record, then freeze the vinyl's flight into the suitcase at that fraction
    if (params.has('pick')) {
      if (!pickDone) {
        pickDone = true;
        racks[hoverOn]?.click();
        for (let k = 0; k < 600 && !suitcase.flying; k++) frame(t, 0.02, false); // let the slide-out play, no drawing
        await new Promise((r) => setTimeout(r, 100));
      }
      suitcase.freezeFlight(Number(params.get('pick')));
      frame(t, 0.0001);
    }
    // ?open=k: press album record k on the rack you are at (the album gatefold); ?spreadhover=j points at its
    // song j (from 0); ?spreadfly=0.6 and ?spreadopen=0.4 hold it there on its way out and on its hinge
    if (params.has('open') && !spread.loaded) {
      const rack = racks[hoverOn >= 0 ? hoverOn : nav.at];
      const s = rack?.core.sleeves[Number(params.get('open'))];
      if (s) {
        const at = (k) => (params.has(k) ? Number(params.get(k)) : 1);
        spread.open(s.item, s);
        await waitFor(() => spread.loaded, 5000);
        spread.seek({ fly: at('spreadfly'), open: at('spreadopen'), song: params.has('spreadhover') ? Number(params.get('spreadhover')) : null });
        frame(t, 0.02, false);
        await new Promise((r) => setTimeout(r, 500));  // the lights go down, the record edges out
        await Promise.all(racks.map((r) => r?.ready()));
        frame(t, 0.0001);
      }
    }
    // ?tray=0.6: a search pick, frozen 0.6 s into the drawer (after the hand-off, the record's flight too)
    if (params.has('tray') && !trayDone) {
      trayDone = true;
      const { shelves } = await music.shelves();
      const item = shelves[0].items[1];
      const cover = getCover(item.art, 512);
      await cover.loaded;
      suitcase.dispense(cover.tex);
      const at = Number(params.get('tray'));
      suitcase.tray.seek(at);
      if (at > suitcase.tray.handAt) suitcase.freezeFlight(Math.min(0.999, (at - suitcase.tray.handAt) / suitcase.flightDuration));
      for (let i = 0; i < 30; i++) frame(t, 0.05);   // the case rises to make room for the drawer (frozen meanwhile)
      frame(t, 0.0001);
    }
    return true;
  };
  window.__ready = true;
} else {
  // Compile the whole scene (hidden parts too), the rack shader variants (unpinned toon, crisp labels/covers),
  // and the suitcase overlay in the background first, then draw one whole painted frame of the intro's first
  // pose and wait for the GPU before starting the clock, so uploads and links never stall the first frame.
  const rackWarmGeo = new THREE.PlaneGeometry(0.01, 0.01);
  const rackWarmTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  rackWarmTex.needsUpdate = true;
  const rackWarmMats = [
    unpinned(toon('#ffffff')),
    unpinned(toon('#ffffff', { map: rackWarmTex })),
    crisp({ map: rackWarmTex }),
    crisp({ map: rackWarmTex, alphaTest: 0.4 }),
    crispText({ map: rackWarmTex, alphaTest: 0.4 }),
  ];
  const rackWarm = new THREE.Group();
  for (const m of rackWarmMats) rackWarm.add(new THREE.Mesh(rackWarmGeo, m));
  scene.add(rackWarm);
  const warmed = Promise.all([
    warmUp(renderer, scene, camera, scene, painter?.target ?? null),
    warmUp(renderer, suitcase.overlay.scene, suitcase.overlay.camera, suitcase.overlay.scene, painter?.target ?? null, { draw: true }),
  ]).finally(() => {
    scene.remove(rackWarm);
    rackWarmGeo.dispose();
    rackWarmTex.dispose();
  });
  renderer.info.render.frame = 0; // atlas bakes and warm-up scratch draws are not intro frames
  Promise.all([strokesIn, Promise.race([warmed, new Promise((r) => setTimeout(r, 4000))])]).catch(() => {}).then(() => {
    const t0 = Number(params.get('t')) || 0;
    frame(t0, 0);
    const gl = renderer.getContext();
    renderer.setRenderTarget(null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    const start = performance.now() - t0 * 1000;
    pacer = createPacer({
      renderer,
      step: (now) => { fps.tick(); frame((now - start) / 1000, undefined, !roof.covering); watchCamera(); },
      busy: () => nav.intro || !nav.settled || spread.busy || suitcase.flying || suitcase.tray.moving || suitcase.over || suitcase.suitcase.lidMoving || roof.busy,
      // a spinning record on screen wants a smooth turn; otherwise only lanterns and the boil move (Brush strokes: only the ragged border boils; the older looks: all of it)
      idleFps: () => (player?.playerState === 1 && suitcase.tucked < 0.5 ? 30 : 12),
      quality,
    });
    pacer.start();
  });
}
