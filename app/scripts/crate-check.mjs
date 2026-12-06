// The shop's index crate (suitcase/index-crate.js): the shelves as divider cards in a crate beside
// the case, Restock and Settings as tags on its front rail. Checks that every name shows and none overlaps,
// hover lifts a card, a press goes there and never reaches the racks, the crate sinks at a rack and comes back
// near the corner, the hidden buttons work from the keyboard, and the tags open Settings and run Restock.
// Usage: node scripts/crate-check.mjs <out_dir>   (SIENNA_PORT, SIENNA_VIEWPORT=WxH)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { outDir, glArgs } from './safe.mjs';

const out = outDir(process.argv[2], 'sienna-crate');
const port = Number(process.env.SIENNA_PORT) || 5344;
const [vw, vh] = (process.env.SIENNA_VIEWPORT || '1280x720').split('x').map(Number);
const server = await createServer({ server: { port, host: '127.0.0.1', strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: glArgs() });
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const debug = (fn, arg) => page.evaluate(fn, arg);
const rects = () => debug(() => window.__siennaDebug.menu.rects());
const mid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
try {
  await page.goto(`http://127.0.0.1:${port}/?at=home`, { timeout: 180000 });
  await page.waitForFunction(() => window.__siennaDebug?.state.introDone, null, { timeout: 120000 });
  await wait(2500);
  await shot('1-home');

  // no keys left floating over the picture
  // (closed panels keep their keys in the page, see-through: only what can be seen counts)
  const keys = await page.locator('.ui-key').evaluateAll((ks) => ks.filter((k) => {
      if (!k.getClientRects().length) return false;
      for (let p = k; p; p = p.parentElement) { const cs = getComputedStyle(p); if (+cs.opacity === 0 || cs.visibility === 'hidden' || cs.display === 'none') return false; }
      const r = k.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    })
    .map((k) => `${k.textContent.trim()} in .${[...(k.closest('[class]:not(.ui-key)')?.classList ?? [])].join('.')}`));
  assert.deepEqual(keys, [], 'keys are still on the page');

  // every shelf has a tab, HOME at the front is the one you are at, and no two tabs in a lane overlap
  const sections = await debug(() => { const s = window.__siennaDebug.state.sections; return Array.isArray(s) ? s.length : s; });
  let { tabs, tags, crate } = await rects();
  assert.equal(tabs.length, Math.min(sections, 10) + 1, 'one tab per shelf, and HOME');
  assert.equal(tabs.at(-1).label, 'Home');
  assert.ok(tabs.at(-1).current, 'HOME is lit at home');
  for (const t of tabs) {
    assert.ok(t.left >= 0 && t.right <= vw && t.top >= 0 && t.bottom <= vh, `${t.label} is off screen`);
    assert.ok(t.left >= crate.left - 2 && t.right <= crate.right + 2, `${t.label} sticks out of the crate`);
  }
  for (let i = 2; i < tabs.length; i++) {
    assert.ok(tabs[i].top >= tabs[i - 2].bottom - 1, `${tabs[i].label} covers ${tabs[i - 2].label}`);
  }
  assert.deepEqual(tags.map((t) => t.id), ['restock', 'settings']);

  // hover: the card rises and takes the pointer from the racks
  const target = tabs.find((t) => !t.current && t.index >= 0);
  const [cx, cy] = mid(target);
  await page.mouse.move(cx, cy, { steps: 4 });
  await wait(700);
  assert.ok(await debug(() => window.__siennaDebug.menu.over), 'the crate does not see the cursor');
  const lifted = (await rects()).tabs.find((t) => t.label === target.label);
  assert.ok(lifted.top < target.top - 1, 'the card under the cursor does not rise');
  await shot('2-hover');

  // a press goes there
  await page.mouse.click(cx, cy);
  await wait(200);
  assert.equal(await debug(() => window.__siennaDebug.state.at), target.index, 'pressing a tab did not go there');
  await page.mouse.move(vw * 0.45, vh * 0.45, { steps: 6 });
  await page.waitForFunction(() => window.__siennaDebug.state.settled, null, { timeout: 30000 });
  await wait(1500);
  await shot('3-rack');
  ({ tabs } = await rects());
  assert.ok(tabs.find((t) => t.index === target.index).current, 'the shelf you are at is not lit');
  const sunkHome = tabs.at(-1);
  assert.ok(sunkHome.top > vh - 10, 'at a rack the crate does not sink');

  // waking via the peeking top tab (often in the left lane, near the bottom margin) must rise and stay rock-steady
  const peekTab = tabs[0];
  await page.mouse.move((peekTab.left + peekTab.right) / 2, Math.min(vh - 6, (peekTab.top + peekTab.bottom) / 2), { steps: 6 });
  await wait(850);
  const peekSamples = [];
  for (let i = 0; i < 12; i++) {
    await wait(50);
    peekSamples.push((await rects()).tabs.at(-1).top);
  }
  assert.ok(peekSamples.at(-1) < vh - 40, 'waking via the peeking tab did not keep the crate up');
  assert.ok(Math.max(...peekSamples) - Math.min(...peekSamples) < 3, `crate jittered after waking on the peeking tab: ${peekSamples.map((n) => n.toFixed(1)).join(', ')}`);

  // hovering along the left lane and top-left edge (x01 < 0.8, pointer.y > 0) must stay risen without jitter
  ({ tabs, crate } = await rects());
  await page.mouse.move(crate.left + 4, (crate.top + crate.bottom) / 2, { steps: 4 });
  await wait(500);
  const edgeSamples = [];
  for (let i = 0; i < 10; i++) {
    await wait(50);
    edgeSamples.push((await rects()).tabs.at(-1).top);
  }
  assert.ok(edgeSamples.at(-1) < vh - 40, 'the crate sank while the cursor was on its left edge');
  assert.ok(Math.max(...edgeSamples) - Math.min(...edgeSamples) < 3, `crate jittered on its left edge: ${edgeSamples.map((n) => n.toFixed(1)).join(', ')}`);

  // move away so it sinks again, then wake near the bottom-right corner
  await page.mouse.move(vw * 0.45, vh * 0.45, { steps: 4 });
  await wait(1200);
  ({ tabs } = await rects());
  assert.ok(tabs.at(-1).top > vh - 10, 'moving off the crate did not let it sink again');
  await page.mouse.move(vw * 0.93, vh * 0.9, { steps: 6 });
  await wait(1000);
  ({ tabs } = await rects());
  assert.ok(tabs.at(-1).bottom < vh, 'the crate does not come back up near the corner');
  await shot('4-rack-corner');

  // keyboard: the hidden buttons lift their card and go
  await page.mouse.move(vw * 0.45, vh * 0.45, { steps: 3 });
  await page.focus('.ic-shelves button');
  await wait(800);
  await shot('5-focus');
  await page.keyboard.press('Enter');
  await wait(200);
  assert.equal(await debug(() => window.__siennaDebug.state.at), 0, 'Enter on the first shelf did not go there');
  await page.locator('.ic-shelves button', { hasText: 'Home' }).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__siennaDebug.state.settled && window.__siennaDebug.state.at === -1, null, { timeout: 30000 });
  await page.mouse.move(vw * 0.5, vh * 0.3, { steps: 3 });
  await wait(1500);

  // the tags: Settings opens Settings, Restock restocks and says so on its tag
  ({ tags } = await rects());
  const settings = tags.find((t) => t.id === 'settings');
  await page.mouse.click(...mid(settings));
  await page.waitForSelector('.st-settings.open, .st-settings[open], .st-settings:not([hidden]) .ui-sheet-card', { timeout: 5000 }).catch(() => {});
  await wait(800);
  await shot('6-settings');
  assert.ok(await page.locator('.st-settings .ui-sheet-card').isVisible(), 'the Settings tag did not open Settings');
  await page.keyboard.press('Escape');
  await wait(800);
  ({ tags } = await rects());
  const restock = tags.find((t) => t.id === 'restock');
  await page.mouse.click(...mid(restock));
  await wait(150);
  const said = (await rects()).tags.find((t) => t.id === 'restock').label;
  assert.ok(/Restocking|Done/.test(said), `the Restock tag says "${said}"`);
  await shot('7-restock');

  // the now-playing caption beside the case stops short of the crate, however long the title
  await debug(() => window.__siennaDebug.music.play({
    title: 'An extraordinarily long song title that would run right across the shop', subtitle: 'An artist with quite a long name as well',
    play: { videoId: 'crate-check' }, art: null,
  }));
  await wait(1500);
  const tag = await page.locator('.cad-tag').boundingBox();
  const box = await debug(() => window.__siennaDebug.menu.box);
  assert.ok(tag && tag.width > 0, 'no caption');
  assert.ok(tag.x + tag.width <= box.left, `the caption (right ${Math.round(tag.x + tag.width)}) runs into the crate (left ${Math.round(box.left)})`);
  await shot('8-caption');

  assert.deepEqual(errors, []);
  console.log('crate-check: ok');
} finally {
  await browser.close();
  await server.close();
}
