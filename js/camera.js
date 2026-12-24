// =============================================================================
// camera.js — everything between the player and the lens: a weighted follow
// camera (soft vertical follow, collision, trauma shake, recoil, landing dips),
// hit-stop and slow motion, and the short cinematics that open a dimension,
// introduce a boss and mark a boss kill.
// =============================================================================
import * as THREE from 'three';
import { clamp, lerp, damp } from './models.js';

const ease = (k) => k * k * (3 - 2 * k);
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
/** Smooth pseudo-random signal in -1..1 (sum of incommensurate sines): shakes glide instead of jittering. */
const wob = (t, s) => (Math.sin(t * 17.3 + s * 5.1) + Math.sin(t * 29.7 + s * 11.7) * 0.6 + Math.sin(t * 47.1 + s * 3.3) * 0.35) / 1.95;

/** A damped spring: punch it with an impulse and it overshoots and settles. */
class Spring {
  constructor(k = 180, c = 18) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  hit(v) { this.v += v; }
  step(dt) { const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (-this.k * this.x - this.c * this.v) * h; this.x += this.v * h; } return this.x; }
  reset() { this.x = this.v = 0; }
}

export class CameraRig {
  constructor(game) {
    this.game = game;
    this.y = null; this.ox = 0; this.oz = 0; this.pull = 1; this.t = 0;
    this.dip = new Spring(170, 17); this.recoil = new Spring(260, 24); this.punch = new Spring(120, 15); this.roll = 0;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.f = new THREE.Vector3(); this.right = new THREE.Vector3(); this.aimDir = new THREE.Vector3();
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._d = new THREE.Vector3();
  }
  snap() { this.y = null; this.ox = this.oz = 0; this.pull = 1; for (const s of [this.dip, this.recoil, this.punch]) s.reset(); }
  land(k) { this.dip.hit(-clamp(k, 0, 1) * 5.5); }
  fire(k) { this.recoil.hit(k); }
  fov(k) { this.punch.hit(k); }

  /** Gameplay camera: fills pos/look/aimDir. Aim is taken before shake and recoil so they never spoil a shot. */
  update(dt, p) {
    const g = this.game, { f, right, pos, look } = this, aimK = g.aimK, set = g.save.data.settings;
    this.t += dt;
    const sc = p.bulkT > 0 ? 1.5 : p.carT > 0 ? 1.3 : 1;
    // looking up: the camera backs off and drops a little so the player's feet stay in view even when you look at the sky
    const upT = clamp((0.1 - g.camPitch) / 0.7, 0, 1);
    const speed = Math.hypot(p.vel.x, p.vel.z);
    this.fast = damp(this.fast || 0, clamp((speed - 9) / 9, 0, 1), 5, dt);
    const dist = (g.world.kind === 'hub' ? 5.2 : 6.6) * sc * (set.camDist ?? 1) * (1 + 0.3 * upT) * (1 - 0.32 * aimK) * (1 + 0.10 * this.fast);
    f.set(Math.sin(g.camYaw), 0, Math.cos(g.camYaw)); right.set(-Math.cos(g.camYaw), 0, Math.sin(g.camYaw));
    // vertical follow is soft (bumps and hops do not jolt the view); sideways there is a touch of weight
    if (this.y === null || Math.abs(this.y - p.pos.y) > 7) this.y = p.pos.y;
    this.y = damp(this.y, p.pos.y, p.pos.y < this.y ? 14 : 10, dt);
    const lag = 0.030 * (1 - aimK);
    this.ox = damp(this.ox, clamp(-p.vel.x * lag, -0.6, 0.6), 7, dt); this.oz = damp(this.oz, clamp(-p.vel.z * lag, -0.6, 0.6), 7, dt);
    const target = this._a.set(p.pos.x + this.ox, this.y + 1.6 * sc, p.pos.z + this.oz).addScaledVector(right, 0.85 + 0.3 * aimK);
    if (g.world.kind === 'hub') { const k = g.world.clearLine(p.pos, target); if (k < 1) { target.x = p.pos.x + (target.x - p.pos.x) * k * 0.9; target.z = p.pos.z + (target.z - p.pos.z) * k * 0.9; } } // the shoulder stays on this side of a wall
    // looking up never drops the camera below the character: the rig stays level-ish behind the shoulder and the view tilts up instead
    const rigPitch = Math.max(g.camPitch, 0.1) - 0.07 * upT;
    const want = this.clearance(target, f, rigPitch, dist);
    this.pull = want < this.pull ? damp(this.pull, want, 22, dt) : damp(this.pull, want, 3.5, dt);
    const d = dist * this.pull;
    pos.copy(target).addScaledVector(f, -d * Math.cos(rigPitch)); pos.y += d * Math.sin(rigPitch);
    if (g.world.kind === 'hub') { // never inside a wall: with your back against one, look over the head instead
      const k = g.world.clearLine(p.pos, pos, 0.2); if (k < 1) { pos.x = p.pos.x + (pos.x - p.pos.x) * k; pos.z = p.pos.z + (pos.z - p.pos.z) * k; }
      const near = Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z); if (near < 1.5) pos.y += (1.5 - near) * 0.75;
    }
    g.world.constrainCamera(pos, p.pos);
    look.copy(target).addScaledVector(f, 3); look.y -= Math.sin(Math.max(g.camPitch, 0.1)) * 1.2;
    if (upT > 0) {
      // tilt up as far as the field of view allows while the feet remain at the bottom edge of the screen
      const horiz = Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) || 1;
      const feetDrop = Math.atan2(pos.y - p.pos.y, horiz);
      const e = upT * Math.max(0, (g.camera.fov * Math.PI / 360) - feetDrop - 0.05);
      look.lerp(this._b.set(f.x * Math.cos(e), Math.sin(e), f.z * Math.cos(e)).multiplyScalar(20).add(pos), Math.min(1, upT * 1.5));
    }
    this.aimDir.copy(look).sub(pos).normalize();
    // lean into sideways movement, very slightly
    const side = (p.vel.x * right.x + p.vel.z * right.z) * 0.0016;
    this.roll = damp(this.roll, clamp(side, -0.018, 0.018) * (1 - aimK), 6, dt);
  }
  /** Share of the wished distance that is free of tall scenery between the character and the camera. */
  clearance(from, f, pitch, dist) {
    const w = this.game.world, c = Math.cos(pitch), s = Math.sin(pitch); let best = 1;
    if (w.kind === 'hub') { const L = dist * c; return Math.max(0.03, w.clearLine(from, this._d.copy(from).addScaledVector(f, -L)) - 0.03); }
    for (const o of w.colliders) {
      if (!o.alive || o.h < 2.4) continue;
      const dx = o.x - from.x, dz = o.z - from.z; if (dx * dx + dz * dz > (dist + o.r) * (dist + o.r)) continue;
      const along = -(dx * f.x + dz * f.z); if (along < 0) continue;
      const off2 = dx * dx + dz * dz - along * along, r = o.r * 0.85 + 0.25; if (off2 > r * r) continue;
      const hit = (along - Math.sqrt(r * r - off2)) / c; if (hit > dist || hit < 0) continue;
      if (from.y + hit * s > o.y + o.h) continue;
      best = Math.min(best, Math.max(0.26, (hit - 0.15) / dist));
    }
    return best;
  }
  /** Move the lens: gameplay view (or a cinematic) plus shake, recoil and landing weight. */
  apply(dt, cam, pos, look, weight = 1) {
    const g = this.game, dip = this.dip.step(dt), rec = this.recoil.step(dt), pun = this.punch.step(dt);
    cam.position.copy(pos); cam.position.y += dip * 0.55 * weight;
    cam.lookAt(look);
    const tr = Math.min(1, g.shakeAmt), k = tr * tr * 0.55 + tr * 0.35, t = this.t;
    if (tr > 0.002) {
      cam.rotateX(wob(t, 1) * 0.042 * k); cam.rotateY(wob(t, 2) * 0.036 * k); cam.rotateZ(wob(t, 3) * 0.050 * k);
      cam.translateX(wob(t, 4) * 0.20 * k); cam.translateY(wob(t, 5) * 0.20 * k);
    }
    g.shakeAmt *= Math.exp(-(tr > 0.6 ? 3.6 : 5.5) * dt); if (g.shakeAmt < 0.002) g.shakeAmt = 0;
    cam.rotateX(rec * 0.05 * weight); cam.translateZ(rec * 0.55 * weight); cam.rotateZ(this.roll * weight);
    const base = g.baseFov || 72, fov = (this.shotFov || base) * (1 - 0.4 * g.aimK) + (pun * 6 + this.fast * 7) * weight;
    if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = clamp(fov, 18, 125); cam.updateProjectionMatrix(); }
  }
}

/** Time control + scripted shots. Shots never change the simulation in co-op: there only the name cards play. */
export class Cinema {
  constructor(game) {
    this.game = game; this.shot = null; this.k = 0; this.stopT = 0; this.stopCd = 0; this.slowT = 0; this.slowDur = 1; this.slowTo = 1;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this._p = new THREE.Vector3(); this._l = new THREE.Vector3();
  }
  get on() { return this.game.save.data.settings.cinematics !== false; }
  get locked() { return !!this.shot?.lock; }

  /* ---------------- time ---------------- */
  hitstop(t = 0.05) { if (this.game.coop.active || this.stopCd > 0 || this.game.save.data.settings.hitStop === false) return; this.stopT = Math.max(this.stopT, t); this.stopCd = 0.28; }
  slowmo(to = 0.25, dur = 1.2) { if (this.game.coop.active) return; this.slowTo = to; this.slowT = this.slowDur = dur; }
  /** Scale a frame's real time into game time. */
  time(dt) {
    this.stopCd -= dt; let s = 1;
    if (this.slowT > 0) { this.slowT -= dt; const k = 1 - Math.max(0, this.slowT) / this.slowDur; s = k < 0.7 ? this.slowTo : lerp(this.slowTo, 1, ease((k - 0.7) / 0.3)); }
    if (this.stopT > 0) { this.stopT -= dt; s *= 0.04; }
    return dt * s;
  }

  /* ---------------- shots ---------------- */
  play(shot) { if (this.shot) this.end(true); this.shot = { t: 0, out: 0, blend: 0.8, ...shot }; this.k = 1; document.body.classList.toggle('cine', true); }
  skip() { const s = this.shot; if (s && !s.out && s.t > 0.35) { s.out = s.t; s.blend = 0.45; s.lock = false; this.release(); } }
  release() { document.body.classList.remove('cine'); this.game.ui.hideCard?.(); }
  end(now = false) { const s = this.shot; if (!s) return; this.shot = null; this.k = 0; this.release(); this.game.camRig.shotFov = 0; this.game.post.fx.blur = 0; if (!now) s.done?.(); }
  clear() { this.end(true); this.stopT = this.slowT = 0; }

  update(dt, input) {
    const s = this.shot; if (!s) return;
    s.t += dt;
    // movement ends an arrival at once; a boss intro needs a deliberate button press
    if (input) { const press = input.attack || input.jump || input.dodge || input.interact; if (press && !s.held) this.skip(); else if (s.soft && Math.hypot(input.move.x, input.move.y) > 0.3) this.skip(); if (s.t > 0.3) s.held = press && s.lock; }
    if (!s.out && s.t >= s.dur) { s.out = s.t; s.lock = false; this.release(); }
    this.k = s.out ? 1 - ease(clamp((s.t - s.out) / s.blend, 0, 1)) : 1;
    if (s.out && this.k <= 0) { this.end(); return; }
    s.view(clamp(s.t / s.dur, 0, 1), this.pos, this.look, s.t);
  }
  /** Mix the active shot over the gameplay camera. */
  mix(rig) {
    if (!this.shot) { this._p.copy(rig.pos); this._l.copy(rig.look); return 1; }
    const k = this.k, base = this.game.baseFov || 72;
    this._p.copy(rig.pos).lerp(this.pos, k);
    // blend directions, not points, so the view swings smoothly back behind the player
    const a = this._a || (this._a = new THREE.Vector3()), b = this._b || (this._b = new THREE.Vector3());
    a.copy(rig.look).sub(rig.pos).normalize(); b.copy(this.look).sub(this.pos).normalize();
    if (a.dot(b) < -0.98) b.x += 0.05;
    this._l.copy(a.lerp(b, k).normalize()).multiplyScalar(10).add(this._p);
    const w = this.game.world; if (w.kind === 'dimension') this._p.y = Math.max(this._p.y, w.heightAt(this._p.x, this._p.z) + 0.7);
    rig.shotFov = lerp(base, this.shot.fov || base, k);
    return 1 - k;
  }

  /** Opening shot of a dimension: sweep over the land toward the arena, then settle behind the hero. */
  arrival(card) {
    const g = this.game, w = g.world, ui = g.ui;
    ui.titleCard(card);
    if (!this.on) return;
    const p = g.localPlayer, hub = w.kind === 'hub', boss = w.bossArena?.pos, camp = w.camps?.[0]?.pos;
    const s = p.pos.clone();
    if (hub) {
      const b = w.roomBox, from = new THREE.Vector3(b.maxX - 1.2, b.h - 1.0, b.minZ + 1.6), mid = new THREE.Vector3(b.maxX - 2.2, 2.6, s.z);
      this.play({ dur: 3.0, soft: true, blend: 1.1, fov: 62, view: (k, pos, look) => { const e = ease(k); pos.copy(from).lerp(mid, e); look.set(s.x, 1.3, s.z); } });
      return;
    }
    const goal = boss || camp || new THREE.Vector3(0, 0, 0), dir = new THREE.Vector3(goal.x - s.x, 0, goal.z - s.z).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
    const A = s.clone().addScaledVector(dir, 40).addScaledVector(side, 26), B = s.clone().addScaledVector(dir, 6).addScaledVector(side, 14), C = s.clone().addScaledVector(dir, -9).addScaledVector(side, 3);
    const gy = (q, h) => { q.y = w.heightAt(q.x, q.z) + h; return q; }; gy(A, 20); gy(B, 9); gy(C, 3.4);
    const far = s.clone().addScaledVector(dir, 120); far.y = w.heightAt(goal.x, goal.z) + 10;
    const la = s.clone().addScaledVector(dir, 90).addScaledVector(side, -30); la.y = 14;
    this.play({
      dur: 4.6, soft: true, blend: 1.3, fov: 58,
      view: (k, pos, look) => { const e = ease(k), q = 1 - e; pos.set(0, 0, 0).addScaledVector(A, q * q).addScaledVector(B, 2 * q * e).addScaledVector(C, e * e); look.copy(la).lerp(far, e).lerp(this._c || (this._c = new THREE.Vector3()).copy(s), 0); look.lerp(new THREE.Vector3(s.x, s.y + 2.2, s.z).addScaledVector(dir, 16), ease(clamp((k - 0.45) / 0.55, 0, 1))); },
    });
  }
  /** Boss reveal: low push-in on the boss with its name card, then hand control back. */
  boss(boss) {
    const g = this.game, part = boss.mainActor(), w = g.world;
    g.ui.titleCard({ kicker: 'Dimension Boss', title: boss.def.name, sub: boss.def.title, boss: true });
    if (!this.on || g.coop.active || !part) return;
    const p = g.localPlayer; boss.introT = Math.max(boss.introT, 3.6); p.invuln = Math.max(p.invuln, 4.2);
    const n = boss.parts.length, c = new THREE.Vector3(); for (const q of boss.parts) c.addScaledVector(q.pos, 1 / n);
    // frame everything from the ground to the highest head (some bosses hover), leaving room for the bars and the name card
    const floor = w.heightAt(c.x, c.z), h = Math.max(2.4, ...boss.parts.map((q) => q.pos.y + (q.height || 3) - floor)), spread = Math.max(0, ...boss.parts.map((q) => Math.hypot(q.pos.x - c.x, q.pos.z - c.z)));
    const away = Math.atan2(p.pos.x - c.x, p.pos.z - c.z), R = Math.max(h * 2.1, (spread + 2) * 2.4 / Math.min(1.6, g.camera.aspect)) + 1;
    this.play({
      dur: 3.4, lock: true, blend: 0.8, fov: 46,
      view: (k, pos, look, t) => {
        const e = easeOut(k), a = away + lerp(0.75, 0.16, e), r = lerp(R * 1.6, R, e);
        pos.set(c.x + Math.sin(a) * r, 0, c.z + Math.cos(a) * r); pos.y = Math.max(w.heightAt(pos.x, pos.z) + 0.9, floor + h * lerp(0.12, 0.38, e));
        look.set(c.x, floor + h * 0.5 - r * 0.07, c.z);
        if (t > 0.75 && !boss._roared) { boss._roared = true; g.audio.play('roar', { pos: c, vol: 1 }); g.shake(1.1); g.post.shockwave(part.center(), 0.03, 0.8, 0.9); g.post.fx.aberration = 0.7; g.fx.ring(c.clone(), 16, 0xff4060, 0.8); }
      },
    });
  }
  /** Final blow: time stretches, light blooms, the picture warps. */
  bossKill(pos) {
    const g = this.game; this.slowmo(0.22, 1.7);
    g.post.fx.flash = 0.6; g.post.fx.aberration = 1; g.post.shockwave(pos, 0.055, 1.1, 1.3); g.camRig.fov(-26);
  }
}
