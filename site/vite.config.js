import { createReadStream, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { TOKENS_CSS } from '../app/src/ui/tokens.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const STROKES = here('../app/strokes/shop.bin.gz');

// The shop page asks for its brush strokes at strokes/shop.bin.gz (app/src/strokecache.js). They are baked
// for the app (app/scripts/bake-strokes.mjs); the site serves that same file rather than keeping a copy.
function shippedStrokes() {
  let outDir = null;
  return {
    name: 'sienna-shipped-strokes',
    configResolved(config) { outDir = config.build.outDir; },
    configureServer(server) {
      server.middlewares.use('/strokes/shop.bin.gz', (req, res, next) => {
        if (!existsSync(STROKES)) return next();
        res.setHeader('Content-Type', 'application/gzip');
        createReadStream(STROKES).pipe(res);
      });
    },
    closeBundle() {
      if (!outDir || !existsSync(STROKES)) return;
      const dir = here(`${outDir}/strokes/`);
      mkdirSync(dir, { recursive: true });
      copyFileSync(STROKES, `${dir}shop.bin.gz`);
    },
  };
}

// The app's design tokens (its colours, type scale, motion: app/src/ui/tokens.js) go into the landing page's
// own <head>, so its first paint already has them; the app's injectTokens() then finds them there.
function appTokens() {
  return {
    name: 'sienna-app-tokens',
    transformIndexHtml: { order: 'pre', handler: (html, { filename }) => (filename.endsWith('index.html')
      ? [{ tag: 'style', attrs: { id: 'sienna-tokens' }, children: TOKENS_CSS, injectTo: 'head-prepend' }] : []) },
  };
}

// Three pages: the landing page, and the two windows of the real app it shows in frames (the shop and the
// mini player), which run the app's own source from ../app/src. Everything they import by name is resolved
// from the site's own install.
export default defineConfig({
  plugins: [shippedStrokes(), appTokens()],
  resolve: {
    dedupe: ['three', '@fontsource/alegreya', '@fontsource/amatic-sc', '@fontsource/caveat', '@fontsource/kaushan-script', '@fontsource/sriracha'],
  },
  server: { fs: { allow: [here('.'), here('../app/src')] } },
  build: {
    rollupOptions: {
      input: { main: here('index.html'), shop: here('shop.html'), mini: here('mini.html') },
    },
  },
});
