// =============================================================================
// icons.js — one drawn icon set for the whole interface (24x24 vector symbols),
// so the HUD never depends on the device's emoji font. `iconize(el)` swaps the
// emoji used as shorthand in the markup for these symbols.
// =============================================================================
const S = (d, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const F = (d) => `<path d="${d}" fill="currentColor"/>`;
const C = (x, y, r, w = 0) => w ? `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="currentColor" stroke-width="${w}"/>` : `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`;
const I = {
  // abilities and gadgets
  portal: C(12, 12, 9, 2) + C(12, 12, 2.6) + S('M12 5.500v1.800M12 16.700v1.800M5.500 12h1.800M16.700 12h1.800M7.400 7.400l1.300 1.300M15.300 15.300l1.300 1.300M16.600 7.400l-1.300 1.300M8.700 15.300l-1.300 1.300', 1.900), canespin: S('M5 8a8 8 0 0 1 14 0M19 16a8 8 0 0 1-14 0') + F('M20.500 4v5.500H15zM3.500 20v-5.500H9z') + C(12, 12, 2.2),
  turret: F('M9 8h11v3H9zM5 7h6v5H5z') + S('M8 12v3M8 15l-4 5M8 15l4 5M8 15v5'), flask: S('M9 3h6M10 3v6L5 18.500A1.700 1.700 0 0 0 6.500 21h11a1.700 1.700 0 0 0 1.500-2.500L14 9V3') + F('M8 15h8l2 4.500H6z'),
  car: F('M3 13l2-5.500A2 2 0 0 1 7 6h10a2 2 0 0 1 2 1.500L21 13v5h-3v-2H6v2H3zM7 8l-1.300 4h12.600L17 8z'), decoy: F('M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM5 21c0-5 3-8 7-8z') + S('M12 13c4 0 7 3 7 8', 1.6),
  claws: S('M5 20C6 12 8 7 11 3M10 21c.5-7 2-12 5-17M15 21c.3-5 1.500-9 4-13', 2.400), grapple: S('M4 20L14 10M14 4a6 6 0 0 1 6 6M14 10l5-1M14 10l1-5'), gust: S('M3 9h11a3 3 0 1 0-3-3M3 13h15a3 3 0 1 1-3 3M3 17h7'),
  launch: F('M12 3c4 4 7 5 9 5-1 5-4 7-7 7l1 3-3-2-3 2 1-3c-3 0-6-2-7-7 2 0 5-1 9-5z') + S('M9 21h6'), bulwark: F('M1.500 20L9 5l4 7 2.500-4 7 12z') + `<path d="M6.700 9.800l2.300 2 2.200-2.300" fill="none" stroke="#0a1218" stroke-width="1.5" opacity=".6"/>`,
  slam: F('M12 2l2 6 5-3-2 5 5 2-5 2 2 5-5-3-2 6-2-6-5 3 2-5-5-2 5-2-2-5 5 3z'), taunt: F('M7 3h10v10H7z') + S('M3 14h18') + F('M7 16h10v1.500a5 5 0 0 1-10 0z'),
  roll: S('M12 4a8 8 0 1 0 8 8') + F('M12 0.500L17 4l-5 3.500z') + C(12, 12, 2.500), dash: S('M3 7h7M2 12h9M3 17h7') + F('M12 4l9 8-9 8 3-8z'), wing: F('M3 5c8-1 14 2 18 12-3-2-5-2-6-2 1 2 1 3 1 4-2-3-4-4-6-4l1 3C7 15 4 11 3 5z'),
  box: S('M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9'), jar: S('M7.500 7.500C5 9 4.500 11 4.500 14.500 4.500 19 6 21 8 21h8c2 0 3.500-2 3.500-6.500 0-3.500-.5-5.500-3-7z') + F('M8 2.500h8v3.500H8z') + C(9.5, 15.5, 1.7) + C(14.3, 13, 2.1) + C(13.6, 17.6, 1.3), hourglass: S('M6 3h12M6 21h12M7.500 3c0 5 3 6 3.700 9-.7 3-3.700 4-3.700 9M16.500 3c0 5-3 6-3.700 9 .7 3 3.700 4 3.700 9') + F('M9 19.500c.6-2.300 2-3 3-4.200 1 1.200 2.400 1.900 3 4.200z'), crystal: F('M8 3h8l5 6-9 12L3 9z') + `<path d="M3 9h18M8 3l4 18L16 3" fill="none" stroke="#0a1218" stroke-width="1.1" opacity=".55"/>`, lucky_gourd: F('M12 5.500c2.300 0 3.600 1.500 3.600 3.300 0 1.200-.5 1.900-.5 2.500 2.500.9 4.100 2.900 4.100 5.300 0 3.300-3 5.400-7.200 5.400s-7.200-2.100-7.200-5.400c0-2.400 1.600-4.400 4.100-5.300 0-.6-.5-1.300-.5-2.500 0-1.800 1.300-3.300 3.600-3.300z') + S('M12 5.500c0-2 .8-3.200 2.800-3.500'),
  spark: F('M12 2l2.200 7.800L22 12l-7.800 2.200L12 22l-2.200-7.800L2 12l7.800-2.200z'), bolt: F('M13 2L4 14h6l-1 8 9-12h-6z'), fast: F('M3 5l8 7-8 7zM12 5l9 7-9 7z'),
  shield: F('M12 2l8 3v6c0 5-3.500 9-8 11-4.500-2-8-6-8-11V5z'), panic: C(12, 12, 9, 2) + F('M12 13a3 4 0 1 1 0 6 3 4 0 0 1 0-6z') + C(8.7, 9.5, 1.4) + C(15.3, 9.5, 1.4), rage: F('M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 1.500-4.500 2.500-6 .5 2 1.500 3 2.500 3C11 8 10.500 5 12 2z'),
  // touch and menu
  gun: F('M2 7h17l2 2v4h-8l-1.500 3H9l-1 4H4l1.500-7H2z'), aim: C(12, 12, 6.5, 2) + S('M12 2v5M12 17v5M2 12h5M17 12h5') + C(12, 12, 1.2), jump: S('M5 13l7-7 7 7M5 20l7-7 7 7', 2.600), hand: F('M8 11V5a1.300 1.300 0 0 1 2.600 0v5V3.500a1.300 1.300 0 0 1 2.600 0V10 4.500a1.300 1.300 0 0 1 2.600 0V11 7a1.200 1.200 0 0 1 2.400 0v8a7 7 0 0 1-7 7c-3 0-4.500-1.500-6-4l-2.700-4.500c-.8-1.500 1-2.500 2-1.400z'),
  swap: S('M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4'), bag: S('M9 7V5a3 3 0 0 1 6 0v2') + F('M6 7h12l2 14H4zM9 12h6v2H9z'), pause: F('M6 4h4v16H6zM14 4h4v16h-4z'), play: F('M6 3l15 9-15 9z'), home: F('M12 3l10 9h-3v9h-5v-6h-4v6H5v-9H2z'), save: F('M4 3h13l4 4v14H4zM8 5v5h8V5zM7 13v6h10v-6z'),
  gear: F('M10.200 2h3.600l.6 2.800 1.800.8 2.500-1.600 2.500 2.600-1.600 2.400.8 1.900 2.800.6v3.500l-2.800.6-.8 1.800 1.600 2.500-2.500 2.500-2.500-1.600-1.800.8-.6 2.800h-3.600l-.6-2.800-1.800-.8-2.500 1.600-2.500-2.500 1.600-2.500-.8-1.800L1 15V11.500l2.700-.6.800-1.900L2.900 6.600 5.400 4l2.500 1.600 1.800-.8zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z'),
  close: S('M6 6l12 12M18 6L6 18', 2.600), check: S('M4 13l5 5L20 6', 3), lock: S('M8 11V7a4 4 0 0 1 8 0v4') + F('M5 11h14v10H5z'), crown: F('M3 7l5 5 4-8 4 8 5-5-2 12H5z'), dice: F('M4 4h16v16H4zM8 6.500a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm8 8a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm-4-4a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3z'),
  // currencies and markers
  coin: C(12, 12, 9, 2) + F('M15.500 8.500c-1-1.200-2.200-1.700-3.500-1.700-2 0-3.500 1-3.500 2.700 0 3.500 5.200 2 5.200 3.900 0 .8-.8 1.200-1.800 1.200-1.100 0-2.100-.5-2.900-1.500L7.500 15c1 1.500 2.600 2.200 4.400 2.200 2.300 0 4-1.200 4-3.100 0-3.700-5.200-2.300-5.200-4 0-.6.6-1 1.400-1 .9 0 1.700.4 2.300 1z'),
  seed: F('M12 22C6 18 5 12 12 2c7 10 6 16 0 20z') + `<path d="M12 7v12" stroke="#0a1218" stroke-width="1.4" opacity=".5"/>`, skull: F('M12 2a9 9 0 0 1 6 15.700V21H6v-3.300A9 9 0 0 1 12 2zM8.500 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'), camp: F('M12 2l10 10-10 10L2 12zM12 7l-5 5 5 5 5-5z'),
  cell: S('M4 3v18M9 3v18M15 3v18M20 3v18M3 6h18M3 18h18', 1.900), key: C(8, 8, 4.5, 2.6) + S('M11.500 11.500L20 20M17 17l2.500-2.500M14 14l2-2', 2.600), plus: F('M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'), console: F('M4 4h16v11H4zM6.500 6.500v6h11v-6z') + S('M8 20h8M12 15v5'), infinity: S('M8 8c-6 0-6 8 0 8 4 0 4-8 8-8 6 0 6 8 0 8-4 0-4-8-8-8z', 2.400),
  fire: F('M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 1.500-4.500 2.500-6 .5 2 1.500 3 2.500 3C11 8 10.500 5 12 2z'), trophy: F('M7 3h10v2h4c0 5-2 7-4.500 7.300A5 5 0 0 1 13 15v3h4v3H7v-3h4v-3a5 5 0 0 1-3.500-2.700C5 12 3 10 3 5h4zM5 7c.2 1.500.8 2.500 2 3V7zm14 0h-2v3c1.200-.5 1.800-1.500 2-3z'),
  video: F('M3 4h18v12H3zM8 18h8v2H8z'), compass: C(12, 12, 9, 2) + F('M16.500 7.500l-3 6-6 3 3-6z'), sound: F('M3 9h4l5-5v16l-5-5H3z') + S('M15.500 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12'), pad: F('M7 7h10c4 0 5 5 5 8s-3 4-5 1l-1-1H8l-1 1c-2 3-5 2-5-1s1-8 5-8zM7 9v1.500H5.500v1.500H7v1.500h1.500V12H10v-1.500H8.500V9zm9 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm2 2.500a1 1 0 1 0 0 2 1 1 0 0 0 0-2z'),
  swords: S('M4 4l12 12M20 4L8 16M14 18l4-4M6 14l4 4M17 17l3 3M7 17l-3 3', 2.200), sliders: S('M5 3v18M12 3v18M19 3v18', 1.800) + F('M2.500 13h5v3h-5zM9.500 6h5v3h-5zM16.500 14h5v3h-5z'), reset: S('M5 5v5h5M5.500 10a8 8 0 1 1-1 5'), down: S('M12 3v12M6 10l6 6 6-6M4 21h16', 2.400), up: S('M12 16V4M6 9l6-6 6 6M4 21h16', 2.400), user: C(12, 7, 4.5) + F('M3 21c0-6 4-9 9-9s9 3 9 9z'), bot: F('M11 2h2v3h6v12H5V5h6zM9 9a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zm6 0a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM8 18h8v3H8z'),
};
const alias = { roll_long: 'dash', wingdash: 'wing', spore_jar: 'jar', rift_compass: 'compass', sand_dial: 'hourglass' };
const EMOJI = {
  '🪙': 'coin', '🌱': 'seed', '⚙': 'gear', '☠': 'skull', '💾': 'save', '🎒': 'bag', '❚❚': 'pause', '🔫': 'gun', '🎯': 'aim', '⤒': 'jump', '💨': 'dash', '✨': 'spark', '⚡': 'bolt', '📦': 'box', '✋': 'hand', '🔁': 'swap', '▶': 'play', '⏵': 'play', '✕': 'close', '🏠': 'home', '🎲': 'dice',
  '🔥': 'fire', '🏆': 'trophy', '🔒': 'lock', '✓': 'check', '✔': 'check', '♾': 'infinity', '👑': 'crown', '🖥': 'video', '🧭': 'compass', '🔊': 'sound', '🎮': 'pad', '⚔': 'swords', '🎛': 'sliders', '↺': 'reset', '⬇': 'down', '⬆': 'up', '😱': 'panic', '😡': 'rage', '🚗': 'car', '⛰': 'bulwark', '🗡': 'claws', '🍶': 'flask', '⏩': 'fast', '🩷': 'lucky_gourd', '🛡': 'shield', '🪽': 'launch', '🧑': 'user', '🤖': 'bot',
  '◎': 'portal', '⌬': 'console', '◆': 'camp', '⛓': 'cell', '🔑': 'key', '✚': 'plus',
};
const RX = new RegExp(`(${Object.keys(EMOJI).join('|')})\\uFE0F?`, 'g');
export const hasIcon = (n) => !!I[alias[n] || n];
export const icon = (n, cls = '') => { const k = alias[n] || n; return I[k] ? `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${k}"/></svg>` : ''; };
/** Swap emoji shorthand inside an HTML string. */
export const withIcons = (html) => String(html).replace(RX, (_, e) => icon(EMOJI[e]));
/** Swap emoji shorthand in the text of an element tree (used after a screen renders). */
export function iconize(root) {
  if (!root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), hits = [];
  while (w.nextNode()) { RX.lastIndex = 0; const n = w.currentNode; if (RX.test(n.nodeValue) && !n.parentElement.closest('.glyph, table.controls, script, style')) hits.push(n); }
  for (const n of hits) { const t = document.createElement('template'); t.innerHTML = withIcons(n.nodeValue.replace(/&/g, '&amp;').replace(/</g, '&lt;')); n.replaceWith(t.content); }
}
/** Put the symbol sheet into the page once. */
export function installIcons() {
  if (document.getElementById('icon-sheet')) return;
  const d = document.createElement('div'); d.id = 'icon-sheet'; d.style.display = 'none';
  d.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${Object.entries(I).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('')}</svg>`;
  document.body.prepend(d);
}
