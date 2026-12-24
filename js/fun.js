// =============================================================================
// fun.js — life in the Lantern Yard and on the road: the target range, buggy
// races, Barnaby's card table, the prize stall (hats, dyes, pets), emotes,
// battle chatter, facial expressions and the daily challenge.
// =============================================================================
import * as THREE from 'three';
import { G, buildStatic, withDetail, makeRng, clamp, damp, TAU } from './models.js';
import { buildCharacter, blinkRig } from './cast.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const mini = (key, fn) => withDetail(0.6, () => buildStatic('fun_' + key, fn));

/* ----------------------------------------------------------------------------
 * Wardrobe. Hats are built around a head of radius 1 centred on the origin.
 * `cost` = fair tickets; `need` = earned by playing instead.
 * ------------------------------------------------------------------------- */
const boss = (s) => s.story.chapter + (s.story.complete ? 1 : 0), fun = (s) => s.fun;
export const HATS = {
  none: { name: 'No hat', cost: 0 },
  straw: { name: 'Straw Hat', cost: 40, make: (p) => { p.add(G.cyl(1.75, 1.75, 0.1, 30), 0xe8c86a, { pos: [0, 0.62, 0] }); p.add(G.cyl(0.8, 0.98, 0.7, 24), 0xf0d480, { pos: [0, 0.98, 0] }); p.add(G.cyl(1.0, 1.0, 0.18, 24), 0xd2483a, { pos: [0, 0.76, 0] }); } },
  bucket: { name: 'Actual Bucket', cost: 60, make: (p) => { p.add(G.cyl(0.82, 1.12, 1.15, 26), 0x9aa6b8, { pos: [0, 1.0, 0] }); p.add(G.torus(1.12, 0.07, 7, 28), 0x6a7484, { pos: [0, 0.46, 0], rot: [Math.PI / 2, 0, 0] }); p.add(G.torus(0.95, 0.045, 6, 26, Math.PI), 0x4b5266, { pos: [0, 0.6, 0.55], rot: [-0.5, 0, Math.PI] }); } },
  party: { name: 'Party Cone', cost: 60, make: (p) => { p.add(G.cone(0.72, 1.7, 22), 0xff5aa8, { pos: [0, 1.6, 0] }); for (let i = 0; i < 9; i++) p.add(G.sphere(0.1, 8, 6), [0xffe04a, 0x5ae0ff, 0xffffff][i % 3], { pos: [Math.cos(i * 2.4) * (0.62 - i * 0.055), 0.95 + i * 0.13, Math.sin(i * 2.4) * (0.62 - i * 0.055)] }); p.add(G.sphere(0.24, 12, 9), 0xffe04a, { pos: [0, 2.45, 0] }); } },
  propeller: { name: 'Propeller Cap', cost: 90, make: (p) => { for (let i = 0; i < 1; i++) p.add(G.hemi(1.12), 0x3d6fb0, { pos: [0, 0.32, 0] }); p.add(G.cyl(0.72, 0.8, 0.07, 22), 0xf2c14e, { pos: [0, 0.42, 0.85], scale: [1, 1, 0.9] }); p.add(G.cyl(0.05, 0.05, 0.4, 8), 0x6a7484, { pos: [0, 1.6, 0] }); for (const s of [-1, 1]) p.add(G.roundBox(0.9, 0.05, 0.24, 0.02), s > 0 ? 0xd2483a : 0x4a9a5a, { pos: [s * 0.45, 1.8, 0], rot: [s * 0.35, 0, 0] }); } },
  mushroom: { name: 'Toadstool', cost: 120, make: (p) => { p.add(G.sphere(1.5, 26, 16), 0xe8402a, { pos: [0, 0.72, 0], scale: [1, 0.62, 1] }); for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 0.35 + (i % 3) * 0.4; p.add(G.sphere(0.22, 10, 7), 0xffffff, { pos: [Math.cos(a) * r, 0.72 + Math.sqrt(Math.max(0, 1 - (r / 1.5) ** 2)) * 0.9, Math.sin(a) * r], scale: [1, 0.45, 1] }); } } },
  teapot: { name: 'Teapot', cost: 150, make: (p) => { p.add(G.sphere(0.95, 22, 16), 0x5ab0c8, { pos: [0, 1.35, 0], scale: [1, 0.8, 1] }); p.add(G.sphere(0.18, 10, 8), 0xf2c14e, { pos: [0, 2.2, 0] }); p.add(G.torus(0.42, 0.09, 8, 22), 0x5ab0c8, { pos: [-1.05, 1.4, 0] }); p.add(G.tube([[0.8, 1.15, 0], [1.25, 1.3, 0], [1.5, 1.8, 0]], 0.13, 14, 8), 0x5ab0c8); p.add(G.torus(0.93, 0.05, 6, 26), 0xf4efe2, { pos: [0, 1.4, 0], rot: [Math.PI / 2, 0, 0] }); } },
  antlers: { name: 'Lantern Antlers', cost: 200, make: (p) => { for (const s of [-1, 1]) { p.add(G.tube([[s * 0.45, 0.75, 0], [s * 1.0, 1.4, 0], [s * 1.05, 2.3, 0.1]], 0.1, 16, 8), 0x8a5a36); p.add(G.tube([[s * 0.95, 1.4, 0], [s * 1.6, 1.75, 0]], 0.08, 8, 7), 0x8a5a36); p.glowAdd(G.sphere(0.19, 12, 9), 0xffd060, { pos: [s * 1.62, 1.52, 0] }); p.glowAdd(G.sphere(0.15, 12, 9), 0xffd060, { pos: [s * 1.05, 2.45, 0.1] }); } } },
  crown: { name: 'Tin Crown', how: 'Beat 3 story chapters', need: (s) => boss(s) >= 3, make: (p) => { p.add(G.cyl(1.0, 0.95, 0.42, 26), 0xf2c14e, { pos: [0, 0.82, 0] }); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; p.add(G.cone(0.24, 0.6, 8), 0xf2c14e, { pos: [Math.sin(a) * 0.88, 1.28, Math.cos(a) * 0.88] }); p.glowAdd(G.sphere(0.1, 8, 6), i % 2 ? 0xff5a7a : 0x6af0ff, { pos: [Math.sin(a) * 1.0, 0.85, Math.cos(a) * 1.0] }); } } },
  target: { name: 'Bullseye', how: 'Score 600 at the range', need: (s) => fun(s).best.range >= 600, make: (p) => { p.add(G.cyl(0.85, 0.85, 0.12, 28), 0xffffff, { pos: [0, 1.75, 0], rot: [Math.PI / 2, 0, 0] }); p.add(G.torus(0.58, 0.11, 6, 26), 0xe8402a, { pos: [0, 1.75, 0.04] }); p.add(G.sphere(0.2, 12, 9), 0xe8402a, { pos: [0, 1.75, 0.06], scale: [1, 1, 0.4] }); p.add(G.cyl(0.07, 0.07, 0.4, 8), 0x7a4e30, { pos: [0, 0.98, 0] }); } },
  goggles: { name: 'Racing Goggles', how: 'Finish a race in 40 seconds', need: (s) => fun(s).best.race > 0 && fun(s).best.race <= 40, make: (p) => { p.add(G.torus(1.06, 0.1, 7, 30), 0x2a2f3a, { pos: [0, 0.55, 0], rot: [Math.PI / 2 - 0.18, 0, 0] }); for (const s of [-1, 1]) { p.add(G.torus(0.32, 0.1, 8, 22), 0xf27a2a, { pos: [s * 0.38, 0.74, 0.92], rot: [-0.45, s * 0.3, 0] }); p.glowAdd(G.cyl(0.3, 0.3, 0.06, 20), 0x8af0ff, { pos: [s * 0.38, 0.74, 0.92], rot: [Math.PI / 2 - 0.45, 0, -s * 0.3] }); } } },
  sun: { name: 'Sunny Side Up', how: 'Finish 3 daily challenges', need: (s) => fun(s).daily.done >= 3, make: (p) => { p.add(G.blob(1.35, 0.18, 5, 1.6, 22, 12), 0xffffff, { pos: [0, 0.85, 0], scale: [1, 0.22, 1] }); p.add(G.sphere(0.5, 18, 12), 0xffb820, { pos: [0.1, 1.05, 0.1], scale: [1, 0.7, 1] }); } },
};
/** Dyes turn the colours of a hero's clothes around the wheel; skin, eyes and greys stay as they are. */
export const DYES = {
  none: { name: 'Own colours', cost: 0, hue: 0 }, ocean: { name: 'Ocean', cost: 50, hue: 3.4, tag: 0x3a8ad0 }, meadow: { name: 'Meadow', cost: 50, hue: 1.5, tag: 0x5ac04a }, berry: { name: 'Berry', cost: 80, hue: 5.3, tag: 0xe0508a }, dusk: { name: 'Dusk', cost: 80, hue: 4.3, tag: 0x8a5ae0 },
  mint: { name: 'Mint', cost: 110, hue: 2.4, tag: 0x4ae0b0 }, midnight: { name: 'Midnight', how: 'Reach level 10', need: (s) => s.level >= 10, hue: 3.9, dark: 0.45, tag: 0x2a2f6a }, gold: { name: 'Champion Gold', how: 'Finish the story', need: (s) => s.story.complete, hue: -1, tag: 0xf2c14e },
};
export const PETS = {
  none: { name: 'No pet', cost: 0 },
  moth: { name: 'Pip the Lamp Moth', cost: 60, fly: 1.5, voice: 'Flit!', make: (p) => { p.add(G.sphere(0.2, 16, 12), 0xf6e6c0, { scale: [0.9, 0.9, 1.3] }); p.glowAdd(G.sphere(0.13, 12, 9), 0xffd060, { pos: [0, -0.02, -0.24] }); face(p, 0.17, 0.05, 0.075, 0.05); for (const s of [-1, 1]) p.add(G.tube([[s * 0.05, 0.16, 0.16], [s * 0.12, 0.34, 0.22]], 0.014, 8, 5), 0x7a4e30); }, wing: 0xe8a0d0 },
  tortoise: { name: 'Mossback', cost: 90, voice: 'Mm.', make: (p) => { p.add(G.sphere(0.32, 20, 14), 0x5a9a3a, { pos: [0, 0.28, 0], scale: [1, 0.72, 1.15] }); for (let i = 0; i < 6; i++) p.add(G.sphere(0.09, 8, 6), 0x7ac04a, { pos: [Math.cos(i * 1.05) * 0.18, 0.44, Math.sin(i * 1.05) * 0.2] }); p.add(G.sphere(0.07, 8, 6), 0xff8ad0, { pos: [0.04, 0.54, 0] }); p.add(G.sphere(0.17, 16, 12), 0xb8c86a, { pos: [0, 0.3, 0.42] }); face(p, 0.14, 0.36, 0.52, 0.045); for (const x of [-0.22, 0.22]) for (const z of [-0.2, 0.22]) p.add(G.cyl(0.08, 0.09, 0.2, 10), 0xa0b058, { pos: [x, 0.1, z] }); } },
  duck: { name: 'Bolt the Clockwork Duck', cost: 140, voice: 'Quack-tick!', make: (p) => { p.add(G.sphere(0.27, 18, 13), 0xf2c14e, { pos: [0, 0.32, 0], scale: [0.9, 0.85, 1.2] }); p.add(G.sphere(0.19, 16, 12), 0xf6d060, { pos: [0, 0.62, 0.2] }); face(p, 0.13, 0.67, 0.31, 0.045); p.add(G.roundBox(0.16, 0.05, 0.16, 0.02), 0xff8a2a, { pos: [0, 0.58, 0.42] }); p.add(G.torus(0.09, 0.025, 6, 16), 0x9aa6b8, { pos: [0, 0.45, -0.42], rot: [0, Math.PI / 2, 0] }); p.add(G.cyl(0.02, 0.02, 0.14, 6), 0x9aa6b8, { pos: [0, 0.38, -0.33], rot: [Math.PI / 2, 0, 0] }); for (const s of [-0.1, 0.1]) p.add(G.roundBox(0.12, 0.05, 0.18, 0.02), 0xff8a2a, { pos: [s, 0.03, 0.04] }); } },
  cloud: { name: 'Nib the Cloud Sheep', cost: 220, fly: 0.5, voice: 'Baaa-rometer!', make: (p) => { for (let i = 0; i < 8; i++) p.add(G.sphere(0.2, 12, 9), 0xffffff, { pos: [Math.cos(i * 0.8) * 0.22, 0.3 + (i % 3) * 0.08, Math.sin(i * 0.8) * 0.26] }); p.add(G.sphere(0.17, 16, 12), 0x5a6a9a, { pos: [0, 0.38, 0.4], scale: [0.9, 1.05, 0.9] }); face(p, 0.13, 0.42, 0.5, 0.045); for (const s of [-1, 1]) p.add(G.capsule(0.045, 0.12, 5, 8), 0x5a6a9a, { pos: [s * 0.18, 0.42, 0.36], rot: [0, 0, s * 1.1] }); } },
  gourd: { name: 'Gordo the Gourd', how: 'Win a 6-card streak at the table', need: (s) => fun(s).best.cards >= 6, voice: 'Gourd to see you!', make: (p) => { p.add(G.sphere(0.28, 18, 13), 0xff9a2a, { pos: [0, 0.3, 0], scale: [1, 0.92, 1] }); p.add(G.sphere(0.17, 16, 12), 0xffb04a, { pos: [0, 0.62, 0] }); p.add(G.tube([[0, 0.76, 0], [0.04, 0.9, 0], [0.12, 0.95, 0]], 0.03, 8, 6), 0x5a7a2a); face(p, 0.13, 0.36, 0.25, 0.055); for (const s of [-0.12, 0.12]) p.add(G.sphere(0.08, 10, 8), 0x8a5a36, { pos: [s, 0.06, 0.06] }); } },
};
function face(p, x, y, z, r) { for (const s of [-1, 1]) { p.add(G.sphere(r * 1.5, 12, 9), 0xffffff, { pos: [s * x * 0.55, y, z] }); p.add(G.sphere(r * 0.8, 10, 7), 0x15151a, { pos: [s * x * 0.55, y, z + r * 1.05] }); } }

const petLevel = (xp) => { let l = 1; while (l < 10 && xp >= 15 * l) { xp -= 15 * l; l++; } return { l, xp, next: 15 * l }; };

/* ----------------------------------------------------------------------------
 * Daily challenge: two twists a day, the same for everyone on that date
 * ------------------------------------------------------------------------- */
export const TWISTS = {
  moon: { name: 'Moon Boots', text: 'Very low gravity', gravity: 0.4 },
  giants: { name: 'Big Trouble', text: 'Enemies are huge and tough', scale: 1.55, hp: 1.45, speed: 0.85 },
  tiny: { name: 'Pocket Sized', text: 'Enemies are tiny and fast', scale: 0.62, hp: 0.6, speed: 1.35 },
  glass: { name: 'Glass Everything', text: 'You hit twice as hard. So do they', dmg: 2, hurt: 2 },
  sprint: { name: 'Too Much Coffee', text: 'Everybody runs faster', run: 1.4, speed: 1.3 },
  sip: { name: 'Snack Time', text: 'Defeating enemies heals you', leech: 9, hurt: 1.35 },
  rich: { name: 'Pocket Money', text: 'Triple Glints, tougher enemies', glints: 3, hp: 1.35 },
  hasty: { name: 'Quick Hands', text: 'Abilities come back twice as fast', cdr: 0.5, hp: 1.15 },
};
export const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
export function dailyOf(day) {
  const r = makeRng(day * 7 + 13); r(); r(); const k = Object.keys(TWISTS), a = k[Math.floor(r() * k.length)]; let b; do b = k[Math.floor(r() * k.length)]; while (b === a || (a === 'giants' && b === 'tiny') || (a === 'tiny' && b === 'giants'));
  const mods = {}; for (const t of [TWISTS[a], TWISTS[b]]) for (const [q, v] of Object.entries(t)) if (typeof v === 'number') mods[q] = (mods[q] ?? 1) * v;
  return { day, twists: [TWISTS[a], TWISTS[b]], mods, seed: Math.floor(r() * 1e9), pick: r() };
}
const PLAIN = Object.freeze({});

/* ----------------------------------------------------------------------------
 * Emotes and chatter
 * ------------------------------------------------------------------------- */
const S = Math.sin;
export const EMOTES = {
  wave: { name: 'Wave', icon: '👋', t: 2.4, line: 'Hey there!', pose: (b, t) => { b.armR.rotation.set(0, 0, -2.7 + S(t * 11) * 0.35); } },
  cheer: { name: 'Cheer', icon: '🎉', t: 2.4, line: 'Woohoo!', mood: 'joy', pose: (b, t, r) => { b.armR.rotation.set(0, 0, -2.6 + S(t * 14) * 0.2); b.armL.rotation.set(0, 0, 2.6 - S(t * 14) * 0.2); r.position.y += Math.abs(S(t * 7)) * 0.28; } },
  dance: { name: 'Dance', icon: '🕺', t: 5, line: '♪ ♫ ♪', mood: 'joy', pose: (b, t, r) => { const k = t * 6.5; b.armR.rotation.set(-1.2 + S(k) * 0.9, 0, -0.5); b.armL.rotation.set(-1.2 - S(k) * 0.9, 0, 0.5); b.legL.rotation.x = Math.max(0, S(k)) * -0.8; b.legR.rotation.x = Math.max(0, -S(k)) * -0.8; b.torso.rotation.y += S(k) * 0.35; b.head.rotation.z = S(k) * 0.22; r.rotation.y = S(k * 0.25) * 1.2; r.position.y += Math.abs(S(k)) * 0.08; } },
  spin: { name: 'Twirl', icon: '🌀', t: 1.6, line: 'Wheee!', mood: 'wow', pose: (b, t, r) => { b.armR.rotation.set(0, 0, -1.5); b.armL.rotation.set(0, 0, 1.5); r.rotation.y = t * 12; } },
  laugh: { name: 'Laugh', icon: '😂', t: 2.6, line: 'Ha ha ha!', mood: 'joy', pose: (b, t) => { b.torso.rotation.x += 0.2 + S(t * 16) * 0.07; b.head.rotation.x = -0.35 + S(t * 16) * 0.1; b.armL.rotation.set(-0.9, 0, -0.35); b.armR.rotation.set(-0.9, 0, 0.35); } },
  cry: { name: 'Sob', icon: '😭', t: 2.8, line: 'Waaah!', mood: 'hurt', pose: (b, t) => { b.head.rotation.x = 0.5; b.torso.rotation.x += 0.2; b.armL.rotation.set(-2.2, 0, -0.4 + S(t * 12) * 0.08); b.armR.rotation.set(-2.2, 0, 0.4 - S(t * 12) * 0.08); } },
  sit: { name: 'Sit down', icon: '🪑', t: 60, line: 'Aaah.', pose: (b, t, r) => { r.position.y -= 0.42; b.legL.rotation.x = b.legR.rotation.x = -1.5; if (b.shinL) b.shinL.rotation.x = b.shinR.rotation.x = 0.1; b.armL.rotation.set(0.5, 0, 0.35); b.armR.rotation.set(0.5, 0, -0.35); } },
  nope: { name: 'Nope', icon: '🙅', t: 2, line: 'Nope nope nope.', mood: 'hurt', pose: (b, t) => { b.armR.rotation.set(-1.3, 0, 0.5); b.armL.rotation.set(-1.3, 0, -0.5); b.head.rotation.y = S(t * 11) * 0.55; } },
};
const LINES = {
  wren: { kill: ['One less for the to-do list.', 'Sit down, please.', 'I have boots older than you.'], hurt: ['Ow! Rude!', 'My good knee!'], loot: ['Ooh, that goes in the drawer.', 'Shiny. Useful. Mine.'], boss: ['Right. Big one. Tea after.'], low: ['Somebody pass the glue!'], idle: ['I left the kettle on in another realm.', 'If it hums, do not lick it.'] },
  tumbler: { kill: ['Did you see that?!', 'I meant to do that!', 'Boop!'], hurt: ['Owowow!', 'Not the face!'], loot: ['Finders keepers!', 'Best day EVER!'], boss: ['It is SO big. Okay. Okay okay.'], low: ['I would like to go home now!'], idle: ['Race you to the pond!', 'Do frogs know about Tuesdays?'] },
  kestra: { kill: ['Too slow.', 'Next!', 'And stay down.'], hurt: ['Lucky shot.', 'Hey, new jacket!'], loot: ['I will take that.', 'Now we are talking.'], boss: ['Finally, a challenge.'], low: ['I am fine! Mostly!'], idle: ['Bet I can beat your lap time.', 'This yard needs a zip line.'] },
  ossian: { kill: ['The wind forgives you.', 'Rest now.', 'A tidy ending.'], hurt: ['My feathers!', 'Unwise.'], loot: ['A gift from the road.', 'For the nest.'], boss: ['I have read poems about this. They ended badly.'], low: ['The sky grows dim...'], idle: ['The trampoline is beneath me. Literally.', 'I counted the clouds. One was missing.'] },
  tarn: { kill: ['Crumbled.', 'Back to gravel.', 'Heh. Pebble.'], hurt: ['That chipped.', 'Hmph.'], loot: ['Good rock.', 'Better than rock.'], boss: ['Bigger than me. New feeling.'], low: ['Cracks showing...'], idle: ['I sat here once for ninety years.', 'Grass is just green gravel.'] },
  barnaby: { kill: ['The house always wins!', 'No refunds!', 'Read them and weep!'], hurt: ['I demand a recount!', 'My lucky ribs!'], loot: ['Jackpot!', 'Come to Barnaby!'], boss: ['What are the odds? No, do not tell me.'], low: ['I would like to cash out!'], idle: ['Pick a card. Not that one.', 'I never cheat before breakfast.'] },
};

/* ----------------------------------------------------------------------------
 * Places in the yard
 * ------------------------------------------------------------------------- */
export const RANGE = { x: 28, z: -39, w: 13 }, FAIR = { x: 17, z: 34 }, TABLE = { x: -14, z: 27 }, RACE = { x: 10.5, z: 26.5 };
const GATES = [[0, 48], [32, 49], [66, 49], [80, 22], [80, -4], [62, -35], [24, -34.5], [18.5, -12], [18.5, 12], [0, 24]], LAPS = 2;
const SUITS = ['🌙', '🍄', '⚙', '🔥'], NAMES = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const POT = [0, 1, 3, 6, 10, 16, 24, 34, 46, 60, 80];

export function buildFair(w) {
  const add = (g, x, z, ry = 0) => { g.position.set(x, 0, z); g.rotation.y = ry; w.root.add(g); return g; };
  const stripes = (p, R, y, h, c1, c2) => { for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, g = new THREE.CylinderGeometry(0.05, R, h, 3, 1, false, a, TAU / 12); p.add(g, i % 2 ? c1 : c2, { pos: [0, y, 0] }); } };
  // card table under a round tent
  add(mini('cards', (p) => { stripes(p, 3.6, 4.1, 1.7, 0xd2483a, 0xf8efd8); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.5; p.add(G.cyl(0.08, 0.08, 3.3, 9), 0xf2c14e, { pos: [Math.sin(a) * 3.2, 1.65, Math.cos(a) * 3.2] }); } p.add(G.sphere(0.2, 12, 9), 0xf2c14e, { pos: [0, 5.05, 0] }); p.add(G.cyl(1.15, 1.15, 0.12, 30), 0x2f8a5a, { pos: [0, 0.95, 0] }); p.add(G.torus(1.15, 0.09, 8, 34), 0x7a4a2c, { pos: [0, 0.96, 0], rot: [Math.PI / 2, 0, 0] }); p.add(G.cyl(0.15, 0.5, 0.95, 16), 0x7a4a2c, { pos: [0, 0.47, 0] }); for (let i = 0; i < 5; i++) p.add(G.roundBox(0.26, 0.02, 0.38, 0.01), i % 2 ? 0xffffff : 0xd8e8ff, { pos: [-0.5 + i * 0.25, 1.03 + i * 0.004, 0.45], rot: [0, 0.4 - i * 0.2, 0] }); for (const [x, c] of [[-0.6, 0xe8402a], [0.6, 0x3d6fb0]]) for (let i = 0; i < 4; i++) p.add(G.cyl(0.11, 0.11, 0.05, 14), i % 2 ? 0xffffff : c, { pos: [x, 1.04 + i * 0.055, -0.3] }); p.add(G.cyl(0.4, 0.4, 0.14, 18), 0xffc24a, { pos: [0, 0.6, 1.9] }); p.add(G.cyl(0.07, 0.2, 0.55, 10), 0x7a4a2c, { pos: [0, 0.28, 1.9] }); }), TABLE.x, TABLE.z, 0);
  w.addCollider(TABLE.x, TABLE.z, 1.25, 1.2, null, 0);
  const rig = buildCharacter('barnaby'); rig.root.position.set(TABLE.x, 0, TABLE.z - 1.75); w.root.add(rig.root); w.addCollider(TABLE.x, TABLE.z - 1.75, 0.5, 1.6, null, 0);
  // prize stall
  add(mini('stall', (p) => { const b = (x, y, z, c, pos, rot) => p.add(G.roundBox(x, y, z, 0.04, 10), c, { pos, rot }); b(5, 1.1, 1.0, 0x8a5a36, [0, 0.55, 1.2]); b(5.2, 0.12, 1.2, 0xf2c14e, [0, 1.14, 1.2]); for (const x of [-2.4, 2.4]) for (const z of [-1.4, 1.5]) b(0.18, 3.3, 0.18, 0xf8efd8, [x, 1.65, z]); for (let i = 0; i < 8; i++) b(0.66, 0.1, 3.8, i % 2 ? 0x3d6fb0 : 0xf8efd8, [-2.31 + i * 0.66, 3.4, 0.2], [0.14, 0, 0]); b(5, 2.4, 0.14, 0x5a3a6a, [0, 1.5, -1.45]); for (const y of [1.1, 1.9]) b(4.6, 0.08, 0.5, 0xa8764a, [0, y, -1.15]); b(3.2, 0.7, 0.12, 0xd2483a, [0, 4.0, 1.5]); for (let i = 0; i < 9; i++) p.glowAdd(G.sphere(0.07, 8, 6), 0xffe89a, { pos: [-1.5 + i * 0.375, 4.4, 1.55] }); for (let i = 0; i < 6; i++) p.add(G.blob(0.24, 0.12, i, 1.5, 12, 9), [0xff8ad0, 0x6ad0ff, 0xffd04a, 0x8ae06a, 0xc08aff, 0xff9a5a][i], { pos: [-1.9 + i * 0.76, 2.2, -1.12] }); }), FAIR.x, FAIR.z, -Math.PI / 2 - 0.25);
  w.addBox(FAIR.x - 1.9, FAIR.x + 1.9, FAIR.z - 2.6, FAIR.z + 2.6, 2);
  const shelf = Object.keys(HATS).slice(1, 6); shelf.forEach((id, i) => { const h = hatModel(id); h.scale.setScalar(0.2); const a = -Math.PI / 2 - 0.25, lx = -1.8 + i * 0.9, lz = -1.12; h.position.set(FAIR.x + lx * Math.cos(a) + lz * Math.sin(a), 1.12, FAIR.z - lx * Math.sin(a) + lz * Math.cos(a)); h.rotation.y = a; w.root.add(h); });
  // target range: counter, lanes and a backstop
  add(mini('range', (p) => { const b = (x, y, z, c, pos, rot) => p.add(G.roundBox(x, y, z, 0.05, 8), c, { pos, rot }); b(RANGE.w, 1.0, 0.7, 0xb8543e, [0, 0.5, 0]); b(RANGE.w + 0.3, 0.12, 0.95, 0xf8efd8, [0, 1.05, 0]); for (const x of [-RANGE.w / 2, RANGE.w / 2]) b(0.24, 4, 0.24, 0xf8efd8, [x, 2, 0]); b(RANGE.w + 0.8, 0.9, 0.2, 0xb8543e, [0, 3.9, 0]); for (let i = 0; i < 5; i++) { p.add(G.torus(0.28, 0.07, 6, 20), 0xffffff, { pos: [-5 + i * 2.5, 3.9, 0.14] }); p.add(G.sphere(0.1, 10, 7), 0xffd04a, { pos: [-5 + i * 2.5, 3.9, 0.14] }); } [[-9, 0x7ac04a], [-15, 0x6ab03e], [-21, 0x5aa034]].forEach(([z, c]) => b(17, 0.55, 0.4, c, [0, 0.27, z + 0.5])); for (let i = 0; i < 9; i++) p.add(G.blob(1.6, 0.2, i, 1.5, 14, 10), 0x3f8f48, { pos: [-9 + i * 2.25, 0.8, -25] }); }), RANGE.x, RANGE.z);
  w.addBox(RANGE.x - RANGE.w / 2, RANGE.x + RANGE.w / 2, RANGE.z - 0.35, RANGE.z + 0.35, 1.1);
  const st = (id, x, z, label, radius) => w.interactables.push({ id, kind: 'fun', label, pos: V(x, 0, z), radius, enabled: true });
  st('cards', TABLE.x, TABLE.z + 1.4, 'Play cards with Barnaby', 2.4); st('prizes', FAIR.x - 1.9, FAIR.z, 'Prize Stall — hats, dyes, pets', 3); st('range', RANGE.x, RANGE.z + 1.4, 'Start target practice', 4); st('race', RACE.x, RACE.z, 'Start a buggy race', 3.4);
  w.fair = { rig, t: 0 };
}
export function hatModel(id) { return mini('hat_' + id, HATS[id].make); }

/* ----------------------------------------------------------------------------
 * The part of the game that runs all of it
 * ------------------------------------------------------------------------- */
export const funDefaults = () => ({ tickets: 0, own: [], pets: {}, hat: 'none', dye: 'none', pet: 'none', best: { range: 0, race: 0, cards: 0, daily: 0 }, daily: { day: 0, score: 0, done: 0, paid: 0 } });

export class Fun {
  constructor(game) { this.game = game; this.range = null; this.race = null; this.cards = null; this.sayT = 6; this.idleT = 20; this.screen = 'emotes'; this.tab = 'hats'; }
  get data() { return this.game.save.data.fun; }
  get mods() { const r = this.game.run; if (r.mode !== 'daily' || !r.active || !r.day) return PLAIN; if (this._d?.day !== r.day) this._d = dailyOf(r.day); return this._d.mods; }
  tickets(n, why) { if (n <= 0) return; this.data.tickets += n; this.game.toast(`+${n} 🎟 ${why}`, '#ffd040'); this.game.save.saveSoon(); }
  net(d) { if (this.game.coop.active) this.game.coop.send('fun', { ...d, sk: this.game.sceneKey(), n: this.game.save.data.settings.playerName }); }
  onNet(d, from) {
    const g = this.game; if (d.sk !== g.sceneKey()) return;
    if (d.k === 'emote') { const p = g.party.find((m) => m.netId === d.id && m.owner === from); if (p && EMOTES[d.e]) this.playEmote(p, d.e); }
    else if (d.k === 'race' && !this.race && g.world.kind === 'hub') this.invite = { t: 12, n: String(d.n).slice(0, 18) }, g.toast(`${this.invite.n} started a buggy race! Get to the buggy to join in.`, '#ffd040');
    else if (d.k === 'score') g.toast(`${String(d.n).slice(0, 18)}: ${String(d.t).slice(0, 60)}`, '#9ee6ff');
  }

  /* ---- wardrobe ---- */
  owned(kind, id) { const it = { hat: HATS, dye: DYES, pet: PETS }[kind][id]; return it.cost === 0 || this.data.own.includes(kind + ':' + id) || !!(it.need && it.need(this.game.save.data)); }
  choose(kind, id) {
    const g = this.game, table = { hat: HATS, dye: DYES, pet: PETS }[kind], it = table?.[id]; if (!it) return;
    const wear = () => { this.data[kind] = id; g.save.save(); g.localPlayer?.applyLook(); g.audio.play('uiSelect'); g.ui.render('fun'); };
    if (this.owned(kind, id)) return wear();
    if (it.need) return g.toast(`${it.name}: ${it.how}`, '#ffb030');
    if (this.data.tickets < it.cost) return g.toast(`You need ${it.cost - this.data.tickets} more 🎟. Win them at the games!`, '#ffb030');
    g.confirm({ title: `Get ${it.name}?`, body: `Costs <b>${it.cost} 🎟</b>. You have ${this.data.tickets}.`, yes: 'Buy' }, () => { if (this.data.tickets < it.cost || this.owned(kind, id)) return; this.data.tickets -= it.cost; this.data.own.push(kind + ':' + id); g.audio.play('keycard'); wear(); });
  }
  look() { const d = this.data, ok = (k) => (this.owned(k, d[k]) ? d[k] : 'none'); return { hat: HATS[d.hat] ? ok('hat') : 'none', dye: DYES[d.dye] ? ok('dye') : 'none', pet: PETS[d.pet] ? ok('pet') : 'none' }; }

  /* ---- things you walk up to ---- */
  interact(id) {
    const g = this.game;
    if (id === 'prizes') { this.screen = 'prizes'; g.ui.openScreen('fun'); }
    else if (id === 'cards') { this.screen = 'cards'; this.cards = null; g.ui.openScreen('fun'); }
    else if (id === 'range') this.startRange();
    else if (id === 'race') { if (this.race) { g.toast('Race over. The buggy forgives you.', '#ffb030'); this.endRace(false); } else this.startRace(); }
  }
  openEmotes() { this.screen = 'emotes'; this.game.ui.openScreen('fun'); }
  emote(id) { const g = this.game, p = g.localPlayer; g.ui.closeAll(); if (!p?.canAct || p.carT > 0) return; this.playEmote(p, id); this.net({ k: 'emote', id: p.netId, e: id }); }
  playEmote(p, id) { const e = EMOTES[id]; p.emote = { id, t: 0 }; if (e.mood) p.mood(e.mood, e.t); p.say(e.line); }

  /* ---- chatter ---- */
  chat(kind, chance = 1, p = this.game.localPlayer) {
    if (this.sayT > 0 || !p?.canAct || Math.random() > chance || this.game.save.data.settings.chatter === false) return;
    const l = LINES[p.charId]?.[kind]; if (!l) return; let t = pick(l); if (t === this._last && l.length > 1) t = l[(l.indexOf(t) + 1) % l.length]; this._last = t; this.sayT = 13; p.say(t);
    if (this.game.coop.active && p === this.game.localPlayer) this.game.coop.send('say', { t, p: p.pos.toArray().map((v) => +v.toFixed(1)), c: p.def.color });
  }
  onKill(e) { const p = this.game.localPlayer; if (!p) return; if (this.mods.leech) p.heal(this.mods.leech); if (e.elite) p.mood('joy', 1); this.chat('kill', 0.18); }
  onHurt(p) { p.mood('hurt', 0.45); if (p === this.game.localPlayer) this.chat(p.hp / p.stats.maxHp < 0.3 ? 'low' : 'hurt', 0.35); }
  onLoot(item) { const p = this.game.localPlayer; if (!p) return; p.mood('wow', 1.4); this.chat('loot', item.rarity >= 2 ? 1 : 0.3); }

  /* ---- target range ---- */
  startRange() {
    const g = this.game; if (this.range || this.race) return; this.range = { t: 33, score: 0, hits: 0, combo: 0, next: 0, list: [] };
    g.ui.announce('Target practice!', '30 seconds. Far targets score more. Spare the smiling gourds.'); g.audio.play('portal');
  }
  addTarget() {
    const g = this.game, w = g.world, r = this.range, row = Math.floor(Math.random() * 3), bad = Math.random() < 0.17, gold = !bad && Math.random() < 0.13, z = RANGE.z - 9 - row * 6, x = RANGE.x + (Math.random() - 0.5) * 14;
    if (r.list.some((t) => t.row === row && Math.abs(t.pos.x - x) < 1.8)) return;
    const mesh = bad ? mini('pal', (p) => { p.add(G.sphere(0.55, 18, 13), 0xff9a2a, { pos: [0, 0.95, 0] }); p.add(G.sphere(0.32, 16, 12), 0xffb04a, { pos: [0, 1.6, 0] }); p.add(G.cyl(0.04, 0.05, 0.3, 7), 0x5a7a2a, { pos: [0, 1.98, 0] }); face(p, 0.32, 1.1, 0.45, 0.1); p.add(G.torus(0.18, 0.03, 6, 16, Math.PI), 0x3a1512, { pos: [0, 0.86, 0.54], rot: [0, 0, Math.PI] }); })
      : mini(gold ? 'gold' : 'bull', (p) => { const c = gold ? [0xffd04a, 0xffffff, 0xff9a1a] : [0xffffff, 0xe8402a, 0xe8402a]; p.add(G.cyl(0.75, 0.75, 0.12, 30), c[0], { pos: [0, 1.25, 0], rot: [Math.PI / 2, 0, 0] }); p.add(G.torus(0.48, 0.1, 6, 28), c[1], { pos: [0, 1.25, 0.05] }); p.add(G.sphere(0.18, 12, 9), c[2], { pos: [0, 1.25, 0.06], scale: [1, 1, 0.4] }); p.add(G.cyl(0.06, 0.06, 0.7, 8), 0x7a4e30, { pos: [0, 0.35, -0.05] }); });
    const pos = V(x, 0, z); mesh.position.copy(pos); mesh.scale.y = 0.01; w.root.add(mesh);
    const pts = bad ? -30 : (row + 1) * 10 * (gold ? 3 : 1), self = this, c = V();
    const t = { id: 't' + Math.random(), row, pos, mesh, pts, age: 0, life: gold ? 1.9 : 2.9 - r.score / 900, vx: gold || row === 2 ? (Math.random() < 0.5 ? -2.6 : 2.6) : 0, hp: 1, maxHp: 1, radius: 0.62, height: 1.6, team: 'foe', targetable: true, isTarget: true, def: { hp: 1 }, center: () => c.set(pos.x, 1.25, pos.z), takeDamage(a) { if (t.hp <= 0) return 0; t.hp = 0; t.targetable = false; self.hitTarget(t); return a; } };
    r.list.push(t); w.targets.push(t);
  }
  hitTarget(t) {
    const g = this.game, r = this.range; if (!r) return; g.fx.burst(t.center().clone(), t.pts < 0 ? 0xff9a2a : 0xffe04a, 16, 5); g.fx.shatter?.(t.center().clone(), t.pts < 0 ? [0xff9a2a, 0xffb04a] : [0xffffff, 0xe8402a], 6);
    r.combo = t.pts < 0 ? 0 : r.combo + 1; if (t.pts > 0) r.hits++; const pts = t.pts > 0 ? Math.round(t.pts * (1 + Math.min(10, r.combo - 1) * 0.1)) : t.pts; r.score = Math.max(0, r.score + pts);
    g.damageNumber(t.center(), Math.abs(pts), { prefix: pts < 0 ? '−' : '+', color: pts < 0 ? '#ff6a5a' : '#ffe04a', big: true }); g.audio.play(pts < 0 ? 'hurt' : 'coin'); this.drop(t);
  }
  drop(t) { this.game.world.root.remove(t.mesh); const w = this.game.world.targets, i = w.indexOf(t); if (i >= 0) w.splice(i, 1); if (this.range) this.range.list = this.range.list.filter((x) => x !== t); }
  updateRange(dt) {
    const g = this.game, r = this.range, p = g.localPlayer; r.t -= dt;
    if (Math.hypot(p.pos.x - RANGE.x, p.pos.z - RANGE.z) > 17 || p.pos.z < RANGE.z - 1.5) { g.toast('You left the range. Come back any time!', '#ffb030'); return this.endRange(false); }
    if (r.t <= 30 && (r.next -= dt) <= 0) { r.next = Math.max(0.34, 0.8 - (30 - r.t) * 0.016); this.addTarget(); }
    for (const t of [...r.list]) { t.age += dt; const k = Math.min(1, t.age * 6, (t.life - t.age) * 6); t.mesh.scale.y = Math.max(0.01, k); t.pos.x += t.vx * dt; if (Math.abs(t.pos.x - RANGE.x) > 8) t.vx = -Math.sign(t.pos.x - RANGE.x) * Math.abs(t.vx); t.mesh.position.x = t.pos.x; if (t.age > t.life) { if (t.pts > 0) r.combo = 0; this.drop(t); } }
    g.ui.funHud(r.t > 30 ? `Ready… ${Math.ceil(r.t - 30)}` : `🎯 ${r.score}  ·  ${Math.ceil(r.t)}s${r.combo > 1 ? `  ·  x${r.combo}` : ''}`);
    if (r.t <= 0) this.endRange(true);
  }
  endRange(done) {
    const g = this.game, r = this.range; if (!r) return; for (const t of [...r.list]) this.drop(t); this.range = null; g.ui.funHud(null); if (!done) return;
    const b = this.data.best, rec = r.score > b.range; if (rec) b.range = r.score; g.ui.announce(rec ? 'New best score!' : 'Time!', `${r.score} points · ${r.hits} hits · best ${b.range}`); g.localPlayer.mood(rec ? 'joy' : 'wow', 2);
    this.tickets(Math.round(r.score / 25) + (rec ? 5 : 0), 'from the range'); this.net({ k: 'score', t: `${r.score} points at the range` }); g.save.save();
  }

  /* ---- buggy race ---- */
  startRace() {
    const g = this.game, p = g.localPlayer, w = g.world; if (this.race || this.range || !p.canAct) return;
    const ring = mini('gate', (q) => { q.glowAdd(G.torus(4.2, 0.2, 10, 48), 0xffc83a, { pos: [0, 2.4, 0] }); q.glowAdd(G.torus(3.7, 0.07, 6, 48), 0xffffff, { pos: [0, 2.4, 0] }); }); w.root.add(ring);
    this.race = { t: -3.2, i: 0, lap: 1, ring, said: 4 }; this.place(); p.pos.set((Math.random() - 0.5) * 3, 0, 33); p.vel.set(0, 0, 0); p.yaw = 0; g.camYaw = 0; g.camPitch = 0.28; g.camRig.snap(); p.emote = null;
    if (!this.invite) this.net({ k: 'race' }); this.invite = null; g.ui.announce('Buggy race!', `${LAPS} laps through the golden rings. Drive back to the parked buggy to give up.`);
  }
  place() { const r = this.race, n = GATES.length, [x, z] = GATES[r.i], [a, b] = GATES[(r.i + n - 1) % n]; r.ring.position.set(x, 0, z); r.ring.rotation.y = Math.atan2(x - a, z - b); }
  updateRace(dt) {
    const g = this.game, r = this.race, p = g.localPlayer; r.t += dt; p.carT = 1; if (!p.canAct || r.t > 240) return this.endRace(false);
    if (r.t < 0) { p.vel.set(0, 0, 0); const n = Math.ceil(-r.t); if (n < r.said) { r.said = n; g.audio.play('uiMove'); } g.ui.funHud(n > 3 ? 'Get ready…' : `${n}`); return; }
    if (r.said) { r.said = 0; g.audio.play('car', { pos: p.pos }); }
    const [x, z] = GATES[r.i], d = Math.hypot(p.pos.x - x, p.pos.z - z); r.ring.scale.setScalar(1 + S(g.time * 5) * 0.03);
    if (d < 4.6) { r.i++; g.audio.play('coin'); g.fx.burst(V(x, 2, z), 0xffd04a, 14, 6); if (r.i >= GATES.length) { r.i = 0; if (++r.lap > LAPS) return this.endRace(true); g.ui.announce('Last lap!', `${r.t.toFixed(1)} s`); } this.place(); }
    g.ui.funHud(`🏁 Lap ${Math.min(r.lap, LAPS)}/${LAPS}  ·  ${r.i}/${GATES.length}  ·  ${r.t.toFixed(1)}s`);
  }
  endRace(done) {
    const g = this.game, r = this.race, p = g.localPlayer; if (!r) return; g.world.root.remove(r.ring); this.race = null; if (p) p.carT = Math.min(p.carT, 0.02); g.ui.funHud(null); if (!done) return;
    const b = this.data.best, t = +r.t.toFixed(2), rec = !b.race || t < b.race; if (rec) b.race = t; g.ui.announce(rec ? 'New best time!' : 'Finished!', `${t.toFixed(1)} s · best ${b.race.toFixed(1)} s`); p.mood('joy', 2.5);
    this.tickets(t < 36 ? 18 : t < 42 ? 13 : t < 55 ? 9 : 5, 'from the race'); if (rec) this.tickets(5, 'for a new best'); this.net({ k: 'score', t: `finished the race in ${t.toFixed(1)} s` }); g.save.save();
  }
  marker() { if (!this.race) return null; const [x, z] = GATES[this.race.i]; return { label: '🏁', x, z, cls: 'objective' }; }

  /* ---- cards: higher or lower ---- */
  card(not = 0) { let n; do n = 1 + Math.floor(Math.random() * 13); while (n === not); return { n, s: Math.floor(Math.random() * 4) }; }
  cardCmd(a) {
    const g = this.game; let c = this.cards;
    if (a === 'deal') c = this.cards = { now: this.card(), last: null, streak: 0, over: false, say: pick(['Higher or lower? No pressure.', 'Watch my hands. Or do not.', 'I shuffled these with my own feet.']) };
    else if (!c || c.over) return;
    else if (a === 'take') { this.tickets(POT[c.streak], 'from Barnaby'); c.over = true; c.say = pick(['Walking away? Wise. Boring, but wise.', 'Take it before I change my mind.']); this.net({ k: 'score', t: `won ${POT[c.streak]} 🎟 off Barnaby` }); g.save.save(); }
    else {
      const n = this.card(c.now.n), won = a === 'hi' ? n.n > c.now.n : n.n < c.now.n; c.last = c.now; c.now = n;
      if (won) { c.streak++; const b = this.data.best; if (c.streak > b.cards) { b.cards = c.streak; if (c.streak === 6) g.toast('Gordo the Gourd wants to be your pet! See the prize stall.', '#ff9a2a'); g.save.saveSoon(); } g.audio.play('coin'); c.say = pick(['Hmph. Beginner\'s luck.', 'You are reading my whiskers!', 'Again? AGAIN?', 'I am not sweating. You are.']); if (c.streak >= POT.length - 1) { this.cards = c; return this.cardCmd('take'); } }
      else { c.over = true; c.streak = 0; g.audio.play('hurt'); c.say = pick(['HA! The pot goes back in my hat.', 'So close. So very not close.', 'Better luck next card!']); }
    }
    g.ui.render('fun');
  }

  /* ---- daily challenge ---- */
  dailyDone() {
    const g = this.game, r = g.run, s = this.data, secs = r.stats.secs || 0, score = Math.max(100, Math.round(1500 + r.stats.kills * 25 + r.stats.chests * 60 + Math.max(0, 900 - secs) * 2 + (g.localPlayer.hp / g.localPlayer.stats.maxHp) * 300));
    if (s.daily.day !== r.day) { s.daily.day = r.day; s.daily.score = 0; } const rec = score > s.daily.score; s.daily.score = Math.max(score, s.daily.score); s.best.daily = Math.max(s.best.daily, score);
    g.ui.announce('Daily challenge cleared!', `Score ${score}${rec ? ' · best today!' : ` · best today ${s.daily.score}`}`); if (s.daily.paid !== r.day) { s.daily.paid = r.day; s.daily.done++; this.tickets(40, 'for today\'s challenge'); } else this.tickets(8, 'for another go'); g.save.save();
  }

  /* ---- every frame ---- */
  reset() { this.endRange(false); this.endRace(false); this.invite = null; this.game.ui.funHud(null); }
  update(dt) {
    const g = this.game, p = g.localPlayer; this.sayT -= dt; if (this.invite && (this.invite.t -= dt) < 0) this.invite = null; if (g.run.active) g.run.stats.secs = (g.run.stats.secs || 0) + dt;
    if (this.range) this.updateRange(dt); if (this.race) this.updateRace(dt);
    if (g.world.kind === 'hub') { if (!this.range && !this.race && (this.idleT -= dt) < 0) { this.idleT = 35 + Math.random() * 30; const c = g.party.filter((m) => m.kind !== 'remote' && m.canAct); this.chat('idle', 1, pick(c)); }
      const f = g.world.fair; if (f) { f.t += dt; const b = f.rig.bones; blinkRig(f.rig, g.time, 9); b.armL.rotation.x = -1.0 + S(f.t * 2.4) * 0.12; b.armR.rotation.x = -1.0 - S(f.t * 2.4) * 0.12; b.head.rotation.x = 0.12; b.head.rotation.y = damp(b.head.rotation.y, p ? clamp(Math.atan2(p.pos.x - TABLE.x, p.pos.z - TABLE.z + 1.75), -0.9, 0.9) : 0, 4, dt); } }
    for (const m of g.party) this.updatePet(m, dt);
  }

  /* ---- pets ---- */
  updatePet(o, dt) {
    const g = this.game, id = o.look?.pet || 'none'; let k = o.pet;
    if (k && (k.id !== id || o.dead)) { g.scene.remove(k.root); o.pet = k = null; } if (id === 'none' || o.dead) return;
    if (!k) { const def = PETS[id], root = new THREE.Group(), body = mini('pet_' + id, def.make); root.add(body); const wings = def.wing ? [-1, 1].map((s) => { const h = new THREE.Group(), m = mini('wing' + s, (q) => { q.add(G.sphere(0.24, 14, 9), def.wing, { pos: [s * 0.24, 0.05, 0], scale: [1, 0.12, 1.1] }); q.add(G.sphere(0.13, 12, 8), 0xffe8a0, { pos: [s * 0.27, 0.08, 0], scale: [1, 0.12, 1] }); }); h.add(m); root.add(h); return h; }) : null; g.scene.add(root); k = o.pet = { id, def, root, body, wings, pos: o.pos.clone().add(V(-1.2, 0, -1)), yaw: 0, t: Math.random() * 9, dig: 25, heal: 0, v: 0 }; }
    k.t += dt; const back = o.yaw, gx = o.pos.x - S(back) * 1.1 + Math.cos(back) * 1.0, gz = o.pos.z - Math.cos(back) * 1.1 - S(back) * 1.0, dx = gx - k.pos.x, dz = gz - k.pos.z, d = Math.hypot(dx, dz);
    if (d > 16) { k.pos.set(gx, 0, gz); } const go = d > (k.go ? 0.3 : 1.2); k.go = go; k.v = damp(k.v, go ? Math.min(13, 2 + d * 3) : 0, 8, dt); if (d > 0.05) { k.pos.x += dx / d * Math.min(d, k.v * dt); k.pos.z += dz / d * Math.min(d, k.v * dt); if (go) k.yaw += clamp(Math.atan2(S(Math.atan2(dx, dz) - k.yaw), Math.cos(Math.atan2(dx, dz) - k.yaw)), -9 * dt, 9 * dt); }
    const y = g.world.heightAt(k.pos.x, k.pos.z), hop = k.def.fly ? k.def.fly + S(k.t * 2.6) * 0.12 : go ? Math.abs(S(k.t * 9)) * 0.22 : 0; k.y = damp(k.y ?? y, y, 12, dt); k.root.position.set(k.pos.x, k.y + hop, k.pos.z); k.root.rotation.y = k.yaw; const sc = 1.15 * (1 + (o === g.localPlayer ? petLevel(this.data.pets[id] || 0).l : 3) * 0.035), sq = 1 + (go && !k.def.fly ? S(k.t * 18) * 0.08 : S(k.t * 3) * 0.02); k.root.scale.set(sc / Math.sqrt(sq), sc * sq, sc / Math.sqrt(sq)); if (k.wings) k.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (0.2 + S(k.t * 22) * 0.8); });
    if (o !== g.localPlayer || !g.run.active || !o.canAct) return; const L = petLevel(this.data.pets[id] || 0).l;
    if (L >= 3 && (k.dig -= dt) < 0) { k.dig = 40 - L * 2; g.world.spawnPickup('glints', k.pos.clone(), 3 + L); g.say('Found something!', { pos: k.root.position, height: 1 }, '#ffd040'); }
    if ((k.heal -= dt) < 0 && L >= 5 && o.hp / o.stats.maxHp < 0.35) { k.heal = 60; o.heal(o.stats.maxHp * 0.2); g.say('You can do it!', { pos: k.root.position, height: 1 }, '#ff8ad0'); }
  }
  petRadius() { const id = this.look().pet; return id === 'none' ? 0 : 1.5 + petLevel(this.data.pets[id] || 0).l * 0.5; }
  petXp(n = 1) { const id = this.look().pet; if (id === 'none') return; const a = petLevel(this.data.pets[id] || 0).l; this.data.pets[id] = (this.data.pets[id] || 0) + n; const b = petLevel(this.data.pets[id]).l; if (b > a) { const g = this.game, k = g.localPlayer?.pet; g.toast(`${PETS[id].name} is now level ${b}!${b === 3 ? ' It can dig up Glints.' : b === 5 ? ' It heals you when you are hurt badly.' : ''}`, '#ff8ad0'); if (k) { g.fx.burst(k.root.position.clone(), 0xff8ad0, 18, 4); g.say(k.def.voice, { pos: k.root.position, height: 1 }, '#ff8ad0'); } } }

  /* ---- the screen ---- */
  html() {
    const d = this.data, btn = (cmd, arg, label, cls = '', off = '') => `<button class="focusable ${cls}" data-cmd="${cmd}" data-arg="${arg}" ${off}>${label}</button>`;
    if (this.screen === 'emotes') return { title: 'Emotes', body: `<div class="fun-grid emo">${Object.entries(EMOTES).map(([k, e], i) => btn('emote', k, `<span class="big">${e.icon}</span>${e.name}`, i ? '' : 'default-focus')).join('')}</div>` };
    if (this.screen === 'cards') {
      const c = this.cards, face = (q, dim) => (q ? `<div class="pcard ${q.s === 1 || q.s === 3 ? 'red' : ''} ${dim ? 'dim' : ''}"><b>${NAMES[q.n] || q.n}</b><span>${SUITS[q.s]}</span></div>` : '<div class="pcard back"></div>');
      return { title: 'Barnaby\'s Card Table', body: `<p class="fun-say">“${esc(c ? c.say : 'Guess if the next card is higher or lower. Each right guess grows the pot. One wrong guess and it is mine!')}”</p><div class="ptable">${face(c?.last, true)}${face(c?.now)}</div><p class="fun-pot">${c && !c.over ? `Streak <b>${c.streak}</b> · Pot <b>${POT[c.streak]} 🎟</b> · next ${POT[c.streak + 1]} 🎟` : `Best streak <b>${d.best.cards}</b> · you have <b>${d.tickets} 🎟</b>`}</p><p class="muted small">Ace is low, King is high. Playing is free.</p><div class="row fun-row">${!c || c.over ? btn('card', 'deal', c ? 'Deal again' : 'Deal', 'primary default-focus') : btn('card', 'hi', '▲ Higher', 'primary default-focus') + btn('card', 'lo', '▼ Lower', 'primary') + btn('card', 'take', `Take ${POT[c.streak]} 🎟`, '', c.streak ? '' : 'disabled')}</div>` };
    }
    const T = { hats: ['hat', HATS], dyes: ['dye', DYES], pets: ['pet', PETS] }, [kind, list] = T[this.tab];
    const tabs = Object.keys(T).map((t) => btn('funTab', t, { hats: '🎩 Hats', dyes: '🎨 Dyes', pets: '🐾 Pets' }[t], t === this.tab ? 'primary' : '')).join('');
    const items = Object.entries(list).map(([id, it], i) => { const own = this.owned(kind, id), on = d[kind] === id && own, pl = kind === 'pet' && id !== 'none' && own ? petLevel(d.pets[id] || 0) : null; return btn('funPick', `${kind}:${id}`, `${it.tag !== undefined ? `<i class="dye" style="background:#${it.tag.toString(16).padStart(6, '0')}"></i>` : ''}<b>${esc(it.name)}</b><span class="small muted">${on ? '✓ Wearing' : own ? (pl ? `Level ${pl.l}${pl.l < 10 ? ` · ${pl.xp}/${pl.next}` : ''}` : 'Yours') : it.need ? `🔒 ${esc(it.how)}` : `${it.cost} 🎟`}</span>`, (on ? 'on ' : own ? '' : 'locked ') + (i ? '' : 'default-focus')); }).join('');
    return { title: 'Prize Stall', body: `<p>You have <b>${d.tickets} 🎟</b> Fair Tickets. Win more at the range, the race, the card table and the daily challenge.</p><div class="row fun-row">${tabs}</div><div class="fun-grid">${items}</div>${kind === 'pet' ? '<p class="muted small">Pets pull in loot from further away and grow with every bit they collect. Level 3: digs up Glints. Level 5: heals you when you are badly hurt.</p>' : ''}` };
  }
  dailyCard() {
    const t = dailyOf(today()), s = this.data.daily, n = s.day === t.day ? s.score : 0;
    return `<button class="mission daily focusable ${n ? 'done' : ''}" data-cmd="startDaily"><div class="m-title">☀ Daily Challenge: ${t.twists.map((x) => esc(x.name)).join(' + ')} ${n ? '✓' : ''}</div><div class="muted small">${t.twists.map((x) => esc(x.text)).join('. ')}.</div><div class="m-boss">${n ? `Best today: ${n}` : 'Reward: 40 🎟'} · All-time best: ${this.data.best.daily}</div></button>`;
  }
}

/* ----------------------------------------------------------------------------
 * Faces: eyelids, eye size and an open mouth drawn over the sculpted one
 * ------------------------------------------------------------------------- */
const mouthAt = new Map(), MOUTH_Y = { crew_barnaby: 0.12, crew_ossian: 0.42 };
/** The spot on the front of the face where the mouth sits, measured once per hero from the sculpt itself. */
function mouthOf(rig) {
  let m = mouthAt.get(rig.id); if (m) return m; const D = rig.dims, H = rig.bones.head, g = rig.meshes[0].userData.geos?.[0] || rig.meshes[0].geometry, P = g.attributes.position; let hy = 0; for (let b = H; b && b !== rig.root; b = b.parent) hy += b.userData.rest ? b.userData.rest.pos.y : b.position.y;
  const my = MOUTH_Y[rig.id] ?? 0.52, y = hy + D.hc[1] - my * D.headR; let z = -9; for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < D.headR * 0.12 && Math.abs(P.getY(i) - y) < D.headR * 0.09) z = Math.max(z, P.getZ(i)); m = z > -1 && z < D.headR * 2.4 ? V(0, D.hc[1] - my * D.headR, z) : null; mouthAt.set(rig.id, m); return m;
}
/** Where the eyes sit, how big they are and what colour the lids have, also read from the sculpt. */
const eyesAt = new Map();
function eyesOf(rig) {
  let e = eyesAt.get(rig.id); if (e !== undefined) return e; const g = rig.meshes[0].userData.geos?.[0] || rig.meshes[0].geometry, P = g.attributes.position, M = g.attributes.aMat, C = g.attributes.aCol, J = g.attributes.skinIndex; let hy = 0; for (let b = rig.bones.head; b && b !== rig.root; b = b.parent) hy += b.userData.rest ? b.userData.rest.pos.y : b.position.y;
  const li = rig.meshes[0].skeleton.bones.indexOf(rig.bones.lids), box = [new THREE.Box3(), new THREE.Box3()], v = V(), c = [0, 0, 0, 0];
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (M.getX(i) < 0.01 && C.getX(i) > 0.7) box[v.x > 0 ? 1 : 0].expandByPoint(v); else if (J.getX(i) === li) { c[0] += C.getX(i) ** 2; c[1] += C.getY(i) ** 2; c[2] += C.getZ(i) ** 2; c[3]++; } }
  e = box.some((b) => b.isEmpty()) ? null : { col: c[3] ? new THREE.Color(c[0] / c[3], c[1] / c[3], c[2] / c[3]).getHex() : 0xb98a62, at: box.map((b) => { const r = (b.max.y - b.min.y) / 2; return { r, pos: V((b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2 - hy, b.max.z - r) }; }) };
  eyesAt.set(rig.id, e); return e;
}
const SHUT = { hurt: [0.42, 0.34], joy: [-0.55, -0.12], rage: [0.12, -0.75] }; // how far the upper and lower lids come over the eye
function buildFace(p) {
  const f = p.face = { mouth: null, lids: [], root: new THREE.Group() }, at = mouthOf(p.rig), e = eyesOf(p.rig), R = p.rig.dims.headR; p.rig.bones.head.add(f.root);
  const tongue = 0xe8607a, dark = 0x3a1016;
  if (at) { f.mouth = new THREE.Group(); f.mouth.position.copy(at); f.mouth.scale.setScalar(0.001); f.root.add(f.mouth);
    f.o = mini('mouth_o', (q) => { q.add(G.sphere(1, 18, 12), dark, { scale: [1, 1, 0.35] }); q.add(G.sphere(0.6, 14, 9), tongue, { pos: [0, -0.4, 0.1], scale: [1, 0.55, 0.45] }); });
    f.d = mini('mouth_d', (q) => { q.add(G.hemi(1), dark, { rot: [Math.PI, 0, 0], scale: [1, 1.5, 0.35], pos: [0, 0.6, 0] }); q.add(G.roundBox(1.6, 0.34, 0.3, 0.08), 0xffffff, { pos: [0, 0.44, 0.14] }); q.add(G.sphere(0.5, 14, 9), tongue, { pos: [0, -0.5, 0.1], scale: [1, 0.55, 0.5] }); }); f.mouth.add(f.o, f.d); }
  if (e) for (const k of e.at) for (const up of [1, 0]) { const l = mini('lid_' + p.rig.id, (q) => q.add(new THREE.SphereGeometry(1, 20, 7, 0, TAU, 0, Math.PI / 2), e.col)); l.position.copy(k.pos); l.scale.setScalar(k.r * 1.07); l.visible = false; f.root.add(l); f.lids.push({ l, up, a: -1.2 }); }
  f.root.traverse((m) => { m.castShadow = false; }); f.R = R;
}
export function applyMood(p, dt) {
  const b = p.rig.bones, k = p._mood; if (k && (k.t -= dt) <= 0) p._mood = null; const on = p._mood?.kind || (p.downed ? 'hurt' : p.rageT > 0 ? 'rage' : null);
  if (b.eyes) { b.eyes.scale.setScalar(damp(b.eyes.scale.x, on === 'wow' ? 1.14 : 1, 14, dt)); if (b.lids && on === 'wow') b.lids.rotation.x = -0.3; }
  if (!on && !p.face) return; if (!p.face) buildFace(p); const f = p.face, S0 = SHUT[on];
  for (const q of f.lids) { q.a = damp(q.a, S0 ? S0[q.up ? 0 : 1] : -1.2, 24, dt); q.l.visible = q.a > -1; q.l.rotation.x = q.up ? q.a : Math.PI - q.a; }
  if (f.mouth) { const R = f.R, w = { hurt: 0.21, joy: 0.33, wow: 0.15, rage: 0.29 }[on] || 0.15, h = { hurt: 0.15, joy: 0.17, wow: 0.2, rage: 0.11 }[on] || 0, s = f.mouth.scale; if (on) { f.d.visible = on === 'joy' || on === 'rage'; f.o.visible = !f.d.visible; } s.set(damp(s.x, w * R, 20, dt), Math.max(0.001, damp(s.y, h * R, 20, dt)), R * 0.2); f.mouth.visible = s.y > R * 0.03; }
}
/** Height of the neck on the unposed model: dyes stop there. */
export function neckOf(rig) { let y = 0; for (let b = rig.bones.head; b && b !== rig.root; b = b.parent) y += b.userData.rest ? b.userData.rest.pos.y : b.position.y; return y + rig.dims.headR * 0.12; }
/** The colour of a hero's skin, read off the face, so dyes can leave it alone. */
const skins = new Map();
export function skinOf(rig) {
  let c = skins.get(rig.id); if (c) return c; const D = rig.dims, g = rig.meshes[0].userData.geos?.[0] || rig.meshes[0].geometry, P = g.attributes.position, C = g.attributes.aCol; let hy = 0; for (let b = rig.bones.head; b && b !== rig.root; b = b.parent) hy += b.position.y;
  const n = new Map(); for (let i = 0; i < P.count; i++) { const hi = Math.max(C.getX(i), C.getY(i), C.getZ(i)), lo = Math.min(C.getX(i), C.getY(i), C.getZ(i)); if (hi < 0.2 || (hi - lo) / hi < 0.16) continue; // not ink, whiskers or teeth
    const y = (P.getY(i) - hy - D.hc[1]) / D.headR; if (y < -0.75 || y > 0 || P.getZ(i) < D.headR * 0.3 || Math.abs(P.getX(i)) > D.headR) continue; const k = [C.getX(i), C.getY(i), C.getZ(i)].map((v) => Math.round(v * 24)).join(); const e = n.get(k); if (e) e[0]++; else n.set(k, [1, C.getX(i), C.getY(i), C.getZ(i)]); }
  const best = [...n.values()].sort((a, b) => b[0] - a[0])[0] || [0, 1, 0.8, 0.6]; c = V(best[1] ** 2, best[2] ** 2, best[3] ** 2); skins.set(rig.id, c); return c;
}
