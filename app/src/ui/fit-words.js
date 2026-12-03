// Fits a name into a width in the display lettering (the crate's divider tabs and tags, suitcase/index-crate.js).
import { FONT } from '../style.js';

// How the words of one title fit: one line if it fits (shrinking a little), else two balanced lines,
// else smaller type on up to three; the last resort cuts the end with an ellipsis. Measured with the
// real lettering font so nothing ever overflows its tab.
export function makeFitter() {
  const g = document.createElement('canvas').getContext('2d');
  const width = (s, size) => { g.font = `${size}px ${FONT}`; return g.measureText(s).width; };
  // split the words into n lines as evenly as possible (shortest longest-line)
  const split = (words, n, size) => {
    if (n === 1) return [words.join(' ')];
    let best = null, bestW = Infinity;
    const rec = (from, left, acc) => {
      if (left === 1) {
        const lines = [...acc, words.slice(from).join(' ')];
        const w = Math.max(...lines.map((l) => width(l, size)));
        if (w < bestW) { bestW = w; best = lines; }
        return;
      }
      for (let i = from + 1; i <= words.length - left + 1; i++) rec(i, left - 1, [...acc, words.slice(from, i).join(' ')]);
    };
    rec(0, Math.min(n, words.length), []);
    return best;
  };
  // Shelf titles come from YouTube Music: a very long one would cost a lot of measuring (every way to
  // split it into lines is tried), and at most three lines of it ever show, so only its start is fitted.
  const MAX_CHARS = 120, MAX_WORDS = 24;
  return function fit(text, base, maxW) {
    const all = String(text ?? '');
    let words = all.slice(0, MAX_CHARS).split(/\s+/).filter(Boolean);
    const cutShort = all.length > MAX_CHARS || words.length > MAX_WORDS;
    if (words.length > MAX_WORDS) words = words.slice(0, MAX_WORDS);
    if (cutShort && words.length) words[words.length - 1] += '…';
    const ok = (lines, size) => lines.every((l) => width(l, size) <= maxW);
    for (const [k, n] of [[1, 1], [0.92, 1], [0.84, 1], [1, 2], [0.92, 2], [0.84, 2], [0.76, 2], [0.68, 3], [0.6, 3]]) {
      const size = Math.round(base * k);
      const lines = split(words, n, size);
      if (lines && ok(lines, size)) return { size, lines };
    }
    // last resort: smallest type, up to three lines, the end cut with an ellipsis
    const size = Math.round(base * 0.6);
    const cut = (t) => { while (t.length > 1 && width(`${t}…`, size) > maxW) t = t.slice(0, -1); return `${t}…`; };
    const lines = [];
    let line = '';
    let i = 0;
    for (; i < words.length && lines.length < 3; i++) {
      const next = line ? `${line} ${words[i]}` : words[i];
      if (width(next, size) <= maxW) { line = next; continue; }
      if (line) { lines.push(line); line = ''; i--; continue; }
      lines.push(cut(words[i])); // one word wider than the stroke
      i = words.length;
    }
    if (line && lines.length < 3) lines.push(line);
    if (i < words.length && lines.length) lines[lines.length - 1] = cut(lines[lines.length - 1].replace(/…$/, ''));
    return { size, lines };
  };
}
