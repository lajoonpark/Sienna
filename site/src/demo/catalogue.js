// The records the landing page stocks the shop with: made-up songs, albums and artists in the app's own
// words (its browser record store, app/src/music.js, which takes them through window.siennaRecords), one
// shelf for every section of the shop, each record with a sleeve drawn for it (covers.js). The shop and
// the mini player are each stocked with the same ones.
// Pure but for `cover`, so it runs in Node (test/catalogue.test.js).
import { rng } from '../../../app/src/rand.js';

const WORDS = ['Lemon', 'Terracotta', 'Slow', 'Piazza', 'Night', 'Garden', 'Velvet', 'Paper', 'Moon', 'Harbour', 'Sunday', 'Copper', 'Linen', 'Swallow', 'Olive', 'Blue', 'Marble', 'Ember', 'Quiet', 'Fig'];
const NOUNS = ['Hours', 'Waltz', 'Lights', 'Tapes', 'Rooms', 'Weather', 'Songs', 'Echoes', 'Letters', 'Balcony', 'Static', 'Gold', 'Bloom', 'Tide'];
export const ARTISTS = ['Mira Sol', 'The Arches', 'Lio & Bea', 'Casa Verde', 'Northbound', 'Ottavia', 'Paper Kites Club', 'Juno Hale', 'Sienna Lane', 'Old Lanterns'];

// A shelf for each section, named so the shop puts it where it belongs (app/src/stations.js): the crate
// table, the cube shelf, the gallery, the lounge wall, the stacks, the glasshouse spinner, the garden stall.
// The albums go to the easel on the counter.
export const SHELVES = [
  ['Quick picks', 18], ['Listen again', 16], ['Forgotten favourites', 12], ['Mixed for you', 14],
  ['From your library', 16], ['Similar to Mira Sol', 16], ['Sunday market', 14],
];
const ALBUM_SIZES = [9, 5, 12, 11, 6, 14, 10, 8];

export function buildCatalogue({ cover = () => null } = {}) {
  const r = rng(2026);
  const used = new Set();
  const name = () => {
    for (let k = 0; k < 60; k++) {
      const t = `${WORDS[Math.floor(r() * WORDS.length)]} ${NOUNS[Math.floor(r() * NOUNS.length)]}`;
      if (!used.has(t)) { used.add(t); return t; }
    }
    return `${WORDS[used.size % WORDS.length]} ${NOUNS[used.size % NOUNS.length]} ${used.size}`;
  };
  let n = 0;
  const shelves = SHELVES.map(([title, count], s) => ({
    title,
    items: Array.from({ length: count }, () => {
      const t = name(), artist = ARTISTS[Math.floor(r() * ARTISTS.length)];
      n++;
      return { kind: 'song', title: t, subtitle: artist, art: cover(n, t, artist), play: { videoId: `demo${s}_${n}` }, duration: 150 + Math.floor(r() * 120) };
    }),
  }));
  const albums = {
    title: 'Albums for you',
    items: ALBUM_SIZES.map((count, i) => {
      const title = name(), artist = ARTISTS[(i * 3 + 1) % ARTISTS.length];
      const art = cover(1000 + i, title, artist);
      const songs = Array.from({ length: count }, (_, k) => ({
        videoId: `demoalb${i}_${k}`, title: k ? name() : title, subtitle: artist, duration: 140 + Math.floor(r() * 160), art,
      }));
      return { kind: 'album', title, subtitle: `Album • ${artist}`, art, play: { playlistId: `demoalb${i}` }, songs };
    }),
  };
  // in the order the home screen lists them: the first four down the left, the rest down the right
  shelves.splice(3, 0, albums);
  return { shelves, albums, cover: (seed, title) => cover(5000 + seed, title, '') };
}
