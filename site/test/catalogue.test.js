import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatalogue, SHELVES } from '../src/demo/catalogue.js';
import { assignShelves, STATIONS } from '../../app/src/stations.js';

const cat = buildCatalogue({ cover: (seed) => `data:image/jpeg;base64,${seed}` });

test('every record has a name, an artist, a sleeve and a way to play it', () => {
  const songs = cat.shelves.flatMap((s) => s.items).filter((i) => i.kind === 'song');
  assert.ok(songs.length >= 100);
  for (const it of songs) {
    assert.ok(it.title && it.subtitle && it.duration > 0 && it.play.videoId, JSON.stringify(it));
    assert.ok(it.art.startsWith('data:image/'), 'the app loads no other kind of picture from a page (arturl.js)');
  }
  assert.equal(new Set(songs.map((s) => s.play.videoId)).size, songs.length, 'ids are unique');
  assert.equal(new Set(songs.map((s) => s.title)).size, songs.length, 'no two records share a name');
});

test('the albums carry their songs, and stay under the size that opens as a list', () => {
  assert.equal(cat.albums.items.length, 8);
  for (const al of cat.albums.items) {
    assert.equal(al.kind, 'album');
    assert.ok(al.songs.length >= 5 && al.songs.length < 16, 'fans out as records (collection-filter.js LARGE_COLLECTION_MIN)');
    assert.ok(al.songs.every((s) => s.videoId && s.title && s.art === al.art));
  }
});

test('it is the same catalogue every time', () => {
  const again = buildCatalogue({ cover: (seed) => `data:image/jpeg;base64,${seed}` });
  assert.deepEqual(again.shelves, cat.shelves);
});

test('every section of the shop gets a shelf, each where it belongs', () => {
  const placed = Object.fromEntries(assignShelves(cat.shelves).map((a) => [a.station.id, a.shelf.title]));
  assert.deepEqual(placed, {
    table: 'Quick picks', cubby: 'Listen again', gallery: 'Forgotten favourites', counter: 'Albums for you',
    lounge: 'Mixed for you', stacks: 'From your library', plants: 'Similar to Mira Sol', courtyard: 'Sunday market',
  });
  assert.equal(Object.keys(placed).length, STATIONS.filter((s) => !s.librarySlot).length);
  assert.equal(cat.shelves.length, SHELVES.length + 1);
});
