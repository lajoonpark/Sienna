// Pictures of the real app for the landing page (public/shots/), taken from the same two frames the page
// runs live (shop.html, mini.html), in the app's own ?shot mode (app/src/main.js, app/src/mini.js):
//   intro-{dawn,day,dusk,night}.jpg  the first frame of the walk in, at four hours: the poster that stands
//                                    in while the live shop loads, crossfading into it
//   home.jpg, racks.jpg, needle.jpg, carousel.jpg, albums.jpg, sections.jpg
//                                    the page without the live app (a phone, no WebGL 2): one per card
//   mini.png                          the mini player, open, on a clear ground
// Usage (from site/): node scripts/shots.mjs [only...]   e.g. node scripts/shots.mjs racks mini
// Playwright is the app's (app/node_modules); SIENNA_ANGLE picks the GPU as in app/scripts/safe.mjs.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { chromium } = createRequire(here('../../app/package.json'))('playwright');
const { glArgs } = await import(here('../../app/scripts/safe.mjs'));
const OUT = here('../public/shots/');
mkdirSync(OUT, { recursive: true });

const W = 1440, H = 848;   // the window under the page's bar on a 1440 x 900 screen
const SHOTS = [
  // name, page, query, time
  ['intro-dawn', 'shop', 'hour=6.6', 0],
  ['intro-day', 'shop', 'hour=13', 0],
  ['intro-dusk', 'shop', 'hour=19.8', 0],
  ['intro-night', 'shop', 'hour=23', 0],
  ['home', 'shop', 'at=home&hour=17.6', 0],
  ['racks', 'shop', 'at=0&hover=6&hour=13', 0],
  ['needle', 'shop', 'at=0&hover=7&pick=0.55&hour=13', 0],
  ['carousel', 'shop', 'at=home&tray=0.9&hour=18.2', 0],
  ['albums', 'shop', 'at=3&open=1&spreadhover=2&hour=13', 0],
  ['sections', 'shop', 'at=6&hour=19.6', 0],
  ['mini', 'mini', 'hour=13', 1.4],
];
const only = process.argv.slice(2);

const port = Number(process.env.SIENNA_PORT) || 5233;
const server = await createServer({ root: here('..'), configFile: here('../vite.config.js'), server: { port, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: glArgs() });
try {
  for (const [name, page, query, t] of SHOTS) {
    if (only.length && !only.includes(name)) continue;
    const isMini = page === 'mini';
    const tab = await browser.newPage({ viewport: isMini ? { width: 540, height: 620 } : { width: W, height: H }, deviceScaleFactor: isMini ? 2 : 1 });
    tab.on('pageerror', (e) => console.log(`[${name}] pageerror`, e.message));
    await tab.goto(`http://127.0.0.1:${port}/${page}.html?shot&${query}`, { timeout: 180000 });
    await tab.waitForFunction('window.__ready === true', null, { timeout: 90000 });
    await tab.evaluate((s) => window.__seek(s), t);
    const path = `${OUT}${name}.${isMini ? 'png' : 'jpg'}`;
    await tab.screenshot(isMini ? { path, omitBackground: true } : { path, type: 'jpeg', quality: 82 });
    console.log('wrote', path);
    await tab.close();
  }
} finally {
  await browser.close();
  await server.close();
}
