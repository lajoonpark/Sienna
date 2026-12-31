// The shop's search (src/ledge-search.js), driven like a user. Two parts, side by side: search-lab.html?ledges with a
// scripted record store (keys, slow and failing answers, arrows, hovering, play next, an artist's records, typos), and
// the real shop (where a record stands, Walk there, the record's way to the suitcase, small and large windows).
// Usage: node scripts/ledge-check.mjs out_dir [lab|shop]      (SIENNA_PORT=5261)
import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { outDir, glArgs } from './safe.mjs';
const out = outDir(process.argv[2], 'sienna-ledges'), only = process.argv[3];
const port = Number(process.env.SIENNA_PORT) || 5261;
const server = await createServer({ server: { port, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: glArgs() });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (name) => console.log('ok  ', name);
const errors = [];
async function open(path, width = 1280, height = 720) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/${path}`, { timeout: 60000 });
  return page;
}
const HOTKEY = 'Control+Alt+KeyJ';

async function lab() {
  const page = await open('search-lab.html?ledges');
  await page.waitForFunction('window.__ready === true', null, { timeout: 30000 });
  const state = () => page.evaluate('window.__search.state');
  const until = (mode, q) => page.waitForFunction(([mode, q]) => { const s = window.__search.state; return s.mode === mode && !s.stale && (!q || s.items.some((t) => t.includes(q))); }, [mode, q]);
  const last = (list) => page.evaluate((l) => window[l].at(-1)?.title, list);
  // each question answers after its own delay, or not at all
  await page.evaluate(() => {
    const rec = (kind, title, by = 'Someone') => ({ kind, title, subtitle: by, duration: 100, ...(kind === 'artist' ? { browseId: `UC_${title}` } : { play: kind === 'song' ? { videoId: `v_${title}` } : { playlistId: `PL_${title}` } }) });
    window.__calls = []; window.__delay = {}; window.__broken = [];
    window.__stock = [rec('song', 'Lemon Tide'), rec('album', 'Harbour Songs')];
    window.__music.search = async (q, kind) => {
      window.__calls.push(`${q}/${kind}`);
      await new Promise((r) => setTimeout(r, window.__delay[`${q}/${kind}`] ?? window.__delay[q] ?? 20));
      if (window.__broken.includes(kind)) throw Error('offline');
      if (q.startsWith('zz') || q === 'lemin tide') return [];
      const one = kind.slice(0, -1);
      return Array.from({ length: 8 }, (_, i) => rec(one, i === 1 && kind === 'albums' ? 'Exact Album' : kind === 'artists' ? `Band, artist ${i}` : `${q} ${one} ${i}`));
    };
    window.__music.artistSongs = async (id) => ({ name: id, mix: { videoId: 'mixv', playlistId: 'RDEMmix' }, items: [rec('song', 'Their song'), rec('album', 'Their album')] });
  });

  await page.keyboard.press('Space');
  await page.keyboard.press(HOTKEY);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'lg-input', 'you can write from the first frame');
  assert.equal((await state()).mode, 'empty');
  await page.evaluate('window.__leaks.length = 0');
  await page.keyboard.type('one two', { delay: 25 });
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await until('hits', 'one two');
  assert.deepEqual(await page.evaluate('window.__leaks'), []);
  assert.deepEqual(await page.evaluate('window.__calls.sort()'), ['albums', 'artists', 'playlists', 'songs'].map((k) => `one two/${k}`), 'one question of each kind, once you stop writing');
  let s = await state();
  assert.equal(s.items.filter((t) => t.startsWith('song')).length, 4);
  assert.equal(s.items.length, 10);
  assert.equal(s.held, 'one two song 0');
  ok('writing: no key reaches the shop, one question a kind, ten records out, the best in hand');

  await page.locator('.lg-input').focus();
  for (const [key, want] of [['ArrowDown', 'one two song 2'], ['ArrowRight', 'one two song 3'], ['ArrowUp', 'one two song 1']]) {
    await page.keyboard.press(key);
    assert.equal((await state()).held, want, key);
  }
  assert.equal(await page.evaluate(() => document.getElementById(document.querySelector('.lg-input').getAttribute('aria-activedescendant')).textContent.includes('one two song 1')), true);
  await page.keyboard.press('Shift+Enter');
  await page.waitForFunction(() => document.querySelector('.lg-toast.show')?.textContent === 'one two song 1 plays next');
  assert.equal(await last('__next'), 'one two song 1');
  assert.equal((await state()).mode, 'hits', 'still open');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__played.length === 1);
  assert.equal(await last('__played'), 'one two song 1');
  assert.equal(await page.evaluate('window.__search.isOpen()'), false);
  await page.evaluate('window.__leaks.length = 0');
  await page.keyboard.press('Space');
  assert.deepEqual(await page.evaluate('window.__leaks'), [' ']);
  ok('arrows, Shift+Enter puts it next, Enter plays it and closes; the shop has its keys again');

  // Enter before there is an answer; an old slow answer does not replace a newer one
  await page.keyboard.press(HOTKEY);
  await page.evaluate(() => { window.__delay = { slow: 900, quick: 30 }; });
  await page.fill('.lg-input', 'early'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__played.length === 2);
  assert.equal(await last('__played'), 'early song 0');
  await page.keyboard.press(HOTKEY);
  await page.fill('.lg-input', 'slow'); await wait(350); await page.fill('.lg-input', 'quick');
  await until('hits', 'quick'); await wait(1000);
  assert.ok((await state()).items.every((t) => !t.includes('slow')));
  ok('Enter waits for the answer; an old answer that comes late is left alone');

  // one kind slow: the rest does not wait for it, and it takes its place without taking your record from you
  await page.evaluate(() => { window.__delay = { 'part/playlists': 1900 }; });
  await page.fill('.lg-input', 'part'); await until('hits', 'part song');
  assert.ok((await state()).items.every((t) => !t.startsWith('playlist')));
  await page.keyboard.press('ArrowRight');
  await until('hits', 'playlist: part');
  assert.equal((await state()).held, 'part song 1');
  ok('a slow kind joins later and leaves your record in your hand');

  // failing: one kind is no matter, all four say so and can be tried again
  await page.evaluate(() => { window.__broken = ['albums']; });
  await page.fill('.lg-input', 'half'); await until('hits', 'half song');
  await page.evaluate(() => { window.__broken = ['songs', 'albums', 'artists', 'playlists']; });
  await page.fill('.lg-input', 'boom'); await until('error');
  await page.evaluate(() => { window.__broken = []; });
  await page.getByRole('button', { name: 'Try again' }).click(); await until('hits', 'boom');
  ok('failures: part of an answer is shown, none can be tried again');

  // typos and nothing at all; lately
  await page.fill('.lg-input', 'lemin tide'); await until('none', 'Lemon Tide');
  await page.screenshot({ path: `${out}/typo.png` });
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
  await until('hits', 'Lemon Tide');
  await page.fill('.lg-input', 'zzzz'); await until('none');
  assert.equal((await state()).items.length, 0);
  await page.fill('.lg-input', ''); await until('empty', 'early song 0');
  assert.deepEqual((await state()).items, ['song: early song 0', 'song: one two song 1']);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sienna.recentSearches')).length), 2);
  ok('a typo offers what you may have meant; the empty board, what you looked for lately');

  // an artist: their records, Esc back, their mix; an exact title is held up whatever kind it is
  await page.fill('.lg-input', 'exact album'); await until('hits', 'Exact Album');
  assert.equal((await state()).held, 'Exact Album');
  await page.getByRole('button', { name: 'Open' }).click();
  assert.equal(await last('__opened'), 'Exact Album');
  await page.keyboard.press(HOTKEY); await until('hits', 'Exact Album');
  const artist = page.locator('.lg-slot[data-kind="artist"]').first();
  await artist.click();
  assert.match((await state()).held, /artist 0/);
  await page.getByRole('button', { name: 'Open' }).click();
  await until('hits', 'Their album');
  await page.keyboard.press('Escape');
  await until('hits', 'artist 0');
  assert.equal(await page.evaluate('window.__search.isOpen()'), true);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__played.length === 3);
  assert.deepEqual(await page.evaluate('window.__played.at(-1).play'), { videoId: 'mixv', playlistId: 'RDEMmix' });
  ok('albums open; an artist opens on their own records, Esc goes back, and plays as their mix');

  // hovering: a record under a resting cursor is not picked up, a moving hand's is
  await page.mouse.move(980, 230);
  await page.keyboard.press(HOTKEY); await page.fill('.lg-input', 'rest'); await until('hits', 'rest'); await wait(700);
  assert.equal((await state()).held, 'rest song 0');
  await page.mouse.move(985, 236, { steps: 4 }); await wait(250);
  assert.equal((await state()).held, 'rest song 1');
  await page.mouse.click(985, 236);
  await page.waitForFunction(() => window.__played.length === 4);
  await page.keyboard.press(HOTKEY); await wait(500);
  await page.mouse.click(1265, 400);
  assert.equal(await page.evaluate('window.__search.isOpen()'), false, 'a press beside it closes it');
  ok('hovering swaps, a resting cursor does not; a press plays, one beside it closes');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.press(HOTKEY); await page.fill('.lg-input', 'calm'); await until('hits', 'calm');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__played.length === 5);
  ok('reduced motion: it plays at once');

  // another account in the middle of a question: its own answers, not the last one's
  await page.keyboard.press(HOTKEY);
  await page.evaluate(() => { window.__delay.acct = 500; window.__calls.length = 0; });
  await page.keyboard.type('acct', { delay: 20 });
  await page.waitForFunction(() => window.__calls.length === 4);
  await page.evaluate(() => window.__music.switchAccount(1));
  await until('hits', 'acct'); await wait(700);
  assert.equal(await page.evaluate(() => window.__calls.length), 8, 'the last account\'s answers are shown to the next');
  ok('another account asks again');
}

async function shop() {
  const page = await open('index.html?at=home&albums=1&playlists=1');
  await page.waitForFunction(() => window.__siennaDebug?.state.introDone && window.__siennaDebug.racks.filter((r) => r?.core.sleeves.length).length >= 5, null, { timeout: 60000 });
  const settle = (q) => page.waitForFunction((q) => { const s = window.__siennaDebug.search.state; return s.mode === 'hits' && !s.stale && s.items.some((t) => t.toLowerCase().includes(q)); }, q);
  await page.keyboard.press(HOTKEY);
  // frames while you write and the records come out
  await page.evaluate(() => { window.__gaps = []; let t = performance.now(); const go = () => { const n = performance.now(); window.__gaps.push(n - t); t = n; if (window.__gaps.length < 400) requestAnimationFrame(go); }; requestAnimationFrame(go); });
  await page.keyboard.type('lemon', { delay: 60 });
  await settle('lemon'); await wait(1600);
  const gaps = await page.evaluate(() => window.__gaps.slice(2).sort((a, b) => b - a));
  console.log(`     frames: worst ${gaps.slice(0, 3).map((g) => g.toFixed(0)).join(', ')} ms, ${gaps.filter((g) => g > 50).length} of ${gaps.length} over 50 ms`);
  await page.screenshot({ path: `${out}/shop.png` });
  for (const [w, h] of [[720, 520], [1024, 640], [1920, 1080], [900, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await wait(700);
    const bad = await page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(), seen = [...document.querySelectorAll('.lg-board, .lg-info h2, .lg-act button, .lg-where, .lg-slot:not(.is-gone) .lg-t, .lg-slot:not(.is-gone) .lg-m, .lg-keys')].filter((e) => e.textContent || e.matches('.lg-board'));
      const out = seen.filter((e) => { const b = box(e); return b.left < 0 || b.top < 0 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5; }).map((e) => `outside: ${e.className} ${e.textContent}`);
      const words = seen.filter((e) => !e.matches('.lg-board'));
      words.forEach((a, i) => words.slice(i + 1).forEach((b) => { const p = box(a), q = box(b); if (p.right > q.left + 1 && q.right > p.left + 1 && p.bottom > q.top + 1 && q.bottom > p.top + 1) out.push(`over each other: ${a.textContent} / ${b.textContent}`); }));
      const small = Math.min(...words.map((e) => parseFloat(getComputedStyle(e).fontSize) * document.querySelector('.lg-stage').currentCSSZoom));
      if (small < 12.5) out.push(`lettering of ${small} px`);
      return out;
    });
    await page.screenshot({ path: `${out}/shop-${w}x${h}.png` });
    assert.deepEqual(bad, [], `${w}x${h}`);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  ok('every window size: all inside, no words over each other, nothing too small to read');

  // the keyboard stays in the search: on a button whose record is swapped under it, and over Up next or Liked music
  await page.getByRole('button', { name: 'Play next' }).focus();
  await page.keyboard.press('ArrowDown'); await wait(120);
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('.lg')), true, 'an arrow key on a button lost the keyboard');
  await page.keyboard.press('Escape'); await wait(500);
  await page.evaluate(() => { const d = window.__siennaDebug; d.collectionList.open({ title: 'Liked music', kind: 'playlist', play: { playlistId: 'LM' } }, async () => []); });
  await wait(500);
  await page.keyboard.press(HOTKEY); await wait(400);
  await page.keyboard.type('lemon', { delay: 40 });
  assert.equal(await page.locator('.lg-input').inputValue(), 'lemon', 'Liked music takes the keys from the search over it');
  await settle('lemon'); await wait(900);
  await page.keyboard.press('Escape'); await wait(500);
  await page.evaluate(() => window.__siennaDebug.liner.openQueue()); await wait(900);
  await page.keyboard.press(HOTKEY); await wait(400);
  assert.equal(await page.evaluate(() => window.__siennaDebug.liner.isOpen()), false, 'Up next stays open, with its keys, under the search');
  await page.keyboard.type('lemon', { delay: 40 }); await settle('lemon'); await wait(1200);
  ok('the keyboard stays in the search, whatever was open before it');

  // Walk there: that shelf, with that record up, until the cursor moves
  await page.keyboard.press('ArrowRight');
  const held = (await page.evaluate(() => window.__siennaDebug.search.state)).held;
  await page.getByRole('button', { name: 'Walk there' }).click();
  await page.waitForFunction(() => window.__siennaDebug.state.settled && window.__siennaDebug.state.at >= 0 && window.__siennaDebug.racks[window.__siennaDebug.state.at].hovered >= 0, null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => { const d = window.__siennaDebug, r = d.racks[d.state.at]; return r.core.sleeves[r.hovered].item.title; }), held);
  await wait(900);
  await page.screenshot({ path: `${out}/walked.png` });
  await page.mouse.move(640, 60, { steps: 5 }); await wait(500);
  assert.equal(await page.evaluate(() => { const d = window.__siennaDebug; return d.racks[d.state.at].hovered; }), -1, 'the cursor has it back');
  ok('Walk there goes to the shelf and holds that record up until you move');

  // play: it flies to the suitcase and plays; next goes into the queue
  await page.keyboard.press(HOTKEY); await page.fill('.lg-input', 'moon'); await settle('moon');
  const first = (await page.evaluate(() => window.__siennaDebug.search.state)).held;
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !window.__siennaDebug.search.isOpen());
  // straight back into search, with that record still in the air
  await page.keyboard.press(HOTKEY); await page.fill('.lg-input', 'night'); await settle('night');
  const after = (await page.evaluate(() => window.__siennaDebug.search.state)).held;
  await page.keyboard.press('Shift+Enter');
  await page.waitForFunction(() => document.querySelector('.lg-toast.show'));
  const queue = await page.evaluate(() => window.__siennaDebug.music.queue());
  assert.equal(queue.find((s) => s.selected).title, first);
  assert.equal(queue[queue.findIndex((s) => s.selected) + 1].title, after);
  ok('Enter: the record goes to the suitcase and plays; Shift+Enter: straight after it in the queue');

  // an album opens as the gatefold
  await page.fill('.lg-input', 'piazza waltz'); await settle('album: piazza waltz');
  await page.locator('.lg-slot[data-kind="album"]').first().click();
  await page.getByRole('button', { name: 'Open' }).click();
  await page.waitForFunction(() => window.__siennaDebug.spread.isOpen && !window.__siennaDebug.search.isOpen());
  await page.keyboard.press(HOTKEY);
  await page.waitForFunction(() => !window.__siennaDebug.spread.isOpen);
  ok('an album opens as the gatefold, and search puts it away again');
}

try {
  const runs = await Promise.allSettled([only !== 'shop' && lab(), only !== 'lab' && shop()]);
  for (const r of runs) if (r.status === 'rejected') throw r.reason;
  assert.deepEqual(errors, []);
  console.log('all ledge checks passed');
} finally { await browser.close(); await server.close(); }
