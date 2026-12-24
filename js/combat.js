// =============================================================================
// combat.js — 3rd-person player controller, character abilities, weapons,
// gadgets, armor stats, projectiles, melee, allies (sporelings, turrets, decoys),
// portal-gun portals, time-crystal zones and the AI bot party brain.
// =============================================================================
import * as THREE from 'three';
import {
  buildStatic,
  G, toonMaterial, makeRng, clamp, lerp, damp, dampAngle, angleDiff, TAU,
} from './models.js';
import { HATS, DYES, PETS, EMOTES, hatModel, applyMood, skinOf, neckOf } from './fun.js';
import { buildCharacter, blinkRig, buildWeapon, buildArmor, buildGadgetModel, buildHelper, buildCar, buildTurret } from './cast.js';
import { makePortal } from './world.js';

/* ----------------------------------------------------------------------------
 * Loot data
 * ------------------------------------------------------------------------- */
export const RARITIES = [
  { id: 'common', name: 'Common', color: '#c8d0d8', mult: 1.0, weight: 60 },
  { id: 'rare', name: 'Rare', color: '#4fa8ff', mult: 1.22, weight: 28 },
  { id: 'epic', name: 'Epic', color: '#c47bff', mult: 1.5, weight: 10 },
  { id: 'legendary', name: 'Legendary', color: '#ffb030', mult: 1.85, weight: 2.5 },
];

export const CHARACTERS = {
  wren: {
    name: 'Wren Halloway', title: 'If it hums, she built it.', hp: 80, speed: 7.2, tech: 1.35, melee: 0.9, luck: 1.0, jump: 9.5, glide: 2.6,
    dodge: 'portal', dodgeName: 'Static Step', dodgeCd: 1.5,
    special: { id: 'turret', name: 'Coil Sentry', cd: 16 }, alt: { id: 'flask', name: 'Thunder Tonic', cd: 20 },
    passive: 'Tech weapons deal +35% damage.', unlock: null, color: '#7fb6ff',
    desc: 'Storm engineer. High tech damage, low health. Steps through danger on a spark and plants automated sentries.',
  },
  tumbler: {
    name: 'Tumbler', title: 'Every parcel. Any realm.', hp: 100, speed: 8.3, tech: 1.0, melee: 1.0, luck: 1.15, jump: 9.5, glide: 2.6,
    dodge: 'roll_long', dodgeName: 'Wheel Dive', dodgeCd: 0.7,
    special: { id: 'car', name: 'Buggy Form', cd: 18 }, alt: { id: 'decoy', name: 'Parcel Decoy', cd: 14 },
    passive: 'Overclock: below 40% HP gain +30% speed and +25% damage.', unlock: null, color: '#3fc4bc',
    desc: 'Courier robot. Fast and hard to pin down. Folds into a buggy to ram through crowds, or drops a parcel that goes bang.',
  },
  kestra: {
    name: 'Kestra Vey', title: 'Never met a cliff she liked less than the top.', hp: 95, speed: 7.9, tech: 1.05, melee: 1.25, luck: 1.0, jump: 10, glide: 2.4,
    dodge: 'roll', dodgeName: 'Ledge Roll', dodgeCd: 0.95,
    special: { id: 'claws', name: 'Light Picks', cd: 18 }, alt: { id: 'grapple', name: 'Climbing Line', cd: 6 },
    passive: 'Melee attacks deal +25% damage.', unlock: { seeds: 2 }, color: '#e0a35a',
    desc: 'Cliff runner. An agile close-range fighter with climbing picks made of light and a line that reaches anything.',
  },
  ossian: {
    name: 'Ossian', title: 'Last of the Pale Order.', hp: 110, speed: 7.4, tech: 1.15, melee: 1.0, luck: 1.0, jump: 10.5, glide: 1.0, doubleJump: true,
    dodge: 'wingdash', dodgeName: 'Wing Dash', dodgeCd: 1.1,
    special: { id: 'gust', name: 'Dust Gale', cd: 8 }, alt: { id: 'launch', name: 'Moonrise', cd: 7 },
    passive: 'Double jump and superior wing-glide.', signature: 'twin_plasma', unlock: { seeds: 4, rescue: true }, color: '#a99bc4',
    desc: 'Moth knight. Rules the air: long glides, a gale that throws enemies back and a pair of plasma rifles.',
  },
  tarn: {
    name: 'Old Tarn', title: 'Four hundred years. Still not in a hurry.', hp: 140, speed: 7.0, tech: 0.85, melee: 1.4, luck: 1.0, jump: 9.5, glide: 2.8,
    dodge: 'roll', dodgeName: 'Shell Roll', dodgeCd: 1.15,
    special: { id: 'bulwark', name: 'Mountain Form', cd: 30 }, alt: { id: 'slam', name: 'Landslide', cd: 9 },
    passive: 'Melee attacks deal +40% damage.', signature: 'laser_whip', unlock: { seeds: 4, rescue: true }, color: '#8aa646',
    desc: 'Moss-backed brawler. Remembers being a mountain, and becomes one again for 10 seconds.',
  },
  barnaby: {
    name: 'Barnaby Croke', title: 'The house always folds.', hp: 100, speed: 7.4, tech: 1.0, melee: 1.15, luck: 2.2, jump: 9.5, glide: 2.6,
    dodge: 'roll', dodgeName: 'Hop Aside', dodgeCd: 1.0,
    special: { id: 'taunt', name: 'Table Talk', cd: 14 }, alt: { id: 'canespin', name: 'Riverboat Spin', cd: 6 },
    passive: 'Extreme luck: far better loot and bigger pickups.', signature: 'cane_whip', unlock: { seeds: 4, rescue: true }, color: '#5d9440',
    desc: 'Bullfrog gambler. Absurdly lucky, handy with a whip-cane, and able to insult a whole crowd at once.',
  },
};
export const CHARACTER_ORDER = ['wren', 'tumbler', 'kestra', 'ossian', 'tarn', 'barnaby'];

export const WEAPONS = {
  plasma_pistol: { name: 'Plasma Pistol', type: 'projectile', dmg: 18, rate: 0.19, speed: 70, color: 0x5dff7a, tech: true, spread: 0.012, sound: 'plasma', range: 60, desc: 'Reliable rapid-fire plasma bolts.' },
  twin_plasma: { name: 'Twin Plasma Rifles', type: 'projectile', dmg: 11, rate: 0.11, speed: 75, color: 0xffb347, tech: true, spread: 0.02, twin: true, sound: 'plasma', range: 60, signatureOnly: true, desc: "Ossian's signature dual rifles." },
  scattergun: { name: 'Plasma Scattergun', type: 'projectile', dmg: 7, pellets: 7, rate: 0.72, speed: 58, color: 0xffd23a, tech: true, spread: 0.085, sound: 'scatter', proj: 'pellet', range: 28, life: 0.5, desc: 'Close-range shotgun that sprays seven plasma pellets.' },
  rift_katana: { name: 'Rift Katana', type: 'melee', dmg: 38, rate: 0.28, range: 4.1, arc: 140, color: 0x6cff4c, melee: true, combo: 4, sound: 'katana', desc: 'Fast four-hit slashes that cut between realms.' },
  acid_sprayer: { name: 'Acid Sprayer', type: 'projectile', dmg: 5, rate: 0.07, speed: 46, color: 0x9aff2a, tech: true, spread: 0.05, poison: { dps: 10, t: 3 }, sound: 'acid', proj: 'glob', range: 28, life: 0.65, desc: 'Rapid corrosive spray that stacks poison.' },
  disintegrator: { name: 'Disintegrator Rifle', type: 'projectile', dmg: 62, rate: 0.62, speed: 110, color: 0xff6a3a, tech: true, spread: 0.002, sound: 'disint', proj: 'streak', range: 90, life: 1.0, desc: 'Slow, heavy, long-range energy rounds.' },
  gravity_hammer: { name: 'Gravity Hammer', type: 'melee', dmg: 82, rate: 0.85, range: 4.6, arc: 110, color: 0x7a8aff, melee: true, combo: 2, sound: 'hammer', desc: 'Huge two-hit smashes with heavy knockback.' },
  gourd_launcher: { name: 'Gourd Launcher', type: 'bomb', dmg: 100, rate: 1.4, speed: 20, radius: 6.5, fuse: 1.4, color: 0xff8ac8, tech: true, sound: 'lobber', range: 24, desc: 'Lobs fast-fuse lucky_gourd grenades. Everyone has one.' },
  starfall_bomb: { name: 'Starfall Bomb', type: 'bomb', dmg: 190, rate: 3.4, speed: 17, radius: 11, fuse: 2.6, color: 0x4cffd2, tech: true, sound: 'throw', range: 26, desc: 'Massive AoE timer bomb. Get clear!' },
  prism_bracer: { name: 'Prism Bracer', type: 'beam', dps: 52, rate: 0.1, range: 32, color: 0xff4fd8, tech: true, sound: 'beam', desc: 'Continuous particle beam that melts enemies.' },
  serpent_launcher: { name: 'Serpent Launcher', type: 'projectile', dmg: 20, rate: 0.55, speed: 20, color: 0x6ee06e, homing: 4.5, poison: { dps: 7, t: 3 }, sound: 'snake', life: 3, range: 40, desc: 'Fires homing snakes that poison targets.' },
  laser_whip: { name: 'Laser Whip', type: 'melee', dmg: 34, rate: 0.48, range: 5.4, arc: 150, color: 0xff3355, melee: true, combo: 3, sound: 'whip', desc: 'Wide sweeping energy lashes. Every 3rd hit knocks back.' },
  cane_whip: { name: 'Cane Whip', type: 'melee', dmg: 28, rate: 0.36, range: 4.4, arc: 130, color: 0xd4af37, melee: true, combo: 3, sound: 'whip', signatureOnly: true, desc: "Barnaby's cane-whip combo." },
  freeze_ray: { name: 'Freeze Ray', type: 'projectile', dmg: 9, rate: 0.16, speed: 55, color: 0x8fe9ff, tech: true, freeze: 0.22, sound: 'freeze', proj: 'shard', range: 50, desc: 'Builds freeze until enemies are frozen solid.' },
  shrink_ray: { name: 'Shrink Ray', type: 'projectile', dmg: 13, rate: 0.45, speed: 50, color: 0xc47bff, tech: true, shrink: 7, sound: 'shrink', proj: 'ring', range: 50, desc: 'Shrinks enemies: they deal half and take +50% damage.' },
};
const CLAWS = { name: 'Light Picks', type: 'melee', dmg: 26, rate: 0.2, range: 3.4, arc: 120, color: 0xff6ad8, melee: true, combo: 4, sound: 'claws' };
const STONE_FISTS = { name: 'Stone Fists', type: 'melee', dmg: 58, rate: 0.42, range: 4.0, arc: 160, color: 0xffa040, melee: true, combo: 3, sound: 'slam' };
export const LOOT_WEAPONS = ['scattergun', 'rift_katana', 'acid_sprayer', 'disintegrator', 'gravity_hammer', 'gourd_launcher', 'plasma_pistol', 'starfall_bomb', 'prism_bracer', 'serpent_launcher', 'laser_whip', 'freeze_ray', 'shrink_ray'];

export const GADGETS = {
  spore_jar: { name: 'Spore Jar', cd: 20, desc: 'Pops the cork on 2–3 sporelings who charge the nearest enemy, then burst into dust.' },
  rift_compass: { name: 'Rift Compass', cd: 9, desc: 'Points at somewhere else and takes you there. Good for flanking or leaving.' },
  sand_dial: { name: 'Sand Dial', cd: 22, desc: 'Slows all nearby enemies and their projectiles.' },
  lucky_gourd: { name: 'Lucky Gourd', cd: 12, desc: 'Give it a shake. Something good falls out: a boost, a heal or a shockwave.' },
};
export const ARMORS = {
  thorn: { name: 'Briar Harness', dr: 0.15, meleeBonus: 0.4, desc: '+40% melee, +15% defense. Damage builds Rage Mode (+60% damage, lifesteal).' },
  clockwork: { name: 'Clockwork Rig', dr: 0.08, shield: 45, desc: 'Regenerating auto-shield and an auto-firing shoulder cannon.' },
  tide: { name: 'Tide Guard Plate', dr: 0.3, hpBonus: 30, desc: 'Heavy plating: +30% defense and +30 max health.' },
  bell_mask: { name: 'Bell Mask', dr: 0.05, crit: 0.22, aura: 0.25, luck: 0.3, desc: '+22% crit, +luck. Nearby enemies are intimidated (-25% damage).' },
};

let _uid = Math.floor(Math.random() * 1e6);
export function makeItem(kind, id, rarity = 0, extra = {}) { return { uid: 'i' + (++_uid).toString(36) + Math.floor(Math.random() * 1296).toString(36), kind, id, rarity, ...extra }; }
export function itemDef(item) { return item.kind === 'weapon' ? WEAPONS[item.id] : item.kind === 'gadget' ? GADGETS[item.id] : ARMORS[item.id]; }
export function itemName(item) { return `${RARITIES[item.rarity].name} ${itemDef(item).name}`; }
export const ABILITY_UNLOCKS = { dodge: 1, alt: 2, special: 3, gadget: 4 }; // player level needed
export const MAX_LEVEL = 30;
export const xpToNext = (L) => Math.round(25 + 18 * Math.pow(L - 1, 1.3));
export function levelFromXp(xp) { let L = 1; while (L < MAX_LEVEL && xp >= xpToNext(L)) { xp -= xpToNext(L); L++; } return { level: L, xp }; }

/** Player level needed to use an item: stronger kinds appear later, and higher rarity needs a few more levels. */
export const ITEM_LEVELS = {
  plasma_pistol: 1, scattergun: 4, rift_katana: 7, acid_sprayer: 9, disintegrator: 11, gravity_hammer: 13, gourd_launcher: 15, freeze_ray: 3, serpent_launcher: 5, laser_whip: 6, shrink_ray: 8, prism_bracer: 10, starfall_bomb: 12,
  spore_jar: 4, rift_compass: 7, lucky_gourd: 10, sand_dial: 13,
  clockwork: 6, tide: 9, thorn: 11, bell_mask: 14,
};
export function itemReqLevel(item) { if (!item || item.signature) return 1; const b = ITEM_LEVELS[item.id] || 1; return b <= 1 && !item.rarity ? 1 : b + (item.rarity || 0) * 1; }
export function itemPower(item) { return RARITIES[item.rarity].mult; }
export function scrapValue(item) { return 2 + item.rarity * 3; }

export function rollRarity(rng, luck = 1, depth = 1, min = 0) {
  const w = RARITIES.map((r, i) => [i, r.weight * (i === 0 ? 1 : Math.pow(luck, 0.75 * i) * (1 + depth * 0.06 * i))]);
  return Math.max(min, rng.weighted(w));
}
/** Randomised loot table used by chests, boss drops and enemy drops. */
export function rollLoot(rng, { luck = 1, depth = 1, boss = false, bonus = 0, items = null } = {}) {
  const out = { items: [], glints: 0, parts: 0, health: 0, starseed: 0 };
  const nItems = items ?? (boss ? 2 : (rng() < 0.75 + bonus * 0.2 ? 1 : 0) + (rng() < 0.15 * luck ? 1 : 0));
  for (let i = 0; i < nItems; i++) {
    const kind = rng.weighted([['weapon', 5], ['gadget', 2.2], ['armor', 2.2]]);
    const id = kind === 'weapon' ? rng.pick(LOOT_WEAPONS) : kind === 'gadget' ? rng.pick(Object.keys(GADGETS)) : rng.pick(Object.keys(ARMORS));
    out.items.push(makeItem(kind, id, rollRarity(rng, luck, depth, boss ? 2 : bonus)));
  }
  out.glints = Math.round((boss ? 120 : 18) * (1 + depth * 0.15) * (0.7 + rng() * 0.6) * (0.8 + luck * 0.2));
  out.parts = boss ? 6 + rng.int(0, 4) : rng.int(0, 2);
  out.health = rng() < 0.5 ? 1 : 0;
  out.starseed = boss ? 1 : (rng() < 0.03 * luck ? 1 : 0);
  return out;
}

/* ----------------------------------------------------------------------------
 * Shared projectile visuals
 * ------------------------------------------------------------------------- */
const _matCache = new Map();
function glowMat(color) {
  let m = _matCache.get(color);
  if (!m) { m = new THREE.MeshBasicMaterial({ color }); _matCache.set(color, m); }
  return m;
}
const PROJ_GEO = {
  bolt: (() => { const g = G.capsule(0.09, 0.55, 6, 10); g.rotateX(Math.PI / 2); return g; })(),
  orb: G.sphere(0.32, 20, 14),
  fire: (() => { const g = G.sphere(0.28, 20, 14); g.scale(1, 1, 2.2); return g; })(),
  small: G.sphere(0.16, 14, 10),
  pellet: G.sphere(0.11, 10, 8),
  glob: (() => { const g = G.sphere(0.15, 12, 9); g.scale(1, 1, 1.6); return g; })(),
  streak: (() => { const g = G.capsule(0.05, 1.7, 4, 8); g.rotateX(Math.PI / 2); return g; })(),
  shard: (() => { const g = new THREE.OctahedronGeometry(0.2, 0); g.scale(0.7, 0.7, 2.4); return g; })(),
  ring: (() => { const g = new THREE.TorusGeometry(0.26, 0.06, 8, 20); return g; })(),
};
const TRAIL_KINDS = new Set(['bolt', 'shard', 'ring', 'streak', 'glob']);
function projectileMesh(kind, color) {
  switch (kind) {
    case 'snake': return buildStatic('proj_snake', (p) => {
      p.add(G.tube([[0, 0, -0.6], [0.12, 0, -0.35], [-0.12, 0, -0.05], [0, 0, 0.15]], 0.07, 24, 10), 0x58b84a);
      p.add(G.sphere(0.11, 16, 12), 0x58b84a, { pos: [0, 0.02, 0.22], scale: [1, 0.75, 1.35] });
      p.glowAdd(G.sphere(0.025, 8, 6), 0xffe040, { pos: [0.05, 0.07, 0.3] });
      p.glowAdd(G.sphere(0.025, 8, 6), 0xffe040, { pos: [-0.05, 0.07, 0.3] });
    });
    case 'bomb': {
      const g = buildWeapon('starfall_bomb'); g.scale.setScalar(1.6); return g;
    }
    case 'letter': return buildStatic('proj_letter', (p) => { p.add(G.roundBox(0.62, 0.42, 0.06, 0.02), 0xf8eed8); p.add(G.roundBox(0.38, 0.03, 0.07, 0.01), 0xb8a890, { pos: [-0.14, 0.08, 0], rot: [0, 0, -0.6] }); p.add(G.roundBox(0.38, 0.03, 0.07, 0.01), 0xb8a890, { pos: [0.14, 0.08, 0], rot: [0, 0, 0.6] }); p.glowAdd(G.sphere(0.085, 12, 8), 0xff4a3a, { scale: [1, 1, 0.6] }); });
    case 'ink': return buildStatic('proj_ink', (p) => { p.add(G.sphere(0.30, 18, 12), 0x3a3aa8); for (let i = 0; i < 4; i++) p.add(G.sphere(0.12, 10, 8), 0x3a3aa8, { pos: [Math.sin(i * 1.6) * 0.24, -0.14 + i * 0.1, Math.cos(i * 1.6) * 0.24] }); p.glowAdd(G.sphere(0.07, 8, 6), 0xc8d0ff, { pos: [0.1, 0.18, 0.18] }); });
    case 'gear': return buildStatic('proj_gear', (p) => p.add(G.gear(0.38, 0.12, 8), 0xb8a070));
    default: return new THREE.Mesh(PROJ_GEO[kind] || PROJ_GEO.bolt, glowMat(color));
  }
}

/* ----------------------------------------------------------------------------
 * Player (local, AI bot, or remote co-op puppet)
 * ------------------------------------------------------------------------- */
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Player {
  constructor(game, o) {
    this.game = game;
    this.kind = o.kind || 'local';
    this.isBot = this.kind === 'bot';
    this.netId = o.netId || ('p' + Math.random().toString(36).slice(2, 8));
    this.owner = o.owner || null;
    this.name = o.name || 'Player';
    this.team = 'party';
    this.isPlayer = true;
    this.charId = CHARACTERS[o.charId] ? o.charId : 'wren';
    this.def = CHARACTERS[this.charId];
    this.root = new THREE.Group();
    this.rig = buildCharacter(this.charId);
    this.root.add(this.rig.root);
    game.scene.add(this.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.aimDir = new THREE.Vector3(0, 0, 1); this.aimPoint = new THREE.Vector3();
    this.radius = 0.45; this.height = this.rig.dims.height;
    this.onGround = true; this.jumps = 0; this.gliding = false;
    this.weapons = []; this.wIndex = 0; this.gadget = null; this.armor = null;
    this.cd = { fire: 0, gadget: 0, dodge: 0, special: 0, alt: 0 };
    this.cdMax = { gadget: 1, dodge: this.def.dodgeCd, special: this.def.special.cd, alt: this.def.alt.cd };
    this.buffs = {};
    this.downed = false; this.downT = 0; this.reviveProgress = 0; this.dead = false;
    this.invuln = 0; this.flashT = 0; this.combo = 0; this.comboT = 0; this.attackAnim = 0; this.walkPhase = 0; this.aimHold = 0;
    this.dashT = 0; this.carT = 0; this.bulkT = 0; this.clawsT = 0; this.grapple = null; this.slamPending = false;
    this.rage = 0; this.rageT = 0; this.shield = 0; this.lastHurt = -99; this.shoulderCd = 0;
    this.ramHits = new Map();
    this.level = o.level || 1;
    this.net = { pos: new THREE.Vector3(), yaw: 0, vel: new THREE.Vector3(), flags: 0, t: 0 };
    this._c = new THREE.Vector3();
    this._beam = null;
    this.stats = this.computeStats();
    this.hp = this.stats.maxHp;
    this.setLoadout(o.loadout || {}); this.applyLook(o.look);
  }
  /** Put on a hat, dye and pet: the player's own choice, or what a friend's game says they wear. */
  applyLook(look) {
    this.look = this.kind === 'local' ? this.game.fun.look() : look || { hat: 'none', dye: 'none', pet: 'none' };
    if (this.hatMesh) { this.hatMesh.parent?.remove(this.hatMesh); this.hatMesh = null; }
    const D = this.rig.dims, h = HATS[this.look.hat], dy = DYES[this.look.dye] || DYES.none, u = this.rig.material.userData;
    if (h?.make && !this.armorParts?.head) { this.hatMesh = hatModel(this.look.hat); this.hatMesh.scale.setScalar(D.headR); this.hatMesh.position.set(D.hc[0], D.hc[1] + D.headR * 0.12, D.hc[2]); this.hatMesh.rotation.x = -0.06; this.rig.bones.head.add(this.hatMesh); }
    u.dyeSkin.value.copy(skinOf(this.rig)); u.dye.value.set(dy.hue, dy.dark || 1, neckOf(this.rig), this.look.dye === 'none' ? 0 : 1);
  }
  /** Show a feeling on the face for a moment: hurt, joy or wow. */
  mood(kind, t = 1) { this._mood = { kind, t }; }

  get canAct() { return !this.dead && !this.downed; }
  get targetable() { return this.canAct && this.root.visible; }
  get alive() { return !this.dead; }
  get weapon() { return this.weapons[this.wIndex] || null; }
  center() { return this._c.set(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z); }

  /* ---------------- stats & loadout ---------------- */
  computeStats() {
    const c = this.def;
    const up = (this.kind === 'local' ? this.game.save.data.upgrades : null) || { hp: 0, damage: 0, cooldown: 0, luck: 0 };
    const depthBonus = this.isBot ? 1 + (this.game.run?.depth || 1) * 0.06 : 1;
    const a = this.armor ? ARMORS[this.armor.id] : null;
    const am = this.armor ? RARITIES[this.armor.rarity].mult : 1;
    const lv = this.kind === 'local' ? Math.max(0, (this.game.save.data.level || 1) - 1) : 0;
    return {
      maxHp: Math.round(c.hp * (1 + 0.1 * up.hp) * (1 + 0.03 * lv) * (this.isBot ? depthBonus : 1) + (a?.hpBonus || 0) * am),
      speed: c.speed,
      dmg: (1 + 0.08 * up.damage + 0.02 * lv) * depthBonus * (this.game.fun.mods.dmg || 1),
      tech: c.tech, melee: c.melee * (1 + (a?.meleeBonus || 0) * am),
      cdr: Math.max(0.5, 1 - 0.05 * up.cooldown) * (this.game.fun.mods.cdr || 1),
      luck: c.luck + 0.15 * up.luck + (a?.luck || 0) * am,
      crit: 0.05 + (a?.crit || 0) * am,
      dr: Math.min(0.6, (a?.dr || 0) * am),
      shieldMax: (a?.shield || 0) * am,
      aura: (a?.aura || 0) * am,
      jump: c.jump, glide: c.glide,
    };
  }
  setLoadout({ weapons, gadget, armor }) {
    if (this.kind === 'local') { // items above your level stay in the stash until you are strong enough
      const lv = this.game.save.data.level || 1, ok = (it) => it && itemReqLevel(it) <= lv;
      if (weapons) weapons = weapons.filter((w) => w && (w.signature || ok(w)));
      if (gadget && !ok(gadget)) gadget = null;
      if (armor && !ok(armor)) armor = null;
    }
    if (weapons) this.weapons = weapons.filter(Boolean).slice(0, 4);
    if (this.def.signature && !this.weapons.some((w) => w.id === this.def.signature)) {
      this.weapons.unshift(makeItem('weapon', this.def.signature, 1, { signature: true }));
      this.weapons = this.weapons.slice(0, 4);
    }
    if (!this.weapons.length) this.weapons.push(makeItem('weapon', 'plasma_pistol', 0));
    if (gadget !== undefined) this.gadget = gadget;
    if (armor !== undefined) this.armor = armor;
    this.wIndex = clamp(this.wIndex, 0, this.weapons.length - 1);
    const prevMax = this.stats.maxHp;
    this.stats = this.computeStats();
    if (this.stats.maxHp !== prevMax) this.hp = clamp(this.hp + (this.stats.maxHp - prevMax), 1, this.stats.maxHp);
    this.shield = Math.min(this.shield, this.stats.shieldMax);
    if (this.gadget) this.cdMax.gadget = GADGETS[this.gadget.id].cd * this.stats.cdr * (1 - 0.06 * this.gadget.rarity);
    this.refreshAttachments();
  }
  refreshAttachments() {
    const b = this.rig.bones;
    for (const k of ['weaponMesh', 'gadgetMesh']) if (this[k]) { this[k].parent?.remove(this[k]); this[k] = null; }
    if (this.armorParts) for (const m of Object.values(this.armorParts)) m.parent?.remove(m);
    this.armorParts = null;
    const w = this.weapon;
    if (w) {
      this.weaponMesh = buildWeapon(w.id);
      if (w.id === 'prism_bracer') { this.weaponMesh.rotation.set(0, 0, 0); this.weaponMesh.position.set(0, 0.12, 0); }
      else { this.weaponMesh.rotation.x = Math.PI / 2; this.weaponMesh.position.set(0, -0.04, 0.02); }
      b.handR.add(this.weaponMesh);
    }
    if (this.gadget) {
      this.gadgetMesh = buildGadgetModel(this.gadget.id);
      this.gadgetMesh.scale.setScalar(0.55);
      this.gadgetMesh.position.set(0.12, 0, 0.05);
      b.hips.add(this.gadgetMesh);
      this.gadgetMesh.position.set(this.rig.dims.torsoR * 1.1 + 0.05, 0.05, 0.05);
    }
    if (this.armor) {
      this.armorParts = buildArmor(this.armor.id, this.rig.dims);
      for (const [bone, m] of Object.entries(this.armorParts)) (b[bone] || b.torso).add(m);
    }
    this.rig.extras = [this.weaponMesh, this.gadgetMesh, ...Object.values(this.armorParts || {})].filter(Boolean);
    for (const x of this.rig.extras) x.userData.setLod(this.rig.lod);
    if (this.look) this.applyLook(this.look);
  }

  /* ---------------- per-frame ---------------- */
  update(dt, act) {
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= dt;
    for (const k in this.buffs) { this.buffs[k].t -= dt; if (this.buffs[k].t <= 0) delete this.buffs[k]; }
    this.invuln -= dt; this.flashT -= dt; this.attackAnim -= dt; this.comboT -= dt; this.aimHold -= dt;
    if (this.comboT <= 0) this.combo = 0;
    if (this.kind === 'remote') { this.updateRemote(dt); this.animate(dt); return; }
    if (this.dead) { this.root.visible = false; return; }
    this.root.visible = true;
    if (this.downed) {
      this.downT -= dt;
      this.vel.set(0, Math.min(0, this.vel.y - 26 * dt), 0);
      this.pos.y = Math.max(this.game.world.heightAt(this.pos.x, this.pos.z), this.pos.y + this.vel.y * dt);
      if (this.downT <= 0) this.game.onPlayerBledOut(this);
      this.stopBeam();
      this.animate(dt); this.syncRoot();
      return;
    }
    const world = this.game.world;
    const st = this.stats;
    const panic = this.charId === 'tumbler' && this.hp < this.stats.maxHp * 0.4;
    let spdMul = (this.game.fun.mods.run || 1) * (this.buffs.speed ? 1.4 : 1) * (panic ? 1.3 : 1) * (this.carT > 0 ? 2.3 : 1) * (this.bulkT > 0 ? 1.12 : 1);
    if (this._beam) spdMul *= 0.7;
    if (act.aiming && this.kind === 'local') spdMul *= 0.75;

    // weapon switching
    if (act.swap) this.switchWeapon(act.swap);
    if (act.slot != null && act.slot < this.weapons.length && act.slot !== this.wIndex) { this.wIndex = act.slot; this.refreshAttachments(); this.stopBeam(); }

    // aim
    if (act.aimPoint) this.aimPoint.copy(act.aimPoint);
    const muzzle = this.muzzle();
    this.aimDir.copy(this.aimPoint).sub(muzzle);
    if (this.aimDir.lengthSq() < 0.01) this.aimDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.aimDir.normalize();

    // horizontal movement
    const mv = act.move || { x: 0, z: 0 };
    if (this.grapple) this.updateGrapple(dt);
    else if (this.dashT > 0) { this.dashT -= dt; }
    else {
      const accel = this.onGround ? 16 : (this.gliding ? 7 : 5);
      this.vel.x = damp(this.vel.x, mv.x * st.speed * spdMul, accel, dt);
      this.vel.z = damp(this.vel.z, mv.z * st.speed * spdMul, accel, dt);
    }

    // jump / glide
    if (act.jump && this.carT <= 0) {
      if (this.onGround) { this.vel.y = st.jump * (this.bulkT > 0 ? 1.1 : 1); this.onGround = false; this.jumps = 1; this.squash = 0.14; this.game.audio.play('jump', { pos: this.pos }); }
      else if (this.def.doubleJump && this.jumps < 2) { this.vel.y = st.jump * 0.92; this.jumps = 2; this.game.audio.play('launch', { pos: this.pos }); this.game.fx.burst(this.pos.clone(), 0xffffff, 10, 4, 0.8); }
    }
    this.gliding = !this.onGround && act.jumpHeld && this.vel.y < 0 && this.carT <= 0;
    const gravity = this.slamPending && !this.onGround ? 60 : 26 * (this.game.fun.mods.gravity || 1);
    if (!this.grapple) this.vel.y -= gravity * dt;
    if (this.gliding) { const fall = this.buffs.soar ? 0.6 : st.glide; this.vel.y = Math.max(this.vel.y, -fall); }

    this.pos.addScaledVector(this.vel, dt);
    const ground = world.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= ground) {
      if (!this.onGround && this.vel.y < -5) {
        const k = clamp((-this.vel.y - 5) / 16, 0, 1); this.squash = -0.10 - k * 0.22;
        if (this.kind === 'local') this.game.camRig.land(0.25 + k * 0.75);
        if (this.vel.y < -9) { for (let i = 0; i < 5 + k * 7; i++) { const a = Math.random() * TAU; this.game.fx.emit('smoke', { pos: this.pos, vel: _v1.set(Math.cos(a) * (2 + k * 4), 0.5, Math.sin(a) * (2 + k * 4)), life: 0.5 + Math.random() * 0.3, size: 0.14 + k * 0.12, grow: 2, drag: 4, color: this.game.look?.trail ?? 0xc8bca8 }); } this.game.audio.play('land', { pos: this.pos, vol: 0.5 + k * 0.5 }); }
      }
      const pad = world.kind === 'hub' && this.vel.y < -1 && world.platformAt(this.pos.x, this.pos.z);
      this.pos.y = ground; if (this.vel.y < 0) this.vel.y = 0; this.onGround = true; this.jumps = 0;
      if (pad && pad.bounce && !this.slamPending) { this.vel.y = pad.bounce; this.onGround = false; this.squash = 0.25; if (this.kind === 'local') this.game.audio.play('jump'); }
      if (this.slamPending) this.landSlam();
    } else this.onGround = this.pos.y - ground < 0.05 && this.vel.y <= 0;
    world.resolveCollision(this.pos, this.radius * (this.bulkT > 0 ? 1.6 : this.carT > 0 ? 1.8 : 1));

    // facing
    const moving = this.vel.x * this.vel.x + this.vel.z * this.vel.z > 0.5;
    if (act.attack || act.aiming) this.aimHold = 1.1;
    let targetYaw = this.yaw;
    if (this.carT > 0 && moving) targetYaw = Math.atan2(this.vel.x, this.vel.z);
    else if (this.aimHold > 0) targetYaw = Math.atan2(this.aimDir.x, this.aimDir.z);
    else if (moving) targetYaw = Math.atan2(this.vel.x, this.vel.z);
    let turnRate = this.carT > 0 ? 8 : 16;
    // standing still while the camera looks well off to the side: turn the body toward the crosshair too (slowly)
    if (this.kind !== 'remote' && !moving && this.aimHold <= 0 && this.carT <= 0 && !this.downed) {
      const off = angleDiff(Math.atan2(this.aimDir.x, this.aimDir.z), this.yaw);
      if (Math.abs(off) > 0.75) { targetYaw = Math.atan2(this.aimDir.x, this.aimDir.z); turnRate = 5; }
    }
    this.yaw = dampAngle(this.yaw, targetYaw, turnRate, dt);

    // abilities
    if (act.dodge && this.cd.dodge <= 0 && this.carT <= 0) this.doDodge(mv);
    const gate = this.kind === 'local' ? (k) => this.game.abilityUnlocked(k) : () => true;
    if (act.special && this.cd.special <= 0 && gate('special')) this.doSpecial();
    if (act.alt && this.cd.alt <= 0 && gate('alt')) this.doAlt();
    if (act.gadget && this.gadget && this.cd.gadget <= 0 && gate('gadget')) this.useGadget();
    if (act.attack && this.carT <= 0) this.fire(dt); else this.stopBeam();
    if (act.interactHeld) this.tryRevive(dt);

    this.updateArmor(dt);
    this.updateTransforms(dt);
    this.animate(dt);
    this.syncRoot();
  }
  syncRoot() { this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; }

  switchWeapon(dir) {
    if (this.weapons.length < 2) return;
    this.wIndex = (this.wIndex + dir + this.weapons.length) % this.weapons.length;
    this.stopBeam(); this.refreshAttachments();
    this.game.audio.play('swap', { pos: this.pos });
    if (this.kind === 'local') this.game.ui.weaponChanged();
  }
  muzzle() {
    const s = this.bulkT > 0 ? 1.8 : 1;
    const right = _v3.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    return new THREE.Vector3(this.pos.x, this.pos.y + this.height * 0.68 * s, this.pos.z).addScaledVector(right, 0.32 * s).addScaledVector(_v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), 0.55);
  }

  /** World position of the held weapon's barrel, so flashes come out of the gun you see. */
  gunTip() {
    const h = this.weaponMesh; if (!h || !h.parent) return null;
    h.updateWorldMatrix(true, false); if (!h.userData.tip) { const b = new THREE.Box3(); h.traverse((o) => { if (o.isMesh && !o.userData.outline) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); } }); h.userData.tip = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2 + 0.02, b.max.z); }
    return h.userData.tip.clone().applyMatrix4(h.matrixWorld);
  }

  /* ---------------- attacking ---------------- */
  damageFor(w, item) {
    const st = this.stats;
    let d = (w.dmg ?? w.dps) * (item ? RARITIES[item.rarity].mult : 1) * st.dmg;
    if (item && this.kind === 'local' && !item.signature) d *= 1 + 0.1 * (this.game.save.data.upgrades.weapons?.[item.id] || 0);
    if (item?.signature && this.kind === 'local') d *= 1 + 0.06 * this.game.save.data.upgrades.damage;
    if (w.melee) d *= st.melee; if (w.tech) d *= st.tech;
    if (this.buffs.flask) d *= 1.3;
    if (this.buffs.gourd_dmg) d *= 1.5;
    if (this.rageT > 0) d *= 1.6;
    if (this.charId === 'tumbler' && this.hp < st.maxHp * 0.4) d *= 1.25;
    return d;
  }
  rollCrit(d) { const crit = Math.random() < this.stats.crit; return { amount: crit ? d * 2 : d, crit }; }
  fire(dt) {
    let w = this.weapon ? WEAPONS[this.weapon.id] : WEAPONS.plasma_pistol;
    let item = this.weapon;
    if (this.clawsT > 0) { w = CLAWS; item = null; }
    if (this.bulkT > 0) { w = STONE_FISTS; item = null; }
    if (w.type === 'beam') { this.fireBeam(dt, w, item); return; }
    this.stopBeam();
    if (this.cd.fire > 0) return;
    this.cd.fire = w.rate * (this.buffs.haste ? 0.7 : 1);
    this.attackAnim = w.melee ? 0.28 : 0.12;
    const combat = this.game.combat;
    const base = this.damageFor(w, item);
    const muzzle = this.muzzle();
    const cosmeticBroadcast = this.kind === 'local' || (this.isBot && this.game.coop.active);
    if (w.type === 'projectile') {
      const shots = w.pellets ? new Array(w.pellets).fill(0) : w.twin ? [this.combo % 2 ? 0.25 : -0.25] : [0];
      this.combo++; this.comboT = 0.5;
      for (const off of shots) {
        const dir = this.aimDir.clone();
        const sp = w.spread * (this.kind === 'local' && this.game.aimK > 0.6 ? 0.4 : 1);
        dir.x += (Math.random() - 0.5) * sp * 2; dir.y += (Math.random() - 0.5) * sp * 2; dir.z += (Math.random() - 0.5) * sp * 2;
        dir.normalize();
        const o = muzzle.clone(); if (off) o.add(_v1.set(-Math.cos(this.yaw) * off, 0, Math.sin(this.yaw) * off));
        const { amount, crit } = this.rollCrit(base);
        combat.spawnProjectile({
          pos: o, vel: dir.multiplyScalar(w.speed), team: 'party', dmg: amount, crit, owner: this, color: w.color,
          kind: this.weapon?.id === 'serpent_launcher' ? 'snake' : (w.proj || 'bolt'), homing: w.homing, poison: w.poison, freeze: w.freeze, shrink: w.shrink, life: w.life || 1.4,
          broadcast: cosmeticBroadcast, weaponId: this.weapon?.id,
        });
      }
    } else if (w.type === 'bomb') {
      const dir = this.aimDir.clone();
      const dist = Math.min(w.range, this.aimPoint.distanceTo(this.pos));
      const flat = Math.max(4, dist);
      const v = new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(flat * 0.9);
      v.y = 7.5;
      combat.spawnProjectile({ pos: muzzle, vel: v, team: 'party', dmg: base, owner: this, kind: 'bomb', gravity: 15, fuse: w.fuse, explode: { radius: w.radius * (item ? Math.sqrt(RARITIES[item.rarity].mult) : 1), dmg: base }, life: w.fuse + 2, color: w.color, broadcast: cosmeticBroadcast, weaponId: 'starfall_bomb' });
    } else if (w.type === 'melee') {
      this.combo = (this.combo % (w.combo || 3)) + 1; this.comboT = 0.9;
      const finisher = this.combo === (w.combo || 3);
      const { amount, crit } = this.rollCrit(base * (finisher ? 1.6 : 1));
      if (this.clawsT > 0) { this.vel.x += Math.sin(this.yaw) * 6; this.vel.z += Math.cos(this.yaw) * 6; }
      const aimYaw = Math.atan2(this.aimDir.x, this.aimDir.z);
      combat.meleeArc(this, this.pos, aimYaw, w.range * (this.bulkT > 0 ? 1.2 : 1), w.arc, amount, { crit, knock: finisher ? 12 : 3, color: w.color, y: this.height * 0.5 });
      if (cosmeticBroadcast && this.game.coop.active) this.game.coop.send('fx', { k: 'melee', p: vArr(this.pos), y: aimYaw, r: w.range, a: w.arc, c: w.color, h: this.height * 0.5 });
    }
    { const kick = w.melee ? 0 : clamp(base * (w.pellets || 1) / 26, 0.35, 1.6); this.kick = Math.min(1.6, (this.kick || 0) + kick); if (kick && this.kind === 'local') { this.game.camRig.fire(kick * 2.6 * (1 - 0.35 * (this.game.aimK || 0))); if (kick > 0.9) this.game.shake(0.12 + kick * 0.12); this.game.ui.spread(kick); } }
    if (w.type === 'projectile' || w.type === 'bomb') this.game.fx.muzzle(this.gunTip() || muzzle.clone(), this.aimDir, w.color, w.pellets ? 2 : 1);
    this.game.audio.play(w.sound, { pos: this.pos, local: this.kind === 'local' });
    if (this.rageT > 0 || (this.armor?.id === 'thorn')) this.rage = Math.min(100, this.rage + (w.melee ? 3 : 1));
  }
  fireBeam(dt, w, item) {
    const combat = this.game.combat;
    const muzzle = this.muzzle();
    const hit = combat.hitscan(muzzle, this.aimDir, w.range, 'party');
    const end = hit ? hit.point : muzzle.clone().addScaledVector(this.aimDir, w.range);
    if (!this._beam) { this._beam = combat.createBeam(w.color); this.game.audio.startLoop('beam' + this.netId, 'beam', this.pos); }
    combat.updateBeam(this._beam, muzzle, end);
    this.game.audio.updateLoop('beam' + this.netId, this.pos);
    this.aimHold = 0.6; this.attackAnim = 0.12;
    if (this.cd.fire <= 0) {
      this.cd.fire = w.rate;
      const { amount, crit } = this.rollCrit(this.damageFor(w, item) * w.rate);
      if (hit?.actor) combat.applyDamage(hit.actor, amount, { source: this, crit, color: w.color });
      else if (hit?.prop) this.game.world.damageProp(hit.prop, amount * 1.2, end);
      this.game.fx.sparks(end, w.color, 2, 5);
      if (this.game.coop.active && (this.kind === 'local' || this.isBot)) this.game.coop.send('fx', { k: 'beam', a: vArr(muzzle), b: vArr(end), c: w.color });
    }
  }
  stopBeam() {
    if (this._beam) { this.game.combat.removeBeam(this._beam); this._beam = null; this.game.audio.stopLoop('beam' + this.netId); }
  }

  /* ---------------- dodge / abilities ---------------- */
  moveOrFacing(mv) {
    const d = new THREE.Vector3(mv.x, 0, mv.z);
    if (d.lengthSq() < 0.01) d.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    return d.normalize();
  }
  doDodge(mv) {
    const dir = this.moveOrFacing(mv);
    this.cd.dodge = this.def.dodgeCd * this.stats.cdr;
    const type = this.def.dodge;
    if (this.kind === 'local') { this.game.camRig.fov(type === 'portal' ? 30 : 20); if (type === 'portal') this.game.post.fx.aberration = 0.55; }
    if (type === 'portal') {
      const from = this.pos.clone();
      const step = dir.clone().multiplyScalar(0.5);
      for (let i = 0; i < 14; i++) { this.pos.add(step); this.game.world.resolveCollision(this.pos, this.radius); }
      this.pos.y = Math.max(this.pos.y, this.game.world.heightAt(this.pos.x, this.pos.z));
      this.game.combat.flashPortal(from, this.yaw); this.game.combat.flashPortal(this.pos.clone(), this.yaw);
      this.invuln = 0.3;
      this.game.audio.play('portal', { pos: this.pos, local: this.kind === 'local' });
    } else {
      const power = type === 'roll_long' ? 21 : type === 'wingdash' ? 20 : 17;
      this.vel.x = dir.x * power; this.vel.z = dir.z * power;
      if (type === 'wingdash') this.vel.y = Math.max(this.vel.y, 4);
      this.dashT = type === 'roll_long' ? 0.36 : 0.28;
      this.invuln = type === 'roll_long' ? 0.45 : 0.35;
      this.rollT = this.dashT;
      this.game.audio.play('dodge', { pos: this.pos, local: this.kind === 'local' });
      for (let i = 0; i < 6; i++) this.game.fx.emit('smoke', { pos: this.pos, vel: _v1.set(-dir.x * (2 + i) + (Math.random() - 0.5) * 2, 0.8, -dir.z * (2 + i) + (Math.random() - 0.5) * 2), life: 0.5, size: 0.2, grow: 2, drag: 3, color: this.game.look?.trail ?? 0xc8bca8 });
    }
  }
  forward(dist = 1) { return new THREE.Vector3(Math.sin(this.yaw) * dist, 0, Math.cos(this.yaw) * dist); }
  doSpecial() {
    const id = this.def.special.id;
    this.cd.special = this.def.special.cd * this.stats.cdr;
    const c = this.game.combat, fx = this.game.fx, audio = this.game.audio;
    switch (id) {
      case 'turret': {
        const p = this.pos.clone().add(this.forward(1.6)); this.game.world.resolveCollision(p, 0.5);
        p.y = this.game.world.heightAt(p.x, p.z);
        c.spawnTurret(this, p); audio.play('turret', { pos: p }); this.say('Sentry up!');
        break;
      }
      case 'car':
        this.carT = 6; audio.play('car', { pos: this.pos }); fx.smoke(this.pos.clone(), 10, 0xffffff, 0.8);
        this.say('Special delivery!');
        break;
      case 'claws':
        this.clawsT = 10; audio.play('claws', { pos: this.pos }); this.say('Picks out!'); break;
      case 'gust': {
        const yaw = Math.atan2(this.aimDir.x, this.aimDir.z);
        const dmg = 26 * this.stats.dmg * this.stats.tech;
        for (const t of c.targetsOf('party')) {
          _v1.copy(t.pos).sub(this.pos); const d = _v1.length() || 0.001;
          if (d > 11) continue;
          if (Math.abs(angleDiff(yaw, Math.atan2(_v1.x, _v1.z))) > 0.65) continue;
          c.applyDamage(t, dmg, { source: this, knock: { x: (_v1.x / d) * 18, y: 8, z: (_v1.z / d) * 18 } });
        }
        for (let i = 0; i < 26; i++) { const a = yaw + (Math.random() - 0.5) * 1.2; fx.emit('glow', { pos: this.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), vel: new THREE.Vector3(Math.sin(a), Math.random() * 0.3, Math.cos(a)).multiplyScalar(16 + Math.random() * 6), life: 0.5, size: 1.6, drag: 2, color: 0xe8f8ff }); }
        for (const p of this.game.world.propsInRadius(this.pos, 8)) this.game.world.damageProp(p, 30);
        audio.play('gust', { pos: this.pos }); this.attackAnim = 0.4;
        break;
      }
      case 'bulwark':
        this.bulkT = 10; audio.play('bulwark', { pos: this.pos }); fx.burst(this.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffa040, 30, 8);
        this.say('I was a mountain once.'); this.game.shake(0.4, this.pos);
        break;
      case 'taunt': {
        let n = 0;
        for (const e of c.targetsOf('party')) if (e.pos.distanceTo(this.pos) < 20 && e.applyStatus) { e.applyStatus('distracted', e.isBoss ? 2 : 5); e.applyStatus('vuln', 5); n++; }
        audio.play('taunt', { pos: this.pos }); this.say('Your tell is showing!'); fx.ring(this.pos.clone(), 20, 0xf2cf3a, 0.7);
        break;
      }
    }
    if (this.game.coop.active && (this.kind === 'local' || this.isBot)) this.game.coop.send('fx', { k: 'ability', id, p: vArr(this.pos), n: this.netId });
  }
  doAlt() {
    const id = this.def.alt.id;
    this.cd.alt = this.def.alt.cd * this.stats.cdr;
    const c = this.game.combat, fx = this.game.fx, audio = this.game.audio;
    switch (id) {
      case 'flask':
        this.heal(this.stats.maxHp * 0.2); this.buffs.flask = { t: 6, max: 6 }; audio.play('flask', { pos: this.pos }); this.say('Tastes like lightning.'); break;
      case 'decoy': {
        const p = this.pos.clone().add(this.forward(2)); this.game.world.resolveCollision(p, 0.5);
        c.spawnDecoy(this, p); audio.play('decoy', { pos: p }); break;
      }
      case 'grapple': {
        const muzzle = this.muzzle();
        const hit = c.hitscan(muzzle, this.aimDir, 30, 'party', true);
        const target = hit ? hit.point.clone() : muzzle.clone().addScaledVector(this.aimDir, 22);
        this.grapple = { target, actor: hit?.actor || null, t: 0.9, line: c.createRope() };
        audio.play('grapple', { pos: this.pos });
        break;
      }
      case 'launch':
        this.vel.y = 16; this.onGround = false; this.buffs.soar = { t: 4, max: 4 }; this.jumps = 2;
        fx.burst(this.pos.clone(), 0xffffff, 18, 6); audio.play('launch', { pos: this.pos }); break;
      case 'slam':
        this.slamPending = true;
        if (this.onGround) { this.vel.y = 11; this.onGround = false; }
        else this.vel.y = -20;
        audio.play('jump', { pos: this.pos });
        break;
      case 'canespin': {
        const dmg = 36 * this.stats.dmg * this.stats.melee;
        c.meleeArc(this, this.pos, this.yaw, 3.8, 360, dmg, { knock: 10, color: 0xd4af37, y: 0.6 });
        this.spinT = 0.45; audio.play('whip', { pos: this.pos }); break;
      }
    }
  }
  landSlam() {
    this.slamPending = false;
    const dmg = 52 * this.stats.dmg * this.stats.melee * (this.bulkT > 0 ? 1.5 : 1);
    this.game.combat.explosion(this.pos.clone(), 5.5, dmg, 'party', { color: 0xffa040, owner: this, knockUp: 12, sound: 'slam', noFriendly: true });
  }
  updateGrapple(dt) {
    const g = this.grapple;
    g.t -= dt;
    if (g.actor && g.actor.canAct !== false) g.target.copy(g.actor.pos).add(_v2.set(0, 1, 0));
    _v1.copy(g.target).sub(this.pos); _v1.y -= 1;
    const d = _v1.length();
    this.game.combat.updateRope(g.line, this.rig.bones.handL.getWorldPosition(_v2), g.target);
    if (d < 2.2 || g.t <= 0) {
      if (g.actor && d < 3) this.game.combat.applyDamage(g.actor, 22 * this.stats.dmg, { source: this, stun: 0.9 });
      this.game.combat.removeRope(g.line);
      this.grapple = null; this.vel.multiplyScalar(0.35); return;
    }
    this.vel.copy(_v1).multiplyScalar(32 / d);
  }
  useGadget() {
    const g = this.gadget, c = this.game.combat, audio = this.game.audio;
    this.cd.gadget = this.cdMax.gadget;
    const power = RARITIES[g.rarity].mult;
    switch (g.id) {
      case 'spore_jar': {
        const n = 2 + (g.rarity >= 2 || Math.random() < 0.5 ? 1 : 0);
        c.spawnSporelings(this, n, power);
        audio.play('sporeling', { pos: this.pos });
        break;
      }
      case 'rift_compass': {
        const target = this.aimPoint.clone();
        _v1.copy(target).sub(this.pos); _v1.y = 0;
        const len = Math.min(20, Math.max(6, _v1.length()));
        _v1.normalize().multiplyScalar(len);
        const exit = this.pos.clone().add(_v1);
        this.game.world.resolveCollision(exit, 1);
        exit.y = this.game.world.heightAt(exit.x, exit.z);
        c.openPortalPair(this, this.pos.clone(), exit, 7 + g.rarity * 1.5);
        this.pos.copy(exit).addScaledVector(_v1.normalize(), 1.4); this.invuln = 0.4;
        audio.play('portal', { pos: this.pos, local: this.kind === 'local' });
        break;
      }
      case 'sand_dial':
        c.addTimeZone(this, 14 + g.rarity * 2, 6 + g.rarity);
        audio.play('timecrystal', { pos: this.pos });
        break;
      case 'lucky_gourd': this.shakeGourd(power); break;
    }
    if (this.game.coop.active && (this.kind === 'local' || this.isBot)) this.game.coop.send('fx', { k: 'gadget', id: g.id, p: vArr(this.pos) });
  }
  shakeGourd(power) {
    const roll = Math.floor(Math.random() * 5);
    const audio = this.game.audio, fx = this.game.fx;
    audio.play('lucky_gourd', { pos: this.pos });
    const at = this.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    if (roll === 0) { this.heal(this.stats.maxHp * 0.45 * power); this.say('Lucky Gourd: healing seeds!'); fx.burst(at, 0xff5a7a, 24, 5); }
    else if (roll === 1) { this.buffs.gourd_dmg = { t: 8 * power, max: 8 * power }; this.say('Lucky Gourd: pepper seeds! (+50% dmg)'); fx.burst(at, 0xff4040, 24, 5); }
    else if (roll === 2) { this.buffs.speed = { t: 8 * power, max: 8 * power }; this.buffs.haste = { t: 8 * power, max: 8 * power }; this.say('Lucky Gourd: quick seeds!'); fx.burst(at, 0x40e0ff, 24, 5); }
    else if (roll === 3) { this.game.combat.explosion(this.pos.clone(), 9, 60 * power * this.stats.dmg, 'party', { color: 0xf0a0b8, owner: this, knockUp: 10, sound: 'explosion', noFriendly: true }); this.say('Lucky Gourd: thunder seeds!'); }
    else { this.shield = Math.max(this.shield, 60 * power); this.buffs.gourd_shield = { t: 8, max: 8 }; this.say('Lucky Gourd: hard shell!'); fx.burst(at, 0x9ee6ff, 24, 5); }
  }

  /* ---------------- armor effects ---------------- */
  updateArmor(dt) {
    const a = this.armor?.id;
    if (a === 'clockwork') {
      if (this.game.time - this.lastHurt > 3) this.shield = Math.min(this.stats.shieldMax, this.shield + 10 * dt);
      this.shoulderCd -= dt;
      if (this.shoulderCd <= 0) {
        const t = this.game.combat.nearestTarget(this.pos, 'party', 22);
        if (t) {
          this.shoulderCd = 1.1;
          const from = this.rig.bones.shoulderR.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.2, 0));
          const dir = t.center().clone().sub(from).normalize();
          this.game.combat.spawnProjectile({ pos: from, vel: dir.multiplyScalar(80), team: 'party', dmg: 12 * this.stats.dmg * RARITIES[this.armor.rarity].mult, owner: this, color: 0xff3040, kind: 'bolt', life: 0.8 });
          this.game.audio.play('laser', { pos: from, vol: 0.4 });
          if (this.armorParts?.shoulderR) this.armorParts.shoulderR.rotation.y = angleDiff(this.yaw, Math.atan2(dir.x, dir.z));
        } else this.shoulderCd = 0.3;
      }
    } else if (!this.buffs.gourd_shield && this.shield > 0) this.shield = Math.max(0, this.shield - 4 * dt);
    if (a === 'thorn') {
      if (this.rageT > 0) { this.rageT -= dt; if (this.rageT <= 0) this.rage = 0; }
      else if (this.rage >= 100) { this.rageT = 8; this.say('RAGE MODE!'); this.game.audio.play('bulwark', { pos: this.pos }); }
    }
  }
  updateTransforms(dt) {
    if (this.carT > 0) {
      this.carT -= dt;
      if (!this.carMesh) { this.carMesh = buildCar(); this.root.add(this.carMesh); }
      this.carMesh.visible = true; this.rig.root.visible = false;
      const speed = Math.hypot(this.vel.x, this.vel.z);
      if (speed > 5) {
        for (const t of this.game.combat.targetsOf('party')) {
          if (t.pos.distanceTo(this.pos) > 2.2 + t.radius) continue;
          const last = this.ramHits.get(t) || -9;
          if (this.game.time - last < 0.5) continue;
          this.ramHits.set(t, this.game.time);
          const d = _v1.copy(this.vel).setY(0).normalize();
          this.game.combat.applyDamage(t, 45 * this.stats.dmg, { source: this, knock: { x: d.x * 16, y: 6, z: d.z * 16 } });
          this.game.audio.play('hit', { pos: t.pos });
        }
        for (const p of this.game.world.propsInRadius(this.pos, 1.6)) this.game.world.damageProp(p, 200);
      }
      if (this.carT <= 0) { this.carMesh.visible = false; this.rig.root.visible = true; this.game.fx.smoke(this.pos.clone(), 10, 0xffffff, 0.8); }
    }
    if (this.clawsT > 0) {
      this.clawsT -= dt;
      if (!this.clawMeshes) {
        this.clawMeshes = ['handL', 'handR'].map((h) => {
          const m = buildStatic('claws', (p) => { for (let i = -1; i <= 1; i++) p.glowAdd(G.cone(0.025, 0.55, 12), 0xff6ad8, { pos: [i * 0.05, -0.3, 0.06], rot: [Math.PI, 0, 0] }); });
          this.rig.bones[h].add(m); return m;
        });
      }
      for (const m of this.clawMeshes) m.visible = true;
    } else if (this.clawMeshes) for (const m of this.clawMeshes) m.visible = false;
    const targetScale = this.bulkT > 0 ? 1.8 : 1;
    if (this.bulkT > 0) { this.bulkT -= dt; if (this.bulkT <= 0) { this.game.fx.smoke(this.pos.clone(), 12, 0xffd0a0, 1); this.say('Small again. Pity.'); } }
    const s = damp(this.rig.root.scale.x, targetScale, 8, dt);
    this.rig.root.scale.setScalar(s);
    if (this.bulkT > 0) this.rig.material.color.setRGB(1, 0.75, 0.6); else this.rig.material.color.setRGB(1, 1, 1);
  }

  /* ---------------- damage, heal, revive ---------------- */
  heal(amount) {
    if (!this.canAct) return;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
    if (this.kind === 'local') this.game.damageNumber(this.center(), Math.round(amount), { color: '#6cff4c', prefix: '+' });
  }
  takeDamage(amount, opts = {}) {
    if (!this.canAct) return 0;
    if (this.kind === 'remote') {
      if (this.game.isAuthority) this.game.coop.send('pdmg', { id: this.netId, a: Math.round(amount) });
      this.flashT = 0.12;
      return amount;
    }
    if (this.invuln > 0) return 0;
    let a = amount * (1 - this.stats.dr) * (this.game.fun.mods.hurt || 1);
    if (this.bulkT > 0) a *= 0.6;
    if (this.carT > 0) a *= 0.5;
    if (this.stats.aura > 0 && opts.source && opts.source.pos && opts.source.pos.distanceTo(this.pos) < 10) a *= 1 - this.stats.aura;
    if (this.game.difficultyMult) a *= this.game.difficultyMult.incoming;
    if (this.shield > 0) { const s = Math.min(this.shield, a); this.shield -= s; a -= s; if (s > 0) this.game.fx.sparks(this.center().clone(), 0x40e0ff, 4, 4); }
    this.hp -= a;
    this.lastHurt = this.game.time; this.emote = null; this.game.fun.onHurt(this);
    this.flashT = 0.15;
    if (this.armor?.id === 'thorn' && this.rageT <= 0) this.rage = Math.min(100, this.rage + a * 1.2);
    if (this.kind === 'local') { this.game.audio.play('hurt'); this.game.shake(Math.min(0.75, 0.2 + a / 40)); this.game.ui.hurtFlash(a / this.stats.maxHp); this.game.post.fx.aberration = Math.min(1, 0.35 + a / this.stats.maxHp * 2); if (opts.source?.pos) this.game.ui.hurtFrom(opts.source.pos); }
    if (this.hp <= 0) { this.hp = 0; this.game.onPlayerDowned(this); }
    return a;
  }
  setDowned(bleedTime) {
    this.downed = true; this.downT = bleedTime; this.reviveProgress = 0;
    this.carT = 0; this.bulkT = 0; this.clawsT = 0; this.grapple && this.game.combat.removeRope(this.grapple.line); this.grapple = null;
    if (this.carMesh) this.carMesh.visible = false; this.rig.root.visible = true;
    this.stopBeam();
    this.game.audio.play('downed', { pos: this.pos });
  }
  revive(frac = 0.4) {
    this.downed = false; this.dead = false; this.hp = Math.max(1, this.stats.maxHp * frac); this.invuln = 2; this.reviveProgress = 0;
    this.game.fx.burst(this.center().clone(), 0x6cff4c, 30, 6);
    this.game.audio.play('revive', { pos: this.pos });
    this.say(this.isBot ? 'Thanks!' : 'Back in action!');
  }
  tryRevive(dt) {
    for (const p of this.game.party) {
      if (p === this || !p.downed || p.dead) continue;
      if (p.pos.distanceTo(this.pos) > 2.6) continue;
      p.reviveProgress += dt / 2.5;
      p.reviver = this; p.reviveTouch = this.game.time;
      if (p.reviveProgress >= 1) {
        if (p.kind === 'remote') { this.game.coop.send('revive', { id: p.netId }); p.reviveProgress = 0; p.downed = false; }
        else p.revive();
      }
      return true;
    }
    return false;
  }
  say(text) { this.game.say(text, this, this.def.color); }

  /* ---------------- networking ---------------- */
  getNetState() {
    const f = (this.downed ? 1 : 0) | (this.carT > 0 ? 2 : 0) | (this.bulkT > 0 ? 4 : 0) | (this.clawsT > 0 ? 8 : 0) | (this.gliding ? 16 : 0) | (this.attackAnim > 0 ? 32 : 0) | (this.dead ? 64 : 0) | (this.aimHold > 0 ? 128 : 0);
    return {
      id: this.netId, c: this.charId, n: this.name, b: this.isBot ? 1 : 0,
      p: vArr(this.pos), y: +this.yaw.toFixed(3), v: [+this.vel.x.toFixed(2), +this.vel.y.toFixed(2), +this.vel.z.toFixed(2)],
      h: Math.round(this.hp), m: this.stats.maxHp, f, o: [this.look.hat, this.look.dye, this.look.pet], w: this.weapon?.id || null, a: this.armor?.id || null, ar: this.armor?.rarity || 0,
    };
  }
  applyNetState(s) {
    this.net.pos.fromArray(s.p); this.net.yaw = s.y; this.net.vel.fromArray(s.v); this.net.flags = s.f; this.net.t = this.game.time;
    this.hp = s.h; this.stats.maxHp = s.m;
    const downed = !!(s.f & 1);
    if (downed && !this.downed) { this.downed = true; this.reviveProgress = 0; }
    if (!downed) this.downed = false;
    this.dead = !!(s.f & 64);
    this.carT = s.f & 2 ? 1 : 0; this.bulkT = s.f & 4 ? 1 : 0; this.clawsT = s.f & 8 ? 1 : 0; this.gliding = !!(s.f & 16);
    if (s.f & 32) this.attackAnim = 0.15;
    if (s.f & 128) this.aimHold = 0.3;
    if (Array.isArray(s.o) && s.o.join() !== this._o) { this._o = s.o.join(); const ok = (t, k) => (Object.hasOwn(t, k) ? k : 'none'); this.applyLook({ hat: ok(HATS, s.o[0]), dye: ok(DYES, s.o[1]), pet: ok(PETS, s.o[2]) }); }
    const wid = s.w;
    if (wid && this.weapon?.id !== wid) { this.weapons = [makeItem('weapon', wid, 0)]; this.wIndex = 0; this.refreshAttachments(); }
    if ((s.a || null) !== (this.armor?.id || null)) { this.armor = s.a ? makeItem('armor', s.a, s.ar) : null; this.refreshAttachments(); }
    if (!this._netInit) { this.pos.copy(this.net.pos); this.yaw = s.y; this._netInit = true; }
  }
  updateRemote(dt) {
    const predicted = _v1.copy(this.net.pos).addScaledVector(this.net.vel, Math.min(0.2, this.game.time - this.net.t));
    if (this.pos.distanceTo(predicted) > 8) this.pos.copy(predicted);
    else this.pos.lerp(predicted, 1 - Math.exp(-12 * dt));
    this.vel.copy(this.net.vel);
    this.yaw = dampAngle(this.yaw, this.net.yaw, 14, dt);
    this.root.visible = !this.dead;
    if (this.carT > 0) { if (!this.carMesh) { this.carMesh = buildCar(); this.root.add(this.carMesh); } this.carMesh.visible = true; this.rig.root.visible = false; }
    else { if (this.carMesh) this.carMesh.visible = false; this.rig.root.visible = true; }
    this.rig.root.scale.setScalar(damp(this.rig.root.scale.x, this.bulkT > 0 ? 1.8 : 1, 8, dt));
    if (this.downed && this.game.time - (this.reviveTouch || 0) > 0.3) this.reviveProgress = Math.max(0, this.reviveProgress - dt);
    this.syncRoot();
  }

  /* ---------------- procedural animation ---------------- */
  animate(dt) {
    const b = this.rig.bones;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const sw = Math.min(1, speed / 7);
    this.walkPhase += dt * (3 + speed * 1.25);
    const ph = this.walkPhase;
    { // footfalls: a scuff and a little dust each time a foot lands
      const st = Math.floor(ph / Math.PI);
      if (st !== this._step) { this._step = st; if (this.onGround && speed > 2.2 && this.carT <= 0 && !this.downed && this.rollT <= 0) { const loc = this.kind === 'local'; this.game.audio.play('step', { pos: this.pos, vol: loc ? 0.5 : 0.25, surface: this.game.look?.style ?? 0 }); if (speed > 4.5) this.game.fx.emit('smoke', { pos: this.pos, vel: _v1.set(-this.vel.x * 0.12, 0.45, -this.vel.z * 0.12), life: 0.45, size: 0.13, grow: 1.8, drag: 2, color: this.game.look?.trail ?? 0xc8bca8 }); } }
    }
    const air = !this.onGround && this.kind !== 'remote' ? 1 : (this.kind === 'remote' && Math.abs(this.vel.y) > 1.5 ? 1 : 0);
    const downedK = this.downed ? 1 : 0;
    this.rig.root.rotation.x = damp(this.rig.root.rotation.x, downedK ? -1.45 : this.lean || 0, 8, dt);
    this.rig.root.position.y = damp(this.rig.root.position.y, downedK ? 0.25 : 0, 8, dt);
    if (this.rollT > 0) { this.rollT -= dt; this.rig.root.rotation.x = (1 - this.rollT / 0.36) * TAU; }
    if (this.spinT > 0) { this.spinT -= dt; this.rig.root.rotation.y = (1 - this.spinT / 0.45) * TAU * 2; } else this.rig.root.rotation.y = 0;
    let legL = Math.sin(ph) * 0.85 * sw, legR = -legL;
    let armL = -Math.sin(ph) * 0.7 * sw, armR = -armL, armLz = 0.08, armRz = -0.08;
    if (air) { legL = -0.6; legR = 0.3; armL = -0.4; armR = -0.4; armLz = 0.6; armRz = -0.6; }
    if (this.gliding) { legL = 0.2; legR = 0.25; armL = 0; armR = 0; armLz = 1.45; armRz = -1.45; }
    if (downedK) { legL = 0.1; legR = -0.1; armL = -2.8; armR = -2.4; }
    const aimPitch = Math.asin(clamp(this.aimDir.y, -0.9, 0.9));
    const w = this.weapon ? WEAPONS[this.weapon.id] : null;
    const meleeLike = this.clawsT > 0 || this.bulkT > 0 || (w && w.melee);
    if (!downedK && !this.gliding) {
      if (this.attackAnim > 0 && meleeLike) {
        const k = 1 - this.attackAnim / 0.28;
        armR = -1.2 - Math.sin(k * Math.PI) * 0.8; armRz = -1.4 + k * 2.4;
        if (this.combo % 2 === 0 || this.clawsT > 0 || this.bulkT > 0) { armL = -1.2 - Math.sin(k * Math.PI) * 0.6; armLz = 1.2 - k * 2.0; }
      } else if (this.aimHold > 0 && !meleeLike) {
        armR = -Math.PI / 2 + aimPitch * -1 - (this.attackAnim > 0 ? 0.15 : 0);
        armRz = 0.1;
        if (w && w.twin) { armL = armR; armLz = -0.1; }
      }
    }
    b.legL.rotation.x = damp(b.legL.rotation.x, legL, 18, dt);
    b.legR.rotation.x = damp(b.legR.rotation.x, legR, 18, dt);
    b.armL.rotation.x = damp(b.armL.rotation.x, armL, 18, dt);
    b.armR.rotation.x = damp(b.armR.rotation.x, armR, 22, dt);
    b.armL.rotation.z = damp(b.armL.rotation.z, armLz, 14, dt);
    b.armR.rotation.z = damp(b.armR.rotation.z, armRz, 14, dt);
    // knees bend on the swing-through, elbows stay soft; both tuck in the air
    let kneeL = Math.max(0, -Math.cos(ph)) * 1.1 * sw + 0.06, kneeR = Math.max(0, Math.cos(ph)) * 1.1 * sw + 0.06;
    let elbL = -0.22 - Math.max(0, -armL) * 0.5, elbR = -0.22 - Math.max(0, -armR) * 0.5;
    if (air) { kneeL = 0.9; kneeR = 0.35; elbL = elbR = -0.6; }
    if (this.gliding || downedK) { kneeL = kneeR = 0.15; elbL = elbR = -0.1; }
    if (this.aimHold > 0 && !meleeLike) elbR = 0;
    if (w && w.twin && this.aimHold > 0) elbL = 0;
    if (b.shinL) {
      b.shinL.rotation.x = damp(b.shinL.rotation.x, kneeL, 18, dt); b.shinR.rotation.x = damp(b.shinR.rotation.x, kneeR, 18, dt);
      b.foreL.rotation.x = damp(b.foreL.rotation.x, elbL, 16, dt); b.foreR.rotation.x = damp(b.foreR.rotation.x, elbR, 22, dt);
    }
    const breathe = Math.sin(this.game.time * 2.2);
    b.torso.position.y = Math.abs(Math.sin(ph)) * 0.05 * sw + breathe * 0.008;
    b.torso.scale.set(1 + breathe * 0.008 * (1 - sw), 1, 1 + breathe * 0.012 * (1 - sw));
    b.torso.rotation.y = Math.sin(ph) * 0.12 * sw;
    b.torso.rotation.x = damp(b.torso.rotation.x, sw * 0.08, 6, dt);
    blinkRig(this.rig, this.game.time, this.netId ? String(this.netId).length * 3 : 1);
    // the head always follows the crosshair (clamped so the neck never twists unnaturally); the torso helps a little
    let headYaw = 0, headPitch = 0, torsoTwist = 0;
    if (this.kind !== 'remote' && !downedK && this.carT <= 0 && !this.gliding) {
      const aYaw = Math.atan2(this.aimDir.x, this.aimDir.z);
      const rel = clamp(angleDiff(aYaw, this.yaw), -1.9, 1.9);
      headYaw = clamp(rel * 0.7, -1.0, 1.0);
      torsoTwist = clamp(rel * 0.25, -0.4, 0.4);
      headPitch = clamp(-aimPitch * 0.8, -0.7, 0.55);
    }
    b.head.rotation.x = damp(b.head.rotation.x, headPitch, 9, dt);
    b.head.rotation.y = damp(b.head.rotation.y, headYaw, 9, dt);
    b.torso.rotation.y += torsoTwist;
    // weight: bank into turns, tip with acceleration, squash and stretch on jumps and landings
    const vf = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw), vs = -this.vel.x * Math.cos(this.yaw) + this.vel.z * Math.sin(this.yaw);
    const tr = angleDiff(this.yaw, this._yaw0 ?? this.yaw) / Math.max(dt, 0.004); this._yaw0 = this.yaw;
    this.bank = damp(this.bank || 0, this.onGround && !downedK ? clamp(vs * 0.022 - tr * sw * 0.030, -0.26, 0.26) : 0, 8, dt);
    this.rig.root.rotation.z = this.bank;
    this._vf = damp(this._vf || 0, vf, 5, dt); this.lean = clamp((vf - this._vf) * 0.03, -0.2, 0.2) * (this.onGround ? 1 : 0.4);
    this.squashV = (this.squashV || 0) + (-(this.squash || 0) * 260 - (this.squashV || 0) * 19) * Math.min(dt, 0.02); this.squash = clamp((this.squash || 0) + this.squashV * Math.min(dt, 0.02), -0.34, 0.3);
    { const q = this.rig.root.scale, s0 = q.x; q.y = s0 * (1 + this.squash); b.torso.scale.x *= 1 - this.squash * 0.5; b.torso.scale.z *= 1 - this.squash * 0.5; }
    this.kick = damp(this.kick || 0, 0, 13, dt);
    if (this.kick > 0.01 && !meleeLike) { b.armR.rotation.x -= this.kick * 0.20; b.torso.rotation.x -= this.kick * 0.05; if (b.foreR) b.foreR.rotation.x -= this.kick * 0.22; }
    if (this.emote) { // a pose on request; walking, shooting or being hurt ends it
      const e = this.emote, E = EMOTES[e.id]; e.t += dt;
      if (e.t > E.t || air || downedK || speed > 1 || this.attackAnim > 0 || this.carT > 0) { this.emote = null; } else { this.rig.root.position.y = 0; b.torso.rotation.x = 0; E.pose(b, e.t, this.rig.root); }
    } else b.head.rotation.z = damp(b.head.rotation.z, 0, 12, dt);
    applyMood(this, dt);
    // panic sweat / hit flash / rage glow
    const flash = this.flashT > 0 ? 0.6 : 0;
    const rage = this.rageT > 0 ? 0.25 + Math.sin(this.game.time * 12) * 0.1 : 0;
    this.rig.material.emissive.setRGB(flash + rage, flash * 0.6, flash * 0.6);
  }

  dispose() {
    if (this.pet) { this.game.scene.remove(this.pet.root); this.pet = null; }
    this.stopBeam();
    if (this.grapple) this.game.combat.removeRope(this.grapple.line);
    this.game.scene.remove(this.root); this.rig.dispose();
  }
}
export function vArr(v) { return [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)]; }

/* ----------------------------------------------------------------------------
 * Allies: sporelings, coil turret, decoy
 * ------------------------------------------------------------------------- */
class Ally {
  constructor(game, owner, kind) {
    this.game = game; this.owner = owner; this.kind = kind; this.team = 'party';
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0;
    this.radius = 0.45; this.height = 1.8; this.dead = false; this._c = new THREE.Vector3();
    this.priority = 0;
  }
  get canAct() { return !this.dead; }
  get targetable() { return !this.dead; }
  center() { return this._c.set(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z); }
  takeDamage(a) { if (this.dead) return 0; this.hp -= a; this.flash = 0.12; if (this.hp <= 0) this.expire(); return a; }
}
class SporelingAlly extends Ally {
  constructor(game, owner, pos, power) {
    super(game, owner, 'sporeling');
    this.rig = buildHelper(); game.scene.add(this.rig.root);
    this.pos.copy(pos); this.hp = 45 * power; this.life = 12; this.power = power; this.punchCd = 0; this.phase = Math.random() * 6;
    this.height = 2.0; this.target = null; this.retarget = 0;
    game.fx.smoke(pos.clone(), 8, 0xbfe8ff, 0.7);
  }
  update(dt) {
    this.life -= dt; this.punchCd -= dt; this.retarget -= dt; this.flash -= dt;
    if (this.life <= 0) { this.expire(); return; }
    if (this.retarget <= 0 || !this.target || !this.target.canAct) { this.target = this.game.combat.nearestTarget(this.pos, 'party', 35); this.retarget = 0.5; }
    let mx = 0, mz = 0;
    if (this.target) {
      _v1.copy(this.target.pos).sub(this.pos); _v1.y = 0;
      const d = _v1.length() || 0.001;
      if (d > 1.4 + this.target.radius) { mx = _v1.x / d; mz = _v1.z / d; }
      else if (this.punchCd <= 0) {
        this.punchCd = 0.55; this.punch = 0.2;
        this.game.combat.applyDamage(this.target, 15 * this.power * this.owner.stats.dmg, { source: this, knock: { x: _v1.x / d * 3, y: 1, z: _v1.z / d * 3 } });
        this.game.audio.play('hit', { pos: this.pos, vol: 0.5 });
      }
      this.yaw = Math.atan2(_v1.x, _v1.z);
    } else {
      _v1.copy(this.owner.pos).sub(this.pos); _v1.y = 0; const d = _v1.length();
      if (d > 4) { mx = _v1.x / d; mz = _v1.z / d; this.yaw = Math.atan2(mx, mz); }
    }
    this.vel.x = damp(this.vel.x, mx * 8.5, 10, dt); this.vel.z = damp(this.vel.z, mz * 8.5, 10, dt);
    this.pos.addScaledVector(this.vel, dt);
    this.game.world.resolveCollision(this.pos, this.radius);
    this.pos.y = this.game.world.heightAt(this.pos.x, this.pos.z);
    const b = this.rig.bones; const sp = Math.hypot(this.vel.x, this.vel.z); this.phase += dt * (4 + sp * 1.4);
    b.legL.rotation.x = Math.sin(this.phase) * 0.8 * Math.min(1, sp / 6); b.legR.rotation.x = -b.legL.rotation.x;
    b.armL.rotation.x = this.punch > 0 ? -1.6 : -b.legL.rotation.x; b.armR.rotation.x = this.punch > 0 ? -1.6 : b.legL.rotation.x;
    b.armL.rotation.z = 0.3 + (sp < 1 ? Math.sin(this.game.time * 6) * 0.4 + 2.2 : 0); b.armR.rotation.z = -0.3 - (sp < 1 ? Math.sin(this.game.time * 6) * 0.4 + 2.2 : 0);
    this.punch -= dt; blinkRig(this.rig, this.game.time, this.phase | 0);
    this.rig.material.emissive.setRGB(this.flash > 0 ? 0.5 : 0, this.flash > 0 ? 0.3 : 0, this.flash > 0 ? 0.3 : 0);
    this.rig.root.position.copy(this.pos); this.rig.root.rotation.y = this.yaw;
  }
  expire() {
    if (this.dead) return;
    this.dead = true;
    this.game.fx.smoke(this.center().clone(), 16, 0xd8f0ff, 1.1);
    this.game.audio.play('poof', { pos: this.pos });
    this.game.say(Math.random() < 0.5 ? 'Good fight!' : 'Back to the soil!', { pos: this.pos.clone(), height: 2.2 }, '#6fc8f2');
    this.game.scene.remove(this.rig.root); this.rig.dispose();
  }
}
class TurretAlly extends Ally {
  constructor(game, owner, pos) {
    super(game, owner, 'turret');
    this.rig = buildTurret(); game.scene.add(this.rig.root);
    this.pos.copy(pos); this.hp = 90; this.life = 15; this.fireCd = 0.5; this.height = 1.2; this.radius = 0.5;
    this.rig.root.position.copy(pos);
    game.fx.burst(pos.clone().add(new THREE.Vector3(0, 0.8, 0)), 0x6ab4ff, 16, 5);
  }
  update(dt) {
    this.life -= dt; this.fireCd -= dt;
    if (this.life <= 0) { this.expire(); return; }
    const t = this.game.combat.nearestTarget(this.pos, 'party', 26);
    if (t) {
      const from = this.pos.clone().add(new THREE.Vector3(0, 0.95, 0));
      const dir = t.center().clone().sub(from).normalize();
      this.rig.bones.head.rotation.y = dampAngle(this.rig.bones.head.rotation.y, Math.atan2(dir.x, dir.z), 12, dt);
      if (this.fireCd <= 0) {
        this.fireCd = 0.32;
        from.addScaledVector(dir, 0.5);
        this.game.combat.spawnProjectile({ pos: from, vel: dir.multiplyScalar(80), team: 'party', dmg: 9 * this.owner.stats.dmg * this.owner.stats.tech, owner: this, color: 0x6ab4ff, kind: 'bolt', life: 0.7 });
        this.game.audio.play('laser', { pos: this.pos, vol: 0.35 });
      }
    } else this.rig.bones.head.rotation.y += dt;
  }
  expire() { if (this.dead) return; this.dead = true; this.game.fx.shatter(this.pos.clone().add(new THREE.Vector3(0, 0.8, 0)), [0xb87a3a, 0x3a3e44, 0x6ab4ff], 14, 5); this.game.audio.play('shatter', { pos: this.pos }); this.game.scene.remove(this.rig.root); this.rig.dispose(); }
}
class DecoyAlly extends Ally {
  constructor(game, owner, pos) {
    super(game, owner, 'decoy');
    this.rig = buildCharacter('tumbler'); game.scene.add(this.rig.root);
    this.rig.material.emissive.setRGB(0.05, 0.35, 0.1);
    this.pos.copy(pos); this.pos.y = game.world.heightAt(pos.x, pos.z);
    this.hp = 160; this.life = 7; this.priority = 18; this.height = 1.5;
    this.rig.root.position.copy(this.pos);
    game.fx.smoke(this.pos.clone(), 10, 0xb8ffb8, 0.7);
  }
  update(dt) {
    this.life -= dt;
    const b = this.rig.bones; b.armL.rotation.z = 2.4 + Math.sin(this.game.time * 10) * 0.5; b.armR.rotation.z = -2.4 - Math.sin(this.game.time * 10) * 0.5;
    this.rig.root.rotation.y += dt * 2; blinkRig(this.rig, this.game.time, 4);
    if (this.life <= 0) this.expire();
  }
  expire() {
    if (this.dead) return; this.dead = true;
    this.game.combat.explosion(this.pos.clone(), 5.5, 65 * this.owner.stats.dmg, 'party', { color: 0xf3dc4b, owner: this.owner, knockUp: 8, noFriendly: true });
    this.game.scene.remove(this.rig.root); this.rig.dispose();
  }
}

/* ----------------------------------------------------------------------------
 * Combat system
 * ------------------------------------------------------------------------- */
export class CombatSystem {
  constructor(game) {
    this.game = game;
    this.projectiles = []; this.allies = []; this.zones = []; this.portalPairs = []; this.arcs = []; this.flashes = [];
    this.beams = new Set(); this.ropes = new Set();
  }
  clear() {
    for (const p of this.projectiles) this.game.scene.remove(p.mesh);
    for (const a of this.allies) if (!a.dead) { a.dead = true; this.game.scene.remove(a.rig.root); }
    for (const z of this.zones) this.game.scene.remove(z.mesh);
    for (const pp of this.portalPairs) { this.game.scene.remove(pp.ma); this.game.scene.remove(pp.mb); }
    for (const a of this.arcs) this.game.scene.remove(a.mesh);
    for (const f of this.flashes) this.game.scene.remove(f.m);
    for (const b of this.beams) this.game.scene.remove(b);
    for (const r of this.ropes) this.game.scene.remove(r);
    this.projectiles = []; this.allies = []; this.zones = []; this.portalPairs = []; this.arcs = []; this.flashes = [];
    this.beams.clear(); this.ropes.clear();
  }

  /** Opposing actors for a team. */
  targetsOf(team) {
    if (team === 'party') { const a = this.game.enemies.actors(), t = this.game.world.targets; return t.length ? a.concat(t) : a; }
    const out = [];
    for (const p of this.game.party) if (p.targetable && p.root.visible !== false) out.push(p);
    for (const a of this.allies) if (!a.dead) out.push(a);
    return out;
  }
  nearestTarget(pos, team, maxDist = 30) {
    let best = null, bd = maxDist * maxDist;
    for (const t of this.targetsOf(team)) {
      if (t.targetable === false) continue;
      const d = t.pos.distanceToSquared(pos);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
  timeScaleAt(pos) {
    let s = 1;
    for (const z of this.zones) if (z.pos.distanceToSquared(pos) < z.radius * z.radius) s = Math.min(s, 0.3);
    return s;
  }

  /* ---------------- damage routing ---------------- */
  applyDamage(target, amount, opts = {}) {
    if (!target || amount <= 0) return 0;
    if (target.isPuppet) {
      const k = opts.knock;
      this.game.coop.send('edmg', { id: target.id, a: Math.round(amount), fz: opts.freeze || 0, sh: opts.shrink || 0, po: opts.poison || null, st: opts.stun || 0, kn: k ? [+k.x.toFixed(1), +k.y.toFixed(1), +k.z.toFixed(1)] : null });
      target.flashT = 0.1;
      this.game.damageNumber(target.center(), Math.round(amount), { crit: opts.crit, color: opts.color });
      return amount;
    }
    const live = target.hp > 0, done = target.takeDamage(amount, opts);
    if (live && done > 0 && opts.source && opts.source === this.game.localPlayer && target.team !== 'party') this.game.onHit(target, done, opts);
    return done;
  }

  /* ---------------- projectiles ---------------- */
  spawnProjectile(o) {
    const mesh = projectileMesh(o.kind || 'bolt', o.color || 0xffffff);
    if (o.scale) mesh.scale.setScalar(o.scale);
    mesh.position.copy(o.pos);
    this.game.scene.add(mesh);
    const p = {
      pos: o.pos.clone(), vel: o.vel.clone(), team: o.team, dmg: o.dmg || 0, crit: o.crit, owner: o.owner, color: o.color, kind: o.kind || 'bolt',
      radius: o.radius ?? (o.kind === 'orb' || o.kind === 'gear' || o.kind === 'letter' || o.kind === 'ink' ? 0.4 : 0.22), life: o.life ?? 2, gravity: o.gravity || 0, homing: o.homing || 0,
      poison: o.poison, freeze: o.freeze, shrink: o.shrink, explode: o.explode, fuse: o.fuse, cosmetic: !!o.cosmetic, mesh, stuck: false, beepT: 0,
      hitSet: null, pierce: o.pierce || 0, homingT: 0, homingTarget: null, spin: o.kind === 'gear' ? 14 : o.kind === 'letter' ? 9 : o.kind === 'ink' ? 5 : 0, slowable: o.team === 'enemy',
    };
    this.projectiles.push(p);
    if (o.broadcast && this.game.coop.active) this.game.coop.send('shot', { k: p.kind, p: vArr(p.pos), v: vArr(p.vel), c: p.color, t: p.team, g: p.gravity, f: p.fuse || 0, r: p.explode?.radius || 0, l: p.life, s: o.scale || 1 });
    return p;
  }
  /** Visual-only projectile replicated from a remote peer. */
  cosmeticShot(d) {
    this.spawnProjectile({ pos: new THREE.Vector3(...d.p), vel: new THREE.Vector3(...d.v), team: d.t, kind: d.k, color: d.c, gravity: d.g, fuse: d.f || undefined, explode: d.r ? { radius: d.r, dmg: 0 } : null, life: d.l, cosmetic: true, scale: d.s });
  }
  removeProjectile(i) { const p = this.projectiles[i]; this.game.scene.remove(p.mesh); this.projectiles.splice(i, 1); }
  impact(p, at) {
    if (p.explode) { this.explosion(at, p.explode.radius, p.cosmetic ? 0 : p.explode.dmg, p.team, { color: p.color, owner: p.owner, cosmetic: p.cosmetic, big: p.kind === 'bomb' }); return; }
    this.game.fx.impact(at, p.vel, p.color || 0xffffff, { flesh: !!p.hitActor });
  }
  update(dt) {
    const world = this.game.world;
    const segDir = _v2;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const sdt = p.slowable ? dt * this.timeScaleAt(p.pos) : dt;
      if (p.kind === 'bomb') {
        p.fuse -= dt; p.beepT -= dt;
        if (p.beepT <= 0) { p.beepT = Math.max(0.08, p.fuse * 0.22); this.game.audio.play('beep', { pos: p.pos, pitch: 1 + (2.6 - p.fuse) * 0.3 }); this.game.fx.burst(p.pos.clone(), p.color, 4, 3, 0.8); }
        if (p.fuse <= 0) { this.impact(p, p.pos.clone()); this.removeProjectile(i); continue; }
      } else if (p.life <= 0) { if (p.explode) this.impact(p, p.pos.clone()); this.removeProjectile(i); continue; }
      if (p.stuck) { p.mesh.rotation.y += dt * 2; continue; }
      // homing
      if (p.homing) {
        p.homingT -= dt;
        if (p.homingT <= 0) { p.homingT = 0.2; p.homingTarget = this.nearestTarget(p.pos, p.team, 26); }
        if (p.homingTarget && p.homingTarget.targetable !== false) {
          const want = _v1.copy(p.homingTarget.center()).sub(p.pos).normalize().multiplyScalar(p.vel.length());
          p.vel.lerp(want, Math.min(1, p.homing * sdt));
        }
      }
      p.vel.y -= p.gravity * sdt;
      const prev = _v3.copy(p.pos);
      p.pos.addScaledVector(p.vel, sdt);
      segDir.copy(p.pos).sub(prev);
      const segLen = segDir.length();
      // terrain
      const ground = world.heightAt(p.pos.x, p.pos.z);
      if (p.pos.y < ground + (p.kind === 'bomb' ? 0.3 : 0)) {
        if (p.kind === 'bomb') { p.pos.y = ground + 0.3; p.stuck = true; p.mesh.position.copy(p.pos); continue; }
        this.impact(p, p.pos.clone()); this.removeProjectile(i); continue;
      }
      // solids (props / buildings)
      let consumed = false;
      if (segLen > 1e-5) {
        segDir.divideScalar(segLen);
        const hit = world.raycastSolids(prev, segDir, segLen + p.radius);
        if (hit) {
          const at = prev.clone().addScaledVector(segDir, hit.t);
          if (p.kind === 'bomb') { p.vel.multiplyScalar(-0.25); p.pos.copy(at).addScaledVector(segDir, -0.3); }
          else {
            if (!p.cosmetic && p.team === 'party' && hit.collider?.prop) world.damageProp(hit.collider.prop, p.dmg, at);
            this.impact(p, at); this.removeProjectile(i); consumed = true;
          }
        }
      }
      if (consumed) continue;
      // actors
      if (p.kind !== 'bomb') {
        const targets = this.targetsOf(p.team);
        for (const t of targets) {
          if (t.targetable === false) continue;
          if (p.hitSet && p.hitSet.has(t)) continue;
          if (!segmentHitsActor(prev, p.pos, p.radius, t)) continue;
          if (!p.cosmetic) {
            this.applyDamage(t, p.dmg, { source: p.owner, crit: p.crit, poison: p.poison, freeze: p.freeze, shrink: p.shrink, color: p.color, knock: p.kind === 'orb' ? { x: p.vel.x * 0.1, y: 2, z: p.vel.z * 0.1 } : null });
          }
          if (p.pierce > 0) { p.pierce--; (p.hitSet ||= new Set()).add(t); continue; }
          p.hitActor = true; this.impact(p, p.pos.clone()); this.removeProjectile(i); consumed = true; break;
        }
      }
      if (consumed) continue;
      p.mesh.position.copy(p.pos);
      if (TRAIL_KINDS.has(p.kind) && !p.cosmetic && (p.trailT = (p.trailT || 0) - dt) <= 0) { p.trailT = 0.028; this.game.fx.emit('glow', { pos: p.pos, vel: _v1.copy(p.vel).multiplyScalar(0.12), life: p.kind === 'streak' ? 0.3 : 0.2, size: p.kind === 'streak' ? 0.13 : 0.1, color: p.color, stretch: 0.12 }); }
      if (p.spin) p.mesh.rotation.y += p.spin * dt;
      else if (p.vel.lengthSq() > 0.01) p.mesh.lookAt(_v1.copy(p.pos).add(p.vel));
    }
    // allies
    for (let i = this.allies.length - 1; i >= 0; i--) { const a = this.allies[i]; if (!a.dead) a.update(dt); if (a.dead) this.allies.splice(i, 1); }
    // time zones
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t -= dt;
      if (z.owner && !z.owner.dead) z.pos.copy(z.owner.pos);
      z.mesh.position.copy(z.pos); z.mesh.position.y += 1;
      const k = Math.min(1, z.t, (z.max - z.t) * 4);
      z.mesh.scale.setScalar(z.radius * Math.max(0.01, k));
      z.mesh.rotation.y += dt * 0.4;
      z.crystal.position.copy(z.pos).add(new THREE.Vector3(0, 3.2 + Math.sin(this.game.time * 3) * 0.2, 0)); z.crystal.rotation.y += dt * 2;
      if (z.t <= 0) { this.game.scene.remove(z.mesh); this.game.scene.remove(z.crystal); this.zones.splice(i, 1); }
    }
    // portal pairs
    for (let i = this.portalPairs.length - 1; i >= 0; i--) {
      const pp = this.portalPairs[i];
      pp.t -= dt;
      const open = Math.min(1, (pp.max - pp.t) * 3, pp.t * 2);
      pp.ma.userData.mat.uniforms.open.value = open; pp.mb.userData.mat.uniforms.open.value = open;
      const travellers = [...this.game.party.filter((p) => p.kind !== 'remote' && p.canAct), ...this.allies.filter((a) => a.kind === 'sporeling' && !a.dead)];
      for (const t of travellers) {
        const last = pp.cool.get(t) || -9;
        if (this.game.time - last < 1.2) continue;
        for (const [from, to, dir] of [[pp.a, pp.b, pp.dir], [pp.b, pp.a, -1]]) {
          if (Math.hypot(t.pos.x - from.x, t.pos.z - from.z) < 1.3) {
            const fwd = _v1.copy(pp.b).sub(pp.a).setY(0).normalize().multiplyScalar(dir === -1 ? -1.6 : 1.6);
            t.pos.copy(to).add(fwd); t.pos.y = this.game.world.heightAt(t.pos.x, t.pos.z);
            pp.cool.set(t, this.game.time);
            this.game.audio.play('portal', { pos: t.pos });
            this.game.fx.burst(t.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffa53a, 14, 5);
            break;
          }
        }
      }
      if (pp.t <= 0) { this.game.scene.remove(pp.ma); this.game.scene.remove(pp.mb); this.portalPairs.splice(i, 1); }
    }
    // melee arcs / flashes
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i]; a.t -= dt;
      a.mesh.material.opacity = Math.max(0, a.t / a.max) * 0.85;
      a.mesh.scale.setScalar(1 + (1 - a.t / a.max) * 0.15);
      if (a.t <= 0) { this.game.scene.remove(a.mesh); a.mesh.material.dispose(); this.arcs.splice(i, 1); }
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.t -= dt;
      f.m.userData.mat.uniforms.open.value = Math.max(0, Math.sin((f.t / f.max) * Math.PI));
      if (f.t <= 0) { this.game.scene.remove(f.m); this.flashes.splice(i, 1); }
    }
  }

  /* ---------------- area attacks ---------------- */
  explosion(pos, radius, dmg, team, opts = {}) {
    this.game.fx.explosion(pos.clone().add(new THREE.Vector3(0, 0.5, 0)), radius, opts.color || 0xffa040);
    this.game.audio.play(opts.sound || (opts.big ? 'neutrino' : 'explosion'), { pos });
    this.game.shake(Math.min(1.2, radius * 0.09) * (opts.big ? 1.6 : 1), pos);
    if (opts.cosmetic || dmg <= 0) return;
    for (const t of this.targetsOf(team)) {
      if (t.targetable === false) continue;
      _v1.copy(t.pos).sub(pos); const d = _v1.length();
      if (d > radius + t.radius) continue;
      const fall = 1 - 0.5 * Math.min(1, d / radius);
      const n = d > 0.01 ? _v1.setY(0).normalize() : _v1.set(0, 0, 0);
      this.applyDamage(t, dmg * fall, { source: opts.owner, knock: { x: n.x * 10, y: opts.knockUp ?? 8, z: n.z * 10 }, color: opts.color });
    }
    if (team === 'party' && !opts.cosmetic) for (const p of this.game.world.propsInRadius(pos, radius)) this.game.world.damageProp(p, dmg * 1.5);
  }
  meleeArc(owner, origin, yaw, range, arcDeg, dmg, opts = {}) {
    const half = (arcDeg * Math.PI) / 360;
    for (const t of this.targetsOf(owner.team)) {
      if (t.targetable === false) continue;
      _v1.copy(t.pos).sub(origin); _v1.y = 0;
      const d = _v1.length();
      if (d > range + t.radius) continue;
      if (arcDeg < 360 && d > 0.6 && Math.abs(angleDiff(yaw, Math.atan2(_v1.x, _v1.z))) > half) continue;
      const n = d > 0.01 ? _v1.divideScalar(d) : _v1.set(Math.sin(yaw), 0, Math.cos(yaw));
      this.applyDamage(t, dmg, { source: owner, crit: opts.crit, melee: true, heavy: (opts.knock || 3) > 8, color: opts.color, knock: { x: n.x * (opts.knock || 3), y: (opts.knock || 3) * 0.4, z: n.z * (opts.knock || 3) } });
      this.game.fx.sparks(t.center().clone(), opts.color || 0xffffff, 5, 6);
    }
    if (owner.team === 'party' && !opts.cosmetic) {
      for (const p of this.game.world.propsInRadius(origin, range)) {
        _v1.copy(p.pos).sub(origin);
        if (arcDeg >= 360 || Math.abs(angleDiff(yaw, Math.atan2(_v1.x, _v1.z))) < half + 0.3) this.game.world.damageProp(p, dmg);
      }
    }
    this.arcVisual(origin, yaw, range, arcDeg, opts.color || 0xffffff, opts.y ?? 1);
  }
  arcVisual(origin, yaw, range, arcDeg, color, y = 1) {
    const arc = Math.min(TAU, (arcDeg * Math.PI) / 180);
    const geo = new THREE.RingGeometry(range * 0.35, range, 40, 1, -Math.PI / 2 - arc / 2, arc);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    mesh.position.set(origin.x, origin.y + y, origin.z); mesh.rotation.y = yaw;
    this.game.scene.add(mesh);
    this.arcs.push({ mesh, t: 0.16, max: 0.16 });
  }
  /** Ray against opposing actors, solids and terrain. */
  hitscan(origin, dir, range, team, includeTerrainPoint = false) {
    let best = null;
    for (const t of this.targetsOf(team)) {
      if (t.targetable === false) continue;
      const c = t.center();
      _v1.copy(c).sub(origin);
      const along = _v1.dot(dir);
      if (along < 0 || along > range) continue;
      const perp2 = _v1.lengthSq() - along * along;
      const r = t.radius + 0.25 + (t.isBoss ? t.radius * 0.2 : 0);
      const halfH = t.height * 0.55;
      if (perp2 > Math.max(r, Math.min(halfH, r * 2.2)) ** 2) continue;
      if (!best || along < best.dist) best = { actor: t, dist: along, point: origin.clone().addScaledVector(dir, along) };
    }
    const solid = this.game.world.raycastSolids(origin, dir, best ? best.dist : range);
    if (solid && (!best || solid.t < best.dist)) best = { prop: solid.collider?.prop, dist: solid.t, point: origin.clone().addScaledVector(dir, solid.t) };
    const tt = this.game.world.raycastTerrain(origin, dir, best ? best.dist : range);
    if (tt != null && (!best || tt < best.dist)) best = { dist: tt, point: origin.clone().addScaledVector(dir, tt) };
    return best;
  }

  /* ---------------- summons & gadgets ---------------- */
  spawnSporelings(owner, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = owner.yaw + (i - (n - 1) / 2) * 0.9;
      const p = owner.pos.clone().add(new THREE.Vector3(Math.sin(a) * 1.8, 0, Math.cos(a) * 1.8));
      this.game.world.resolveCollision(p, 0.5); p.y = this.game.world.heightAt(p.x, p.z);
      this.allies.push(new SporelingAlly(this.game, owner, p, power));
    }
    this.game.say('Pop! Reporting for mischief!', { pos: owner.pos.clone().add(owner.forward(1.8)), height: 2.4 }, '#6fc8f2');
  }
  spawnTurret(owner, pos) { this.allies.push(new TurretAlly(this.game, owner, pos)); }
  spawnDecoy(owner, pos) { this.allies.push(new DecoyAlly(this.game, owner, pos)); }
  addTimeZone(owner, radius, dur) {
    const mesh = new THREE.Mesh(G.sphere(1, 48, 32), new THREE.MeshBasicMaterial({ color: 0xb18cff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    const crystal = buildGadgetModel('sand_dial'); crystal.scale.setScalar(2);
    this.game.scene.add(mesh); this.game.scene.add(crystal);
    this.zones.push({ owner, pos: owner.pos.clone(), radius, t: dur, max: dur, mesh, crystal });
    this.game.fx.ring(owner.pos.clone(), radius, 0xb18cff, 0.6);
  }
  openPortalPair(owner, a, b, dur = 8) {
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const mk = (p) => { const m = makePortal(1.3); m.position.copy(p); m.rotation.y = yaw; m.userData.mat.uniforms.open.value = 0; this.game.scene.add(m); return m; };
    this.portalPairs.push({ owner, a: a.clone(), b: b.clone(), t: dur, max: dur, ma: mk(a), mb: mk(b), cool: new Map([[owner, this.game.time]]), dir: 1 });
  }
  flashPortal(pos, yaw) {
    const m = makePortal(1.1); m.position.copy(pos); m.rotation.y = yaw; this.game.scene.add(m);
    this.flashes.push({ m, t: 0.45, max: 0.45 });
  }
  createBeam(color) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(G.cyl(0.05, 0.05, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const glow = new THREE.Mesh(G.cyl(0.14, 0.14, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.geometry.translate(0, 0.5, 0); glow.geometry.translate(0, 0.5, 0);
    core.geometry.rotateX(Math.PI / 2); glow.geometry.rotateX(Math.PI / 2);
    g.add(core, glow);
    this.game.scene.add(g); this.beams.add(g);
    return g;
  }
  updateBeam(beam, a, b) {
    beam.position.copy(a);
    const len = a.distanceTo(b);
    beam.lookAt(b);
    beam.scale.set(1 + Math.sin(this.game.time * 40) * 0.15, 1 + Math.sin(this.game.time * 40) * 0.15, len);
  }
  removeBeam(beam) { this.game.scene.remove(beam); this.beams.delete(beam); }
  createRope() {
    const m = new THREE.Mesh(G.cyl(0.03, 0.03, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6ad8 }));
    m.geometry.translate(0, 0.5, 0); m.geometry.rotateX(Math.PI / 2);
    this.game.scene.add(m); this.ropes.add(m); return m;
  }
  updateRope(m, a, b) { m.position.copy(a); m.lookAt(b); m.scale.set(1, 1, a.distanceTo(b)); }
  removeRope(m) { this.game.scene.remove(m); this.ropes.delete(m); }
}

function segmentHitsActor(a, b, r, t) {
  const cx = t.pos.x, cz = t.pos.z;
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let s = l2 > 1e-8 ? ((cx - a.x) * dx + (cz - a.z) * dz) / l2 : 0;
  s = clamp(s, 0, 1);
  const qx = a.x + dx * s, qz = a.z + dz * s, qy = a.y + (b.y - a.y) * s;
  const rr = r + t.radius;
  if ((qx - cx) ** 2 + (qz - cz) ** 2 > rr * rr) return false;
  const base = t.pos.y + (t.hoverBase || 0);
  return qy > base - 0.3 && qy < base + t.height + 0.3;
}

/* ----------------------------------------------------------------------------
 * AI bot party brain — produces the same action struct a human controller does
 * ------------------------------------------------------------------------- */
export class BotBrain {
  constructor(game, player) {
    this.game = game; this.p = player;
    this.target = null; this.retarget = 0; this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = 0;
    this.stuckT = 0; this.lastPos = new THREE.Vector3(); this.abilityT = 2 + Math.random() * 3;
    this.offset = new THREE.Vector3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8);
  }
  think(dt) {
    const g = this.game, p = this.p;
    const act = { move: { x: 0, z: 0 }, aimPoint: null, attack: false, jump: false, jumpHeld: false, dodge: false, special: false, alt: false, gadget: false, interactHeld: false, swap: 0, slot: null, aiming: false };
    if (!p.canAct) return act;
    this.retarget -= dt; this.strafeT -= dt; this.abilityT -= dt;
    const leader = g.localPlayer && g.localPlayer !== p && !g.localPlayer.dead ? g.localPlayer : null;
    let goal = null;
    // 1) revive downed teammates
    const downed = g.party.find((m) => m !== p && m.downed && !m.dead && m.pos.distanceTo(p.pos) < 45);
    if (downed) {
      goal = downed.pos;
      if (downed.pos.distanceTo(p.pos) < 2.2) act.interactHeld = true;
    }
    // 2) choose target
    if (this.retarget <= 0 || (this.target && !this.target.canAct)) {
      this.retarget = 0.6;
      const boss = g.enemies.boss && g.enemies.boss.active ? g.enemies.boss.mainActor() : null;
      this.target = boss && boss.pos.distanceTo(p.pos) < 45 ? boss : g.combat.nearestTarget(p.pos, 'party', 32);
    }
    const t = this.target && this.target.targetable !== false ? this.target : null;
    const w = p.weapon ? WEAPONS[p.weapon.id] : WEAPONS.plasma_pistol;
    const range = w.melee ? w.range * 0.75 : w.type === 'beam' ? 22 : 15;
    if (t) {
      const c = t.center();
      act.aimPoint = c.clone().addScaledVector(t.vel || _v1.set(0, 0, 0), w.speed ? c.distanceTo(p.pos) / w.speed : 0);
      act.aiming = true;
      const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z);
      if (!downed) {
        _v1.set(c.x - p.pos.x, 0, c.z - p.pos.z).normalize();
        const side = _v2.set(-_v1.z, 0, _v1.x).multiplyScalar(this.strafe);
        if (this.strafeT <= 0) { this.strafeT = 1.2 + Math.random() * 1.5; if (Math.random() < 0.4) this.strafe *= -1; }
        let fwd = d > range ? 1 : d < range * 0.55 ? -0.7 : 0;
        if (w.melee) fwd = d > range * 0.7 ? 1 : 0;
        act.move.x = _v1.x * fwd + side.x * 0.6; act.move.z = _v1.z * fwd + side.z * 0.6;
      }
      act.attack = d < range * 1.6 + (w.melee ? 0 : 8);
      if (w.type === 'bomb' && d < 8) act.attack = false;
      if (this.abilityT <= 0) {
        this.abilityT = 3 + Math.random() * 4;
        const near = g.combat.targetsOf('party').filter((e) => e.pos.distanceTo(p.pos) < 12).length;
        if (near >= 2 || t.isBoss) { if (p.cd.special <= 0) act.special = true; else if (p.cd.alt <= 0 && p.def.alt.id !== 'grapple') act.alt = true; else if (p.gadget && p.cd.gadget <= 0) act.gadget = true; }
        if (p.hp < p.stats.maxHp * 0.35 && p.def.alt.id === 'flask' && p.cd.alt <= 0) act.alt = true;
      }
    } else {
      act.aimPoint = p.pos.clone().add(p.forward(10)).add(_v1.set(0, 1.2, 0));
    }
    // 3) follow the leader / goal
    if (!goal && leader) {
      const want = _v3.copy(leader.pos).add(this.offset);
      if (want.distanceTo(p.pos) > (t ? 20 : 6)) goal = want;
    }
    if (goal) {
      _v1.set(goal.x - p.pos.x, 0, goal.z - p.pos.z);
      const d = _v1.length();
      if (d > 1.5) { act.move.x = _v1.x / d; act.move.z = _v1.z / d; }
      if (d > 40 && p.cd.dodge <= 0) act.dodge = true;
    }
    // 4) avoid telegraphed attacks + hop shockwaves
    for (const tg of g.enemies.telegraphs) {
      if (tg.contains && tg.contains(p.pos)) {
        _v1.copy(p.pos).sub(tg.center || tg.pos).setY(0);
        if (_v1.lengthSq() < 0.01) _v1.set(Math.random() - 0.5, 0, Math.random() - 0.5);
        _v1.normalize(); act.move.x = _v1.x; act.move.z = _v1.z;
        if (tg.t < 0.35 && p.cd.dodge <= 0) act.dodge = true;
      }
    }
    for (const sw of g.enemies.shockwaves) {
      const d = Math.hypot(p.pos.x - sw.pos.x, p.pos.z - sw.pos.z);
      if (d > sw.r - 0.4 && d - sw.r < 2.4 && p.onGround) act.jump = true;
    }
    // 5) unstick
    if (p.pos.distanceTo(this.lastPos) < dt * 1.5 && (act.move.x || act.move.z)) { this.stuckT += dt; if (this.stuckT > 0.6) { act.jump = true; this.strafe *= -1; this.stuckT = 0; } }
    else this.stuckT = 0;
    this.lastPos.copy(p.pos);
    const ml = Math.hypot(act.move.x, act.move.z); if (ml > 1) { act.move.x /= ml; act.move.z /= ml; }
    return act;
  }
}
