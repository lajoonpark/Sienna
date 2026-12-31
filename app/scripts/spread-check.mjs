// The album gatefold with a real mouse (fake store, ?albums=1: the albums sit on the counter easel, station 3).
//   node scripts/spread-check.mjs [out_dir]      (GPU; SIENNA_PORT, SIENNA_WC)
// Presses albums and checks: the sleeve leaves the rack, opens, prints its songs and fits the window (900x600 too);
// pointing at a song edges the record out; arrows, Home/End and Enter work; Esc and a click beside it close it
// without leaving the rack or playing; closing halfway and pressing it again turn it round; a song plays from
// inside its album; "Play the album" plays track 1; a sleeve always comes back to its rack; a 200-song playlist
// scrolls smoothly and can be searched; the wheel leaves the volume alone; reduced motion opens it at once.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { glArgs } from './safe.mjs';
const out = process.argv[2] ?? 'spread-out';
mkdirSync(out, { recursive: true });
const port = Number(process.env.SIENNA_PORT) || 5251;
const server = await createServer({ server: { port, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
await server.listen();
const b = await chromium.launch({ args: glArgs() });
const W = 1280, H = 760;
let problems = 0;
const fail = (msg) => { problems++; console.log('PROBLEM', msg); };
const page = await b.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', (e) => fail(`pageerror ${e.message}`));
async function visit(query) {
  await page.goto(`http://127.0.0.1:${port}/index.html?${query}&wc=${process.env.SIENNA_WC ?? 0}`, { timeout: 180000 });
  await page.waitForFunction(() => window.__siennaDebug?.state.settled, null, { timeout: 240000 });
  await page.waitForFunction(() => { const r = window.__siennaDebug.rack; return r?.root.visible && r.core.sleeves.length && r.core.sleeves.every((s) => s.hidden || (s.mesh.visible && s.drop < 0.01)); }, null, { timeout: 240000, polling: 500 });
  await page.waitForTimeout(2000);
}
await visit('albums=1&at=3');
console.log('renderer:', await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const e = gl.getExtension('WEBGL_debug_renderer_info'); return gl.getParameter(e.UNMASKED_RENDERER_WEBGL); }));

const sleeveAt = (k) => page.evaluate((k) => {
  const d = window.__siennaDebug, cam = d.camera, s = d.rack.core.sleeves[k];
  s.mesh.updateWorldMatrix(true, false);
  const v = s.mesh.getWorldPosition(cam.position.clone()).project(cam);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, kind: s.item.kind, title: s.item.title };
}, k);
const state = () => page.evaluate(() => {
  const d = window.__siennaDebug, sp = d.spread, root = document.querySelector('.gf'), page = root?.querySelector('.gf-page').getBoundingClientRect(), leaf = root?.querySelector('.gf-inside').getBoundingClientRect();
  return { open: sp.isOpen, loaded: sp.loaded, still: !!sp.state?.still, hovered: sp.hovered, rows: root?.querySelectorAll('.gf-row').length ?? 0,
    roots: document.querySelectorAll('.gf').length, away: d.rack?.core.sleeves.filter((s) => s.away).length ?? 0, hidden: d.rack?.core.sleeves.filter((s) => !s.hidden && !s.mesh.visible).length ?? 0,
    fits: !root || (leaf.left >= 0 && leaf.top >= 0 && page.right <= innerWidth && leaf.bottom <= innerHeight) };
});
const player = () => page.evaluate(() => { const p = window.__siennaDebug.player; return { videoId: p.videoId, title: p.title, volume: p.volume }; });
const still = () => page.waitForFunction(() => { const s = window.__siennaDebug.spread; return s.loaded && s.state.still; }, null, { timeout: 15000 });
const gone = () => page.waitForFunction(() => !document.querySelector('.gf'), null, { timeout: 5000 });
const step = (name, ...more) => console.log(name.padEnd(34), ...more.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))));

async function hoverAlbum(k) {
  await page.mouse.move(W * 0.5, H * 0.97);
  await page.waitForTimeout(500);
  const s = await sleeveAt(k);
  await page.mouse.move(s.x - 30, s.y - 30);
  await page.mouse.move(s.x, s.y, { steps: 6 });
  await page.waitForTimeout(700);
  return s;
}
async function openAlbum(k) {
  const s = await hoverAlbum(k);
  await page.mouse.click(s.x, s.y);
  await still();
  await page.waitForTimeout(150);
  return state();
}
const rowAt = async (i) => { const r = await page.locator('.gf-row').nth(i).boundingBox(); return { x: r.x + r.width * 0.4, y: r.y + r.height / 2 }; };
const discTop = () => page.evaluate(() => document.querySelector('.gf-disc').getBoundingClientRect().top);

// 1. an album of 15 songs (index 5) opens, its sleeve gone from the rack
let st = await openAlbum(5);
step('open, 15 songs', st);
if (!st.open || st.rows !== 15) fail(`expected 15 songs, got ${st.rows}`);
if (st.away !== 1 || st.hidden !== 1) fail('the sleeve is still on the rack while it is open in front of you');
if (!st.fits) fail('the gatefold runs off the window');
await page.screenshot({ path: `${out}/1-open.png` });

// 2. pointing at a song edges the record out, and lights that song only
const rest = await discTop();
let p = await rowAt(4);
await page.mouse.move(p.x, p.y, { steps: 5 });
await page.waitForTimeout(700);
st = await state();
const up = rest - await discTop();
step('point at song 5', { hovered: st.hovered, recordUpPx: Math.round(up), lit: await page.locator('.gf-row.is-on').count() });
if (st.hovered !== 4 || await page.locator('.gf-row.is-on').count() !== 1) fail('song 5 is not the one lit');
if (up < 15) fail(`the record did not edge out (${up.toFixed(1)} px)`);
await page.screenshot({ path: `${out}/2-hover.png` });

// 3. the wheel scrolls the page, never the volume; the keyboard walks the songs and keeps them in view
const volume = (await player()).volume;
await page.mouse.wheel(0, 400);
await page.waitForTimeout(700);
if ((await player()).volume !== volume) fail('scrolling the songs turned the volume');
await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown');
if ((await state()).hovered !== 1) fail('Home, Down should be on song 2');
await page.keyboard.press('End');
await page.waitForTimeout(500);
const inView = await page.evaluate(() => { const r = document.querySelector('.gf-row.is-on').getBoundingClientRect(), l = document.querySelector('.gf-list').getBoundingClientRect(); return r.top >= l.top - 1 && r.bottom <= l.bottom + 1; });
step('End', { hovered: (await state()).hovered, inView });
if ((await state()).hovered !== 14 || !inView) fail('End should bring song 15 into view');

// 4. Esc closes it and stays at the rack; the sleeve is back
await page.keyboard.press('Escape');
await gone();
await page.waitForTimeout(200);
st = await state();
const at = await page.evaluate(() => window.__siennaDebug.state.at);
step('Esc', st, `station ${at}`);
if (st.open || st.away || st.hidden) fail('the sleeve did not come back to the rack');
if (at !== 3) fail('Esc with an album open also left the rack');

// 5. a click beside it closes it and plays nothing
const before = await player();
await openAlbum(5);
await page.mouse.click(W * 0.5, H * 0.985);
await gone();
if ((await player()).videoId !== before.videoId) fail('a click beside it played something');

// 6. halfway: Esc while it opens, then a press on it while it goes home. One gatefold, open, at the end
let s = await hoverAlbum(4);
await page.mouse.click(s.x, s.y);
await page.waitForTimeout(330);
await page.keyboard.press('Escape');
await page.waitForTimeout(140);
const book = await page.locator('.gf-cover').boundingBox();
if (!book) fail('it was gone 140 ms after Esc');
else await page.mouse.click(book.x + book.width / 2, book.y + book.height / 2);
await page.waitForTimeout(1500);
st = await state();
step('turned round halfway', st);
if (!st.open || st.roots !== 1 || st.away !== 1) fail('pressing it on its way home should open it again');
await page.keyboard.press('Escape');
await gone();

// 7. press song 3: it plays, the sleeve goes home, and the next song is the album's 4th
await openAlbum(5);
p = await rowAt(2);
await page.mouse.move(p.x, p.y, { steps: 5 });
await page.waitForTimeout(500);
await page.mouse.click(p.x, p.y);
await page.waitForTimeout(420);
await page.screenshot({ path: `${out}/3-flying.png` });
const flew = await page.evaluate(() => window.__siennaDebug.suitcase.flying);
await page.waitForTimeout(3500);
let pl = await player();
st = await state();
step('press song 3', pl, { flew, ...st });
if (!flew) fail('the record did not fly to the suitcase');
if (pl.videoId !== 'fakealb5_2') fail(`expected fakealb5_2 playing, got ${pl.videoId}`);
if (st.open || st.roots || st.away || st.hidden) fail('the sleeve did not go home after a pick');
await page.evaluate(() => window.__siennaDebug.music.command('next'));
await page.waitForTimeout(400);
pl = await player();
if (pl.videoId !== 'fakealb5_3') fail(`next should be track 4 (fakealb5_3), got ${pl.videoId}`);
// opened again, the song that is playing is marked
await openAlbum(5);
const marked = await page.evaluate(() => [...document.querySelectorAll('.gf-row')].findIndex((r) => r.getAttribute('aria-current') === 'true'));
step('playing now', `song ${marked + 1} is marked`);
if (marked !== 3) fail('song 4 should be marked as playing');
await page.keyboard.press('Escape');
await gone();

// 8. a 3-song album: Play the album plays track 1
st = await openAlbum(1);
if (st.rows !== 3) fail(`expected 3 songs, got ${st.rows}`);
await page.screenshot({ path: `${out}/4-small.png` });
await page.getByRole('button', { name: 'Play the album' }).click();
await page.waitForTimeout(3500);
pl = await player();
step('Play the album', pl);
if (pl.videoId !== 'fakealb1_0') fail(`it should start track 1 (fakealb1_0), got ${pl.videoId}`);

// 9. the smallest window
await page.setViewportSize({ width: 900, height: 600 });
await page.waitForTimeout(1200);
s = await sleeveAt(6);
await page.mouse.move(s.x, s.y, { steps: 5 });
await page.waitForTimeout(700);
await page.mouse.click(s.x, s.y);
await still();
await page.waitForTimeout(300);
st = await state();
step('900 x 600, 30 songs', st);
if (st.rows !== 30 || !st.fits) fail('30 songs should open in a gatefold that fits 900 x 600');
await page.screenshot({ path: `${out}/5-900.png` });
// search opens over the shop: the gatefold makes way
await page.evaluate(() => window.__siennaDebug.search.open());
await gone();
await page.keyboard.press('Escape');

// 10. a playlist of 200 (the library's Your playlists): scrolls smoothly, can be searched, Enter plays the find
await page.setViewportSize({ width: W, height: H });
await visit('songs=200&at=8');
const long = await page.evaluate(() => window.__siennaDebug.rack.core.sleeves.findIndex((x) => x.item?.play?.playlistId === 'fakepl0'));
st = await openAlbum(long);
if (st.rows !== 200) fail(`expected 200 songs, got ${st.rows}`);
const list = await page.locator('.gf-list').boundingBox();
await page.mouse.move(list.x + 100, list.y + 150);
const frames = page.evaluate(() => new Promise((res) => {
  const took = []; let last = performance.now();
  const f = (now) => { took.push(now - last); last = now; if (took.length < 110) requestAnimationFrame(f); else { took.sort((a, b) => a - b); res({ p95: +took[Math.floor(took.length * 0.95)].toFixed(1), top: Math.round(document.querySelector('.gf-list').scrollTop) }); } };
  requestAnimationFrame(f);
}));
for (let k = 0; k < 20; k++) { await page.mouse.wheel(0, 180); await page.waitForTimeout(40); }
const smooth = await frames;
step('200 songs, scrolling', smooth);
if (smooth.top < 1500) fail('the list hardly scrolled');
if (smooth.p95 > 40) fail(`scrolling 200 songs is not smooth (95% of frames under ${smooth.p95} ms)`);
await page.screenshot({ path: `${out}/6-long.png` });
await page.keyboard.press('/');
await page.keyboard.type('moon');
await page.waitForTimeout(300);
const found = await page.evaluate(() => ({ shown: [...document.querySelectorAll('.gf-row')].filter((r) => !r.hidden).length, count: document.querySelector('.gf-count').textContent }));
step('find "moon"', found);
if (!found.shown || found.shown >= 200) fail('finding a song did not narrow the list');
const want = await page.evaluate(() => { const sp = window.__siennaDebug.spread; return sp.state.songs[sp.hovered].play.videoId; });
await page.keyboard.press('Enter');
await page.waitForTimeout(4000);   // (it plays when the arm is down)
if ((await player()).videoId !== want) fail(`Enter should play the first find (${want})`);

// 11. reduced motion: it is simply there, and simply gone
await page.emulateMedia({ reducedMotion: 'reduce' });
await page.waitForTimeout(2500);
s = await hoverAlbum(long);
await page.mouse.click(s.x, s.y);
await page.waitForTimeout(120);
st = await state();
if (!st.still) fail('with reduced motion it should be open at once');
// closed and opened again before it has gone: it stays
await page.evaluate(() => { const sp = window.__siennaDebug.spread, a = sp.state.album; sp.close(); sp.open(a); });
await page.waitForTimeout(400);
st = await state();
if (!st.open || st.roots !== 1) fail('reopened at once, it went away all the same');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
st = await state();
step('reduced motion', st);
if (st.roots || st.away) fail('with reduced motion it should be gone at once');

console.log(problems ? `${problems} problem(s)` : 'ok');
await b.close();
await server.close();
process.exit(problems ? 1 : 0);
