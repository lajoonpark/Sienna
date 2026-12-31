// What the shop's search puts on its ledges, and where (src/ledges.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/ledges.js');

const song = (title, subtitle = 'Mira Sol', id = title) => ({ kind: 'song', title, subtitle, play: { videoId: id } });
const album = (title, subtitle = 'Album • Mira Sol • 2024', id = title) => ({ kind: 'album', title, subtitle, play: { playlistId: id } });
const artist = (title) => ({ kind: 'artist', title, subtitle: '2M subscribers', browseId: `UC_${title}` });
const list = (title, i = 0) => ({ kind: 'playlist', title, subtitle: 'Playlist', play: { playlistId: `PL_${title}_${i}` } });

test('the best match is the one whose name fits; the first song when nothing fits better', async () => {
  const { arrange } = await load();
  const found = { songs: [song('Harbour Songs'), song('Solstice')], albums: [album('Solar Wind')], artists: [artist('Mira Sol')], playlists: [list('Solo mornings')] };
  assert.equal(arrange(found, 'mira sol').best.kind, 'artist');
  assert.equal(arrange(found, 'solar wind').best.title, 'Solar Wind');
  assert.equal(arrange(found, 'harbour songs').best.kind, 'song');
  assert.equal(arrange(found, 'something from a film').best.title, 'Harbour Songs');
  assert.equal(arrange({ songs: [song('Café del Mar')], artists: [artist('Cafe')] }, 'cafe del mar').best.title, 'Café del Mar');
  assert.deepEqual(arrange({}, 'x'), { songs: [], others: [], best: null });
});

test('the ledges hold four songs and six others, no record twice, no kind crowding out the rest', async () => {
  const { arrange } = await load();
  const found = {
    songs: [song('A', 'X', '1'), song('A', 'X', '2'), ...Array.from({ length: 9 }, (_, i) => song(`B${i}`))],
    playlists: Array.from({ length: 12 }, (_, i) => list(`Jazz ${i}`, i)), albums: [album('Kind'), album('Blue')], artists: [artist('Miles')],
  };
  const a = arrange(found, 'jazz');
  assert.deepEqual(a.songs.map((s) => s.title), ['A', 'B0', 'B1', 'B2']);
  assert.equal(a.others.length, 6);
  assert.deepEqual([...new Set(a.others.map((o) => o.kind))].sort(), ['album', 'artist', 'playlist']);
  const many = (make) => Array.from({ length: 8 }, (_, i) => make(`jazz ${i}`, i));
  assert.ok(arrange({ albums: many((t) => album(t)), playlists: many(list), artists: [artist('Miles')] }, 'jazz').others.some((o) => o.title === 'Miles'), 'the best of each kind is always out');
  assert.equal(arrange({ playlists: found.playlists }, 'jazz').others.length, 6, 'alone, one kind has the ledge to itself');
});

test("an artist's name brings the artist and their own records, before records that only mention them", async () => {
  const { arrange } = await load();
  const by = (title, who) => album(title, `${who} • 2013`);
  const a = arrange({
    songs: [song('One More Time', 'Daft Punk')], artists: [artist('Daft Punk'), artist('Kavinsky')],
    albums: [by('Daft Punk Is Playing at My House', 'LCD'), by('Random Access Memories', 'Daft Punk'), by('Discovery', 'Daft Punk')],
    playlists: [list('Daft Punk', 1), list('Daft Punk', 2), list('Best of Daft Punk')],
  }, 'daft punk');
  assert.equal(a.best.kind, 'artist');
  assert.deepEqual(a.others.slice(0, 3).map((o) => o.title), ['Daft Punk', 'Daft Punk', 'Random Access Memories']);
  assert.equal(a.others.filter((o) => o.title === 'Daft Punk').length, 2, 'one playlist of a name is enough');
  assert.ok(a.others.findIndex((o) => o.title === 'Discovery') < a.others.findIndex((o) => o.title.startsWith('Daft Punk Is')));
});

test('a typo finds the records of the shop it looks like, in any script', async () => {
  const { near, fold } = await load();
  const stock = [song('Solstice'), song('Lemon Tide'), song('Velvet Bloom'), song('Solstice', 'Other', 'again')];
  assert.deepEqual(near('slostice', stock).map((s) => s.title), ['Solstice']);
  assert.deepEqual(near('lemin', stock).map((s) => s.title), ['Lemon Tide']);
  assert.deepEqual(near('zz', stock), []);
  assert.deepEqual(near('qwertyuiop', stock), []);
  assert.equal(fold('  Ça va, 봄날! '), fold('ca va 봄날'));
  assert.notEqual(fold('봄날'), '');
});

test('places: inside the stage and apart, whatever is on them', async () => {
  const { places, rowPlaces, STAGE } = await load();
  const sets = [rowPlaces(1), rowPlaces(5)];
  for (let s = 0; s <= 4; s++) for (let o = 0; o <= 6; o++) sets.push(places(s, o));
  for (const all of sets) {
    const boxes = all.map((p) => (p.side ? { l: p.x, r: p.x + p.w, t: p.y, b: p.y + p.size } : { l: p.x - (p.w - p.size) / 2, r: p.x + p.size + (p.w - p.size) / 2, t: p.y, b: p.y + p.size + 92 }));
    boxes.forEach((a, i) => {
      assert.ok(a.l >= 0 && a.r <= STAGE.w && a.t >= 0 && a.b <= STAGE.h);
      boxes.slice(i + 1).forEach((b) => assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t));
    });
  }
});

test('arrow keys reach every record, and always land on one', async () => {
  const { places, rowPlaces, step } = await load();
  for (const all of [places(4, 6), places(3, 1), places(0, 5), places(1, 0), rowPlaces(4)]) {
    const seen = new Set([0]), todo = [0];
    while (todo.length) {
      const at = todo.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const to = step(all, at, dx, dy);
        assert.ok(to >= 0 && to < all.length);
        if (!seen.has(to)) { seen.add(to); todo.push(to); }
      }
    }
    assert.equal(seen.size, all.length);
  }
  assert.equal(step(places(4, 6), 0, 0, 1), 2);
  assert.equal(step(places(4, 6), -1, 0, 1), 0);
  assert.equal(step([], -1, 1, 0), -1);
});

test('words: who and what, without YouTube Music saying "Album" twice', async () => {
  const { describe, kindsLabel, byline } = await load();
  assert.equal(describe({ ...song('A'), duration: 185 }), 'Song by Mira Sol, 3:05');
  assert.equal(describe(album('A')), 'Album by Mira Sol, 2024');
  assert.equal(describe(artist('A')), 'Artist, 2M subscribers');
  assert.equal(describe(list('A')), 'Playlist');
  assert.equal(byline({}), '');
  assert.equal(kindsLabel([artist('A'), album('B'), list('C')]), 'Albums, artists and playlists');
  assert.equal(kindsLabel([artist('A')]), 'Artists');
});

test('which shelf has it: by its id, by name and artist, and a record of theirs for an artist', async () => {
  const { onShelf } = await load();
  const shelves = [{ index: 3, title: 'Quick picks', items: [song('Lemon Tide', 'The Arches', 'v1'), album('Garden Hours')] }];
  assert.deepEqual(onShelf(song('anything', 'x', 'v1'), shelves), { index: 3, title: 'Quick picks', record: 0, item: shelves[0].items[0], exact: true });
  assert.equal(onShelf(song('Lemon Tide', 'The Arches', 'another upload'), shelves).record, 0);
  assert.equal(onShelf(song('Lemon Tide', 'Somebody Else', 'v9'), shelves), null);
  assert.equal(onShelf(artist('Mira Sol'), shelves).record, 1);
  assert.equal(onShelf(artist('Mira Sol'), shelves).exact, false);
  assert.equal(onShelf(artist('Sol'), [{ index: 0, title: 't', items: [song('x', 'Solange')] }]), null);
  assert.equal(onShelf({ kind: 'song', title: 'No id' }, [{ index: 0, title: 't', items: [{ kind: 'song', title: 'Other' }] }]), null);
});
