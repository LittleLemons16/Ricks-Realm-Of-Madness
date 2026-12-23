// =============================================================================
// cast.js — hands out the sculpted models: heroes, enemies, bosses, helpers,
// weapons, gadgets and armour, and keeps them alive between animations
// (blinking, coat tails, wings, springy bits, detail level by distance).
// =============================================================================
import * as THREE from 'three';
import { makeRig, makeStatic, hasModel, lodFor } from './assets.js';
import { clamp, damp } from './models.js';

/* Game ids on the left, sculpts in models/models.bin on the right. */
const CREW = { rick: 'wren', morty: 'tumbler', summer: 'kestra', birdperson: 'ossian', squanchy: 'tarn', poopybutthole: 'barnaby' };
const FOES = { gromflomite: 'foe_brinewarden', cronenberg: 'foe_bogmaw', gear: 'foe_kilnling', gazorpazorpian: 'foe_hoarfang', meeseeks: 'foe_sporeling' };
const BOSSES = { tammy: 'boss_brine', phoenixperson: 'crew_ossian_ember', zeep: 'boss_grinder', devil: 'boss_auctioneer', evilmorty: 'crew_tumbler_null', cromulon: 'boss_carillon' };
const GUNS = { neutrino_bomb: 'starfall_bomb', particle_beam: 'prism_bracer', snake_holster: 'serpent_launcher', portal_katana: 'rift_katana', plumbus_launcher: 'gourd_launcher', portal_gun: 'rift_compass' };
const GADGETS = { meeseeks_box: 'spore_jar', portal_gun: 'rift_compass', time_crystal: 'sand_dial', plumbus: 'lucky_gourd' };
const ARMOUR = { purge_suit: 'thorn', cyber_rick: 'clockwork', federation: 'tide', cromulon_mask: 'bell_mask' };

const rigOf = (id, fallback) => {
  const rig = makeRig(hasModel(id) ? id : fallback), h = rig.dims.height, sims = [];
  for (const b of Object.values(rig.bones)) if (b.userData.sim) sims.push(b);
  rig.sims = sims; rig.extras = [];
  // one generous sphere per mesh, so a waving arm at the edge of the screen never pops out of view
  for (const m of rig.meshes) { m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h * 0.5, 0), Math.max(h * 0.85, m.geometry.boundingSphere.radius * 1.35)); m.frustumCulled = true; }
  return rig;
};
export const CHARACTER_IDS = Object.keys(CREW);
export const buildCharacter = (id) => rigOf('crew_' + (CREW[id] || CREW.rick), 'crew_wren');
export const buildEnemy = (type) => rigOf(FOES[type] || FOES.gromflomite, FOES.gromflomite);
export const buildBoss = (type) => Object.assign(rigOf(BOSSES[type] || BOSSES.tammy, BOSSES.tammy), { near: 3 }); // stays sharp for its introduction
export const buildHelper = () => rigOf('crew_sporeling', 'crew_sporeling');
export const buildTurret = () => rigOf('thing_turret', 'thing_turret');
export const buildCar = () => makeStatic('thing_buggy');
export const buildGadgetModel = (id) => makeStatic('gadget_' + (GADGETS[id] || GADGETS.plumbus));
export const buildWeapon = (id) => { const k = 'gun_' + (GUNS[id] || id); return makeStatic(hasModel(k) ? k : 'gun_plasma_pistol'); };
/** Armour is sculpted once on a standard body, then fitted to each hero's proportions. */
export function buildArmor(id, dims) {
  const parts = {}, set = 'armor_' + ARMOUR[id] + '_';
  for (const bone of ['torso', 'shoulderR', 'head']) {
    if (!hasModel(set + bone)) continue;
    const m = makeStatic(set + bone), d = m.userData.dims, w = dims.torsoR / d.tr, t = dims.torsoLen / d.tl, h = dims.headR / d.hr;
    if (bone === 'torso') m.scale.set(w, t, w); else m.scale.setScalar(bone === 'head' ? h : (w + t) / 2);
    if (bone === 'head' && dims.hc) m.position.set(dims.hc[0], dims.hc[1] - 0.25 * h, dims.hc[2]);
    parts[bone] = m;
  }
  return parts;
}

/* ----------------------------------------------------------------------------
 * Life: called once a frame for every rig on screen
 * ------------------------------------------------------------------------- */
/** Where the camera is; the game updates it every frame so distant models can use a lighter mesh. */
export const viewer = new THREE.Vector3(1e9, 0, 0);
const _p = new THREE.Vector3(), _q = new THREE.Vector3();
export function blinkRig(rig, t, seed = 0) {
  const b = rig.bones, dt = clamp(t - (rig._t ?? t), 0, 0.05); rig._t = t;
  if (b.lids) {
    seed = Number.isFinite(+seed) ? Math.abs(+seed) : String(seed).length;
    const ph = (t + seed * 1.37) % (3.1 + (seed % 7) * 0.37);
    b.lids.rotation.x = ph < 0.15 ? (1 - Math.abs(ph / 0.075 - 1)) * 1.05 : 0;
  }
  const M = rig.root.matrixWorld.elements; _p.set(M[12], M[13], M[14]);
  const scale = Math.hypot(M[4], M[5], M[6]) || 1, l = viewer.x > 1e8 ? 0 : lodFor(_p.distanceTo(viewer), Math.max(1, (rig.dims.height * scale) / 2) * (rig.near || 1));
  if (l !== rig.lod) { rig.setLod(l); for (const x of rig.extras) x.userData.setLod(l); }
  if (rig.sims?.length && dt > 0) simulate(rig, b, t, dt, M, scale);
}
/** Coat tails follow the legs, hair and stalks trail behind movement, wings fold and beat, drills spin. */
function simulate(rig, b, t, dt, M, scale) {
  const s = rig._s ||= { p: _p.clone(), f: 0, r: 0, u: 0, yaw: Math.atan2(M[8], M[10]), w: 0, fly: 0 };
  _q.copy(_p).sub(s.p); s.p.copy(_p);
  if (_q.lengthSq() > 9) _q.set(0, 0, 0); // teleported: nothing should whip around
  const yaw = Math.atan2(M[8], M[10]), k = 1 / (dt * scale); let dy = yaw - s.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2; s.yaw = yaw;
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  s.f = damp(s.f, clamp((_q.x * fx + _q.z * fz) * k, -14, 14), 10, dt); s.r = damp(s.r, clamp((_q.x * fz - _q.z * fx) * k, -14, 14), 10, dt);
  s.u = damp(s.u, clamp(_q.y * k, -12, 12), 12, dt); s.w = damp(s.w, clamp(dy / dt, -9, 9), 10, dt);
  const sp = Math.hypot(s.f, s.r);
  for (const n of rig.sims) {
    const c = n.userData.sim, r = n.rotation, rest = n.userData.rest.rot;
    if (c.follow) {
      const L = b.legL.rotation.x, R = b.legR.rotation.x, fall = Math.max(0, -s.u) * 0.05, side = c.follow === 'legL' ? 1 : -1;
      const want = c.follow === 'back' ? Math.max(L, R, 0) * c.k + Math.max(0, s.f) * 0.045 + fall : (c.follow === 'legL' ? L : R) * c.k + Math.max(0, s.f) * 0.02 + fall * 0.3;
      const flap = Math.sin(t * 9 + n.position.x * 20) * 0.012 * sp;
      r.x = damp(r.x, rest.x + clamp(want + flap, -c.max, c.max), 13, dt);
      if (c.follow !== 'back') r.z = damp(r.z, rest.z + side * (0.02 + fall * 0.4), 10, dt); else r.y = damp(r.y, rest.y - clamp(s.w * 0.04, -0.3, 0.3), 8, dt);
    } else if (c.spring) {
      const hang = n.name === 'tail' ? 1 : -1, v = n.userData.v ||= { x: 0, z: 0, ox: 0, oz: 0 };
      const tx = hang * c.k * (s.f * 0.05 - s.u * 0.045 * hang) + Math.sin(t * 13 + n.id) * 0.006 * sp * c.k, tz = c.k * (-hang * s.r * 0.05 + (hang > 0 ? s.w * 0.07 : 0));
      v.x += ((clamp(tx, -c.max, c.max) - v.ox) * 120 - v.x * 9) * dt; v.z += ((clamp(tz, -c.max, c.max) - v.oz) * 120 - v.z * 9) * dt;
      v.ox = clamp(v.ox + v.x * dt, -c.max, c.max); v.oz = clamp(v.oz + v.z * dt, -c.max, c.max);
      r.x = rest.x + v.ox; r.z = rest.z + v.oz;
    } else if (c.wing) {
      s.fly = damp(s.fly, Math.abs(b.armL.rotation.z) > 0.55 && b.armL.rotation.x > -2 ? 1 : 0, 7, dt);
      const beat = Math.sin(t * (4 + s.fly * 7)), open = s.fly;
      r.y = rest.y + c.wing * (0.62 * (1 - open) + 0.02 * beat + open * (0.10 + beat * 0.34)); r.z = rest.z + c.wing * open * (0.16 + beat * 0.22); r.x = rest.x + clamp(s.f, 0, 10) * 0.02;
    } else if (c.spin) r[c.axis || 'z'] += c.spin * dt;
  }
}
