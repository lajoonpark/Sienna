// The mini player section: the app's real mini window (mini.html, app/src/mini.js) over a pretend
// desktop. As on a real desktop it opens where the cursor is: press the shortcut with the cursor over the
// desk, or click the desk. In the app the main process opens and shuts the window; here this does, through
// the frame's window.__miniHost (embed/mini.js). The window shuts by itself when the cursor leaves it, as
// in the app (Settings > Mini player).
//   const mini = createMiniDesk({ section, desk, win, keys, actions, note, live })
//   mini.setHour(h)   the hour its sky shows (null: now)        mini.still()   a picture of it instead
// "Open it here" has the page show it off with its own cursor (drive.js): it opens, plays, the search
// deals the Listen again shelf out of the drawer, a sleeve is picked and its record flies to the platter.
import { keyButton } from '../../app/src/ui/key.js';
import { shortcuts } from '../../app/src/shortcuts.js';
import { createDriver } from './drive.js';
import { clamp } from './layout.js';

const W = 540, H = 620;   // the mini window's size in the app (mini.js)
const BAR = 38;           // the pretend app's title bar (style.css .desk::before)

export function createMiniDesk({ section, desk, win, keys = [], actions, note, live }) {
  const frame = win.querySelector('.live'), ghost = win.querySelector('.ghost'), stillImg = win.querySelector('.mini-still');
  let drive = null, host = null, isOpen = false, hour = null, inView = false, isStill = !live, showing = false;
  let cursor = null;   // where the visitor's cursor is over the desk (desk px), or null

  // ---- the window ----
  function fit() {
    const r = desk.getBoundingClientRect();
    const s = clamp(Math.min((r.height - BAR - 16) / H, (r.width - 16) / W), 0.4, 1);
    win.style.setProperty('--mini-s', s.toFixed(3));
    return { r, s };
  }
  // centred on (x, y) of the desk, kept on it below the title bar
  function place(x, y) {
    const { r, s } = fit(), w = W * s, h = H * s;
    win.style.left = `${clamp(x - w / 2, 8, Math.max(8, r.width - w - 8)).toFixed(0)}px`;
    win.style.top = `${clamp(y - h / 2, BAR + 8, Math.max(BAR + 8, r.height - h - 8)).toFixed(0)}px`;
  }
  const middle = () => { const r = desk.getBoundingClientRect(); return { x: r.width / 2, y: (r.height + BAR) / 2 }; };
  function openAt(p = cursor ?? middle()) {
    if (!host?.open) return false;
    place(p.x, p.y);
    win.classList.add('open');
    isOpen = true;
    host.open();
    return true;
  }
  function close() { if (isOpen) host?.close?.(); }

  // ---- the frame, fetched as the section comes near ----
  function load() {
    if (drive || isStill) return;
    frame.src = '/mini.html?play';
    drive = createDriver(frame, ghost, {
      handle: '__mini',
      onUser: () => { showing = false; say('It is yours: turn the knob, drag the record, press search.'); },
      onIdle: () => {},
    });
    drive.ready.then((app) => {
      host = drive.win.__miniHost;
      frame.classList.add('on');
      host.onClosed = () => { isOpen = false; win.classList.remove('open'); };
      if (hour !== null) app.timeOfDay?.setHour?.(hour);
      // the shortcut works with the keyboard in the frame too
      drive.win.addEventListener('keydown', onKey, true);
      if (inView && !isOpen) setTimeout(() => { if (inView && !isOpen && !drive.user) demo(); }, 900);
    }, (e) => { console.warn('[sienna] the live mini player is not running here:', e?.message ?? e); still(); });
  }

  // ---- the visitor ----
  const say = (text) => { if (note) note.textContent = text; };
  desk.addEventListener('pointermove', (e) => {
    const r = desk.getBoundingClientRect();
    cursor = { x: e.clientX - r.left, y: e.clientY - r.top };
  });
  desk.addEventListener('pointerleave', () => { cursor = null; });
  desk.addEventListener('click', (e) => {
    if (isStill || win.contains(e.target)) return;
    stopDemo();
    if (isOpen) { close(); return; }
    const r = desk.getBoundingClientRect();
    openAt({ x: e.clientX - r.left, y: e.clientY - r.top });
    say('Move the cursor off it and it shuts, as it does on your desktop.');
  });
  function flashKeys() {
    for (const k of keys) k.classList.add('down');
    setTimeout(() => { for (const k of keys) k.classList.remove('down'); }, 260);
  }
  function onKey(e) {
    if (!inView || isStill || e.repeat || !shortcuts.matches('mini', e)) return;
    e.preventDefault();
    e.stopPropagation();
    flashKeys();
    stopDemo();
    if (isOpen) close();
    else openAt();
  }
  addEventListener('keydown', onKey, true);

  // ---- the page shows it off ----
  async function demo() {
    if (!drive?.app || isStill) return;
    showing = true;
    say('The page is showing it off. Click in it to take over.');
    drive.run(async (d, pause) => {
      for (;;) {
        // the keys, and it opens where the cursor is: the middle of the desk
        for (const k of keys) { k.classList.add('down'); await pause(120); }
        await pause(220);
        if (!isOpen) openAt(middle());
        for (const k of keys) k.classList.remove('down');
        await pause(650);
        d.enter(W * 0.5, H * 0.52);
        await pause(900);
        const at = (name) => { try { return d.app.screenOf(name); } catch { return null; } };
        // play and pause, and a turn of the knob
        const pp = at('playPause');
        if (pp) { await d.move(pp.x, pp.y, 700); await pause(240); await d.click(); await pause(1100); await d.click(); await pause(700); }
        const knob = at('knob');
        if (knob) {
          const on = (a) => d.move(knob.x + Math.sin(a) * 12, knob.y - Math.cos(a) * 12, 70);
          await d.move(knob.x + Math.sin(-0.8) * 12, knob.y - Math.cos(-0.8) * 12, 600);
          d.press();
          for (let a = -0.8; a <= 0.9; a += 0.15) await on(a);
          for (let a = 0.9; a >= 0; a -= 0.15) await on(a);
          d.release({ click: false });
          await pause(500);
        }
        // search: the Listen again shelf is dealt out of the drawer as a wheel of sleeves
        d.key('j', { code: 'KeyJ', ctrlKey: true, altKey: true, target: d.doc.body });
        let wheel = null;
        for (let t = 0; t < 40 && !(wheel = d.doc.querySelector('.la-wheel')); t++) await pause(100);
        if (wheel) {
          await pause(1700);
          await d.move(W * 0.5, H * 0.42, 700);
          for (let i = 0; i < 3; i++) { d.wheel(wheel, 100); await pause(760); }
          const centred = wheel.querySelector('.la-cover[aria-selected="true"] .la-sleeve-front');
          if (centred) await d.touch(centred, { ms: 650 });   // its record flies to the platter, and the arm comes in
          await pause(4200);
        }
        d.hide();
        await pause(1600);
        close();
        await pause(3600);
      }
    });
  }
  function stopDemo() { if (showing) { showing = false; drive?.stop(); } }
  if (actions && live) actions.append(keyButton('Open it here', { size: 'lg', tone: 'hot', onClick: () => { load(); stopDemo(); demo(); } }));

  // near: fetch it; on screen: the keys work and it shows itself off; gone: it shuts
  new IntersectionObserver(([e]) => { if (e.isIntersecting) load(); }, { rootMargin: '700px 0px' }).observe(section);
  new IntersectionObserver(([e]) => {
    inView = e.isIntersecting;
    if (inView && drive?.app && !isOpen && !drive.user) demo();
    if (!inView) { stopDemo(); close(); }
  }, { threshold: 0.4 }).observe(desk);
  addEventListener('resize', () => { if (isOpen) fit(); });

  function still() {
    isStill = true;
    drive?.stop();
    frame.remove();
    win.classList.add('open');
    stillImg.src = '/shots/mini.png';
  }
  return {
    setHour(h) { hour = h ?? null; drive?.app?.timeOfDay?.setHour?.(hour); },
    still,
  };
}
