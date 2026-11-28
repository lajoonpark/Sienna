// Opens the landing page with the live app in headless Chromium on the GPU and photographs it as a visitor
// scrolls through: the hero, each card of the tour, the mini player, the download. Prints the page's
// errors and what the page and frames report. Usage (from site/): node scripts/page-check.mjs out_dir
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const { chromium } = createRequire(here('../../app/package.json'))('playwright');
const { glArgs } = await import(here('../../app/scripts/safe.mjs'));
const out = process.argv[2] ?? 'page-check';
mkdirSync(out, { recursive: true });
const port = Number(process.env.SIENNA_PORT) || 5241;
const server = await createServer({ root: here('..'), configFile: here('../vite.config.js'), server: { port, host: '127.0.0.1', strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: glArgs() });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()} ${m.text()}`); });
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` }).then(() => console.log('shot', n));
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(`http://127.0.0.1:${port}/?live`, { timeout: 120000 });
  await wait(1500); await shot('00-poster');
  await page.waitForFunction(() => document.querySelector('.stage .live')?.classList.contains('on'), null, { timeout: 90000 });
  await wait(2500); await shot('01-intro');
  await page.waitForFunction(() => document.querySelector('.stage')?.dataset.phase === 'home', null, { timeout: 60000 });
  await wait(6000); await shot('02-home-attract');
  await wait(6000); await shot('03-home-attract-later');
  for (const ch of ['racks', 'needle', 'carousel', 'albums', 'sections']) {
    await page.evaluate((c) => { const el = document.querySelector(`[data-chapter="${c}"] .card`); scrollTo(0, scrollY + el.getBoundingClientRect().top + el.offsetHeight / 2 - innerHeight / 2); }, ch);
    await wait(9000); await shot(`10-${ch}`);
  }
  await page.evaluate(() => document.querySelector('#mini').scrollIntoView());
  await wait(12000); await shot('20-mini');
  await wait(10000); await shot('21-mini-later');
  await page.evaluate(() => document.querySelector('#more').scrollIntoView());
  await wait(1500); await shot('30-more');
  await page.evaluate(() => document.querySelector('#download').scrollIntoView());
  await wait(3000); await page.mouse.move(1000, 450); await wait(800); await shot('40-download');
  console.log('state', JSON.stringify(await page.evaluate(() => ({ mode: document.documentElement.className, phase: document.querySelector('.stage').dataset.phase, note: document.querySelector('[data-note]').textContent }))));
} catch (e) { console.log('FAILED', e.message); await shot('99-fail'); }
console.log(errors.length ? errors.join('\n') : 'no errors');
await browser.close();
await server.close();
