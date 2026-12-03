// keyButton(): the shop's push button. A solid key standing on a board edge, like the key of the
// record-player switch in Settings: it rides up a hair under the cursor with a glint of light across it,
// goes down onto its edge when pressed, and stays down, lit, for the thing that is on (the section you are
// in, a toggle). Plain CSS: nothing is painted, so a key costs nothing to make, to resize or to re-letter
// (it follows --sienna-font by itself).
//   tone  'ink'    indigo, the main actions (terracotta under the cursor and while it is on)
//         'paper'  card stock lettered in ink, the secondary ones (indigo once it is the one that is on)
//         'hot', 'danger'
//
// BUTTON_LOOK: which of four looks the buttons wear (the constant below; ?buttons=cards|tabs|keys|crate tries
// another, e.g. SIENNA_QUERY="buttons=crate" npm run dev):
//   'keys'   as above
//   'cards'  every key is cut from card stock; indigo only marks the one that is on
//   'tabs'   keys, but the shelf names stand at the window's edges as a crate's divider tabs (menu.js)
//   'crate'  no keys over the picture: the shelves are divider cards in a 3D crate beside the suitcase, and
//            Restock and Settings tags on its front rail (suitcase/index-crate.js)
import { injectTokens } from './tokens.js';
import { cardGrain } from './paper.js';
import { icon } from './icons.js';

const LOOKS = ['keys', 'cards', 'tabs', 'crate'];
const DEFAULT_LOOK = 'keys';
const asked = new URLSearchParams(globalThis.location?.search ?? '').get('buttons');
export const BUTTON_LOOK = LOOKS.includes(asked) ? asked : DEFAULT_LOOK;

const KEY_CSS = `
.ui-key { --key-face: var(--sienna-indigo); --key-edge: #171a35; --key-ink: var(--sienna-paper);
  --key-drop: 4px; --key-y: 0px; --key-ring: 0 0 0 0 transparent; --key-blend: soft-light;
  position: relative; display: inline-flex; align-items: center; justify-content: center; gap: .36em;
  box-sizing: border-box; border: 0; margin: 0 0 var(--key-drop); padding: .2em .8em .17em; border-radius: .3em;
  background: var(--sienna-grain, none), var(--key-face); background-blend-mode: var(--key-blend);
  color: var(--key-ink); cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent;
  font-family: var(--sienna-font); line-height: 1; letter-spacing: .02em; white-space: nowrap;
  box-shadow: var(--key-ring), inset 0 1px 0 rgba(255, 255, 255, 0.17),
    0 calc(var(--key-drop) - var(--key-y)) 0 var(--key-edge),
    0 calc(var(--key-drop) - var(--key-y) + 3px) 7px rgba(24, 18, 36, 0.3);
  transform: translateY(var(--key-y));
  transition: transform 120ms var(--sienna-ease-out), box-shadow 120ms var(--sienna-ease-out),
    background-color var(--sienna-dur-fast), color var(--sienna-dur-fast), opacity var(--sienna-dur-fast); }
.ui-key--sm { font-size: var(--sienna-text-md); --key-drop: 3px; }
.ui-key--md { font-size: var(--sienna-text-lg); }
.ui-key--lg { font-size: var(--sienna-text-xl); }
/* a glint of light crosses the key as the cursor comes onto it (and only then: it does not run back) */
.ui-key::before { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: linear-gradient(105deg, transparent 41%, rgba(255, 255, 255, 0.26) 50%, transparent 59%) no-repeat;
  background-size: 260% 100%; background-position: 138% 0; }
.ui-key:not(:disabled):hover::before,
.ui-key:not(:disabled).is-hover::before { background-position: -38% 0;
  transition: background-position 560ms var(--sienna-ease-out); }
.ui-key:not(:disabled):hover,
.ui-key:not(:disabled).is-hover { --key-y: -1px; --key-face: var(--sienna-terracotta); --key-edge: #6c2819; }
.ui-key.is-on,
.ui-key[aria-pressed="true"] { --key-y: calc(var(--key-drop) - 2px); --key-face: var(--sienna-terracotta); --key-edge: #6c2819; }
.ui-key:not(:disabled):active { --key-y: calc(var(--key-drop) - 1px); transition-duration: 60ms; }
.ui-key:focus { outline: none; }
.ui-key:focus-visible::after,
.ui-key.is-focus::after { content: ''; position: absolute; inset: -4px; pointer-events: none;
  border-radius: calc(.3em + 4px); box-shadow: var(--sienna-focus-ring); }
.ui-key:disabled,
.ui-key.is-disabled { cursor: not-allowed; opacity: var(--sienna-disabled); }
.ui-key--hot { --key-face: var(--sienna-terracotta); --key-edge: #6c2819; }
.ui-key--hot:not(:disabled):hover,
.ui-key--hot:not(:disabled).is-hover { --key-face: var(--sienna-indigo); --key-edge: #171a35; }
.ui-key--danger, .ui-key--danger.is-on,
.ui-key--danger:not(:disabled):hover,
.ui-key--danger:not(:disabled).is-hover { --key-face: var(--sienna-danger); --key-edge: #5c1e11; }
/* card stock: lettered in ink, and indigo once it is the one that is on */
.ui-key--paper { --key-face: var(--sienna-paper); --key-edge: var(--sienna-edge); --key-ink: var(--sienna-indigo);
  --key-drop: 3px; --key-ring: 0 0 0 1px rgba(120, 90, 58, 0.34); --key-blend: normal; }
.ui-key--paper:not(:disabled):hover,
.ui-key--paper:not(:disabled).is-hover { --key-face: var(--sienna-paper); --key-edge: var(--sienna-edge); --key-ink: var(--sienna-terracotta); }
.ui-key--paper.is-on,
.ui-key--paper[aria-pressed="true"],
.ui-key--paper.is-on:not(:disabled):hover,
.ui-key--paper.is-on:not(:disabled).is-hover { --key-face: var(--sienna-indigo); --key-edge: #171a35; --key-ink: var(--sienna-paper);
  --key-ring: 0 0 0 0 transparent; --key-blend: soft-light; }
.ui-key--paper.ui-key--danger:not(.is-on) { --key-face: var(--sienna-paper); --key-edge: var(--sienna-edge); --key-ink: var(--sienna-danger); }
.ui-key--paper.ui-key--danger.is-on { --key-face: var(--sienna-danger); --key-edge: #5c1e11; }
.ui-key-label { position: relative; display: block; }
.ui-key-line { display: block; }
.ui-key-ico { position: relative; display: inline-flex; flex: none; }
.ui-key--spin .ui-key-ico { animation: ui-key-spin 900ms linear infinite; }
@keyframes ui-key-spin { to { transform: rotate(360deg); } }
`;

export function injectKeyCss() {
  injectTokens();
  if (typeof document === 'undefined' || !document.head || document.getElementById('sienna-ui-key')) return;
  cardGrain();
  document.documentElement.dataset.buttons = BUTTON_LOOK;
  const st = document.createElement('style');
  st.id = 'sienna-ui-key';
  st.textContent = KEY_CSS;
  document.head.appendChild(st);
}

// Returns the real focusable <button>, with { setLabel, setPressed, setCurrent, setDisabled, setSpinning,
// destroy }. label: a string, or an array of lines. href: a key that goes somewhere is a link (<a>).
export function keyButton(label, {
  size = 'md',
  tone = 'ink',
  onClick = null,
  pressed = undefined,
  disabled = false,
  ariaLabel = null,
  icon: iconName = null,
  href = null,
  target = null,
} = {}) {
  injectKeyCss();
  // 'cards': the main actions are cut from the same card stock as the rest
  const tones = BUTTON_LOOK === 'cards' && (tone === 'ink' || tone === 'hot') ? ['paper'] : tone.split(' ');
  const el = document.createElement(href ? 'a' : 'button');
  if (href) {
    el.href = href;
    if (target) { el.target = target; el.rel = 'noopener'; }
  } else el.type = 'button';
  el.className = ['ui-key', `ui-key--${size}`, ...tones.map((t) => `ui-key--${t}`)].join(' ');
  if (disabled) el.disabled = true;

  const span = document.createElement('span');
  span.className = 'ui-key-label';
  const labelLines = (next) => (Array.isArray(next) ? next : [next]).map((line) => String(line ?? ''));
  const renderLabel = (lines) => {
    span.replaceChildren(...lines.map((textContent) => Object.assign(document.createElement('span'), { className: 'ui-key-line', textContent })));
    if (ariaLabel || !href) el.setAttribute('aria-label', ariaLabel ?? lines.join(' '));
  };
  let lines = labelLines(label);
  renderLabel(lines);
  if (iconName) {
    const mark = document.createElement('span');
    mark.className = 'ui-key-ico';
    mark.appendChild(icon(iconName, { size: size === 'sm' ? 16 : size === 'lg' ? 24 : 20 }));
    el.appendChild(mark);
  }
  el.appendChild(span);

  let current = false, pressedOn = !!pressed;
  if (pressed !== undefined) {
    el.setAttribute('aria-pressed', String(pressedOn));
    el.classList.toggle('is-on', pressedOn);
  }
  if (onClick) el.addEventListener('click', (e) => { if (!el.disabled) onClick(e); });

  el.setLabel = (next, { fontPx } = {}) => {
    const nextLines = labelLines(next);
    const nextFont = fontPx === undefined ? el.style.fontSize : fontPx == null ? '' : `${fontPx}px`;
    if (JSON.stringify(lines) === JSON.stringify(nextLines) && el.style.fontSize === nextFont) return;
    lines = nextLines;
    renderLabel(lines);
    el.style.fontSize = nextFont;
  };
  el.setPressed = (on) => {
    pressedOn = !!on;
    el.setAttribute('aria-pressed', String(pressedOn));
    el.classList.toggle('is-on', pressedOn || current);
  };
  el.setCurrent = (on) => {
    current = !!on;
    if (current) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
    el.classList.toggle('is-on', current || pressedOn);
  };
  el.setDisabled = (on) => { el.disabled = !!on; };
  el.setSpinning = (on) => el.classList.toggle('ui-key--spin', !!on);
  el.destroy = () => {};
  return el;
}
