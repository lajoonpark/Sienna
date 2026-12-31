import { LETTERING } from './fonts.js';

export { WATERCOLOUR } from './look.js';

// Hand lettering for buttons, tags and the shop sign (the face is in fonts.js). CSS uses
// var(--sienna-font), set on <html>; canvas painters use FONT, and wait for fontReady so nothing is
// ever drawn in a fallback face.
export const FONT = `${LETTERING}, "Segoe Print", "Bradley Hand", cursive`;
export const fontReady = typeof document !== 'undefined' && document.fonts
  ? document.fonts.load(`64px ${FONT}`).then(() => {}, () => {})
  : Promise.resolve();
if (typeof document !== 'undefined') document.documentElement?.style.setProperty('--sienna-font', FONT);
