// The app's shop window, as it is (app/src/main.js), inside a frame of the landing page. Only what a frame
// needs is added, before the app starts: the page's records and the guard (guard.js).
import { buildCatalogue } from '../demo/catalogue.js';
import { coverArt } from '../demo/covers.js';
import { guardFrame } from './guard.js';
import { overlayOpen } from '../../../app/src/ui/sheet.js';

guardFrame({ keepWheel: overlayOpen });
// (asked for first, so the app's code is on its way while the sleeves are drawn)
const app = import('../../../app/src/main.js');
window.siennaRecords = buildCatalogue({ cover: coverArt });
await app;
