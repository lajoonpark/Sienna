// The two faces, bundled via @fontsource: Caveat, the shop's one handwriting (signs, tags, tabs, buttons,
// headings; Lajoon, 2026-12-30: the only lettering), and Alegreya, a book serif for small text (hints, meta,
// times, lyrics, Settings copy; exposed via --sienna-serif in ui/tokens.js).
import caveatCss from '@fontsource/caveat/700.css?inline';
import alegreya400Css from '@fontsource/alegreya/400.css?inline';
import alegreya600Css from '@fontsource/alegreya/600.css?inline';
import alegreya400ItalicCss from '@fontsource/alegreya/400-italic.css?inline';

// Caveat's own line box sits its letters high, so it is registered under a name of our own with
// ascent/descent overrides: a LINE-tall box with the letters' visual middle (halfway between the
// baseline and the average of cap and x-height) at its middle. size-adjust keeps it to the room the
// layouts give display text.
export const LETTERING = '"Sienna Caveat"';
const SCALE = 0.96, CAP = 0.73, XH = 0.37, LINE = 1.27;
const pct = (n) => `${(n * 100).toFixed(1)}%`;

function caveat() {
  const mid = (SCALE * (CAP + XH)) / 4;
  // overrides are scaled by size-adjust as well, so divide it back out
  const extra = `size-adjust: ${pct(SCALE)}; ascent-override: ${pct((LINE / 2 + mid) / SCALE)}; descent-override: ${pct((LINE / 2 - mid) / SCALE)}; line-gap-override: 0%;`;
  return caveatCss.replace(/font-family:\s*(['"]?)[^;'"}]+\1\s*;/g, `font-family: ${LETTERING}; ${extra}`);
}

if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = [caveat(), alegreya400Css, alegreya600Css, alegreya400ItalicCss].join('\n');
  document.head.appendChild(style);
}
