// What the page does with the shop when nobody is: one script for the top of the page and one for each
// chapter beside it. Every script only does what a visitor could, through the cursor of drive.js (moves,
// presses, keys), plus asking the app to walk somewhere (its own nav). They loop until another is run or
// the visitor takes the shop over.
//   const scenes = createScenes(drive);   drive.run(scenes.racks)
export function createScenes(drive) {
  const A = () => drive.app;
  const px = (v) => { const { w, h } = drive.size(); return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h }; };
  const until = async (pause, cond, ms = 15000) => {
    for (const t0 = performance.now(); !cond();) { if (performance.now() - t0 > ms) return false; await pause(70); }
    return true;
  };
  const stocked = (i) => !!A().stations[i]?.shelf && !!A().racks[i]?.root.visible;

  // put away whatever the last script or the visitor left open. skip: the walk in from the street is
  // cut short, as a click cuts it (the visitor has scrolled on to a chapter of the tour)
  async function tidy(pause, { skip = true } = {}) {
    const a = A(), doc = drive.doc;
    if (skip && a.state.phase === 'intro') a.nav.skipIntro();
    await until(pause, () => a.state.introDone && a.state.phase !== 'intro');
    if (doc.querySelector('.ln-qveil.show')) { drive.key('Escape'); await pause(1100); }
    if (a.spread.isOpen) { a.spread.close(); await pause(500); }
    for (let i = 0; i < 3 && doc.querySelector('.ui-sheet-veil.show, .cs.show, .cl.show'); i++) { drive.key('Escape'); await pause(450); }
  }
  // walk to a section (-1: home, just inside the door) and wait until the camera is there
  async function goTo(pause, i) {
    const a = A();
    if (i >= 0 && !stocked(i)) await until(pause, () => stocked(i), 9000);
    if (a.state.at !== i || !a.state.settled) {
      if (i < 0) a.home(); else a.go(i);
      await until(pause, () => a.state.settled && a.state.at === i);
    }
    await pause(380);
  }
  // where record k of the rack you are at is on screen
  function recordPx(k) {
    const a = A(), v = new a.THREE.Vector3();
    return a.rack?.focusPoint(k, v) ? px(v.project(a.camera)) : null;
  }
  const records = () => A().rack?.core.sleeves.filter((s) => !s.hidden).length ?? 0;
  async function hover(pause, k, ms = 700) {
    const p = recordPx(Math.max(0, Math.min(k, records() - 1)));
    if (!p) return false;
    await drive.move(p.x, p.y, ms);
    await pause(140);
    return A().rack.hovered >= 0;
  }
  // a control of the suitcase player: 'like', 'knob', 'playPause', 'record'...
  function casePx(name) {
    const a = A(), sc = a.suitcase.suitcase, hit = sc.parts.hits.find((x) => x.control === name)?.mesh;
    if (!hit) return null;
    sc.root.updateWorldMatrix(true, true);
    return px(new a.THREE.Vector3().setFromMatrixPosition(hit.matrixWorld).project(a.suitcase.overlay.camera));
  }
  // record i of the album spread, which hangs in the camera's own frame
  function spreadPx(i) {
    const a = A(), s = a.spread.state?.recs?.[i]?.slot;
    if (!s) return null;
    const p = a.camera.projectionMatrix.elements, w = -s.z;
    return px({ x: (p[0] * s.x) / w, y: (p[5] * s.y) / w });
  }

  // ---- the top of the page: flip through a rack, pick a record, back to the door, another rack ----
  async function attract(_, pause) {
    await tidy(pause, { skip: false });
    const stops = [[0, [5, 9, 12]], [4, [1, 4, 6]], [1, [2, 6, 9]]];
    for (let n = 0; ; n++) {
      const [station, picks] = stops[n % stops.length];
      await goTo(pause, station);
      let on = false;
      for (const k of picks) { on = await hover(pause, k); await pause(1350); }
      if (on) { await drive.click(); await pause(2500); }   // its vinyl flies to the suitcase
      drive.hide();
      await goTo(pause, -1);
      await pause(4200);
    }
  }

  // ---- the racks: the cursor runs along the sleeves, and the camera leans in on the one it rests on ----
  async function racks(_, pause) {
    await tidy(pause);
    const stops = [[0, [3, 6, 8, 11, 14, 9]], [4, [0, 2, 5, 7, 4]], [1, [1, 4, 7, 10]], [2, [1, 3, 5]]];
    for (let n = 0; ; n++) {
      const [station, order] = stops[n % stops.length];
      await goTo(pause, station);
      for (const [i, k] of order.entries()) {
        await hover(pause, k, i ? 620 : 900);
        await pause(i % 2 ? 1900 : 950);                     // a quick look, then a long one: the camera comes right in
      }
      drive.hide();
      await pause(900);
    }
  }

  // ---- the player: a record is picked, lands on the suitcase, and its heart and knob are tried ----
  async function needle(_, pause) {
    await tidy(pause);
    for (let n = 0; ; n++) {
      await goTo(pause, 0);
      if (await hover(pause, [7, 3, 11, 14][n % 4], 850)) { await pause(950); await drive.click(); }
      await pause(2400);
      await goTo(pause, -1);
      await pause(1300);
      const like = casePx('like');
      if (like) { await drive.move(like.x, like.y, 850); await pause(260); await drive.click(); await pause(800); }
      const knob = casePx('knob');
      if (knob) {
        // press on its rim and carry it round a third of a turn, and back
        const on = (ang) => drive.move(knob.x + Math.sin(ang) * 13, knob.y - Math.cos(ang) * 13, 70);
        await drive.move(knob.x + Math.sin(-1) * 13, knob.y - Math.cos(-1) * 13, 520);
        drive.press();
        for (let ang = -1; ang <= 1.1; ang += 0.14) await on(ang);
        await pause(250);
        for (let ang = 1.1; ang >= -0.2; ang -= 0.14) await on(ang);
        drive.release({ click: false });
      }
      await pause(500);
      drive.hide();
      await pause(4200);
    }
  }

  // ---- Up next: the drawer deals the sleeves into a wheel; it is spun, and one is picked ----
  async function carousel(_, pause) {
    await tidy(pause);
    for (;;) {
      await goTo(pause, -1);
      const a = A(), doc = drive.doc;
      if (!a.player.videoId) { a.music.play(a.shelves[0].items[4]); await pause(1400); }
      const stamp = () => doc.querySelector('.cad-tag.shop:not(.tucked) .ui-stamp[aria-label="Up next"]');
      if (!(await until(pause, () => stamp()?.offsetWidth > 0, 7000)) || !(await drive.touch(stamp(), { ms: 950 }))) { await pause(1500); continue; }
      await pause(2500);                                      // the drawer slides out and deals them
      const wheel = doc.querySelector('.ln-qveil .la-wheel');
      const { w, h } = drive.size();
      await drive.move(w * 0.72, h * 0.34, 900);              // the wheel leans after the cursor
      await drive.move(w * 0.36, h * 0.52, 1200);
      for (let i = 0; i < 2; i++) { drive.wheel(wheel, 100); await pause(820); }
      drive.key('ArrowRight', { target: wheel }); await pause(760);
      drive.key('ArrowLeft', { target: wheel }); await pause(900);
      const centred = wheel.querySelector('.la-cover[aria-selected="true"] .la-sleeve-front');
      if (centred) await drive.touch(centred, { ms: 700 });   // its record slides out and flies to the platter
      await pause(3600);
      drive.hide();
      await pause(2800);
    }
  }

  // ---- albums: one is pressed at the easel on the counter, its songs fan out, a song is taken ----
  async function albums(_, pause) {
    await tidy(pause);
    for (let n = 0; ; n++) {
      await goTo(pause, 3);
      const a = A();
      if (!(await hover(pause, [1, 4, 6, 2][n % 4], 850))) { await pause(1500); continue; }
      await pause(1000);
      await drive.click();
      const fanned = () => a.spread.loaded && a.spread.state?.recs?.every((r) => !r.out || r.t > 0.95);
      if (!(await until(pause, fanned, 7000))) { await tidy(pause); continue; }
      await pause(450);
      const out = a.spread.state.recs.map((r, i) => (r.out ? i : -1)).filter((i) => i >= 0);
      for (const i of [out[2], out.at(-2), out[Math.min(4, out.length - 1)]]) {
        const p = spreadPx(i);
        if (p) { await drive.move(p.x, p.y, 680); await pause(1050); }
      }
      if (a.spread.hovered >= 0) await drive.click();          // that song flies to the suitcase, and the album goes on from it
      await pause(3600);
      drive.hide();
      await tidy(pause);
      await pause(900);
    }
  }

  // ---- the shop: out to the glasshouse (its rack turns by hand), the garden stall, the gallery, the stacks ----
  async function sections(_, pause) {
    await tidy(pause);
    const tour = [6, 7, 2, 5, 4];
    for (let n = 0; ; n++) {
      const station = tour[n % tour.length];
      await goTo(pause, station);
      const a = A(), { w, h } = drive.size();
      if (station === 6) {
        await drive.move(w * 0.52, h * 0.56, 850);
        for (let i = 0; i < 30; i++) { drive.wheel(a.renderer.domElement, 0, 24); await pause(42); }
        await pause(1500);
      }
      const n0 = records();
      for (const k of [Math.floor(n0 * 0.3), Math.floor(n0 * 0.62)]) { await hover(pause, k, 800); await pause(1600); }
      drive.hide();
      await pause(1100);
    }
  }

  return { attract, racks, needle, carousel, albums, sections };
}
