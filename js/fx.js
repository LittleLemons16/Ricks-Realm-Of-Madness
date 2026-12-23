// =============================================================================
// fx.js — combat and ambient effects. Camera-facing instanced sprites (HDR
// sparks that stretch along their motion, lit smoke that starts as fire), tumbling
// debris, pooled dynamic lights, ground scorch decals, shock rings, dissolving
// bodies and floating health bars. Everything is pooled: no allocations of GPU
// objects during a fight.
// =============================================================================
import * as THREE from 'three';
import { toonMaterial, clamp, damp } from './models.js';
import { ATMOS, noiseTexture, gfx } from './gfx.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);

const SPRITE_VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec3 iPos; attribute vec4 iData; attribute vec4 iCol; attribute vec4 iVel; // iData: size, rotation, life 0..1, seed   iCol.a: heat   iVel.w: stretch
varying vec2 vQ; varying vec4 vC; varying vec3 vL; varying vec3 vSunV;
uniform vec4 atmosV;
void main(){
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  vec2 q = position.xy; vQ = q; vC = iCol; vL = iData.yzw;
  vec2 o;
  if (iVel.w > 0.0) {
    vec2 d = (viewMatrix * vec4(iVel.xyz, 0.0)).xy; float l = length(d); d = l > 0.001 ? d / l : vec2(0.0, 1.0);
    float st = 1.0 + l * iVel.w; o = d * q.y * iData.x * st + vec2(-d.y, d.x) * q.x * iData.x * mix(1.0, 0.55, clamp(st - 1.0, 0.0, 1.0));
  } else { float c = cos(iData.y), s = sin(iData.y); o = mat2(c, s, -s, c) * q * iData.x; }
  mvPosition.xy += o; mvPosition.z += min(iData.x * 0.35, 0.8);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const GLOW_FRAG = /* glsl */`
varying vec2 vQ; varying vec4 vC;
void main(){ float d = length(vQ); if (d > 1.0) discard; float core = pow(1.0 - d, 2.4); float halo = pow(1.0 - d, 1.2) * 0.22;
  vec3 c = vC.rgb * (core * 2.6 + halo) + vec3(1.0) * pow(1.0 - d, 7.0) * 1.6 * max(vC.r, max(vC.g, vC.b));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
const SMOKE_FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D tNoise; uniform vec3 sunC, skyC; varying vec2 vQ; varying vec4 vC; varying vec3 vL;
void main(){
  float d = length(vQ); if (d > 1.0) discard; float life = vL.y, age = 1.0 - life;
  vec2 u = vQ * 0.16 + vL.z * 7.0; float n = texture2D(tNoise, u + age * 0.05).g * 0.62 + texture2D(tNoise, u * 2.3 - age * 0.09).g * 0.38;
  float edge = 1.0 - d; float a = smoothstep(0.0, 0.34, edge * 1.25 + (n - 0.5) * 1.15 - age * age * 0.75);
  if (a < 0.01) discard;
  // fake a lit puff: treat the disc as a bumpy sphere
  vec3 nn = normalize(vec3(vQ + (n - 0.5) * 0.9, sqrt(max(0.0, 1.0 - d * d)) + 0.25));
  vec3 sv = normalize((viewMatrix * vec4(atmos[0].xyz, 0.0)).xyz);
  float l = smoothstep(-0.35, 0.65, dot(nn, sv));
  vec3 c = vC.rgb * (skyC * 0.55 + sunC * (0.10 + 0.62 * l));
  // heat: white core -> orange -> deep red -> soot
  float dens = vC.a < 0.0 ? -vC.a : 1.0; float h = max(vC.a, 0.0) * clamp(life * 1.55 - 0.38 + (n - 0.5) * 1.3 - d * 0.30, 0.0, 1.0);
  vec3 fire = mix(vec3(0.42, 0.02, 0.002), vec3(1.35, 0.20, 0.012), smoothstep(0.06, 0.42, h)); fire = mix(fire, vec3(2.1, 0.78, 0.09), smoothstep(0.50, 0.88, h)); fire = mix(fire, vec3(3.0, 1.9, 0.55), smoothstep(0.92, 1.2, h));
  c = mix(c, fire, smoothstep(0.02, 0.22, h));
  gl_FragColor = vec4(c, a * min(1.0, life * 3.2) * 0.92 * dens);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

class SpritePool {
  constructor(scene, max, frag, opts, uniforms = {}) {
    this.max = max; this.list = [];
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.a = { pos: at('iPos', 3), data: at('iData', 4), col: at('iCol', 4), vel: at('iVel', 4) };
    g.instanceCount = 0; this.g = g;
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), atmos: { value: ATMOS }, atmosV: { value: new THREE.Vector4() }, tNoise: { value: noiseTexture() }, ...uniforms }, vertexShader: SPRITE_VERT, fragmentShader: frag, transparent: true, depthWrite: false, toneMapped: false, blending: opts.blending ?? THREE.NormalBlending, fog: !!opts.fog });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = opts.renderOrder || 6; scene.add(this.mesh);
  }
}

/** Colour used to light smoke; follows the current dimension. */
const smokeLight = { sunC: { value: new THREE.Color(1, 1, 1) }, skyC: { value: new THREE.Color(0.8, 0.8, 0.9) } };

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.pools = {
      glow: new SpritePool(scene, 1100, GLOW_FRAG, { blending: THREE.AdditiveBlending, renderOrder: 7 }),
      smoke: new SpritePool(scene, 420, SMOKE_FRAG, { fog: true, renderOrder: 6 }, smokeLight),
    };
    // solid debris stays real geometry so it catches light and shadow
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), toonMaterial({}), 600);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(600 * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = true;
    scene.add(m); this.shards = { mesh: m, max: 600, list: [] };
    this.rings = []; this.ringPool = []; this.lights = []; this.decals = []; this.corpses = [];
    this._dummy = new THREE.Object3D(); this._col = new THREE.Color();
    this.onShock = null; // set by the game: feeds the screen-space distortion
    this.groundAt = null; this.syncLights(); this.buildDecals(); this.buildBars();
  }
  setLook(L) { smokeLight.sunC.value.set(L.sunColor).multiplyScalar(Math.min(1.25, L.sunI * 0.36)); smokeLight.skyC.value.set(L.hemi[0]).lerp(new THREE.Color(0xffffff), 0.25); }

  /* ---------------- dynamic lights ---------------- */
  /** Keep a fixed number of point lights in the scene (changing the count would recompile every material mid-fight). */
  syncLights() {
    while (this.lights.length > gfx.lights) this.scene.remove(this.lights.pop().l);
    while (this.lights.length < gfx.lights) { const l = new THREE.PointLight(0xffffff, 0, 18, 1.7); this.scene.add(l); this.lights.push({ l, t: 0, dur: 1, k: 0 }); }
  }
  light(pos, color, power = 40, dur = 0.2, range = 14) {
    if (!this.lights.length) return;
    let s = this.lights[0]; for (const q of this.lights) if (q.l.intensity < s.l.intensity) s = q;
    if (s.l.intensity > power) return;
    s.l.position.copy(pos); s.l.color.set(color); s.l.distance = range; s.t = 0; s.dur = dur; s.k = power; s.l.intensity = power;
  }

  /* ---------------- particles ---------------- */
  emit(poolName, o) {
    const pool = poolName === 'shard' ? this.shards : this.pools[poolName];
    if (pool.list.length >= pool.max) pool.list.shift();
    const p = {
      pos: o.pos.clone(), vel: o.vel ? o.vel.clone() : V(), life: o.life ?? 1, max: o.life ?? 1, size: o.size ?? 1, grow: o.grow ?? 0, gravity: o.gravity ?? 0, drag: o.drag ?? 0,
      color: new THREE.Color(o.color ?? 0xffffff), heat: o.heat || -(o.alpha ?? 0.5), stretch: o.stretch ?? 0, seed: Math.random(), floor: o.floor, spin: o.spin ?? rnd(-0.6, 0.6), a: Math.random() * 6.28, rx: Math.random() * 6, ry: Math.random() * 6, trail: o.trail || 0, tt: 0,
    };
    pool.list.push(p); return p;
  }
  shatter(pos, colors, n = 16, power = 7) {
    const floor = this.groundAt ? this.groundAt(pos.x, pos.z) + 0.08 : pos.y - 0.5;
    for (let i = 0; i < n; i++) {
      const v = V(rnd(-1, 1), rnd(0.4, 1.8), rnd(-1, 1)).normalize().multiplyScalar(power * rnd(0.5, 1.2));
      this.emit('shard', { pos: V(pos.x + rnd(-0.5, 0.5), pos.y + Math.random(), pos.z + rnd(-0.5, 0.5)), vel: v, life: rnd(1.2, 2.2), size: rnd(0.5, 1.9), gravity: 22, drag: 0.4, color: colors[i % colors.length], spin: rnd(5, 14), floor });
    }
    this.smoke(pos, Math.min(6, 1 + n / 6), 0xb8aca0, 0.6);
    this.sparks(V(pos.x, pos.y + 0.6, pos.z), colors[0], 8, 7);
  }
  sparks(pos, color = 0xffffff, n = 8, speed = 8, dir = null) {
    for (let i = 0; i < n; i++) {
      const v = V(rnd(-1, 1), rnd(-0.4, 1.2), rnd(-1, 1)).normalize(); if (dir) v.addScaledVector(dir, 1.3).normalize();
      this.emit('glow', { pos, vel: v.multiplyScalar(speed * rnd(0.5, 1.7)), life: rnd(0.22, 0.6), size: rnd(0.05, 0.12), gravity: 15, drag: 1.6, color, stretch: 0.12 });
    }
    this.emit('glow', { pos, life: 0.09, size: 0.5, color });
  }
  smoke(pos, n = 10, color = 0xf0f0f0, size = 1) {
    for (let i = 0; i < n; i++) this.emit('smoke', { pos: V(pos.x + rnd(-0.35, 0.35), pos.y + rnd(0, 0.5), pos.z + rnd(-0.35, 0.35)), vel: V(rnd(-1.5, 1.5), rnd(0.4, 2), rnd(-1.5, 1.5)), life: rnd(0.7, 1.5), size: size * rnd(0.35, 0.75), grow: 1.7, gravity: -0.8, drag: 2.2, color });
  }
  burst(pos, color, n = 20, speed = 10, size = 1.2) {
    for (let i = 0; i < n; i++) {
      const v = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.3, 1.1));
      this.emit('glow', { pos, vel: v, life: rnd(0.3, 0.75), size: size * rnd(0.07, 0.17), drag: 3, color, stretch: 0.05 });
    }
    if (n > 8) this.emit('glow', { pos, life: 0.14, size: size * 0.9, color });
  }
  /** Layered blast: flash, light, rolling fireball that cools into smoke, streaking embers, debris, dust skirt, shock ring, distortion, scorch mark. */
  explosion(pos, radius = 4, color = 0xffa040, opts = {}) {
    const c = new THREE.Color(color), warm = c.r > 0.5 && c.b < 0.4, R = radius, q = gfx.post ? 1 : 0.6;
    this.emit('glow', { pos, life: 0.13, size: R * 0.95, color: warm ? 0xfff0c8 : color });
    this.emit('glow', { pos, life: 0.30, size: R * 0.4, color });
    this.light(V(pos.x, pos.y + 1.2, pos.z), color, 30 + R * 16, 0.42, R * 4.5);
    const balls = Math.round((6 + R * 1.7) * q);
    for (let i = 0; i < balls; i++) {
      const v = V(rnd(-1, 1), rnd(-0.1, 1.15), rnd(-1, 1)).normalize().multiplyScalar(R * rnd(0.9, 3.0));
      this.emit('smoke', { pos: V(pos.x + v.x * 0.06, pos.y + v.y * 0.06, pos.z + v.z * 0.06), vel: v, life: rnd(0.55, 1.35), size: R * rnd(0.16, 0.30), grow: 1.5, gravity: -2.2, drag: 3.6, color: warm ? 0x4a4038 : c.clone().lerp(new THREE.Color(0x505058), 0.6), heat: warm ? 1 : 0, alpha: 0.85 });
    }
    if (!warm) this.burst(pos, color, Math.round((16 + R * 4) * q), R * 3.4, 1.7);
    for (let i = 0; i < Math.round((8 + R * 3) * q); i++) {
      const v = V(rnd(-1, 1), rnd(0.1, 1.3), rnd(-1, 1)).normalize().multiplyScalar(R * rnd(2.2, 5));
      this.emit('glow', { pos, vel: v, life: rnd(0.4, 1.05), size: rnd(0.06, 0.13), gravity: 17, drag: 1.1, color: warm ? 0xffb050 : color, stretch: 0.11 });
    }
    if (this.groundAt) {
      const gy = this.groundAt(pos.x, pos.z);
      if (pos.y - gy < R * 0.8) {
        for (let i = 0; i < Math.round(10 * q); i++) { const a = (i / 10) * 6.28 + rnd(-0.2, 0.2); this.emit('smoke', { pos: V(pos.x + Math.cos(a) * 0.6, gy + 0.3, pos.z + Math.sin(a) * 0.6), vel: V(Math.cos(a) * R * 2.6, rnd(0.2, 1), Math.sin(a) * R * 2.6), life: rnd(0.6, 1.1), size: R * 0.13, grow: 2.2, drag: 3.4, color: 0xa89c8c }); }
        for (let i = 0; i < Math.round(R * 2 * q); i++) this.emit('shard', { pos: V(pos.x, gy + 0.3, pos.z), vel: V(rnd(-1, 1), rnd(0.8, 2), rnd(-1, 1)).normalize().multiplyScalar(R * rnd(1.4, 2.8)), life: rnd(0.9, 1.7), size: rnd(0.4, 1.1), gravity: 22, drag: 0.3, color: 0x4a423c, spin: rnd(6, 14), floor: gy + 0.06 });
        this.decal(V(pos.x, gy, pos.z), R * 0.62, warm ? 0xff7a20 : color);
      }
    }
    this.ring(pos, R * 1.15, color, 0.42);
    if (this.onShock && !opts.noShock) this.onShock(pos, Math.min(0.045, 0.010 + R * 0.0045), 0.42, 0.18 + R * 0.07);
  }
  /** Shot leaving the barrel: star flash + light + a few sparks thrown forward. */
  muzzle(pos, dir, color, size = 1) {
    this.emit('glow', { pos, vel: dir.clone().multiplyScalar(9 * size), life: 0.07, size: 0.30 * size, color, stretch: 0.16 });
    this.emit('glow', { pos, life: 0.055, size: 0.52 * size, color });
    this.light(V(pos.x + dir.x * 0.6, pos.y + 0.2, pos.z + dir.z * 0.6), color, 3.6 * size, 0.08, 7);
    for (let i = 0; i < 2 * size; i++) this.emit('glow', { pos, vel: dir.clone().multiplyScalar(rnd(6, 13)).add(V(rnd(-2.4, 2.4), rnd(-1, 3), rnd(-2.4, 2.4))), life: rnd(0.12, 0.28), size: 0.045, drag: 3, gravity: 8, color, stretch: 0.12 });
  }
  /** Bolt landing on something: sparks thrown back along the shot, a flash and (on ground/props) a puff of dust. */
  impact(pos, dir, color, { flesh = false, big = 1 } = {}) {
    const back = dir ? dir.clone().normalize().multiplyScalar(-1) : null;
    this.sparks(pos, color, Math.round(5 * big), 8, back);
    this.emit('glow', { pos, life: 0.12, size: 0.75 * big, color });
    this.light(pos, color, 9 * big, 0.12, 7);
    if (!flesh) for (let i = 0; i < 2; i++) this.emit('smoke', { pos, vel: V(rnd(-1, 1), rnd(0.4, 1.6), rnd(-1, 1)), life: rnd(0.4, 0.8), size: 0.22, grow: 2, drag: 2.5, gravity: -0.5, color: 0xb8b0a4 });
  }
  ring(pos, radius, color = 0xffffff, dur = 0.5) {
    let r = this.ringPool.pop();
    if (!r) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { c: { value: new THREE.Color() }, k: { value: 0 }, tNoise: { value: noiseTexture() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
        vertexShader: 'varying vec2 vQ; void main(){ vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 c; uniform float k; uniform sampler2D tNoise; varying vec2 vQ; void main(){ float d = length(vQ); float n = texture2D(tNoise, vec2(atan(vQ.y, vQ.x) * 0.6366, k * 0.4)).g; float w = mix(0.34, 0.07, k); float e = smoothstep(1.0 - w, 0.985, d + (n - 0.5) * 0.10) * smoothstep(1.0, 0.975, d); float inner = smoothstep(0.2, 1.0, d) * 0.10; gl_FragColor = vec4(c * (e * 2.2 + inner * step(d, 1.0)) * (1.0 - k) * (1.0 - k * 0.4), 1.0);
          #include <colorspace_fragment>
        }`,
      });
      r = { m: new THREE.Mesh(this._ringGeo ||= new THREE.CircleGeometry(1, 56), mat) }; r.m.rotation.x = -Math.PI / 2; r.m.renderOrder = 5;
    }
    r.m.material.uniforms.c.value.set(color); r.m.material.uniforms.k.value = 0; r.m.position.copy(pos); r.m.position.y += 0.15; r.m.scale.setScalar(0.1);
    this.scene.add(r.m); r.t = 0; r.dur = dur; r.radius = radius; this.rings.push(r);
  }

  /* ---------------- ground decals ---------------- */
  buildDecals() {
    const geo = new THREE.PlaneGeometry(2, 2, 6, 6); geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { c: { value: new THREE.Color() }, k: { value: 1 }, heat: { value: 0 }, s: { value: Math.random() }, tNoise: { value: noiseTexture() } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, toneMapped: false,
        vertexShader: 'varying vec2 vQ; void main(){ vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 c; uniform float k, heat, s; uniform sampler2D tNoise; varying vec2 vQ; void main(){ float d = length(vQ); float n = texture2D(tNoise, vQ * 0.22 + s).g; float ray = texture2D(tNoise, vec2(atan(vQ.y, vQ.x) * 0.9549, s)).g; float a = smoothstep(1.0, 0.15, d + (ray - 0.5) * 0.7 + (n - 0.5) * 0.4); float cr = smoothstep(0.10, 0.0, texture2D(tNoise, vQ * 0.12 + s).a) * smoothstep(0.8, 0.2, d);
          gl_FragColor = vec4(mix(vec3(0.016, 0.013, 0.012), c * 3.0, cr * heat), a * 0.82 * k);
          #include <colorspace_fragment>
        }`,
      });
      const m = new THREE.Mesh(geo.clone(), mat); m.visible = false; m.renderOrder = 1; m.frustumCulled = false; this.scene.add(m);
      this.decals.push({ m, t: 99, dur: 1 });
    }
    this._d = 0;
  }
  decal(pos, radius, color, dur = 14) {
    if (!gfx.post) return;
    const d = this.decals[this._d = (this._d + 1) % this.decals.length], u = d.m.material.uniforms, p = d.m.geometry.attributes.position;
    // drape the patch over the terrain
    const rot = Math.random() * 6.28, cs = Math.cos(rot), sn = Math.sin(rot);
    for (let i = 0; i < p.count; i++) { const gx = (i % 7) / 3 - 1, gz = Math.floor(i / 7) / 3 - 1, x = (gx * cs - gz * sn) * radius, z = (gx * sn + gz * cs) * radius; p.setXYZ(i, x, (this.groundAt ? this.groundAt(pos.x + x, pos.z + z) : pos.y) - pos.y + 0.04, z); }
    p.needsUpdate = true;
    u.c.value.set(color); u.s.value = Math.random(); u.k.value = 1; u.heat.value = 1; d.m.position.copy(pos); d.m.visible = true; d.t = 0; d.dur = dur;
  }

  /* ---------------- bodies ---------------- */
  /** Take over a defeated enemy's rig: it is knocked back, slumps and burns away. */
  corpse(rig, { vel = null, color = 0x6cff4c, dur = 0.85, spin = true, pops = 0 } = {}) {
    if (!gfx.post || !rig.material?.userData.dissolve) { this.scene.remove(rig.root); return; }
    rig.root.traverse((o) => { if (o.userData.outline) o.visible = false; if (o.isMesh) o.castShadow = false; });
    rig.material.userData.dissolveColor.value.set(color); rig.material.emissive?.setRGB(0, 0, 0);
    this.corpses.push({ rig, t: 0, dur, vel: vel ? vel.clone() : V(), tip: spin ? 1 : 0, scale: rig.root.scale.x, et: 0, color, pops, pt: 0.25 });
    if (this.corpses.length > 14) this.endCorpse(this.corpses.shift());
  }
  endCorpse(c) { this.scene.remove(c.rig.root); c.rig.dispose?.(); }

  /* ---------------- health bars ---------------- */
  buildBars() {
    const max = 48, g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.barA = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.barB = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.barA.setUsage(THREE.DynamicDrawUsage); this.barB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.barA); g.setAttribute('iB', this.barB); g.instanceCount = 0; this.barG = g;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
      vertexShader: 'attribute vec4 iA, iB; varying vec2 vQ; varying vec4 vB; void main(){ vQ = position.xy; vB = iB; vec4 mv = viewMatrix * vec4(iA.xyz, 1.0); float d = clamp(-mv.z, 5.0, 30.0) / 14.0; mv.xy += position.xy * vec2(iA.w, 0.055) * d; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec2 vQ; varying vec4 vB; void main(){ float x = vQ.x * 0.5 + 0.5; vec3 c = vec3(0.02, 0.025, 0.03); float a = 0.72; float in1 = step(abs(vQ.y), 0.62) * step(0.012, x) * step(x, 0.988);
        if (in1 > 0.5) { if (x < vB.x) { c = mix(vec3(1.0, 0.16, 0.16), vec3(1.0, 0.62, 0.12), vB.w) * (0.85 + 0.35 * vQ.y); a = 1.0; } else if (x < vB.y) { c = vec3(1.0, 0.92, 0.75); a = 1.0; } }
        gl_FragColor = vec4(c, a * vB.z);
        #include <colorspace_fragment>
      }`,
    });
    this.bars = new THREE.Mesh(g, m); this.bars.frustumCulled = false; this.bars.renderOrder = 9; this.scene.add(this.bars);
  }
  /** Called each frame with living enemies; a bar shows for a few seconds after a hit. */
  drawBars(list, dt) {
    let n = 0; const A = this.barA.array, B = this.barB.array;
    for (const e of list) {
      e.barT = e.flashT > 0 ? 3.2 : (e.barT || 0) - dt; const hp = e.hp / e.maxHp;
      e.barLag = e.barLag === undefined ? 1 : e.barLag > hp ? Math.max(hp, damp(e.barLag, hp, 5, dt)) : hp;
      if (e.barT <= 0 || hp >= 0.999 || n >= 48) continue;
      const i = n * 4; A[i] = e.pos.x; A[i + 1] = e.pos.y + e.height + 0.42; A[i + 2] = e.pos.z; A[i + 3] = e.elite ? 0.92 : 0.62;
      B[i] = hp; B[i + 1] = e.barLag; B[i + 2] = Math.min(1, e.barT * 2); B[i + 3] = e.elite ? 1 : 0; n++;
    }
    this.barG.instanceCount = n; this.bars.visible = n > 0; if (n) { this.barA.needsUpdate = true; this.barB.needsUpdate = true; }
  }

  /* ---------------- per frame ---------------- */
  update(dt) {
    for (const name in this.pools) {
      const pool = this.pools[name], list = pool.list, { pos, data, col, vel } = pool.a, P = pos.array, D = data.array, C = col.array, W = vel.array; let w = 0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i]; p.life -= dt; if (p.life <= 0) continue;
        p.vel.y -= p.gravity * dt; p.vel.multiplyScalar(Math.exp(-p.drag * dt)); p.pos.addScaledVector(p.vel, dt); p.a += p.spin * dt;
        const k = p.life / p.max, i3 = w * 3, i4 = w * 4;
        P[i3] = p.pos.x; P[i3 + 1] = p.pos.y; P[i3 + 2] = p.pos.z;
        D[i4] = name === 'smoke' ? p.size * (1 + (1 - k * k) * p.grow) * Math.min(1, (1 - k) * 9 + 0.45) : p.size * (0.35 + 0.65 * k); D[i4 + 1] = p.a; D[i4 + 2] = k; D[i4 + 3] = p.seed;
        const f = name === 'glow' ? Math.min(1, k * 1.8) : 1; C[i4] = p.color.r * f; C[i4 + 1] = p.color.g * f; C[i4 + 2] = p.color.b * f; C[i4 + 3] = p.heat;
        W[i4] = p.vel.x; W[i4 + 1] = p.vel.y; W[i4 + 2] = p.vel.z; W[i4 + 3] = p.stretch;
        list[w++] = p;
      }
      list.length = w; pool.g.instanceCount = w; pool.mesh.visible = w > 0;
      if (w) for (const a of [pos, data, col, vel]) { a.clearUpdateRanges(); a.addUpdateRange(0, w * a.itemSize); a.needsUpdate = true; }
    }
    { const s = this.shards, list = s.list, d = this._dummy; let w = 0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i]; p.life -= dt; if (p.life <= 0) continue;
        p.vel.y -= p.gravity * dt; p.vel.multiplyScalar(Math.exp(-p.drag * dt)); p.pos.addScaledVector(p.vel, dt);
        if (p.floor !== undefined && p.pos.y < p.floor) { p.pos.y = p.floor; p.vel.y *= -0.38; p.vel.x *= 0.62; p.vel.z *= 0.62; p.spin *= 0.55; }
        p.rx += p.spin * dt; p.ry += p.spin * 0.7 * dt;
        d.position.copy(p.pos); d.rotation.set(p.rx, p.ry, 0); d.scale.setScalar(Math.max(0.001, p.size * Math.min(1, (p.life / p.max) * 3))); d.updateMatrix(); s.mesh.setMatrixAt(w, d.matrix); s.mesh.setColorAt(w, p.color); list[w++] = p;
      }
      list.length = w; s.mesh.count = w; s.mesh.visible = w > 0; if (w) { s.mesh.instanceMatrix.needsUpdate = true; s.mesh.instanceColor.needsUpdate = true; }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const k = Math.min(1, r.t / r.dur);
      r.m.scale.setScalar(Math.max(0.01, r.radius * (1 - Math.pow(1 - k, 3)))); r.m.material.uniforms.k.value = k;
      if (k >= 1) { this.scene.remove(r.m); this.ringPool.push(r); this.rings.splice(i, 1); }
    }
    for (const s of this.lights) { if (s.l.intensity <= 0) continue; s.t += dt; const k = 1 - s.t / s.dur; s.l.intensity = k > 0 ? s.k * k * k : 0; }
    for (const d of this.decals) { if (!d.m.visible) continue; d.t += dt; const u = d.m.material.uniforms; u.heat.value = Math.max(0, 1 - d.t / 2.6); u.k.value = clamp((d.dur - d.t) / 3, 0, 1); if (d.t >= d.dur) d.m.visible = false; }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i], r = c.rig.root; c.t += dt; const k = c.t / c.dur;
      if (k >= 1) { this.endCorpse(c); this.corpses.splice(i, 1); continue; }
      c.vel.y -= 20 * dt; c.vel.x *= Math.exp(-2.4 * dt); c.vel.z *= Math.exp(-2.4 * dt); r.position.addScaledVector(c.vel, dt);
      const gy = this.groundAt ? this.groundAt(r.position.x, r.position.z) : 0; if (r.position.y < gy) { r.position.y = gy; c.vel.y = 0; }
      if (c.tip) r.rotation.x = damp(r.rotation.x, -1.35, 5, dt);
      if (c.pops > 0) { c.pt -= dt; if (c.pt <= 0) { c.pt = 0.27; c.pops--; const h = (c.rig.dims?.height || 2) * c.scale; this.explosion(V(r.position.x + rnd(-1, 1) * h * 0.3, r.position.y + rnd(0.2, 0.9) * h, r.position.z + rnd(-1, 1) * h * 0.3), 2.2 + Math.random() * 1.4, 0xff8a30, { noShock: true }); this.onPop?.(r.position); } }
      c.rig.material.userData.dissolve.value = 0.02 + Math.max(0, k - 0.12) * 1.1; if (c.rig.glowMaterial) c.rig.glowMaterial.color.setScalar(Math.max(0, 1 - k * 1.6));
      c.et -= dt; if (c.et <= 0) { c.et = 0.045; const h = (c.rig.dims?.height || 1.6) * c.scale; this.emit('glow', { pos: V(r.position.x + rnd(-0.4, 0.4), r.position.y + rnd(0.1, h * 0.7), r.position.z + rnd(-0.4, 0.4)), vel: V(rnd(-0.6, 0.6), rnd(1, 2.6), rnd(-0.6, 0.6)), life: rnd(0.4, 0.9), size: rnd(0.05, 0.11), drag: 1, color: c.color }); }
    }
  }
  clear() {
    for (const n in this.pools) { this.pools[n].list.length = 0; this.pools[n].g.instanceCount = 0; this.pools[n].mesh.visible = false; }
    this.shards.list.length = 0; this.shards.mesh.count = 0; this.barG.instanceCount = 0;
    for (const r of this.rings) { this.scene.remove(r.m); this.ringPool.push(r); } this.rings.length = 0;
    for (const s of this.lights) s.l.intensity = 0;
    for (const d of this.decals) d.m.visible = false;
    for (const c of this.corpses) this.endCorpse(c); this.corpses.length = 0;
  }
}
