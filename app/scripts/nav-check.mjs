// Getting around: the shelves' names down the right side (ui/shelf-list.js) and Whole shop, the shop from above
// (roof-map.js). Checks that every name shows whole and one click goes there, that they fade at a rack without
// taking a record's click and come back at the edge, that Settings and Restock work from both, and that the plan
// opens, names every rack once without overlaps, drops in where you click, and has its own keys.
// Usage: node scripts/nav-check.mjs <out_dir>   (SIENNA_PORT, SIENNA_VIEWPORT=WxH)
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { outDir, glArgs } from './safe.mjs';

const out = outDir(process.argv[2], 'sienna-nav');
const port = Number(process.env.SIENNA_PORT) || 5344;
const [vw, vh] = (process.env.SIENNA_VIEWPORT || '1280x720').split('x').map(Number);
const server = await createServer({ server: { port, host: '127.0.0.1', strictPort: true, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: glArgs() });
const page = await browser.newPage({ viewport: { width: vw, height: vh } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (path) => page.evaluate((p) => p.split('.').reduce((o, k) => o[k], window.__siennaDebug), path);
const rects = () => page.evaluate(() => window.__siennaDebug.menu.rects());
const mid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
const until = (path, value) => page.waitForFunction(([p, v]) => p.split('.').reduce((o, k) => o[k], window.__siennaDebug) === v, [path, value], { timeout: 20000 });
const settledAt = (i) => page.waitForFunction((k) => window.__siennaDebug.state.settled && window.__siennaDebug.state.at === k, i, { timeout: 20000 });
const LONG = 'Because you listened to The Extraordinary Orchestra of Lower Saxony';
try {
  await page.goto(`http://127.0.0.1:${port}/?at=home&shelves=10&wc=0&tour=0`, { timeout: 120000 });
  await page.waitForFunction(() => window.__siennaDebug?.state.introDone && window.__siennaDebug.state.sections.length >= 10, null, { timeout: 60000 });
  await wait(1200);

  // ---- the names ----
  const sections = await get('state.sections');
  let { names, tools } = await rects();
  assert.deepEqual(names.map((n) => n.index), [-1, ...sections], 'Home, then one name per shelf');
  assert.ok(names[0].current && names.filter((n) => n.current).length === 1, 'Home is lit at home');
  assert.deepEqual(tools.map((t) => t.id), ['roof', 'restock', 'settings']);
  const all = [...names, ...tools];
  for (const t of all) assert.ok(!t.cut && t.left >= 0 && t.right <= vw && t.top >= 0 && t.bottom <= vh, `${t.label} does not fit`);
  for (let i = 1; i < all.length; i++) assert.ok((all[i].top + all[i].bottom) / 2 - (all[i - 1].top + all[i - 1].bottom) / 2 >= 17, `${all[i].label} stands on ${all[i - 1].label}`);
  await shot('1-home');

  // a very long name is set smaller, and stays inside
  await page.evaluate((LONG) => { const m = window.__siennaDebug.menu; window.__was = m.rects().names.slice(1).map((n) => ({ index: n.index, title: n.label })); m.setSections([{ index: 0, title: LONG }, ...window.__was.slice(1)]); }, LONG);
  const long = (await rects()).names[1];
  assert.ok(long.left > vw * 0.6 && long.right <= vw, 'a long name runs over the shop');
  await page.evaluate(() => window.__siennaDebug.menu.setSections(window.__was));

  // the now-playing caption stops short of them, however long the title
  await page.evaluate(() => window.__siennaDebug.music.play({
    title: 'An extraordinarily long song title that would run right across the shop', subtitle: 'An artist with quite a long name as well',
    play: { videoId: 'nav-check' }, art: null,
  }));
  await wait(900);
  const tag = await page.locator('.cad-tag').boundingBox(), box = (await rects()).box;
  assert.ok(tag && tag.width > 0 && tag.x + tag.width <= box.left, 'the caption runs into the names');

  // one click goes there; the focus is let go of, so Space is still the player's
  const target = names.find((n) => n.index === 1);
  await page.mouse.click(...mid(target));
  await wait(150);
  assert.equal(await get('state.at'), 1, 'pressing a name did not go there');
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await page.mouse.move(vw * 0.45, vh * 0.12, { steps: 4 });
  await settledAt(1);
  await until('menu.resting', true);
  await wait(500);
  await shot('2-rack');
  ({ names } = await rects());
  assert.ok(names.find((n) => n.index === 1).current, 'the shelf you are at is not lit');
  const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).tagName, mid(names[4]));
  assert.equal(under, 'CANVAS', 'the faded names take the clicks of the records under them');

  // passing the edge on the way out is not asking for them; resting there is
  await page.mouse.move(vw - 16, vh / 2);
  await page.mouse.move(vw * 0.5, vh / 2);
  await wait(200);
  assert.ok(await get('menu.resting'), 'the names jump up at a touch of the edge');
  await page.mouse.move(vw - 16, vh / 2, { steps: 3 });
  await until('menu.resting', false);
  await wait(400);
  await shot('3-edge');
  await page.mouse.move(vw * 0.5, vh / 2, { steps: 4 });
  await until('menu.resting', true);

  // Settings from the list, and Restock says so on its name
  await page.keyboard.press('Escape');
  await settledAt(-1);
  await page.locator('.sl-tools [data-tool="settings"]').click();
  await wait(700);
  assert.ok(await page.locator('.st-settings .ui-sheet-card').isVisible(), 'Settings did not open');
  await page.keyboard.press('Escape');
  await wait(600);
  assert.equal(await get('roof.state'), 'shut', 'the Esc that closed Settings lifted the roof too');

  // ---- the whole shop ----
  // (what the picture borrows of the scene while it is drawn: all of it must be put back)
  const scene = () => page.evaluate(() => { const { scene: s, renderer: r } = window.__siennaDebug; return s && JSON.stringify({ fog: [s.fog.near, s.fog.far], bg: s.background.getHexString(), auto: r.autoClear, target: r.getRenderTarget() === null, kids: s.children.map((c) => [c.name, c.visible, c.isDirectionalLight ? c.intensity > 0 : 0]) }); });
  const asWas = await scene();
  await page.locator('.sl-tools [data-tool="roof"]').click();
  await until('roof.state', 'open');
  await wait(450);
  assert.equal(await scene(), asWas, 'the plan left something of the scene changed');
  await shot('4-roof');
  // the town reaches every edge: no strip of the picture is one flat colour. And no ordinary name is cut, in any window
  const edges = () => page.evaluate(() => {
    const c = document.querySelector('.rm-plan'), g = c.getContext('2d'), n = 12, bad = [];
    for (let i = 0; i < n; i++) for (const [x, y] of [[0, i], [n - 1, i], [i, 0], [i, n - 1]]) {
      const w = c.width / n | 0, h = c.height / n | 0, d = g.getImageData(x * w, y * h, w, h).data, s = new Set();
      for (let k = 0; k < d.length; k += 4 * 13) s.add((d[k] >> 3) << 10 | (d[k + 1] >> 3) << 5 | d[k + 2] >> 3);
      if (s.size < 4) bad.push(`${x},${y}`);
    }
    return { bad, cut: [...document.querySelectorAll('.rm-name')].filter((b) => b.textContent.length <= 24 && b.scrollWidth > b.clientWidth).map((b) => b.textContent) };
  });
  for (const [w, h] of [[vw, vh], [1920, 1080], [2560, 520], [720, 1200]]) {
    if (w !== vw) { await page.setViewportSize({ width: w, height: h }); await wait(1400); }
    const { bad, cut } = await edges();
    if (w !== vw) await shot(`4-roof-${w}x${h}`);
    assert.deepEqual(bad, [], `bare ground at the edge of the plan at ${w}x${h}`);
    assert.deepEqual(cut, [], `names cut at ${w}x${h}`);
  }
  await page.setViewportSize({ width: vw, height: vh });
  await wait(1400);
  const labels = await page.locator('.rm-name').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return { index: Number(b.dataset.index), text: b.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom, on: b.classList.contains('on') }; }));
  assert.deepEqual(labels.map((l) => l.index), [-1, ...sections], 'the plan names every shelf once');
  assert.ok(labels.every((l) => !l.on), 'something is lit before anything is pointed at');
  for (const [i, a] of labels.entries()) {
    assert.ok(a.l >= 0 && a.t >= 0 && a.r <= vw && a.b <= vh, `${a.text} leaves the plan`);
    for (const b of labels.slice(i + 1)) assert.ok(a.l >= b.r || b.l >= a.r || a.t >= b.b || b.t >= a.b, `${a.text} and ${b.text} overlap`);
  }
  for (const p of await get('roof.items')) assert.ok(p.x > 0 && p.x < vw && p.y > 0 && p.y < vh, `rack ${p.index} is off the plan`);
  // the picture is there, and not one flat colour
  const shades = await page.evaluate(() => { const c = document.querySelector('.rm-plan'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 4 * 97) s.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4); return s.size; });
  assert.ok(shades > 60, `the plan has only ${shades} colours`);

  // the shop underneath is not drawn, and the player's keys and the wheel are left alone
  const drawn = () => page.evaluate(() => window.__siennaDebug.renderer.info.render.frame);
  const before = await drawn();
  await page.mouse.move(300, 300, { steps: 8 });
  await wait(400);
  assert.equal(await drawn(), before, 'the shop is drawn behind the plan');
  await page.evaluate(() => { const m = window.__siennaDebug.music, c = m.command.bind(m); window.__cmds = []; m.command = (n, a) => { window.__cmds.push(n); return c(n, a); }; });
  await page.mouse.wheel(0, 200);

  // the keys walk the names from where you are; Esc goes back where you were
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '0');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '-1');
  assert.deepEqual(await page.evaluate(() => window.__cmds), [], 'the plan let keys or the wheel through to the player');
  await page.keyboard.press('Escape');
  await until('roof.state', 'shut');
  assert.equal(await get('state.at'), -1);

  // Esc at the entrance opens it; clicking the rack itself drops in there
  await page.keyboard.press('Escape');
  await until('roof.state', 'open');
  const spot = (await get('roof.items')).find((i) => i.index === 7);
  await page.mouse.move(spot.x + 4, spot.y + 4, { steps: 3 });
  await wait(300);
  await shot('5-point');
  assert.equal(await page.locator('.rm-name.on').getAttribute('data-index'), '7');
  await page.mouse.click(spot.x + 4, spot.y + 4);
  await wait(420);
  await shot('6-drop');
  await until('roof.state', 'shut');
  assert.equal(await get('state.at'), 7);
  assert.ok(await get('state.settled'), 'you are still on the way after dropping in');
  await wait(300);
  assert.ok(await drawn() > before, 'the shop is not drawn again after the plan');
  await shot('7-landed');

  // Settings over the plan has the keys; closing it leaves the plan open; Restock shows on it
  await page.evaluate(() => window.__siennaDebug.roof.open());
  await until('roof.state', 'open');
  assert.equal(await page.locator('.rm-name[aria-current]').getAttribute('data-index'), '7');
  await page.locator('.rm-tools button', { hasText: 'Settings' }).click();
  await wait(700);
  assert.ok(await page.locator('.st-settings .ui-sheet-card').isVisible(), 'Settings did not open over the plan');
  await page.keyboard.press('Escape');
  await wait(500);
  assert.equal(await get('roof.state'), 'open', 'closing Settings closed the plan');
  await page.locator('.rm-tools button', { hasText: 'Restock' }).click();
  assert.match(await page.locator('.rm-tools .is-hot').textContent(), /Restocking|Done/);
  await wait(2500);
  assert.equal(await page.locator('.rm-name').count(), sections.length + 1, 'a restock lost names');
  await page.locator('.rm-tools button', { hasText: 'Back' }).click();
  await until('roof.state', 'shut');

  assert.deepEqual(errors, []);
  console.log(`nav-check: ok -> ${out}`);
} finally {
  await browser.close();
  await server.close();
}
