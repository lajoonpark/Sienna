// The sums behind the shop's search (ledge-search.js): which of YouTube Music's answers go on the ledges, which one is
// the best match, where each stands, which one an arrow key goes to, and which shelf of the shop has it.
// No DOM and no three in here, so it is unit tested (test/ledges.test.cjs).

export const SONGS = 4, OTHERS = 6;              // what the ledges hold
const PER_KIND = 3;                              // of the other kinds, before one of them may fill up the rest

// lower case, no accents, no punctuation: what titles are compared by
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// one record, whichever answer it came in
export const idOf = (it) => `${it.kind}|${(it.kind === 'song' ? it.play?.videoId : it.browseId ?? it.play?.playlistId) ?? fold(it.title)}`;

// how well a title answers what was written, 0..9
export function score(item, q) {
  const t = fold(item.title), by = item.kind === 'song' || item.kind === 'album' ? fold(byline(item)) : '';
  const f = fold(q);
  if (!f || !t) return 0;
  if (t === f) return 9;
  const by0 = by && fold(byline(item).split(',')[0]) === f;
  if (by0) return 7;                         // theirs: it is the artist's name that was written
  if (t.startsWith(`${f} `)) return item.kind === 'artist' ? 7 : 6;
  if (` ${t} `.includes(` ${f} `)) return item.kind === 'artist' ? 7 : 6;
  if (t.startsWith(f)) return 5;
  if (` ${t}`.includes(` ${f}`)) return 4;
  // "title artist", written together
  if (by.startsWith(f)) return 3;
  const words = f.split(' ');
  if (words.length > 1 && words.every((w) => ` ${t} ${by}`.includes(` ${w}`))) return words.some((w) => ` ${t}`.includes(` ${w}`)) ? 6 : 2;
  return by.includes(f) ? 2 : 1;
}

// The four answers ({ songs, albums, artists, playlists }, each best first) -> what goes on the ledges:
// { songs: up to 4, others: up to 6, best: the one to hold up first, or null }
export function arrange(found, q) {
  const seen = new Set();
  // (everybody has a playlist named after the artist: one of each name is enough)
  const once = (it) => {
    const keys = [idOf(it), `${it.kind}|${fold(it.title)}|${it.kind === 'playlist' ? '' : fold(it.subtitle)}`];
    if (!it.title || keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  };
  const songs = (found.songs ?? []).filter(once).slice(0, SONGS);
  // a title that fits beats one that does not; among those, YouTube Music's own order
  const rows = ['artists', 'albums', 'playlists'].map((kind) => (found[kind] ?? []).filter(once).map((it, rank) => ({ it, rank, s: score(it, q) - (kind === 'playlists' ? 1.5 : 0) })));
  const byFit = (a, b) => b.s - a.s || a.rank - b.rank;
  // the best of each kind has its place; then the best three of each, then whatever fits
  const turns = rows.flatMap((r) => r.slice().sort(byFit).map((x, i) => ({ ...x, turn: i === 0 ? 0 : i < PER_KIND ? 1 : 2 })));
  const others = turns.sort((a, b) => a.turn - b.turn || byFit(a, b)).slice(0, OTHERS).sort(byFit).map((r) => r.it);
  let best = null, top = -1;
  // the first song is YouTube Music's best guess: only a better title beats it
  [...songs.map((it, i) => [it, score(it, q) - i * 0.3]), ...others.map((it, i) => [it, score(it, q) - 0.2 - i * 0.1 - (it.kind === 'playlist' ? 1.5 : 0)])]
    .forEach(([it, s]) => { if (s > top) { top = s; best = it; } });
  return { songs, others, best };
}

const distance = (a, b) => {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) n[j] = Math.min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = n;
  }
  return p[b.length];
};
// records of the shop whose names look like what was written, closest first
export function near(q, items, max = 5) {
  const f = fold(q), out = [], seen = new Set();
  if (f.length < 3) return [];
  for (const it of items) {
    const t = fold(it.title);
    if (!t || seen.has(t)) continue;
    const tries = [t.slice(0, f.length + 1), t, ...t.split(' ').filter((w) => w.length > 2)];
    const d = Math.min(...tries.map((w) => distance(f, w) / Math.max(f.length, w.length)));
    if (d <= 0.4) { seen.add(t); out.push([d, it]); }
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, max).map(([, it]) => it);
}

// ---- where things stand, on a stage of 1200 x 720 ----
export const STAGE = {
  w: 1200, h: 720,
  big: { x: 70, y: 158, size: 268 },
  songs: { x: [528, 862], y: [162, 290], size: 100, w: 310 },
  others: { x: 516, y: 478, size: 92, w: 646 },
  row: { y: 400, size: 150, w: 186 },
  ledge: { x: 500, w: 672 },
};
// -> [{ x, y, size, w, side }] for the songs then the others; side: the name stands beside the cover, not under it
export function places(songs, others) {
  const S = STAGE.songs, O = STAGE.others, w = O.w / OTHERS;
  return [
    ...Array.from({ length: songs }, (_, i) => ({ x: S.x[i % 2], y: S.y[i >> 1], size: S.size, w: S.w, side: true })),
    ...Array.from({ length: others }, (_, i) => ({ x: O.x + w * i + (w - O.size) / 2, y: O.y, size: O.size, w: w - 3, side: false })),
  ];
}
// one row in the middle: what you looked for lately, or what you may have meant
export function rowPlaces(n) {
  const { y, size, w } = STAGE.row, x0 = (STAGE.w - w * n) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + w * i + (w - size) / 2, y, size, w: w - 14, side: false }));
}

// The place an arrow key goes to from `at` (-1: none yet). Left and right run through them all in order; up and
// down go to the nearest one on the next ledge, round to the other side past the last.
export function step(all, at, dx, dy) {
  if (!all.length) return -1;
  if (at < 0) return 0;
  if (dx) return Math.max(0, Math.min(all.length - 1, at + dx));
  const mid = (p) => p.x + p.size / 2, from = all[at];
  const pick = (cost) => all.reduce((best, p, i) => { const c = cost(p); return c < best[0] ? [c, i] : best; }, [Infinity, at])[1];
  const on = pick((p) => { const y = (p.y - from.y) * dy; return y > 5 ? y * 4 + Math.abs(mid(p) - mid(from)) : Infinity; });
  return on !== at ? on : pick((p) => (Math.abs(p.y - from.y) < 5 ? Infinity : p.y * dy * 4 + Math.abs(mid(p) - mid(from))));
}

// ---- words ----
const TYPE = { song: 'Song', album: 'Album', artist: 'Artist', playlist: 'Playlist' };
const CHIP = /^(song|album|single|ep|playlist|artist)$/i;
export const kindWord = (item) => TYPE[item.kind] ?? 'Record';
export const clock = (s) => (s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '');
export const byline = (item) => String(item.subtitle ?? '').split(' • ').map((p) => p.trim()).filter((p) => p && !CHIP.test(p)).join(', ');
export function describe(item) {
  const by = byline(item);
  if (item.kind === 'song' || item.kind === 'album') return [by ? `${kindWord(item)} by ${by}` : kindWord(item), item.kind === 'song' ? clock(item.duration) : ''].filter(Boolean).join(', ');
  return by ? `${kindWord(item)}, ${by}` : kindWord(item);
}
export function kindsLabel(items) {
  const names = [['album', 'albums'], ['artist', 'artists'], ['playlist', 'playlists']].filter(([k]) => items.some((it) => it.kind === k)).map(([, n]) => n);
  const t = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '';
  return t && t[0].toUpperCase() + t.slice(1);
}

// Which shelf has it. shelves: [{ index, title, items }] as they stand on the racks.
// -> { index, title, record, item, exact } or null; for an artist, a record of theirs (exact: false)
export function onShelf(item, shelves) {
  const { videoId, playlistId } = item.play ?? {}, t = fold(item.title), by = fold(byline(item).split(',')[0]);
  const same = (o) => {
    if (o.kind !== item.kind) return false;
    if (item.kind === 'song' ? videoId && o.play?.videoId === videoId : (playlistId && o.play?.playlistId === playlistId) || (item.browseId && o.browseId === item.browseId)) return true;
    return item.kind !== 'playlist' && !!by && fold(o.title) === t && fold(o.subtitle).includes(by);
  };
  const theirs = (o) => (o.kind === 'song' || o.kind === 'album') && !!t && ` ${fold(byline(o))} `.includes(` ${t} `);
  for (const sh of shelves) {
    const record = sh.items.findIndex(item.kind === 'artist' ? theirs : same);
    if (record >= 0) return { index: sh.index, title: sh.title, record, item: sh.items[record], exact: item.kind !== 'artist' };
  }
  return null;
}
