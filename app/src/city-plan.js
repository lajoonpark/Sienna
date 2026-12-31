// The town round the shop, for Whole shop (roof-map.js): where its houses, lanes and trees are, and the thickness of
// the shop's own walls. Only sums, in the shop's metres (x is down the picture, -z to the right); city.js builds it.
// The shop is cut at WALL_TOP; the houses are not, and stand as tall as the shop does with its roof on. They are looked
// down on from over the lane at the bottom of the picture (+x) and lean up it, so only that side has to keep its distance.
import { rng } from './rand.js';

export const WALL_TOP = 3.3;

// The shop's rooms: nothing of the town may stand in one. [x0, x1, z0, z1], z0 < z1
export const ROOMS = [
  [-5.4, 5.4, -10.5, -0.55],             // the hall
  [-3.3, 3.3, -15, -11],                 // the lounge
  [3.8, 11.8, -15, -11],                 // the stacks
  [6.4, 12.6, -10.5, -3],                // the library
  [6.4, 12.6, -2.4, -0.3],               // its light well
  [7, 12, -24, -15.2],                   // the glasshouse
  [-4.5, 12, -31, -15.6],                // the garden
];
export const OPEN = [
  [-5.4, 5.4, 0.1, 4.6],                 // the piazza at the shop's door
  [-2.6, 2.6, 4.6, 60],                  // the street up to it
];

// The tops of the shop's walls. Each room is a thin shell, so without these you look down between them.
export const WALLS = [
  [-5.9, 5.9, -0.56, 0.1],                                     // the street front
  [-5.9, -5.4, -10.5, -0.56], [5.4, 6.4, -10.5, -0.56],        // the hall's sides
  [-5.9, -2, -11, -10.5], [2, 13, -11, -10.5],                 // its back, either side of the arch
  [-3.8, -3.3, -15, -11], [3.3, 3.8, -15, -11], [11.8, 12.4, -15.2, -11],              // | the lounge | the stacks |
  [-4.9, 7, -15.6, -15],                                       // the garden front
  [12.6, 13, -10.5, 0.1], [5.9, 13, -0.3, 0.1], [6.4, 12.6, -3, -2.4],   // the library and its light well
  [12, 12.4, -31.4, -15.2], [-4.9, -4.5, -31.4, -15.6], [-4.5, 12, -31.4, -31],   // round the garden
];

// Blocks of houses, with lanes between them. `row`: the houses of a block stand side by side along this axis.
const BLOCKS = [
  { at: [-12, -5.9, -15, 0.1], row: 'z' }, { at: [-12, -4.9, -31.4, -15], row: 'z' },   // back to back with the shop
  { at: [-5.9, -3.8, -15, -11], row: 'z', whole: true },       // the corner beside the lounge
  { at: [16, 22.2, -31.4, 52], row: 'z' },                     // over the lane
  { at: [-12, -5.4, 0.1, 4.6], row: 'z', whole: true }, { at: [5.4, 12.6, 0.1, 4.6], row: 'z', whole: true },   // the piazza's sides
  { at: [-12, -2.6, 4.6, 52], row: 'z' }, { at: [2.6, 12.6, 4.6, 52], row: 'z' },
  { at: [-12, -3, -48, -34.6], row: 'x' }, { at: [-0.4, 8, -48, -34.6], row: 'x' }, { at: [10.6, 22.2, -48, -34.6], row: 'x' },
  ...[-21.6, -30.6, -39.6, -48.6].flatMap((x) => [[-16, 52], [-37, -18.6], [-96, -39.4]].map(([a, b]) => ({ at: [x, x + 6.6, a, b], row: 'z' }))),
  ...[25, 34, 43].flatMap((x) => [[-9, 52], [-33, -11.6], [-96, -35.6]].map(([a, b]) => ({ at: [x, x + 6.6, a, b], row: 'z' }))),
  { at: [-12, 0, -64, -50.6], row: 'x' }, { at: [2.6, 22.2, -64, -50.6], row: 'x' },
  { at: [-12, 4, -96, -67], row: 'z' }, { at: [7, 22.2, -96, -67], row: 'z' },             // only a very wide window sees these
];

// -> [{ x0, x1, z0, z1, eave, ridge, along: 'x'|'z', tone, seed }]: `along` is the way the ridge runs
export function planHouses(seed = 7) {
  const r = rng(seed), out = [];
  for (const { at: [x0, x1, z0, z1], row, whole } of BLOCKS) {
    const from = row === 'z' ? z0 : x0, to = row === 'z' ? z1 : x1;
    let a = from;
    while (to - a > 0.01) {
      let w = whole ? to - a : 4.2 + r() * 3;
      if (to - a - w < 3.4) w = to - a;
      const box = row === 'z' ? { x0, x1, z0: a, z1: a + w } : { x0: a, x1: a + w, z0, z1 };
      const long = box.x1 - box.x0 > box.z1 - box.z0 ? 'x' : 'z', eave = 6.3 + r() * 2.1;
      // most ridges run along the street like their neighbours'; now and then one turns its gable to it
      const along = (r() < 0.75 ? row : long);
      const half = (along === 'x' ? box.z1 - box.z0 : box.x1 - box.x0) / 2;
      out.push({ ...box, eave, ridge: eave + half * 0.36, along, tone: r(), seed: Math.floor(r() * 1e6) });
      a += w;
    }
  }
  return out;
}

// Trees and lamps in the lanes and squares: [x, z]
export const TREES = [[-13.6, -12.5], [-13.9, -24], [14.9, -3.5], [14.9, -14], [14.9, -27], [2.4, -33.4], [9.3, -40], [4.4, 3.9], [14.6, 9], [23.6, -8], [23.6, -20], [23.6, 6]];
export const LAMPS = [[-4.4, 3.6], [-1.9, 9], [1.9, 17], [15.3, -8.5], [15.3, -20.5], [15.3, 2.5], [15.3, 15], [-2, -32.6], [6, -32.6], [12.8, -32.6], [-8, -32.6], [9.3, -37], [-1.7, -39], [23.6, -2], [23.6, -14], [23.6, -26]];

export const overlaps = (a, b, by = 0.02) => a[0] < b[1] - by && a[1] > b[0] + by && a[2] < b[3] - by && a[3] > b[2] + by;
