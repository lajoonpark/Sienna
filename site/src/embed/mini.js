// The app's mini window, as it is (app/src/mini.js), inside a frame of the landing page. In the app the
// main process opens and closes it through window.siennaMini (electron/preload.cjs); here the page does
// (site/src/minidesk.js), through window.__miniHost.
import { buildCatalogue } from '../demo/catalogue.js';
import { coverArt } from '../demo/covers.js';
import { guardFrame } from './guard.js';
import { overlayOpen } from '../../../app/src/ui/sheet.js';

const host = { open: null, close: null, onClosing: null, onClosed: null };
window.siennaMini = {
  onOpen(cb) { host.open = cb; },
  onClose(cb) { host.close = cb; },
  closing() { host.onClosing?.(); },
  closed() { host.onClosed?.(); },
};
window.__miniHost = host;

guardFrame({ keepWheel: overlayOpen });
const app = import('../../../app/src/mini.js');
window.siennaRecords = buildCatalogue({ cover: coverArt });
await app;
