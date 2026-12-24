// =============================================================================
// enemies.js — AI enemy waves (Brinewardens, Bogmaws, Kilnlings,
// Hoarfangs, Feral Sporelings) and multi-phase realm bosses
// with telegraphed attacks, health bars, shockwaves and the Carillon rhythm phase.
// =============================================================================
import * as THREE from 'three';
import { G, makeRng, clamp, lerp, damp, dampAngle, angleDiff, TAU } from './models.js';
import { buildEnemy, blinkRig, buildBoss } from './cast.js';

export const ENEMY_TYPES = {
  brinewarden: { name: 'Brinewarden', hp: 42, speed: 4.6, dmg: 9, ai: 'ranged', radius: 0.5, range: 16, rate: 1.5, projSpeed: 30, color: 0xff3a5a, drops: { glints: [3, 7], health: 0.12, parts: 0.15 } },
  bogmaw: { name: 'Bogmaw', hp: 105, speed: 3.0, dmg: 18, ai: 'melee', radius: 0.95, range: 2.5, rate: 1.4, windup: 0.55, drops: { glints: [5, 10], health: 0.25, parts: 0.1 } },
  kilnling: { name: 'Kilnling', hp: 66, speed: 3.7, dmg: 12, ai: 'thrower', radius: 0.55, range: 13, rate: 1.9, projSpeed: 18, color: 0xb8a070, drops: { glints: [4, 8], parts: 0.5 } },
  hoarfang: { name: 'Hoarfang', hp: 135, speed: 5.4, dmg: 22, ai: 'brute', radius: 0.85, range: 2.9, rate: 1.3, windup: 0.45, drops: { glints: [7, 14], health: 0.2, parts: 0.2 } },
  sporeling: { name: 'Feral Sporeling', hp: 28, speed: 7.2, dmg: 7, ai: 'swarm', radius: 0.45, range: 1.8, rate: 0.75, windup: 0.2, drops: { glints: [1, 4], health: 0.06 } },
};
// tougher variants that appear in later chapters / deeper runs (they reuse the base rigs at a bigger scale)
Object.assign(ENEMY_TYPES, {
  brinewarden_cmdr: { name: 'Brinewarden Commander', rig: 'brinewarden', scale: 1.25, hp: 110, speed: 4.8, dmg: 13, ai: 'ranged', radius: 0.6, range: 20, rate: 0.9, projSpeed: 38, color: 0xffb030, tint: 0xffc860, late: 1, drops: { glints: [8, 16], health: 0.18, parts: 0.3 } },
  bogmaw_titan: { name: 'Bogmaw Elder', rig: 'bogmaw', scale: 1.45, hp: 300, speed: 3.2, dmg: 30, ai: 'melee', radius: 1.2, range: 3.2, rate: 1.5, windup: 0.6, tint: 0xc8a0ff, late: 2, drops: { glints: [14, 26], health: 0.3, parts: 0.25 } },
  kilnling_sapper: { name: 'Kilnling Sapper', rig: 'kilnling', scale: 1.15, hp: 90, speed: 4.6, dmg: 22, ai: 'thrower', radius: 0.6, range: 11, rate: 1.4, projSpeed: 14, color: 0xff7a30, tint: 0xff9060, late: 1, drops: { glints: [9, 16], parts: 0.7 } },
  hoarfang_champ: { name: 'Hoarfang Chieftain', rig: 'hoarfang', scale: 1.3, hp: 260, speed: 5.8, dmg: 34, ai: 'brute', radius: 1.0, range: 3.3, rate: 1.15, windup: 0.4, tint: 0x80c8ff, late: 2, drops: { glints: [16, 28], health: 0.25, parts: 0.35 } },
  sporeling_frenzy: { name: 'Sporeling Swarm', rig: 'sporeling', scale: 1.1, hp: 45, speed: 9, dmg: 10, ai: 'swarm', radius: 0.5, range: 1.9, rate: 0.6, windup: 0.15, tint: 0xff80c0, late: 1, drops: { glints: [3, 7], health: 0.1 } },
});
// the residents of the Lost Post; they only turn up there (post: true)
Object.assign(ENEMY_TYPES, {
  foldling: { name: 'Foldling', hp: 38, speed: 7.4, dmg: 9, ai: 'swarm', radius: 0.45, range: 2.0, rate: 0.8, windup: 0.22, post: true, lines: ['Do not bend!', 'Par avion!', 'You never wrote back!'], drops: { glints: [2, 5], health: 0.08 } },
  mislaid: { name: 'Mislaid Parcel', hp: 150, speed: 4.6, dmg: 22, ai: 'brute', radius: 0.8, range: 2.6, rate: 1.4, windup: 0.5, post: true, lines: ['This way up!', 'FRAGILE!', 'Sorry we missed you!'], drops: { glints: [8, 15], health: 0.2, parts: 0.5 } },
  blotter: { name: 'Blotter', hp: 74, speed: 4.0, dmg: 13, ai: 'thrower', radius: 0.55, range: 14, rate: 1.7, projSpeed: 19, proj: 'ink', color: 0x5a5af0, post: true, drops: { glints: [4, 9], parts: 0.3, health: 0.1 } },
  foldling_express: { name: 'Express Foldling', rig: 'foldling', scale: 1.3, hp: 70, speed: 9.4, dmg: 13, ai: 'swarm', radius: 0.55, range: 2.2, rate: 0.6, windup: 0.16, tint: 0xffb0b0, late: 1, post: true, lines: ['Next day, guaranteed!', 'Express!'], drops: { glints: [5, 10], health: 0.1 } },
  mislaid_heavy: { name: 'Oversize Parcel', rig: 'mislaid', scale: 1.4, hp: 320, speed: 4.4, dmg: 33, ai: 'brute', radius: 1.1, range: 3.3, rate: 1.4, windup: 0.55, tint: 0xffd890, late: 2, post: true, lines: ['Two person lift!', 'Heavy goods!'], drops: { glints: [16, 28], health: 0.3, parts: 0.7 } },
});
export const ENEMY_IDS = Object.keys(ENEMY_TYPES);

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
let _eid = 1;

/* ----------------------------------------------------------------------------
 * Telegraphs — ground decals that fill up before an attack lands
 * ------------------------------------------------------------------------- */
const TELE_FILL = new THREE.MeshBasicMaterial({ color: 0xff2a3a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
class Telegraph {
  constructor(mgr, o) {
    this.mgr = mgr; this.o = o; this.t = o.delay; this.max = o.delay; this.cosmetic = !!o.cosmetic;
    const color = o.color ?? 0xff2a3a;
    this.group = new THREE.Group();
    const y = mgr.game.world.heightAt(o.pos.x, o.pos.z) + 0.08;
    if (o.shape === 'circle') {
      this.pos = o.pos.clone(); this.center = this.pos;
      const outline = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      this.fill = new THREE.Mesh(new THREE.CircleGeometry(1, 64), TELE_FILL.clone()); this.fill.material.color.set(color);
      for (const m of [outline, this.fill]) { m.rotation.x = -Math.PI / 2; this.group.add(m); }
      this.group.scale.setScalar(o.r);
      this.group.position.set(o.pos.x, y, o.pos.z);
    } else {
      this.pos = o.pos.clone(); this.dir = o.dir.clone().setY(0).normalize();
      this.center = this.pos.clone().addScaledVector(this.dir, o.len / 2);
      const outline = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
      this.fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), TELE_FILL.clone()); this.fill.material.color.set(color);
      this.fill.geometry.translate(0, 0.5, 0); outline.geometry.translate(0, 0.5, 0);
      for (const m of [outline, this.fill]) { m.rotation.x = -Math.PI / 2; this.group.add(m); }
      outline.scale.set(o.width, o.len, 1);
      this.group.position.set(o.pos.x, y + 0.02, o.pos.z);
      this.group.rotation.y = Math.atan2(this.dir.x, this.dir.z) + Math.PI;
      this.group.rotation.order = 'YXZ';
    }
    mgr.game.scene.add(this.group);
  }
  contains(p) {
    const o = this.o;
    if (o.shape === 'circle') return Math.hypot(p.x - o.pos.x, p.z - o.pos.z) < o.r + 0.4;
    _v1.copy(p).sub(this.pos).setY(0);
    const along = _v1.dot(this.dir);
    if (along < -0.5 || along > o.len + 0.5) return false;
    return Math.abs(_v1.x * this.dir.z - _v1.z * this.dir.x) < o.width / 2 + 0.4;
  }
  update(dt) {
    this.t -= dt;
    const k = 1 - Math.max(0, this.t) / this.max;
    if (this.o.shape === 'circle') this.fill.scale.setScalar(Math.max(0.01, k));
    else this.fill.scale.set(this.o.width, Math.max(0.01, this.o.len * k), 1);
    this.fill.material.opacity = 0.25 + k * 0.35 + (k > 0.85 ? Math.sin(this.t * 60) * 0.15 : 0);
    if (this.t <= 0) { this.fire(); return true; }
    return false;
  }
  fire() {
    const o = this.o, game = this.mgr.game;
    if (o.onFire) o.onFire(this);
    if (!this.cosmetic && o.dmg) {
      for (const t of game.combat.targetsOf('enemy')) if (t.targetable !== false && this.contains(t.pos)) game.combat.applyDamage(t, o.dmg, { source: o.source, knock: { x: 0, y: o.knockUp ?? 6, z: 0 } });
    }
    const fxp = this.center.clone(); fxp.y = game.world.heightAt(fxp.x, fxp.z) + 0.4;
    if (o.shape === 'circle') { game.fx.explosion(fxp, o.r, o.color ?? 0xff5a2a); }
    else { for (let i = 0; i <= 6; i++) game.fx.burst(this.pos.clone().addScaledVector(this.dir, (o.len * i) / 6).setY(fxp.y), o.color ?? 0xff5a2a, 6, 5, 1.2); game.audio.play('explosion', { pos: fxp, vol: 0.6 }); }
    this.dispose();
  }
  dispose() { this.mgr.game.scene.remove(this.group); this.group.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); }
}

/** Expanding ground ring that must be jumped over (stomps, Carillon beats). */
class Shockwave {
  constructor(mgr, o) {
    this.mgr = mgr; this.pos = o.pos.clone(); this.r = o.r0 ?? 1; this.speed = o.speed ?? 12; this.maxR = o.maxR ?? 30;
    this.dmg = o.dmg ?? 15; this.width = o.width ?? 1.0; this.cosmetic = !!o.cosmetic; this.hit = new Set(); this.source = o.source;
    const color = o.color ?? 0xffd040;
    this.mesh = new THREE.Mesh(G.cyl(1, 1, 0.9, 96, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.mesh.position.copy(this.pos); this.mesh.position.y = mgr.game.world.heightAt(this.pos.x, this.pos.z) + 0.45;
    mgr.game.scene.add(this.mesh);
  }
  update(dt) {
    this.r += this.speed * dt;
    this.mesh.scale.set(this.r, 1, this.r);
    this.mesh.material.opacity = 0.65 * (1 - this.r / this.maxR) + 0.1;
    if (!this.cosmetic) {
      const world = this.mgr.game.world;
      for (const t of this.mgr.game.combat.targetsOf('enemy')) {
        if (t.targetable === false || this.hit.has(t)) continue;
        const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
        if (Math.abs(d - this.r) > this.width * 0.5 + (t.radius || 0.4)) continue;
        if (t.pos.y - world.heightAt(t.pos.x, t.pos.z) > 0.75) continue; // jumped over it
        this.hit.add(t);
        this.mgr.game.combat.applyDamage(t, this.dmg, { source: this.source, knock: { x: (t.pos.x - this.pos.x) / (d || 1) * 8, y: 7, z: (t.pos.z - this.pos.z) / (d || 1) * 8 } });
        if (this.mgr.onShockHit) this.mgr.onShockHit(t);
      }
    }
    if (this.r >= this.maxR) { this.mgr.game.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); return true; }
    return false;
  }
}

/** Rotating laser beam (eye beams, mech lasers). */
class Sweep {
  constructor(mgr, o) {
    Object.assign(this, { mgr, part: o.part, a: o.from, to: o.to, dur: o.dur, t: o.dur, len: o.len ?? 34, dps: o.dps ?? 30, width: o.width ?? 1.2, yOff: o.yOff ?? 1.5, offset: o.offset || new THREE.Vector3(), cosmetic: !!o.cosmetic, source: o.source, tick: 0 });
    const color = o.color ?? 0xff3040;
    this.mesh = new THREE.Group();
    const core = new THREE.Mesh(G.cyl(0.18, 0.18, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const glow = new THREE.Mesh(G.cyl(0.55, 0.55, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    for (const m of [core, glow]) { m.geometry.translate(0, 0.5, 0); m.geometry.rotateX(Math.PI / 2); this.mesh.add(m); }
    mgr.game.scene.add(this.mesh);
  }
  origin() { return _v2.copy(this.part.pos).add(this.offset).setY(this.part.pos.y + this.yOff); }
  update(dt) {
    this.t -= dt;
    const k = 1 - this.t / this.dur;
    const ang = lerp(this.a, this.to, k);
    const o = this.origin().clone();
    const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang));
    const world = this.mgr.game.world;
    const end = o.clone().addScaledVector(dir, this.len);
    end.y = world.heightAt(end.x, end.z) + 0.8;
    this.mesh.position.copy(o); this.mesh.lookAt(end);
    const L = o.distanceTo(end);
    this.mesh.scale.set(1, 1, L);
    if (Math.random() < 0.6) this.mgr.game.fx.sparks(end, 0xff8040, 2, 5);
    this.tick -= dt;
    if (!this.cosmetic && this.tick <= 0) {
      this.tick = 0.15;
      const seg = end.clone().sub(o);
      for (const t of this.mgr.game.combat.targetsOf('enemy')) {
        if (t.targetable === false) continue;
        _v1.copy(t.pos).sub(o);
        const s = clamp(_v1.dot(seg) / seg.lengthSq(), 0, 1);
        const q = o.clone().addScaledVector(seg, s);
        if (Math.hypot(t.pos.x - q.x, t.pos.z - q.z) < this.width + t.radius && Math.abs(t.pos.y + 1 - q.y) < 2.2) this.mgr.game.combat.applyDamage(t, this.dps * 0.15, { source: this.source });
      }
    }
    if (this.t <= 0) { this.mgr.game.scene.remove(this.mesh); return true; }
    return false;
  }
}

/* ----------------------------------------------------------------------------
 * Enemy
 * ------------------------------------------------------------------------- */
export class Enemy {
  constructor(game, type, pos, opts = {}) {
    this.game = game;
    this.id = opts.id ?? _eid++;
    this.type = type; this.def = ENEMY_TYPES[type];
    this.team = 'enemy'; this.isPuppet = !!opts.puppet; this.elite = !!opts.elite;
    this.rig = buildEnemy(this.def.rig || type);
    this.root = this.rig.root;
    if (this.def.tint && this.rig.material?.color) this.rig.material.color.setHex(this.def.tint);
    this.baseScale = (this.elite ? 1.3 : 1) * (type === 'bogmaw' ? 1.15 : 1) * (this.def.scale || 1) * (game.fun.mods.scale || 1);
    this.root.scale.setScalar(this.baseScale);
    game.scene.add(this.root);
    this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.knock = new THREE.Vector3(); this.yaw = Math.random() * TAU;
    this.radius = this.def.radius * this.baseScale; this.height = this.rig.dims.height * this.baseScale;
    const m = game.difficulty();
    this.maxHp = Math.round(this.def.hp * m.hp * (this.elite ? 2.4 : 1) * (game.fun.mods.hp || 1)); this.hp = this.maxHp;
    this.dmg = this.def.dmg * m.dmg * (this.elite ? 1.4 : 1);
    this.st = { freezeAcc: 0, frozenT: 0, shrinkT: 0, poisonT: 0, poisonDps: 0, stunT: 0, distractedT: 0, vulnT: 0 };
    this.state = 'idle'; this.stateT = 0; this.attackCd = 1 + Math.random(); this.leapCd = 2;
    this.aggro = !!opts.aggro; this.camp = opts.camp || null; this.target = null; this.retarget = 0;
    this.wander = new THREE.Vector3(); this.wanderT = 0; this.phase = Math.random() * 6; this.flashT = 0;
    this.net = { pos: this.pos.clone(), yaw: 0, t: 0, flags: 0 };
    this._c = new THREE.Vector3();
    if (!this.isPuppet) game.fx.burst(this.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffa53a, 14, 5);
    this.syncRoot();
  }
  get canAct() { return this.hp > 0; }
  get targetable() { return this.hp > 0; }
  center() { return this._c.set(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z); }
  applyStatus(kind, t) {
    if (kind === 'distracted') { this.st.distractedT = t; if (Math.random() < 0.4) this.game.say('?', { pos: this.pos.clone(), height: this.height + 0.4 }, '#ffd040'); }
    else if (kind === 'vuln') this.st.vulnT = t;
    else if (kind === 'stun') this.st.stunT = t;
  }
  takeDamage(amount, opts = {}) {
    if (this.hp <= 0) return 0;
    let a = amount;
    if (this.st.shrinkT > 0) a *= 1.5;
    if (this.st.vulnT > 0) a *= 1.3;
    if (this.st.frozenT > 0) a *= 1.2;
    this.hp -= a;
    this.flashT = 0.12; this.aggro = true;
    if (opts.source && opts.source.team === 'party' && Math.random() < 0.35 && opts.source.targetable !== false) this.target = opts.source;
    if (opts.freeze) { this.st.freezeAcc += opts.freeze; if (this.st.freezeAcc >= 1) { this.st.freezeAcc = 0; this.st.frozenT = 2.3; this.game.fx.burst(this.center().clone(), 0x8fe9ff, 16, 4); this.game.audio.play('freeze', { pos: this.pos }); } }
    if (opts.shrink) { if (this.st.shrinkT <= 0) this.game.audio.play('shrink', { pos: this.pos }); this.st.shrinkT = opts.shrink; }
    if (opts.poison) { this.st.poisonT = opts.poison.t; this.st.poisonDps = opts.poison.dps; }
    if (opts.stun) this.st.stunT = Math.max(this.st.stunT, opts.stun);
    if (opts.knock && Number.isFinite(opts.knock.x) && Number.isFinite(opts.knock.z)) { const k = 1 / this.baseScale / (this.type === 'bogmaw' ? 1.5 : 1); this.knock.x += opts.knock.x * k; this.knock.z += opts.knock.z * k; this.vel.y = Math.max(this.vel.y, (opts.knock.y || 0) * k); }
    if (!opts.silent) this.game.damageNumber(this.center(), Math.round(a), { crit: opts.crit, color: opts.color });
    if (this.hp <= 0) { this.hp = 0; this.game.enemies.onEnemyDeath(this, opts.source); }
    return a;
  }
  pickTarget() {
    let best = null, bs = Infinity;
    for (const c of this.game.combat.targetsOf('enemy')) {
      if (c.targetable === false) continue;
      const s = c.pos.distanceTo(this.pos) - (c.priority || 0);
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }
  update(dt) {
    this.flashT -= dt;
    if (this.isPuppet) { this.updatePuppet(dt); this.animate(dt, 1); return; }
    const st = this.st;
    for (const k of ['frozenT', 'shrinkT', 'poisonT', 'stunT', 'distractedT', 'vulnT']) if (st[k] > 0) st[k] -= dt;
    if (st.poisonT > 0) { this.poisonTick = (this.poisonTick || 0) - dt; if (this.poisonTick <= 0) { this.poisonTick = 0.5; this.takeDamage(st.poisonDps * 0.5, { color: 0x6ee06e }); if (this.hp <= 0) return; } }
    let ts = this.game.combat.timeScaleAt(this.pos);
    if (st.frozenT > 0) ts = 0;
    else if (st.freezeAcc > 0) { ts *= 1 - st.freezeAcc * 0.5; st.freezeAcc = Math.max(0, st.freezeAcc - dt * 0.25); }
    const sdt = dt * ts;
    this.stateT -= sdt; this.attackCd -= sdt; this.leapCd -= sdt; this.retarget -= dt; this.wanderT -= dt;

    let mx = 0, mz = 0;
    if (st.stunT <= 0 && st.distractedT <= 0 && ts > 0) {
      if (!this.aggro) {
        const near = this.pickTarget();
        if (near && near.pos.distanceTo(this.pos) < 24) this.aggro = true;
        if (this.wanderT <= 0) { this.wanderT = 2 + Math.random() * 3; const a = Math.random() * TAU; this.wander.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.random() < 0.3 ? 0 : 0.4); }
        mx = this.wander.x; mz = this.wander.z;
      } else {
        if (this.retarget <= 0 || !this.target || this.target.targetable === false) { this.target = this.pickTarget(); this.retarget = 1.2; }
        const r = this.think(sdt);
        mx = r.x; mz = r.z;
      }
    } else if (st.distractedT > 0) this.yaw += dt * 3;
    // separation
    for (const o of this.game.enemies.list) {
      if (o === this) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
      const rr = this.radius + o.radius + 0.3;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); mx += (dx / d) * 0.6; mz += (dz / d) * 0.6; }
    }
    const shrink = st.shrinkT > 0 ? 0.85 : 1;
    const spd = this.def.speed * shrink * (this.elite ? 1.1 : 1) * (this.game.fun.mods.speed || 1);
    if (this.state !== 'leap') {
      this.vel.x = damp(this.vel.x, mx * spd, 8, sdt);
      this.vel.z = damp(this.vel.z, mz * spd, 8, sdt);
    }
    this.knock.multiplyScalar(Math.exp(-5 * dt));
    this.vel.y -= 24 * sdt;
    this.pos.x += (this.vel.x * sdt + this.knock.x * dt); this.pos.z += (this.vel.z * sdt + this.knock.z * dt); this.pos.y += this.vel.y * (this.state === 'leap' ? sdt : dt);
    const ground = this.game.world.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= ground) { this.pos.y = ground; this.vel.y = 0; if (this.state === 'leap') this.landLeap(); }
    this.game.world.resolveCollision(this.pos, this.radius);
    if (mx * mx + mz * mz > 0.01 && this.state !== 'windup') this.yaw = dampAngle(this.yaw, Math.atan2(mx, mz), 8, sdt);
    this.animate(dt, ts);
    this.syncRoot();
  }
  faceTarget(dt) { if (this.target) this.yaw = dampAngle(this.yaw, Math.atan2(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z), 12, dt); }
  think(dt) {
    const t = this.target, d = this.def;
    if (!t) return { x: 0, z: 0 };
    _v1.set(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z);
    const dist = _v1.length() || 0.001;
    const dir = _v1.divideScalar(dist);
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(Math.sin(this.game.time * 0.7 + this.id) > 0 ? 1 : -1);
    const out = { x: 0, z: 0 };
    if (this.state === 'windup') {
      this.faceTarget(dt);
      if (this.stateT <= 0) this.strike();
      return out;
    }
    if (this.state === 'recover') { if (this.stateT <= 0) this.state = 'chase'; return out; }
    if (this.state === 'leap') return out;
    this.state = 'chase';
    switch (d.ai) {
      case 'ranged': {
        if (dist > d.range) { out.x = dir.x; out.z = dir.z; }
        else if (dist < 8) { out.x = -dir.x * 0.8 + side.x * 0.5; out.z = -dir.z * 0.8 + side.z * 0.5; }
        else { out.x = side.x * 0.7; out.z = side.z * 0.7; }
        if (dist < d.range + 4 && this.attackCd <= 0) { this.attackCd = d.rate * (0.8 + Math.random() * 0.4); this.shoot(); }
        break;
      }
      case 'thrower': {
        if (dist < 3.2 && this.attackCd <= 0) { this.beginWindup(0.35); break; }
        if (dist > d.range) { out.x = dir.x; out.z = dir.z; } else if (dist < 6) { out.x = -dir.x; out.z = -dir.z; } else { out.x = side.x * 0.5; out.z = side.z * 0.5; }
        if (dist < d.range + 2 && this.attackCd <= 0) { this.attackCd = d.rate * (0.8 + Math.random() * 0.4); this.throwGear(); }
        break;
      }
      case 'brute':
        if (this.leapCd <= 0 && dist > 6 && dist < 14) { this.beginLeap(); break; }
        // falls through to melee behaviour
      case 'melee':
      case 'swarm':
        if (dist > d.range * 0.85 + t.radius) { out.x = dir.x + (d.ai === 'swarm' ? Math.sin(this.game.time * 5 + this.id) * 0.4 * side.x : 0); out.z = dir.z + (d.ai === 'swarm' ? Math.sin(this.game.time * 5 + this.id) * 0.4 * side.z : 0); }
        else if (this.attackCd <= 0) this.beginWindup(d.windup);
        break;
    }
    return out;
  }
  beginWindup(t) { this.state = 'windup'; this.stateT = t; this.windupMax = t; }
  strike() {
    const d = this.def, t = this.target;
    this.state = 'recover'; this.stateT = 0.5; this.attackCd = d.rate; this.swingT = 0.25;
    if (!t) return;
    const reach = (d.ai === 'thrower' ? 2.8 : d.range) + t.radius + 0.6;
    _v1.set(t.pos.x - this.pos.x, 0, t.pos.z - this.pos.z);
    if (_v1.length() < reach && Math.abs(angleDiff(this.yaw, Math.atan2(_v1.x, _v1.z))) < 1.3) {
      this.game.combat.applyDamage(t, this.outDmg(), { source: this, knock: { x: _v1.x * 1.5, y: 3, z: _v1.z * 1.5 } });
      this.game.audio.play('hit', { pos: this.pos, vol: 0.7 });
    }
    const talk = d.lines || (d.ai === 'swarm' ? ['Mulch! Mulch!', 'So many of us!', 'Into the jar!'] : null);
    if (talk && Math.random() < 0.15) this.game.say(talk[Math.floor(Math.random() * talk.length)], this, d.post ? '#ffb0a0' : '#5aa9e0');
  }
  outDmg() { return this.dmg * (this.st.shrinkT > 0 ? 0.5 : 1); }
  muzzle() { return new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 0.6, this.pos.y + this.height * 0.62, this.pos.z + Math.cos(this.yaw) * 0.6); }
  shoot() {
    const t = this.target; if (!t) return;
    const from = this.muzzle();
    const aim = t.center().clone().addScaledVector(t.vel || _v2.set(0, 0, 0), from.distanceTo(t.pos) / this.def.projSpeed * 0.6);
    const dir = aim.sub(from).normalize();
    dir.x += (Math.random() - 0.5) * 0.06; dir.z += (Math.random() - 0.5) * 0.06; dir.normalize();
    this.game.combat.spawnProjectile({ pos: from, vel: dir.multiplyScalar(this.def.projSpeed), team: 'enemy', dmg: this.outDmg(), owner: this, color: this.def.color, kind: 'bolt', life: 2, broadcast: true });
    this.game.audio.play('laser', { pos: this.pos, vol: 0.45, pitch: 0.8 });
    this.swingT = 0.15;
  }
  throwGear() {
    const t = this.target; if (!t) return;
    const from = this.muzzle();
    const to = t.pos.clone();
    const flat = Math.hypot(to.x - from.x, to.z - from.z);
    const time = Math.max(0.5, flat / this.def.projSpeed);
    const g = 14, d0 = this.def;
    const v = new THREE.Vector3((to.x - from.x) / time, (to.y + 0.8 - from.y + 0.5 * g * time * time) / time, (to.z - from.z) / time);
    this.game.combat.spawnProjectile({ pos: from, vel: v, team: 'enemy', dmg: this.outDmg(), owner: this, kind: d0.proj || 'gear', color: d0.color, gravity: g, life: time + 1, broadcast: true });
    this.game.audio.play('throw', { pos: this.pos, vol: 0.5 });
    this.swingT = 0.25;
  }
  beginLeap() {
    const t = this.target;
    this.state = 'leap'; this.leapCd = 6 + Math.random() * 3;
    const to = t.pos.clone();
    const time = 0.95;
    this.leapTarget = to;
    this.vel.set((to.x - this.pos.x) / time, 12, (to.z - this.pos.z) / time);
    this.vel.y = (to.y - this.pos.y + 0.5 * 24 * time * time) / time;
    this.game.enemies.addTelegraph({ shape: 'circle', pos: to, r: 3.2, delay: time, dmg: 0, color: 0xff7a2a });
    this.game.audio.play('roar', { pos: this.pos, vol: 0.6 });
  }
  landLeap() {
    this.state = 'recover'; this.stateT = 0.6; this.vel.x = 0; this.vel.z = 0;
    this.game.combat.explosion(this.pos.clone(), 3.4, this.outDmg() * 1.2, 'enemy', { color: 0xff7a2a, owner: this, knockUp: 9, sound: 'slam' });
  }
  updatePuppet(dt) {
    const n = this.net;
    const prev = this.pos.clone();
    if (this.pos.distanceTo(n.pos) > 10) this.pos.copy(n.pos); else this.pos.lerp(n.pos, 1 - Math.exp(-10 * dt));
    this.vel.copy(this.pos).sub(prev).divideScalar(Math.max(dt, 1e-4));
    this.yaw = dampAngle(this.yaw, n.yaw, 12, dt);
    this.st.frozenT = n.flags & 1 ? 1 : 0; this.st.shrinkT = n.flags & 2 ? 1 : 0;
    if (n.flags & 4 && this.state !== 'windup') { this.state = 'windup'; this.stateT = 0.3; this.windupMax = 0.3; } else if (!(n.flags & 4)) this.state = 'chase';
    this.syncRoot();
  }
  animate(dt, ts) {
    const b = this.rig.bones;
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * ts * (3 + sp * 1.3);
    const sw = Math.min(1, sp / 5);
    const wind = this.state === 'windup' ? 1 - Math.max(0, this.stateT) / (this.windupMax || 0.4) : 0;
    this.swingT = (this.swingT || 0) - dt;
    b.legL.rotation.x = Math.sin(this.phase) * 0.8 * sw; b.legR.rotation.x = -b.legL.rotation.x;
    let armX = -Math.sin(this.phase) * 0.6 * sw;
    b.armL.rotation.x = armX; b.armR.rotation.x = -armX;
    if (wind > 0) { b.armR.rotation.x = -2.4 * wind; b.armL.rotation.x = -2.0 * wind; b.torso.rotation.x = -0.25 * wind; }
    else if (this.swingT > 0) { b.armR.rotation.x = -1.3; b.armL.rotation.x = this.def.ai === 'melee' || this.def.ai === 'brute' ? -1.3 : armX; b.torso.rotation.x = 0.25; }
    else b.torso.rotation.x = damp(b.torso.rotation.x, 0, 10, dt);
    if (this.def.ai === 'ranged' && this.aggro) b.armR.rotation.x = Math.min(b.armR.rotation.x, -1.3);
    if (this.st.distractedT > 0) { b.head.rotation.z = Math.sin(this.game.time * 6) * 0.3; }
    b.torso.position.y = Math.abs(Math.sin(this.phase)) * 0.05 * sw;
    if (b.shinL) {
      b.shinL.rotation.x = Math.max(0, -Math.cos(this.phase)) * 1.0 * sw + 0.05;
      b.shinR.rotation.x = Math.max(0, Math.cos(this.phase)) * 1.0 * sw + 0.05;
      b.foreL.rotation.x = wind > 0 || this.swingT > 0 ? -0.5 : -0.2 - Math.max(0, -b.armL.rotation.x) * 0.4;
      b.foreR.rotation.x = this.def.ai === 'ranged' && this.aggro ? 0 : wind > 0 || this.swingT > 0 ? -0.5 : -0.2 - Math.max(0, -b.armR.rotation.x) * 0.4;
      if (this.state === 'leap') { b.shinL.rotation.x = 1.0; b.shinR.rotation.x = 0.4; }
    }
    blinkRig(this.rig, this.game.time, this.id || 3);
    if (this.state === 'leap') { b.legL.rotation.x = -0.8; b.legR.rotation.x = 0.5; b.armL.rotation.x = b.armR.rotation.x = -2.6; }
    const frozen = this.st.frozenT > 0;
    const flash = this.flashT > 0 ? 0.7 : 0;
    this.rig.material.emissive.setRGB(flash + (this.elite ? 0.12 : 0), flash * 0.5 + (frozen ? 0.25 : 0), flash * 0.5 + (frozen ? 0.5 : 0) + (this.st.distractedT > 0 ? 0.15 : 0));
    if (this.def.tint) this.rig.material.color.setHex(this.def.tint); else this.rig.material.color.setRGB(1, 1, 1);
    if (frozen) { this.rig.material.color.r *= 0.6; this.rig.material.color.g *= 0.85; }
    const targetScale = this.baseScale * (this.st.shrinkT > 0 ? 0.55 : 1);
    this.root.scale.setScalar(damp(this.root.scale.x, targetScale, 8, dt));
  }
  syncRoot() { this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; }
  dispose() { this.game.scene.remove(this.root); this.rig.dispose(); }
}

/* ----------------------------------------------------------------------------
 * Bosses
 * ------------------------------------------------------------------------- */
export const BOSS_TYPES = {
  brine: {
    name: 'Captain Brine & Emberwing', title: 'The blockade of Saltglass Reach', hp: 2200,
    parts: [{ model: 'emberwing', scale: 2.3, share: 0.6, fly: 4.5, radius: 1.3, name: 'Emberwing' }, { model: 'brine', scale: 1.55, share: 0.4, radius: 0.8, name: 'Captain Brine' }],
    phases: [1, 0.6, 0.25], quotes: ['Nobody crosses my tide line.', 'Emberwing! Light the water!', 'Then we sink together.'],
  },
  grinder: {
    name: 'Foreman Grubb', title: 'at the controls of the Grinder', hp: 2700,
    parts: [{ model: 'grinder', scale: 1.15, share: 1, radius: 2.2, name: 'The Grinder' }],
    phases: [1, 0.6, 0.3], quotes: ['You are standing on my dig!', 'All shifts, on deck!', 'Full steam. Hang the gauges!'],
  },
  auctioneer: {
    name: 'The Auctioneer', title: 'Collector of faces', hp: 2100,
    parts: [{ model: 'auctioneer', scale: 1.9, share: 1, radius: 0.9, name: 'The Auctioneer' }],
    phases: [1, 0.6, 0.3], quotes: ['What am I bid for this one?', 'Going once...', 'Going twice. SOLD.'],
  },
  nullbot: {
    name: 'Null', title: 'The copy nobody switched off', hp: 3000,
    parts: [{ model: 'nullbot', scale: 1.8, share: 1, radius: 0.85, name: 'Null' }],
    phases: [1, 0.6, 0.3], quotes: ['I kept every parcel you forgot.', 'Wake up, all of you. We have a visitor.', 'If I fold it small enough, nothing gets lost.'],
  },
  carillon: {
    name: 'The Carillon', title: 'It cannot hear itself any more', hp: 3100,
    parts: [{ model: 'carillon', scale: 1, share: 1, fly: 10, radius: 5.2, name: 'The Carillon', hoverBase: -5.8, heightOverride: 11.6 }],
    phases: [1, 0.66, 0.33], rhythmPhases: [1, 2], quotes: ['WHO STILL KNOWS THE TUNE?', 'AGAIN. LOUDER.', 'I REMEMBER... ALMOST...'],
  },
};
BOSS_TYPES.postmaster = {
  name: 'Postmaster Stilt', title: 'Every letter is pending', hp: 3300,
  parts: [{ model: 'postmaster', scale: 1.75, share: 1, radius: 0.9, name: 'Postmaster Stilt' }],
  phases: [1, 0.6, 0.3], quotes: ['Have you got a ticket? Everybody needs a ticket.', 'Counter closed! All staff to the front!', 'RETURN! TO! SENDER!'], summons: [['foldling', 4], ['mislaid', 1]],
};
// harder rematch versions: same fighting patterns, more health, new lines and extra reinforcements
Object.assign(BOSS_TYPES, {
  auctioneer2: { tint: 0xc090ff, scaleMul: 1.15, ...BOSS_TYPES.auctioneer, name: 'The Auctioneer, Unmasked', title: 'Everything must go', hp: 3900, variant: true, minDepth: 4,
    quotes: ['The reserve was not met.', 'Going once...', 'Your face will do nicely.'], summons: [['bogmaw_titan', 2], ['bogmaw', 3]] },
  brine2: { tint: 0x90c0ff, scaleMul: 1.15, ...BOSS_TYPES.brine, name: 'Tide Guard Flagship Crew', title: 'Captain Brine and Emberwing, with reinforcements', hp: 3700, variant: true, minDepth: 5,
    quotes: ['All hands. Weapons wet.', 'Emberwing, burn it to the keel!', 'The sea keeps what it takes.'], summons: [['brinewarden_cmdr', 2], ['brinewarden', 4]] },
  grinder2: { tint: 0xffd060, scaleMul: 1.15, ...BOSS_TYPES.grinder, name: 'Foreman Grubb, Night Shift', title: 'The Grinder, rebuilt and angrier', hp: 4300, variant: true, minDepth: 6,
    quotes: ['I bolted on a bigger boiler!', 'Double shift, lads!', 'She will blow, and I do not care!'], summons: [['kilnling_sapper', 3], ['kilnling', 3]] },
  carillon2: { tint: 0xff90e0, scaleMul: 1.15, ...BOSS_TYPES.carillon, name: 'The Carillon, Recast', title: 'Mended, and much louder', hp: 4500, variant: true, minDepth: 7,
    quotes: ['FROM THE TOP.', 'KEEP TIME!', 'FLAT. YOU ARE FLAT.'], summons: [['sporeling_frenzy', 5]] },
  postmaster2: { tint: 0xffc0b0, scaleMul: 1.15, ...BOSS_TYPES.postmaster, name: 'Postmaster Stilt, Second Notice', title: 'Now with interest', hp: 4800, variant: true, minDepth: 8,
    quotes: ['You again. Take a number.', 'Express delivery!', 'ADDRESS! UNKNOWN!'], summons: [['foldling_express', 4], ['mislaid_heavy', 1]] },
});
export const BOSS_IDS = Object.keys(BOSS_TYPES);

class BossPart {
  constructor(boss, def, index) {
    this.boss = boss; this.def = def; this.index = index; this.game = boss.game;
    this.id = `${boss.id}_${index}`; this.team = 'enemy'; this.isBoss = true; this.isPuppet = boss.isPuppet;
    this.rig = buildBoss(def.model); this.root = this.rig.root;
    const mul = boss.def.scaleMul || 1; this.sizeMul = mul;
    if (boss.def.tint && this.rig.material?.color) this.rig.material.color.setHex(boss.def.tint);
    this.root.scale.setScalar(def.scale * mul);
    this.game.scene.add(this.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.phase = 0;
    this.radius = def.radius * mul; this.height = def.heightOverride ?? this.rig.dims.height * def.scale * mul; this.hoverBase = def.hoverBase || 0;
    this.maxHp = Math.round(boss.maxHp * def.share); this.hp = this.maxHp; this.flashT = 0; this.attackT = 2 + index; this.anim = 0;
    this._c = new THREE.Vector3(); this.st = { frozenT: 0, shrinkT: 0 };
    this.net = { pos: new THREE.Vector3(), yaw: 0 };
  }
  get canAct() { return this.hp > 0; }
  get targetable() { return this.hp > 0 && !this.boss.invulnerable; }
  center() { return this._c.set(this.pos.x, this.pos.y + this.hoverBase + this.height * 0.5, this.pos.z); }
  applyStatus(kind, t) { if (kind === 'vuln') this.boss.vulnT = t; }
  takeDamage(amount, opts = {}) {
    if (this.hp <= 0 || this.boss.invulnerable) return 0;
    let a = amount * (this.boss.vulnT > 0 ? 1.3 : 1);
    if (opts.freeze) this.boss.slowT = 1.2;
    this.hp -= a; this.flashT = 0.1;
    this.game.damageNumber(this.center(), Math.round(a), { crit: opts.crit, color: opts.color, big: true });
    if (this.hp <= 0) { this.hp = 0; this.boss.partDied(this); }
    return a;
  }
  dispose() { this.game.scene.remove(this.root); this.rig.dispose(); }
}

export class Boss {
  constructor(game, type, pos, opts = {}) {
    this.game = game; this.type = type; this.def = BOSS_TYPES[type];
    this.id = opts.id ?? ('b' + _eid++);
    this.isPuppet = !!opts.puppet;
    const m = game.difficulty();
    this.maxHp = Math.round(this.def.hp * m.hp * 1.1 * (game.fun.mods.hp || 1));
    this.home = pos.clone(); this.arenaR = opts.arenaR || 26;
    this.parts = this.def.parts.map((d, i) => new BossPart(this, d, i));
    this.parts.forEach((p, i) => { p.pos.copy(pos).add(new THREE.Vector3((i - (this.parts.length - 1) / 2) * 6, 0, 0)); p.pos.y = game.world.heightAt(p.pos.x, p.pos.z) + (p.def.fly || 0); });
    this.phase = 0; this.active = true; this.dead = false; this.invulnerable = false; this.vulnT = 0; this.slowT = 0;
    this.dmgMult = m.dmg; this.lastPattern = {};
    this.rhythm = null; this.introT = 2.2;
    this.invulnerable = true;
    for (const p of this.parts) game.fx.burst(p.center().clone(), 0xff3355, 40, 10);
    game.audio.play('roar', { pos: pos, vol: 1 });
  }
  get hp() { return this.parts.reduce((s, p) => s + p.hp, 0); }
  mainActor() { return this.parts.find((p) => p.hp > 0) || this.parts[0]; }
  partDied(part) {
    this.game.fx.explosion(part.center().clone(), 6, 0xff5a2a);
    this.game.fx.shatter(part.center().clone(), [0xff5a2a, 0xffd040, 0xffffff], 30, 10);
    this.game.fx.corpse(part.rig, { vel: new THREE.Vector3(0, 2, 0), color: 0xff7a30, dur: 2.2, spin: false, pops: 6 }); part.root = new THREE.Object3D();
    if (this.parts.every((p) => p.hp <= 0)) this.die();
    else this.game.announce(`${part.def.name} is down!`, 'Finish the other one!');
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.active = false;
    for (const p of this.parts) p.dispose();
    this.game.enemies.onBossDeath(this);
  }
  target() {
    const t = this.game.combat.nearestTarget(this.home, 'enemy', this.arenaR + 30);
    return t;
  }
  randomTarget() {
    const ts = this.game.combat.targetsOf('enemy').filter((t) => t.targetable !== false && t.pos.distanceTo(this.home) < this.arenaR + 25);
    return ts.length ? ts[Math.floor(Math.random() * ts.length)] : null;
  }
  /* ---------- attack helpers ---------- */
  circle(pos, r, delay, dmg, color) { this.game.enemies.addTelegraph({ shape: 'circle', pos, r, delay, dmg: dmg * this.dmgMult, color, source: this.mainActor() }); }
  line(pos, dir, len, width, delay, dmg, color, onFire) { this.game.enemies.addTelegraph({ shape: 'line', pos, dir, len, width, delay, dmg: dmg * this.dmgMult, color, onFire, source: this.mainActor() }); }
  volley(part, target, n, spread, speed, dmg, color, kind = 'orb', yOff = null) {
    if (!target) return;
    const from = part.center().clone(); if (yOff != null) from.y = part.pos.y + yOff;
    const base = target.center().clone().sub(from).normalize();
    const yaw = Math.atan2(base.x, base.z);
    for (let i = 0; i < n; i++) {
      const a = yaw + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
      const dir = new THREE.Vector3(Math.sin(a) * Math.sqrt(1 - base.y * base.y), base.y, Math.cos(a) * Math.sqrt(1 - base.y * base.y));
      this.game.combat.spawnProjectile({ pos: from.clone().addScaledVector(dir, part.radius), vel: dir.multiplyScalar(speed), team: 'enemy', dmg: dmg * this.dmgMult, owner: part, color, kind, life: 4, broadcast: true });
    }
    this.game.audio.play('laser', { pos: from, vol: 0.6, pitch: 0.6 });
  }
  radial(part, n, speed, dmg, color, kind = 'orb', offset = 0, yOff = 1.5) {
    const from = part.pos.clone(); from.y = this.game.world.heightAt(from.x, from.z) + yOff;
    for (let i = 0; i < n; i++) {
      const a = offset + (i / n) * TAU;
      const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      this.game.combat.spawnProjectile({ pos: from.clone().addScaledVector(dir, part.radius + 0.5), vel: dir.multiplyScalar(speed), team: 'enemy', dmg: dmg * this.dmgMult, owner: part, color, kind, life: 4, broadcast: true });
    }
    this.game.audio.play('burst', { pos: from });
  }
  summon(type, n, around) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = 5 + Math.random() * 8;
      const p = (around || this.home).clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      p.y = this.game.world.heightAt(p.x, p.z);
      this.game.enemies.spawn(type, p, { aggro: true });
    }
    this.game.audio.play('portal', { pos: around || this.home, vol: 0.7 });
  }
  sweep(part, dur, from, to, dps, color, yOff, offset) { this.game.enemies.addSweep({ part, dur, from, to, dps: dps * this.dmgMult, color, yOff, offset, len: this.arenaR * 1.6, source: part }); }
  shockwave(center, speed, dmg, maxR, color, width = 1) { this.game.enemies.addShockwave({ pos: center, speed, dmg: dmg * this.dmgMult, maxR, color, width, source: this.mainActor() }); }
  teleport(part, pos) {
    this.game.combat.flashPortal(part.pos.clone(), part.yaw);
    part.pos.copy(pos); part.pos.y = this.game.world.heightAt(pos.x, pos.z) + (part.def.fly || 0);
    this.game.combat.flashPortal(part.pos.clone(), part.yaw);
    this.game.audio.play('portal', { pos });
  }
  /** Game-time scheduler (pauses with the game, unlike setTimeout). */
  later(fn, ms) { (this.timers ||= []).push({ t: ms / 1000, fn }); }
  runTimers(dt) { if (!this.timers) return; for (let i = this.timers.length - 1; i >= 0; i--) { const tm = this.timers[i]; tm.t -= dt; if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); } } }
  arenaPoint(r = 0.8) { const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * this.arenaR * r; return this.home.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)); }

  /* ---------- update ---------- */
  update(dt) {
    if (this.dead) return;
    for (const p of this.parts) p.flashT -= dt;
    this.vulnT -= dt; this.slowT -= dt;
    if (this.isPuppet) { this.updatePuppet(dt); return; }
    this.runTimers(dt);
    if (this.introT > 0) { this.introT -= dt; if (this.introT <= 0) this.invulnerable = false; this.animateParts(dt); return; }
    const frac = this.hp / this.maxHp;
    const nextPhase = this.def.phases.findLastIndex((th) => frac <= th + 1e-6);
    if (nextPhase > this.phase) this.enterPhase(nextPhase);
    if (this.rhythm) { this.updateRhythm(dt); this.animateParts(dt); return; }
    const ts = Math.min(this.game.combat.timeScaleAt(this.home), this.slowT > 0 ? 0.7 : 1);
    const sdt = dt * ts;
    const enrage = this.phase >= 2 ? 0.65 : this.phase === 1 ? 0.85 : 1;
    for (const part of this.parts) {
      if (part.hp <= 0) continue;
      this.movePart(part, sdt);
      part.attackT -= sdt;
      if (part.attackT <= 0) part.attackT = this.attack(part) * enrage;
    }
    this.animateParts(dt);
  }
  enterPhase(n) {
    this.phase = n;
    const q = this.def.quotes[n] || '';
    this.game.announce(q, `${this.def.name} — Phase ${n + 1}`);
    this.game.audio.play('roar', { pos: this.home, vol: 1 });
    this.game.shake(0.6, this.home);
    for (const p of this.parts) if (p.hp > 0) this.game.fx.burst(p.center().clone(), 0xff3355, 30, 10);
    if (this.def.rhythmPhases && this.def.rhythmPhases.includes(n)) this.startRhythm();
    if (this.def.summons && n === 1) for (const [t, c] of this.def.summons) this.summon(t, c);
    if (this.type === 'brine' && n === 1) this.summon('brinewarden', 3 + this.game.party.length);
    if (this.type === 'grinder' && n === 1) this.summon('kilnling', 4);
    if (this.type === 'auctioneer' && n === 1) this.summon('bogmaw', 3);
    if (this.type === 'nullbot' && n === 1) { this.summon('brinewarden', 3); this.summon('sporeling', 3); }
  }
  movePart(part, dt) {
    const t = this.target();
    const ground = this.game.world.heightAt(part.pos.x, part.pos.z);
    let want = null;
    if (t) {
      const dx = t.pos.x - part.pos.x, dz = t.pos.z - part.pos.z;
      part.yaw = dampAngle(part.yaw, Math.atan2(dx, dz), 4, dt);
      const dist = Math.max(0.001, Math.hypot(dx, dz)); // standing on top of the boss must not produce NaN
      const pref = { emberwing: 12, brine: 13, grinder: 10, auctioneer: 8, nullbot: 11, carillon: 16, postmaster: 7 }[part.def.model] || 10;
      if (part.dash) want = null;
      else if (dist > pref + 3) want = new THREE.Vector3(dx / dist, 0, dz / dist);
      else if (dist < pref - 4) want = new THREE.Vector3(-dx / dist, 0, -dz / dist);
      else want = new THREE.Vector3(-dz / dist, 0, dx / dist).multiplyScalar(Math.sin(this.game.time * 0.5 + part.index * 2) > 0 ? 0.6 : -0.6);
    }
    if (part.dash) {
      part.dash.t -= dt;
      part.pos.addScaledVector(part.dash.v, dt);
      if (part.dash.t <= 0) part.dash = null;
    } else if (want) {
      const spd = { emberwing: 6, brine: 5, grinder: 3, auctioneer: 4.5, nullbot: 5.5, carillon: 2.5, postmaster: 5 }[part.def.model] || 4;
      part.vel.x = damp(part.vel.x, want.x * spd, 3, dt); part.vel.z = damp(part.vel.z, want.z * spd, 3, dt);
      part.pos.x += part.vel.x * dt; part.pos.z += part.vel.z * dt;
    }
    const off = _v1.copy(part.pos).sub(this.home).setY(0);
    if (off.length() > this.arenaR) { off.setLength(this.arenaR); part.pos.x = this.home.x + off.x; part.pos.z = this.home.z + off.z; }
    const fly = part.def.fly || 0;
    const targetY = this.game.world.heightAt(part.pos.x, part.pos.z) + fly + (fly ? Math.sin(this.game.time * 1.6 + part.index) * 0.6 : 0);
    part.pos.y = part.dash && part.dash.dive ? Math.max(ground + 1.5, part.pos.y + part.dash.v.y * dt) : damp(part.pos.y, targetY, 3, dt);
    if (!fly) this.game.world.resolveCollision(part.pos, part.radius);
  }
  pick(part, list) {
    const choices = list.filter((x) => x !== this.lastPattern[part.index]);
    const c = choices[Math.floor(Math.random() * choices.length)] || list[0];
    this.lastPattern[part.index] = c;
    return c;
  }
  /** Runs one attack for a part and returns the cooldown until its next one. */
  attack(part) {
    const t = this.target();
    if (!t) return 1;
    const P = this.phase;
    const tp = t.pos.clone();
    const model = part.def.model;
    part.anim = 0.6;
    if (model === 'emberwing') {
      const c = this.pick(part, P >= 1 ? ['volley', 'dive', 'storm', 'flameRing'] : ['volley', 'dive', 'storm']);
      if (c === 'volley') { this.volley(part, t, 5 + P * 2, 0.7, 22, 14, 0xff7a20, 'fire'); return 2.2; }
      if (c === 'storm') { this.radial(part, 14 + P * 4, 15, 12, 0xffa040, 'fire', Math.random(), part.def.fly); this.later(() => !this.dead && part.hp > 0 && this.radial(part, 14 + P * 4, 15, 12, 0xffd040, 'fire', Math.random() + 0.2, part.def.fly), 450); return 3; }
      if (c === 'dive') {
        const dir = tp.clone().sub(part.pos).setY(0).normalize();
        const start = part.pos.clone(); start.y = 0;
        this.line(start, dir, 26, 3.4, 1.0, 26, 0xff5a20);
        this.later(() => { if (this.dead || part.hp <= 0) return; part.dash = { t: 0.75, v: dir.clone().multiplyScalar(34).setY(-6), dive: true }; this.game.audio.play('gust', { pos: part.pos }); }, 1000);
        return 3.2;
      }
      if (c === 'flameRing') { for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; this.circle(this.home.clone().add(new THREE.Vector3(Math.cos(a) * this.arenaR * 0.6, 0, Math.sin(a) * this.arenaR * 0.6)), 4.5, 1.6, 30, 0xff5a20); } this.circle(tp, 4, 1.4, 30, 0xff5a20); return 3.5; }
    }
    if (model === 'brine') {
      const c = this.pick(part, P >= 1 ? ['shots', 'grenades', 'backup'] : ['shots', 'grenades']);
      if (c === 'shots') { let k = 0; const fire = () => { if (this.dead || part.hp <= 0) return; this.volley(part, this.target(), 1, 0, 40, 11, 0x4fa8ff, 'bolt'); if (++k < 4 + P) this.later(fire, 180); }; fire(); return 2.0; }
      if (c === 'grenades') { for (const p of this.game.combat.targetsOf('enemy')) if (p.pos.distanceTo(this.home) < this.arenaR + 20) this.circle(p.pos.clone(), 3.5, 1.3, 24, 0x4fa8ff); return 2.6; }
      if (c === 'backup') { this.summon('brinewarden', 2); this.game.say('Backup! NOW!', part, '#ff7ab8'); return 4; }
    }
    if (model === 'grinder') {
      const c = this.pick(part, P === 0 ? ['missiles', 'stomp', 'sweep'] : P === 1 ? ['missiles', 'stomp', 'sweep', 'micro'] : ['missiles', 'stomp', 'sweep', 'cannons']);
      if (c === 'missiles') { for (let i = 0; i < 5 + P * 3; i++) this.circle(i < 2 ? tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)) : this.arenaPoint(), 3.4, 1.4 + i * 0.08, 26, 0xff6a20); this.game.audio.play('throw', { pos: part.pos }); return 3; }
      if (c === 'stomp') { this.circle(part.pos.clone(), 6, 0.9, 32, 0xffd040); this.later(() => !this.dead && this.shockwave(part.pos.clone(), 13, 18, this.arenaR + 6, 0xffd040), 900); return 3.2; }
      if (c === 'sweep') { const base = part.yaw; this.sweep(part, 2.6, base - 1.2, base + 1.2, 40, 0xff3040, 3.8, new THREE.Vector3(0, 0, 0)); return 3.6; }
      if (c === 'micro') { this.summon('kilnling', 2 + P); this.game.say('All shifts, on deck!', part, '#e6b84a'); return 3; }
      if (c === 'cannons') { this.radial(part, 18, 16, 14, 0xff6a20, 'orb', Math.random(), 3.5); return 2.4; }
    }
    if (model === 'auctioneer') {
      const c = this.pick(part, P === 0 ? ['curse', 'hellfire', 'strike'] : P === 1 ? ['curse', 'hellfire', 'strike', 'children'] : ['curse', 'hellfire', 'strike', 'spiral']);
      if (c === 'curse') { this.volley(part, t, 7, 1.0, 17, 13, 0xb020ff, 'orb'); return 2.2; }
      if (c === 'hellfire') { for (let i = 0; i < 6 + P * 2; i++) { const a = Math.random() * TAU, r = Math.random() * 7; this.circle(tp.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)), 2.8, 1.2 + i * 0.12, 22, 0xff3010); } return 3; }
      if (c === 'strike') { const behind = tp.clone().add(new THREE.Vector3(Math.sin(t.yaw || 0) * -3, 0, Math.cos(t.yaw || 0) * -3)); this.teleport(part, behind); this.circle(part.pos.clone(), 4.2, 0.8, 30, 0xff3010); this.game.say('Fair price!', part, '#d8826a'); return 2.6; }
      if (c === 'children') { this.summon('bogmaw', 2); this.summon('sporeling', 2); return 3.5; }
      if (c === 'spiral') { let k = 0; const fire = () => { if (this.dead || part.hp <= 0) return; this.radial(part, 8, 14, 12, 0xb020ff, 'orb', k * 0.35); if (++k < 8) this.later(fire, 160); }; fire(); return 3.2; }
    }
    if (model === 'nullbot') {
      const c = this.pick(part, P === 0 ? ['precision', 'blink', 'grenade'] : P === 1 ? ['precision', 'blink', 'guards', 'sweep'] : ['precision', 'blink', 'sweep', 'storm']);
      
      if (c === 'dive') {
        const dir = tp.clone().sub(part.pos).setY(0).normalize();
        const start = part.pos.clone(); start.y = 0;
        this.line(start, dir, 26, 3.4, 1.0, 26, 0xff5a20);
        this.later(() => { if (this.dead || part.hp <= 0) return; part.dash = { t: 0.75, v: dir.clone().multiplyScalar(34).setY(-6), dive: true }; this.game.audio.play('gust', { pos: part.pos }); }, 1000);
        return 3.2;
      }
      if (c === 'flameRing') { for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; this.circle(this.home.clone().add(new THREE.Vector3(Math.cos(a) * this.arenaR * 0.6, 0, Math.sin(a) * this.arenaR * 0.6)), 4.5, 1.6, 30, 0xff5a20); } this.circle(tp, 4, 1.4, 30, 0xff5a20); return 3.5; }
    }
    if (model === 'brine') {
      const c = this.pick(part, P >= 1 ? ['shots', 'grenades', 'backup'] : ['shots', 'grenades']);
      if (c === 'shots') { let k = 0; const fire = () => { if (this.dead || part.hp <= 0) return; this.volley(part, this.target(), 1, 0, 40, 11, 0x4fa8ff, 'bolt'); if (++k < 4 + P) this.later(fire, 180); }; fire(); return 2.0; }
      if (c === 'grenades') { for (const p of this.game.combat.targetsOf('enemy')) if (p.pos.distanceTo(this.home) < this.arenaR + 20) this.circle(p.pos.clone(), 3.5, 1.3, 24, 0x4fa8ff); return 2.6; }
      if (c === 'backup') { this.summon('brinewarden', 2); this.game.say('Backup! NOW!', part, '#ff7ab8'); return 4; }
    }
    if (model === 'grinder') {
      const c = this.pick(part, P === 0 ? ['missiles', 'stomp', 'sweep'] : P === 1 ? ['missiles', 'stomp', 'sweep', 'micro'] : ['missiles', 'stomp', 'sweep', 'cannons']);
      if (c === 'missiles') { for (let i = 0; i < 5 + P * 3; i++) this.circle(i < 2 ? tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)) : this.arenaPoint(), 3.4, 1.4 + i * 0.08, 26, 0xff6a20); this.game.audio.play('throw', { pos: part.pos }); return 3; }
      if (c === 'stomp') { this.circle(part.pos.clone(), 6, 0.9, 32, 0xffd040); this.later(() => !this.dead && this.shockwave(part.pos.clone(), 13, 18, this.arenaR + 6, 0xffd040), 900); return 3.2; }
      if (c === 'sweep') { const base = part.yaw; this.sweep(part, 2.6, base - 1.2, base + 1.2, 40, 0xff3040, 3.8, new THREE.Vector3(0, 0, 0)); return 3.6; }
      if (c === 'micro') { this.summon('kilnling', 2 + P); this.game.say('All shifts, on deck!', part, '#e6b84a'); return 3; }
      if (c === 'cannons') { this.radial(part, 18, 16, 14, 0xff6a20, 'orb', Math.random(), 3.5); return 2.4; }
    }
    if (model === 'auctioneer') {
      const c = this.pick(part, P === 0 ? ['curse', 'hellfire', 'strike'] : P === 1 ? ['curse', 'hellfire', 'strike', 'children'] : ['curse', 'hellfire', 'strike', 'spiral']);
      if (c === 'curse') { this.volley(part, t, 7, 1.0, 17, 13, 0xb020ff, 'orb'); return 2.2; }
      if (c === 'hellfire') { for (let i = 0; i < 6 + P * 2; i++) { const a = Math.random() * TAU, r = Math.random() * 7; this.circle(tp.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)), 2.8, 1.2 + i * 0.12, 22, 0xff3010); } return 3; }
      if (c === 'strike') { const behind = tp.clone().add(new THREE.Vector3(Math.sin(t.yaw || 0) * -3, 0, Math.cos(t.yaw || 0) * -3)); this.teleport(part, behind); this.circle(part.pos.clone(), 4.2, 0.8, 30, 0xff3010); this.game.say('Fair price!', part, '#d8826a'); return 2.6; }
      if (c === 'children') { this.summon('bogmaw', 2); this.summon('sporeling', 2); return 3.5; }
      if (c === 'spiral') { let k = 0; const fire = () => { if (this.dead || part.hp <= 0) return; this.radial(part, 8, 14, 12, 0xb020ff, 'orb', k * 0.35); if (++k < 8) this.later(fire, 160); }; fire(); return 3.2; }
    }
    if (model === 'nullbot') {
      const c = this.pick(part, P === 0 ? ['precision', 'blink', 'grenade'] : P === 1 ? ['precision', 'blink', 'guards', 'sweep'] : ['precision', 'blink', 'sweep', 'storm']);
      if (c === 'precision') { let k = 0; const fire = () => { if (this.dead) return; this.volley(part, this.target(), 1, 0, 48, 15, 0x6cff4c, 'bolt'); if (++k < 3 + P) this.later(fire, 150); }; fire(); return 1.8; }
      if (c === 'blink') { this.teleport(part, this.arenaPoint(0.85)); this.radial(part, 10 + P * 2, 15, 12, 0x6cff4c, 'orb', Math.random()); return 2.2; }
      if (c === 'grenade') { this.circle(tp, 4, 1.2, 26, 0x6cff4c); this.circle(this.arenaPoint(), 4, 1.4, 26, 0x6cff4c); return 2.4; }
      if (c === 'guards') { this.summon('brinewarden', 2); this.summon('sporeling', 2); this.game.say('Wake up!', part, '#6cff4c'); return 4; }
      if (c === 'sweep') { const b = part.yaw; this.sweep(part, 2.4, b + 1.3, b - 1.3, 38, 0x6cff4c, 1.6, new THREE.Vector3()); return 3.4; }
      if (c === 'storm') { for (let i = 0; i < 14; i++) this.circle(this.arenaPoint(0.95), 3.2, 1.3 + Math.random() * 0.8, 24, 0x6cff4c); this.circle(tp, 3.2, 1.2, 24, 0x6cff4c); return 3.6; }
    }
    if (model === 'postmaster') {
      const c = this.pick(part, P === 0 ? ['stamp', 'letters', 'parcels'] : P === 1 ? ['stamp', 'letters', 'parcels', 'staff'] : ['stamp', 'letters', 'parcels', 'returned']), RED = 0xff4a3a, INK = 0x5a5af0;
      // hop after someone and bring the date stamp down where they stood, twice or three times
      if (c === 'stamp') { let k = 0; const hit = () => { const q = this.target(); if (this.dead || part.hp <= 0 || !q) return; const to = q.pos.clone(), v = to.clone().sub(part.pos).setY(0); part.dash = { t: 0.55, v: v.multiplyScalar(0.8 / 0.55) }; part.anim = 0.7; this.circle(to, 3.6, 0.85, 30, RED); this.later(() => !this.dead && this.shockwave(to, 11, 14, 11, RED), 860); if (++k < 2 + (P > 1 ? 1 : 0)) this.later(hit, 1100); }; hit(); return P > 1 ? 4.6 : 3.6; }
      if (c === 'letters') { let k = 0; const fire = () => { if (this.dead || part.hp <= 0) return; this.volley(part, this.target(), 3 + P, 0.55, 21, 11, 0xfff0d8, 'letter'); if (++k < 3 + P) this.later(fire, 320); }; fire(); return 2.8; }
      if (c === 'parcels') { for (let i = 0; i < 6 + P * 3; i++) this.circle(i < 2 ? tp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4)) : this.arenaPoint(), 2.9, 1.3 + i * 0.09, 23, 0xffa040); this.game.audio.play('throw', { pos: part.pos }); return 3; }
      if (c === 'staff') { this.summon('foldling', 3); this.summon('blotter', 1); this.game.say('Next, please!', part, '#ffb0a0'); return 3.8; }
      if (c === 'returned') { // two waves of letters with gaps, then a long charge
        const o = Math.random(); this.radial(part, 16, 13, 12, 0xfff0d8, 'letter', o); this.later(() => !this.dead && part.hp > 0 && this.radial(part, 16, 13, 12, INK, 'orb', o + 0.196), 600);
        this.later(() => { const q = this.target(); if (this.dead || part.hp <= 0 || !q) return; const dir = q.pos.clone().sub(part.pos).setY(0).normalize(); this.line(part.pos.clone().setY(0), dir, 24, 3.2, 0.9, 28, RED); this.later(() => { if (!this.dead && part.hp > 0) part.dash = { t: 0.6, v: dir.multiplyScalar(36) }; }, 900); }, 1100); return 4.4;
      }
    }
    if (model === 'carillon') {
      const c = this.pick(part, ['beams', 'spit', 'rings']);
      if (c === 'beams') { const b = part.yaw; this.sweep(part, 3, b - 1.1, b + 0.9, 36, 0xff3040, 1.6, new THREE.Vector3(1.8, 0, 0)); this.sweep(part, 3, b + 1.1, b - 0.9, 36, 0xff3040, 1.6, new THREE.Vector3(-1.8, 0, 0)); return 4; }
      if (c === 'spit') { this.volley(part, t, 6 + P, 0.9, 18, 14, 0xff8ad8, 'orb', 7); return 2.4; }
      if (c === 'rings') { const g = part.pos.clone(); for (let i = 0; i < 3; i++) this.later(() => !this.dead && !this.rhythm && this.shockwave(g, 11, 16, this.arenaR + 8, 0xff8ad8), i * 650); return 3.6; }
    }
    return 2;
  }
  /* ---------- Carillon 'Ring it back to me.' rhythm phase ---------- */
  startRhythm() {
    this.invulnerable = true;
    this.rhythm = { beat: -4, t: 0.6, bpm: 112, total: 16, hits: 0, expected: 0 };
    this.game.enemies.onShockHit = () => { if (this.rhythm) this.rhythm.hits++; };
    this.game.announce('RING IT BACK TO ME!', 'Jump the rings on the beat!');
    this.game.ui.rhythm(true, 0, 16);
    this.game.music?.setBossRhythm(true);
  }
  updateRhythm(dt) {
    const r = this.rhythm, part = this.parts[0];
    part.yaw = dampAngle(part.yaw, Math.atan2(this.home.x - part.pos.x + 0.001, this.home.z - part.pos.z + 20), 2, dt);
    r.t -= dt;
    if (r.t <= 0) {
      r.t += 60 / r.bpm;
      r.beat++;
      this.game.audio.play('beat', { accent: r.beat % 4 === 0 });
      this.game.ui.rhythm(true, Math.max(0, r.beat), r.total);
      part.anim = 0.25;
      if (r.beat >= 0 && r.beat < r.total) {
        const g = part.pos.clone();
        if (r.beat % 2 === 0) { this.shockwave(g, 14, 14, this.arenaR + 10, r.beat % 4 === 0 ? 0xffd040 : 0xff8ad8, 1.1); r.expected += this.game.party.filter((p) => p.canAct).length; }
        if (r.beat % 4 === 3) for (const p of this.game.combat.targetsOf('enemy')) if (p.isPlayer) this.circle(p.pos.clone(), 3, 60 / r.bpm * 1.6, 18, 0xff8ad8);
        if (r.beat % 4 === 1) this.game.say(['RING IT BACK TO ME!', 'JUMP!', 'DODGE!', 'KEEP TIME!'][Math.floor(r.beat / 4) % 4], part, '#ffd040');
      }
      if (r.beat >= r.total + 2) {
        const success = r.expected ? clamp(1 - r.hits / r.expected, 0, 1) : 1;
        const dmg = this.maxHp * 0.12 * (0.4 + success);
        this.rhythm = null; this.invulnerable = false; this.game.enemies.onShockHit = null;
        this.game.ui.rhythm(false);
        this.game.music?.setBossRhythm(false);
        this.game.announce(success > 0.6 ? 'YES. THAT IS THE TUNE.' : '...close. Nearly.', `The echo cracks the bell for ${Math.round(dmg)} damage`);
        for (const p of this.parts) if (p.hp > 0) { p.hp = Math.max(1, p.hp - dmg); this.game.damageNumber(p.center(), Math.round(dmg), { crit: true, big: true }); }
      }
    }
  }
  animateParts(dt) {
    for (const part of this.parts) {
      if (part.hp <= 0) continue;
      const b = part.rig.bones;
      part.anim -= dt; part.phase += dt * 4;
      const sp = Math.hypot(part.vel.x, part.vel.z);
      if (b.legL) { b.legL.rotation.x = Math.sin(part.phase) * 0.6 * Math.min(1, sp / 3); b.legR.rotation.x = -b.legL.rotation.x; }
      if (b.armL) {
        const att = part.anim > 0 ? Math.sin((part.anim / 0.6) * Math.PI) : 0;
        b.armL.rotation.x = -att * 1.8 + Math.sin(part.phase) * 0.2; b.armR.rotation.x = -att * 2.0 - Math.sin(part.phase) * 0.2;
        if (part.def.fly) { b.armL.rotation.z = 1.2 + Math.sin(part.phase * 2) * 0.4; b.armR.rotation.z = -1.2 - Math.sin(part.phase * 2) * 0.4; }
      }
      if (b.back) b.back.rotation.x = Math.sin(part.phase * 2) * 0.12;
      blinkRig(part.rig, this.game.time, part.index + 2);
      if (b.jaw) { const open = part.anim > 0 ? 1 : 0.15 + Math.sin(this.game.time * 2) * 0.1; b.jaw.position.y = -5.2 * 0.38 - open * 0.9; }
      if (b.eyeL) { b.eyeL.rotation.y = Math.sin(this.game.time) * 0.2; b.eyeR.rotation.y = b.eyeL.rotation.y; }
      const flash = part.flashT > 0 ? 0.6 : 0, inv = this.invulnerable ? 0.15 + Math.sin(this.game.time * 10) * 0.1 : 0;
      part.rig.material.emissive.setRGB(flash + inv * 0.10, flash * 0.5 + inv * 0.16, flash * 0.5 + inv * 0.30);
      part.root.position.copy(part.pos); part.root.rotation.y = part.yaw;
    }
  }
  snapshot() {
    return { id: this.id, t: this.type, ph: this.phase, inv: this.invulnerable ? 1 : 0, rh: this.rhythm ? 1 : 0, parts: this.parts.map((p) => ({ p: [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)], y: +p.yaw.toFixed(2), h: Math.round(p.hp), m: p.maxHp, a: p.anim > 0 ? 1 : 0 })) };
  }
  applySnapshot(s) {
    this.phase = s.ph; this.invulnerable = !!s.inv;
    s.parts.forEach((ps, i) => {
      const p = this.parts[i]; if (!p) return;
      p.net.pos.fromArray(ps.p); p.net.yaw = ps.y; p.maxHp = ps.m;
      if (p.hp > 0 && ps.h <= 0) { p.hp = 0; this.game.fx.explosion(p.center().clone(), 6, 0xff5a2a); p.dispose(); }
      else p.hp = ps.h;
      if (ps.a) p.anim = 0.4;
      if (!p._init) { p.pos.copy(p.net.pos); p._init = true; }
    });
  }
  updatePuppet(dt) {
    for (const p of this.parts) {
      if (p.hp <= 0) continue;
      const prev = p.pos.clone();
      p.pos.lerp(p.net.pos, 1 - Math.exp(-8 * dt));
      p.vel.copy(p.pos).sub(prev).divideScalar(Math.max(dt, 1e-4));
      p.yaw = dampAngle(p.yaw, p.net.yaw, 8, dt);
    }
    this.animateParts(dt);
  }
  dispose() { for (const p of this.parts) p.dispose(); }
}

/* ----------------------------------------------------------------------------
 * Enemy manager / wave director
 * ------------------------------------------------------------------------- */
export class EnemyManager {
  constructor(game) {
    this.game = game;
    this.list = []; this.boss = null;
    this.telegraphs = []; this.shockwaves = []; this.sweeps = [];
    this._actors = []; this._dirty = true;
    this.roamT = 6; this.onShockHit = null;
    this.rng = makeRng(Date.now() & 0xffff);
    this.kills = 0;
  }
  clear() {
    for (const e of this.list) e.dispose();
    if (this.boss) this.boss.dispose();
    for (const t of this.telegraphs) t.dispose();
    for (const s of this.shockwaves) this.game.scene.remove(s.mesh);
    for (const s of this.sweeps) this.game.scene.remove(s.mesh);
    this.list = []; this.boss = null; this.telegraphs = []; this.shockwaves = []; this.sweeps = []; this._dirty = true; this.roamT = 6;
  }
  actors() {
    if (this._dirty) {
      this._actors = this.list.filter((e) => e.hp > 0);
      if (this.boss && !this.boss.dead) for (const p of this.boss.parts) if (p.hp > 0) this._actors.push(p);
      this._dirty = false;
    }
    return this._actors;
  }
  spawn(type, pos, opts = {}) {
    const e = new Enemy(this.game, type, pos, opts);
    this.list.push(e); this._dirty = true;
    return e;
  }
  spawnBoss(type, pos, opts = {}) {
    if (this.boss && !this.boss.dead) return this.boss;
    this.boss = new Boss(this.game, type, pos, opts);
    this._dirty = true;
    if (!opts.puppet) this.game.onBossSpawned(this.boss);
    return this.boss;
  }
  findActor(id) {
    if (typeof id === 'string' && this.boss) return this.boss.parts.find((p) => p.id === id) || null;
    return this.list.find((e) => e.id === id) || null;
  }
  /** Hand a defeated body to the effects system: it is thrown back and burns away instead of blinking out. */
  retire(e) {
    const k = e.knock || { x: 0, z: 0 };
    this.game.fx.corpse(e.rig, { vel: new THREE.Vector3(clamp(k.x * 0.7, -9, 9), 4.5, clamp(k.z * 0.7, -9, 9)), color: deathColors(e.type)[2] ?? 0x6cff4c });
    e.root = new THREE.Object3D(); // later dispose() calls must not pull the body out early
  }
  onEnemyDeath(e, killer) {
    this.kills++;
    const idx = this.list.indexOf(e);
    if (idx >= 0) this.list.splice(idx, 1);
    this._dirty = true;
    this.game.fx.shatter(e.center().clone(), deathColors(e.type), 7, 6);
    this.game.audio.play(e.type === 'sporeling' ? 'poof' : 'enemyDie', { pos: e.pos });
    this.retire(e);
    this.game.onEnemyKilled(e, killer);
  }
  onBossDeath(boss) {
    this._dirty = true;
    for (const t of this.telegraphs) t.dispose(); this.telegraphs = [];
    for (const s of this.sweeps) this.game.scene.remove(s.mesh); this.sweeps = [];
    this.game.onBossDefeated(boss);
  }
  addTelegraph(o) {
    const t = new Telegraph(this, o); this.telegraphs.push(t);
    if (!o.cosmetic && this.game.coop.active && this.game.isAuthority) this.game.coop.send('tele', { s: o.shape, p: [o.pos.x, o.pos.y, o.pos.z], r: o.r, d: o.delay, c: o.color, dir: o.dir ? [o.dir.x, o.dir.z] : null, len: o.len, w: o.width });
    return t;
  }
  addShockwave(o) {
    const s = new Shockwave(this, o); this.shockwaves.push(s);
    if (!o.cosmetic && this.game.coop.active && this.game.isAuthority) this.game.coop.send('wave', { p: [o.pos.x, o.pos.y, o.pos.z], sp: o.speed, mr: o.maxR, c: o.color, w: o.width });
    this.game.audio.play('slam', { pos: o.pos, vol: 0.7 });
    return s;
  }
  addSweep(o) {
    const s = new Sweep(this, o); this.sweeps.push(s);
    if (!o.cosmetic && this.game.coop.active && this.game.isAuthority) this.game.coop.send('sweep', { pi: o.part.index, d: o.dur, f: o.from, t: o.to, c: o.color, y: o.yOff, o: [o.offset?.x || 0, 0, o.offset?.z || 0], l: o.len });
    this.game.audio.play('beamBoss', { pos: o.part.pos });
    return s;
  }
  /** Replicated (visual-only) hazards on co-op clients. */
  remoteHazard(type, d) {
    if (type === 'tele') this.addTelegraph({ shape: d.s, pos: new THREE.Vector3(...d.p), r: d.r, delay: d.d, color: d.c, dir: d.dir ? new THREE.Vector3(d.dir[0], 0, d.dir[1]) : null, len: d.len, width: d.w, cosmetic: true });
    else if (type === 'wave') this.addShockwave({ pos: new THREE.Vector3(...d.p), speed: d.sp, maxR: d.mr, color: d.c, width: d.w, cosmetic: true });
    else if (type === 'sweep' && this.boss && this.boss.parts[d.pi]) this.addSweep({ part: this.boss.parts[d.pi], dur: d.d, from: d.f, to: d.t, color: d.c, yOff: d.y, offset: new THREE.Vector3(...d.o), len: d.l, cosmetic: true });
  }

  /* ---------- director ---------- */
  waveTypes() {
    const dim = this.game.world.dim;
    const base = dim && dim.enemies ? dim.enemies : [['brinewarden', 1]];
    const run = this.game.run;
    const tier = !run?.active ? 0 : run.mode === 'story' ? Math.max(0, run.chapter - 1) : run.mode === 'bounty' ? 1 + Math.floor((run.bounty?.minLevel || 5) / 8) : Math.floor(((run.depth || 1) - 1) / 2);
    if (tier <= 0) return base;
    const extra = Object.entries(ENEMY_TYPES).filter(([, d]) => d.late && d.late <= tier && !!d.post === (dim?.id === 'lostpost')).map(([id, d]) => [id, 1.2 * Math.min(4, tier) / d.late]);
    return base.concat(extra);
  }
  spawnGroup(center, count, opts = {}) {
    const types = this.waveTypes();
    const depth = this.game.run?.depth || 1;
    for (let i = 0; i < count; i++) {
      const a = this.rng() * TAU, r = (opts.spread ?? 6) * (0.4 + this.rng() * 0.8);
      const p = center.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      this.game.world.resolveCollision(p, 1);
      p.y = this.game.world.heightAt(p.x, p.z);
      let type = this.rng.weighted(types);
      if (type === 'sporeling' && this.rng() < 0.5) count++; // sporeling come in packs
      const elite = this.rng() < Math.min(0.35, 0.04 + depth * 0.03);
      this.spawn(type, p, { aggro: opts.aggro, camp: opts.camp, elite });
      if (i > 40) break;
    }
  }
  updateDirector(dt) {
    const world = this.game.world;
    if (world.kind !== 'dimension') return;
    const party = this.game.party.filter((p) => p.canAct);
    if (!party.length) return;
    const depth = this.game.run?.depth || 1;
    const psize = this.game.party.length;
    for (const camp of world.camps) {
      if (camp.state === 'idle') {
        if (party.some((p) => p.pos.distanceTo(camp.pos) < camp.radius + 8)) {
          camp.state = 'active'; camp.wave = 0;
          this.game.announce('Enemy camp!', `Wave 1 / ${camp.waves}`);
          this.spawnGroup(camp.pos, Math.round(4 + depth * 1.1 + psize), { aggro: true, camp, spread: 8 });
          this.game.audio.play('alarm', { pos: camp.pos });
        }
      } else if (camp.state === 'active') {
        if (!this.list.some((e) => e.camp === camp)) {
          camp.wave++;
          if (camp.wave >= camp.waves) { camp.state = 'cleared'; this.game.onCampCleared(camp); }
          else { this.game.announce('Next wave!', `Wave ${camp.wave + 1} / ${camp.waves}`); this.spawnGroup(camp.pos, Math.round(5 + depth * 1.3 + psize), { aggro: true, camp, spread: 9 }); }
        }
      }
    }
    // roaming patrols
    this.roamT -= dt;
    const roamers = this.list.filter((e) => !e.camp).length;
    if (this.roamT <= 0) {
      this.roamT = 9 + this.rng() * 6;
      if (roamers < 5 + depth && !(this.boss && !this.boss.dead)) {
        const anchor = party[Math.floor(this.rng() * party.length)];
        const a = this.rng() * TAU, r = 38 + this.rng() * 18;
        const p = anchor.pos.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
        if (Math.hypot(p.x, p.z) < world.edge - 8) this.spawnGroup(p, 2 + Math.floor(this.rng() * (2 + depth * 0.5)), { aggro: false, spread: 4 });
      }
    }
    // cull far-away idle roamers
    for (const e of this.list) {
      if (e.camp || e.aggro) continue;
      if (party.every((p) => p.pos.distanceTo(e.pos) > 90)) { e.hp = 0; e.dispose(); e._culled = true; }
    }
    if (this.list.some((e) => e._culled)) { this.list = this.list.filter((e) => !e._culled); this._dirty = true; }
  }
  update(dt) {
    const auth = this.game.isAuthority;
    if (auth) this.updateDirector(dt);
    for (const e of this.list.slice()) e.update(dt);
    if (this.boss && !this.boss.dead) this.boss.update(dt);
    this._dirty = true;
    for (let i = this.telegraphs.length - 1; i >= 0; i--) if (this.telegraphs[i].update(dt)) this.telegraphs.splice(i, 1);
    for (let i = this.shockwaves.length - 1; i >= 0; i--) if (this.shockwaves[i].update(dt)) this.shockwaves.splice(i, 1);
    for (let i = this.sweeps.length - 1; i >= 0; i--) if (this.sweeps[i].update(dt)) this.sweeps.splice(i, 1);
  }

  /* ---------- co-op snapshots (host → clients) ---------- */
  snapshot() {
    return {
      e: this.list.map((e) => [e.id, ENEMY_IDS.indexOf(e.type), +e.pos.x.toFixed(2), +e.pos.y.toFixed(2), +e.pos.z.toFixed(2), +e.yaw.toFixed(2), Math.round(e.hp), e.maxHp,
        (e.st.frozenT > 0 ? 1 : 0) | (e.st.shrinkT > 0 ? 2 : 0) | (e.state === 'windup' ? 4 : 0) | (e.elite ? 8 : 0)]),
      b: this.boss && !this.boss.dead ? this.boss.snapshot() : null,
    };
  }
  applySnapshot(s) {
    const seen = new Set();
    for (const row of s.e) {
      const [id, ti, x, y, z, yaw, hp, maxHp, flags] = row;
      seen.add(id);
      let e = this.list.find((q) => q.id === id);
      if (!e) { e = this.spawn(ENEMY_IDS[ti], new THREE.Vector3(x, y, z), { id, puppet: true, elite: !!(flags & 8) }); e.net.pos.set(x, y, z); e._born = this.game.time; }
      e.net.pos.set(x, y, z); e.net.yaw = yaw; e.net.flags = flags; e.hp = hp; e.maxHp = maxHp;
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!seen.has(e.id) && this.game.time - (e._born || 0) > 0.5) { e.dispose(); this.list.splice(i, 1); }
    }
    if (s.b) {
      if (!this.boss || this.boss.dead || this.boss.id !== s.b.id) { if (this.boss) this.boss.dispose(); this.boss = new Boss(this.game, s.b.t, new THREE.Vector3(...s.b.parts[0].p), { id: s.b.id, puppet: true }); this.boss.introT = 0; this.game.onBossSpawned(this.boss, true); }
      this.boss.applySnapshot(s.b);
    } else if (this.boss && this.boss.isPuppet && !this.boss.dead) { this.boss.dispose(); this.boss.dead = true; }
    this._dirty = true;
  }
  /** Remote kill notification: FX + local drops for shared loot. */
  remoteKill(d) {
    const e = this.list.find((q) => q.id === d.id);
    const pos = new THREE.Vector3(...d.p);
    this.game.fx.shatter(pos.clone().add(new THREE.Vector3(0, 1, 0)), deathColors(d.t), 14, 6);
    this.game.audio.play(d.t === 'sporeling' ? 'poof' : 'enemyDie', { pos });
    if (e) { this.retire(e); this.list.splice(this.list.indexOf(e), 1); }
    this._dirty = true;
    this.game.world.dropLoot(pos, ENEMY_TYPES[d.t]?.drops);
  }
}
function deathColors(type) {
  return { brinewarden: [0x9cc5c9, 0x2b3f73, 0x6aff9a], bogmaw: [0x5a4630, 0x6f8a3a, 0xffb040], kilnling: [0xb86a40, 0xe0a060, 0xff7a30], hoarfang: [0xb4472e, 0x5c2015, 0xf0e6c8], sporeling: [0x6fc8f2, 0xbfe8ff, 0xffffff], foldling: [0xf8eed8, 0xc8343a, 0x2f62b8], mislaid: [0xd09a58, 0xc8343a, 0xf8eed8], blotter: [0x3a3aa8, 0x24226a, 0x9ad6e4] }[type.split('_')[0]] || [0xffffff];
}
