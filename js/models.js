// =============================================================================
// models.js — world props built from smooth primitives, plus the shared math,
// noise and toon-shading helpers. Characters, enemies, bosses, weapons and gear
// are sculpted offline (tools/bake) and handed out by cast.js.
// =============================================================================
import * as THREE from 'three';
import { ATMOS } from './gfx.js';

/* ----------------------------------------------------------------------------
 * Math helpers
 * ------------------------------------------------------------------------- */
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;
export function angleDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
export function dampAngle(a, b, lambda, dt) { return a + angleDiff(a, b) * (1 - Math.exp(-lambda * dt)); }

/** Deterministic seeded RNG (mulberry32) with helpers. */
export function makeRng(seed = 1) {
  let s = (seed >>> 0) || 0x9e3779b9;
  const r = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (lo, hi) => lo + (hi - lo) * r();
  r.int = (lo, hi) => Math.floor(lo + (hi - lo + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  r.weighted = (entries) => { // [[value, weight], ...]
    let total = 0; for (const e of entries) total += e[1];
    let x = r() * total;
    for (const e of entries) { x -= e[1]; if (x <= 0) return e[0]; }
    return entries[entries.length - 1][0];
  };
  return r;
}

function ihash(x, y, z, s) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x1b873593) ^ Math.imul(s | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967295;
}
const quintic = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Smooth 2D value noise in [-1, 1] (C2 continuous). */
export function noise2(x, z, s = 0) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const u = quintic(x - xi), v = quintic(z - zi);
  const a = ihash(xi, zi, 0, s), b = ihash(xi + 1, zi, 0, s);
  const c = ihash(xi, zi + 1, 0, s), d = ihash(xi + 1, zi + 1, 0, s);
  return lerp(lerp(a, b, u), lerp(c, d, u), v) * 2 - 1;
}
/** Smooth 3D value noise in [-1, 1]. */
export function noise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = quintic(x - xi), v = quintic(y - yi), w = quintic(z - zi);
  const c000 = ihash(xi, yi, zi, s), c100 = ihash(xi + 1, yi, zi, s);
  const c010 = ihash(xi, yi + 1, zi, s), c110 = ihash(xi + 1, yi + 1, zi, s);
  const c001 = ihash(xi, yi, zi + 1, s), c101 = ihash(xi + 1, yi, zi + 1, s);
  const c011 = ihash(xi, yi + 1, zi + 1, s), c111 = ihash(xi + 1, yi + 1, zi + 1, s);
  const x00 = lerp(c000, c100, u), x10 = lerp(c010, c110, u), x01 = lerp(c001, c101, u), x11 = lerp(c011, c111, u);
  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2 - 1;
}
/** Fractal Brownian motion over noise2, normalised to roughly [-1, 1]. */
export function fbm2(x, z, octaves = 4, s = 0) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) { sum += noise2(x * f, z * f, s + i * 17) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
  return sum / norm;
}

/* ----------------------------------------------------------------------------
 * Toon shading + ink outline
 * ------------------------------------------------------------------------- */
let _gradient = null;
/** Painterly light ramp: a deep shadow plateau, one soft terminator, a bright lit plateau. Smooth enough that low-poly scenery never shows facets, graphic enough to stay cel. */
function lightRamp(stops) {
  const N = 128, d = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1); let v = stops[0][1];
    for (let k = 1; k < stops.length; k++) { const [x0, v0] = stops[k - 1], [x1, v1] = stops[k]; if (x >= x0) v = lerp(v0, v1, smoothstep(x0, x1, Math.min(x, x1))); }
    d[i] = Math.round(clamp(v, 0, 1) * 255);
  }
  const t = new THREE.DataTexture(d, N, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
export function toonGradient() { return (_gradient ||= lightRamp([[0, 0.06], [0.44, 0.16], [0.60, 0.72], [0.78, 0.90], [1, 1]])); }
export function toonMaterial(opts = {}) {
  return new THREE.MeshToonMaterial({ gradientMap: toonGradient(), ...opts });
}

/** Screen-space-stable BackSide hull outline (supports instancing + fog). */
export const OUTLINE_MATERIAL = new THREE.ShaderMaterial({
  name: 'outline',
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { thickness: { value: 0.0030 }, outlineColor: { value: new THREE.Color(0x0b0a14) }, atmos: { value: ATMOS } },
  ]),
  vertexShader: /* glsl */`
    uniform float thickness;
    #include <common>
    #include <fog_pars_vertex>
    void main() {
      vec3 objectNormal = normal;
      #ifdef USE_INSTANCING
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * (mat3(instanceMatrix) * objectNormal));
      #else
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * objectNormal);
      #endif
      float dist = clamp(-mvPosition.z, 1.6, 26.0); // constant screen width up close, then thins out so distant scenery is not a mass of black lines
      mvPosition.xyz += n * thickness * dist;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 outlineColor;
    #include <common>
    #include <fog_pars_fragment>
    void main() {
      gl_FragColor = vec4(outlineColor, 1.0);
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
  side: THREE.BackSide,
  fog: true, toneMapped: false,
  polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 4, // keeps hull back-faces from peeking through thin surfaces
});

export function addOutline(mesh) {
  let o;
  if (mesh.isInstancedMesh) {
    o = new THREE.InstancedMesh(mesh.geometry, OUTLINE_MATERIAL, mesh.count);
    o.instanceMatrix = mesh.instanceMatrix;
    o.count = mesh.count;
    o.frustumCulled = mesh.frustumCulled;
  } else {
    o = new THREE.Mesh(mesh.geometry, OUTLINE_MATERIAL);
  }
  o.castShadow = false; o.receiveShadow = false;
  o.userData.outline = true;
  o.raycast = () => {};
  mesh.add(o);
  return o;
}

/* ----------------------------------------------------------------------------
 * Smooth geometry primitives
 * ------------------------------------------------------------------------- */
/** Mesh detail level (1 = full HD). Set once at startup: phones / Performance mode build lighter meshes. */
let DETAIL = 1;
export function setModelDetail(k) { DETAIL = clamp(k, 0.4, 1); }
/** Scenery is built at lower segment counts than characters: there are hundreds of props on screen. */
export function withDetail(k, fn) { const prev = DETAIL; DETAIL = clamp(prev * k, 0.12, 1); try { return fn(); } finally { DETAIL = prev; } }
const sd = (n, min = 3) => Math.max(min, Math.round(n * DETAIL));
export const G = {
  sphere: (r = 1, w = 32, h = 24) => new THREE.SphereGeometry(r, sd(w, 8), sd(h, 6)),
  hemi: (r = 1, thetaLen = Math.PI / 2, w = 32, h = 16) => new THREE.SphereGeometry(r, sd(w, 8), sd(h, 4), 0, TAU, 0, thetaLen),
  capsule: (r, len, cap = 10, rad = 24) => new THREE.CapsuleGeometry(r, Math.max(0.001, len), sd(cap, 3), sd(rad, 8)),
  cyl: (rt, rb, h, rad = 32, hs = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, sd(rad, 6), hs, open),
  cone: (r, h, rad = 28) => new THREE.ConeGeometry(r, h, sd(rad, 6), 4),
  torus: (R, r, rs = 16, ts = 48, arc = TAU) => new THREE.TorusGeometry(R, r, sd(rs, 5), sd(ts, 10), arc),
  lathe: (pts, seg = 40, phiStart = 0, phiLen = TAU) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), sd(seg, 8), phiStart, phiLen),
  tube: (pts, r = 0.05, seg = 48, rad = 12) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), sd(seg, 8), r, sd(rad, 5), false),
  /** Rounded box built by inflating a sphere around an inner box: perfectly smooth normals. */
  roundBox(w, h, d, r = 0.06, seg = 28) {
    r = Math.min(r, w / 2, h / 2, d / 2);
    const sg = sd(seg, 10); const g = new THREE.SphereGeometry(1, sg, Math.max(6, sg >> 1));
    const p = g.attributes.position, n = g.attributes.normal;
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    const sgn = (v) => (v > 1e-6 ? 1 : v < -1e-6 ? -1 : 0);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, x * r + sgn(x) * hx, y * r + sgn(y) * hy, z * r + sgn(z) * hz);
      n.setXYZ(i, x, y, z);
    }
    g.computeBoundingSphere();
    return g;
  },
  /** Organic noise-displaced sphere (boulders, flesh, canopies). */
  blob(r = 1, amp = 0.2, seed = 1, freq = 1.6, w = 40, h = 28) {
    const g = new THREE.SphereGeometry(r, sd(w, 12), sd(h, 8));
    const p = g.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const nn = v.clone().normalize();
      const d = 1 + amp * noise3(nn.x * freq + seed, nn.y * freq, nn.z * freq - seed, seed);
      v.copy(nn).multiplyScalar(r * d);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  },
  /** Smooth gear with rounded teeth (Gear World). */
  gear(R = 1, thick = 0.3, teeth = 12) {
    const shape = new THREE.Shape();
    const steps = teeth * 16;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * TAU;
      const tooth = 0.5 + 0.5 * Math.cos(a * teeth);
      const rr = R * (0.84 + 0.16 * smoothstep(0.25, 0.75, tooth));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    const hole = new THREE.Path(); hole.absarc(0, 0, R * 0.32, 0, TAU, true); shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.2, bevelSize: R * 0.04, bevelSegments: 4, curveSegments: 24 });
    g.translate(0, 0, -thick / 2);
    g.computeVertexNormals();
    return g;
  },
};

/* ----------------------------------------------------------------------------
 * PartBuilder — accumulates coloured parts and merges them into one geometry
 * ------------------------------------------------------------------------- */
const _UP = new THREE.Vector3(0, 1, 0);
export function mergeParts(parts) {
  if (!parts.length) return null;
  let vc = 0, ic = 0;
  for (const p of parts) { const n = p.geo.attributes.position.count; vc += n; ic += p.geo.index ? p.geo.index.count : n; }
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), col = new Float32Array(vc * 3);
  const idx = vc > 65535 ? new Uint32Array(ic) : new Uint16Array(ic);
  let vo = 0, io = 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const p of parts) {
    const g = p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const pa = g.attributes.position, na = g.attributes.normal;
    nm.getNormalMatrix(p.m);
    for (let i = 0; i < pa.count; i++) {
      const o = (vo + i) * 3;
      v.fromBufferAttribute(pa, i).applyMatrix4(p.m); pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); nor[o] = v.x; nor[o + 1] = v.y; nor[o + 2] = v.z;
      col[o] = p.color.r; col[o + 1] = p.color.g; col[o + 2] = p.color.b;
    }
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo; io += g.index.count; }
    else { for (let i = 0; i < pa.count; i++) idx[io + i] = vo + i; io += pa.count; }
    vo += pa.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

export class PartBuilder {
  constructor() { this.solid = []; this.glow = []; }
  add(geo, color, t = {}, glow = false) {
    const pos = new THREE.Vector3(...(t.pos || [0, 0, 0]));
    const q = new THREE.Quaternion();
    if (t.dir) q.setFromUnitVectors(_UP, new THREE.Vector3(...t.dir).normalize());
    if (t.rot) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...t.rot)));
    const s = t.scale == null ? new THREE.Vector3(1, 1, 1)
      : typeof t.scale === 'number' ? new THREE.Vector3(t.scale, t.scale, t.scale) : new THREE.Vector3(...t.scale);
    const m = new THREE.Matrix4().compose(pos, q, s);
    (glow ? this.glow : this.solid).push({ geo, color: new THREE.Color(color), m });
    return this;
  }
  glowAdd(geo, color, t) { return this.add(geo, color, t, true); }
  build() { return { solid: mergeParts(this.solid), glow: mergeParts(this.glow) }; }
}

/** Turn merged geometries into a renderable group with outline + glow layer. */
export function meshFromGeos(geos, { material, glowMaterial, outline = true, shadow = true } = {}) {
  const group = new THREE.Group();
  if (geos.solid) {
    const m = new THREE.Mesh(geos.solid, material || toonMaterial({ vertexColors: true }));
    m.castShadow = shadow; m.receiveShadow = shadow;
    if (outline) addOutline(m);
    group.add(m);
    group.userData.solid = m;
  }
  if (geos.glow) {
    const g = new THREE.Mesh(geos.glow, glowMaterial || new THREE.MeshBasicMaterial({ vertexColors: true }));
    group.add(g);
    group.userData.glow = g;
  }
  return group;
}

const staticCache = new Map();
/** Build (and cache) a static, non-rigged model. Returns a fresh group each time. */
export function buildStatic(key, fn, opts = {}) {
  let geos = staticCache.get(key);
  if (!geos) { const pb = new PartBuilder(); fn(pb); geos = pb.build(); staticCache.set(key, geos); }
  return meshFromGeos(geos, opts);
}

/* ----------------------------------------------------------------------------
 * Props (world objects) — returned as static groups
 * ------------------------------------------------------------------------- */
export function buildProp(type, variant = 0, palette = {}) { return withDetail(0.3, () => _buildProp(type, variant, palette)); }
function _buildProp(type, variant = 0, palette = {}) {
  const key = `prop_${type}_${variant}_${palette.key || ''}`; // (same shape + same world = one shared mesh)
  return buildStatic(key, (p) => {
    const rr = makeRng(variant * 7919 + type.length * 31);
    const c1 = palette.c1 ?? 0x8a6a4a, c2 = palette.c2 ?? 0x5a4a3a, glow = palette.glow ?? 0xffb040;
    switch (type) {
      case 'crystal': { // fat shards, each with a pale core and a dark collar
        const n = 3 + (variant % 3), core = new THREE.Color(glow).lerp(new THREE.Color(0xffffff), 0.6).getHex(), deep = new THREE.Color(glow).multiplyScalar(0.62).getHex();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rr.range(0, 0.6), tilt = rr.range(0.15, 0.5), h = rr.range(1.2, 2.6), dir = [Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt)], at = (t, r = 0.3) => [Math.sin(a) * r + dir[0] * t, dir[1] * t, Math.cos(a) * r + dir[2] * t];
          p.add(G.cyl(0.30, 0.25, h * 0.7, 6), glow, { pos: at(h * 0.36), dir }); p.glowAdd(G.cyl(0, 0.30, h * 0.34, 6), glow, { pos: at(h * 0.88), dir }); p.glowAdd(G.cyl(0.05, 0.07, h * 0.5, 6), core, { pos: at(h * 0.42, 0.53), dir }); p.add(G.torus(0.25, 0.07, 8, 12), deep, { pos: at(h * 0.08), dir, rot: [Math.PI / 2, 0, 0] });
        }
        p.add(G.blob(0.62, 0.25, variant + 3), c2, { pos: [0, 0.1, 0], scale: [1, 0.45, 1] });
        break;
      }
      case 'scrap':
        p.add(G.blob(0.9, 0.3, variant + 11), c2, { pos: [0, 0.2, 0], scale: [1.2, 0.5, 1] });
        p.add(G.gear(0.5, 0.14, 9), c1, { pos: [0.3, 0.6, 0.1], rot: [1.1, 0.3, 0] });
        p.add(G.cyl(0.08, 0.08, 1.6, 16), 0x6a6a72, { pos: [-0.3, 0.6, 0], rot: [0.3, 0, 1.0] });
        p.add(G.roundBox(0.6, 0.3, 0.5, 0.08), 0x8a3a2a, { pos: [-0.2, 0.55, 0.45], rot: [0.2, 0.6, 0.1] });
        p.add(G.torus(0.3, 0.09, 12, 32), 0x2a2a2a, { pos: [0.5, 0.35, -0.4], rot: [1.3, 0, 0.2] });
        break;
      case 'tree': { // three shapes: cotton puffs, a stacked cone of cushions, a spotted parasol
        const h = 3 + rr.range(0, 1.5), kind = variant % 3, hi = new THREE.Color(c1).lerp(new THREE.Color(0xffffff), 0.28).getHex(), lo = new THREE.Color(c1).multiplyScalar(0.72).getHex(), bx = rr.range(-0.35, 0.35), bz = rr.range(-0.35, 0.35);
        p.add(G.tube([[0, -0.1, 0], [bx, h * 0.4, bz], [-bx, h * 0.8, -bz], [0, h, 0]], 0.24, 24, 12), c2);
        for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; p.add(new THREE.CapsuleGeometry(0.13, 0.42, 2, 6), c2, { pos: [Math.sin(a) * 0.32, 0.10, Math.cos(a) * 0.32], dir: [Math.sin(a), 0.42, Math.cos(a)] }); }
        if (kind === 0) {
          for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + variant; p.add(G.sphere(rr.range(0.85, 1.15), 26, 18), i % 2 ? c1 : lo, { pos: [Math.sin(a) * 1.05, h + rr.range(-0.15, 0.25), Math.cos(a) * 1.05] }); }
          p.add(G.sphere(1.45, 28, 20), c1, { pos: [0, h + 0.75, 0] }); p.add(G.sphere(0.62, 20, 14), hi, { pos: [0.55, h + 1.75, 0.45] }); p.add(G.sphere(0.40, 16, 12), hi, { pos: [-0.7, h + 1.5, 0.6] });
        } else if (kind === 1) {
          for (let i = 0; i < 4; i++) p.add(G.sphere(1.5 - i * 0.32, 28, 16), i % 2 ? hi : c1, { pos: [Math.sin(i * 2) * 0.14, h - 0.35 + i * 0.86, Math.cos(i * 2) * 0.14], scale: [1, 0.52, 1] });
          p.add(G.tube([[0, h + 2.5, 0], [0.05, h + 2.95, 0], [0.32, h + 3.1, 0], [0.38, h + 2.85, 0], [0.2, h + 2.8, 0]], 0.08, 18, 8), c1);
        } else {
          p.add(G.lathe([[0, 1.05], [0.75, 0.92], [1.45, 0.50], [1.82, 0.0], [1.78, -0.14], [1.5, -0.06], [0.5, 0.10], [0, 0.10]], 32), c1, { pos: [0, h, 0] }); p.add(G.cyl(0.42, 0.2, 0.3, 16), hi, { pos: [0, h + 0.02, 0] });
          for (let i = 0; i < 7; i++) { const a = i * 0.898 + variant, r = i ? 1.02 : 0, y = i ? 0.78 : 1.03; p.add(G.sphere(i ? 0.26 : 0.34, 16, 10), hi, { pos: [Math.sin(a) * r, h + y, Math.cos(a) * r], scale: [1, 0.35, 1], rot: [Math.cos(a) * 0.5 * (r ? 1 : 0), 0, -Math.sin(a) * 0.5 * (r ? 1 : 0)] }); }
        }
        if (palette.fruit) for (let i = 0; i < 5; i++) { const a = i * 1.257 + variant, r = kind === 2 ? 1.5 : 1.25, y = h - (kind === 2 ? 0.45 : 0.55); p.add(G.cyl(0.02, 0.02, 0.5, 6), c2, { pos: [Math.sin(a) * r, y + 0.25, Math.cos(a) * r] }); p.glowAdd(G.sphere(0.17, 14, 10), glow, { pos: [Math.sin(a) * r, y, Math.cos(a) * r] }); }
        break;
      }
      case 'deadtree': { // bare, curly and slightly offended
        const h = 3.2 + rr.range(0, 1.2), curl = (x, y, z, a, k) => { const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8, w = t * 5.2, r = k * (1 - t * 0.72); pts.push([x + Math.sin(a) * (k + t * k * 0.6 - Math.cos(w) * r), y + Math.sin(w) * r, z + Math.cos(a) * (k + t * k * 0.6 - Math.cos(w) * r)]); } return pts; };
        p.add(G.tube([[0, -0.1, 0], [0.28, h * 0.4, 0.1], [-0.18, h * 0.75, 0], [0.05, h, 0]], 0.21, 28, 12), c2); p.add(G.tube(curl(0.05, h, 0, variant * 1.1, 0.42), 0.12, 26, 8), c2); p.add(G.sphere(0.21, 12, 10), c2, { pos: [0.05, h, 0] });
        for (let i = 0; i < 4; i++) { const a = i * 1.57 + rr.range(0, 0.8), y = h * (0.42 + i * 0.13); p.add(G.tube([[0, y, 0], [Math.sin(a) * 0.4, y + 0.12, Math.cos(a) * 0.4], [Math.sin(a) * 0.7, y + 0.42, Math.cos(a) * 0.7]], 0.09, 12, 8), c2); p.add(G.tube(curl(Math.sin(a) * 0.7, y + 0.42, Math.cos(a) * 0.7, a, rr.range(0.2, 0.32)), 0.075, 20, 7), c2); }
        for (let i = 0; i < 4; i++) { const a = i * 1.571; p.add(new THREE.CapsuleGeometry(0.11, 0.4, 2, 6), c2, { pos: [Math.sin(a) * 0.3, 0.08, Math.cos(a) * 0.3], dir: [Math.sin(a), 0.4, Math.cos(a)] }); }
        p.add(G.torus(0.13, 0.05, 8, 18), 0x15101a, { pos: [0.24, h * 0.46, 0.20], scale: [1, 1.3, 1] });
        break;
      }
      case 'boulder': { // two fat stones with a painted top and a crack
        const hi = new THREE.Color(c1).lerp(new THREE.Color(0xffffff), 0.18).getHex(), ink = new THREE.Color(c2).multiplyScalar(0.45).getHex();
        p.add(G.blob(1.2, 0.16, variant + 5, 1.1), c2, { pos: [0, 0.6, 0], scale: [1.2, 0.85, 1] }); p.add(G.blob(1.02, 0.16, variant + 5, 1.1), c1, { pos: [0.06, 0.86, 0.02], scale: [1.14, 0.80, 0.96] });
        p.add(G.blob(0.6, 0.16, variant + 9, 1.1), c1, { pos: [1.05, 0.3, 0.45] }); p.add(G.sphere(0.24, 14, 10), hi, { pos: [1.15, 0.72, 0.55], scale: [1, 0.5, 1] }); p.add(G.blob(0.34, 0.16, variant + 2, 1.1), c2, { pos: [-1.1, 0.16, 0.7] });
        p.add(G.tube([[-0.45, 0.9, 0.86], [-0.30, 0.68, 0.98], [-0.42, 0.48, 1.02], [-0.22, 0.26, 1.02]], 0.028, 12, 5), ink);
        break;
      }
      case 'pillar':
        p.add(G.cyl(0.9, 1.1, 8, 40), c1, { pos: [0, 4, 0] });
        p.add(G.torus(1.0, 0.18, 14, 40), c2, { pos: [0, 0.3, 0], rot: [Math.PI / 2, 0, 0] });
        p.add(G.torus(0.92, 0.16, 14, 40), c2, { pos: [0, 7.8, 0], rot: [Math.PI / 2, 0, 0] });
        p.glowAdd(G.torus(0.93, 0.05, 8, 40), glow, { pos: [0, 4, 0], rot: [Math.PI / 2, 0, 0] });
        break;
      case 'spire': { // a coral horn: painted hoops, blowholes and frilly shelves
        const R = (y) => 0.12 + 1.9 * Math.pow(1 - y / 13.6, 1.25), lx = (y) => Math.sin(y * 0.34 + variant) * 0.35 * (y / 13), pts = []; for (let i = 0; i <= 16; i++) pts.push([R(i * 0.85), i * 0.85]);
        const g = G.lathe(pts, 32), q = g.attributes.position; for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) + lx(q.getY(i))); g.computeVertexNormals(); p.add(g, c2);
        for (let i = 0; i < 6; i++) { const y = 1.3 + i * 1.9; p.add(G.torus(R(y) + 0.02, 0.17 - i * 0.015, 10, 32), c1, { pos: [lx(y), y, 0], rot: [Math.PI / 2, 0, 0] }); }
        for (let i = 0; i < 7; i++) { const a = i * 2.4 + variant, y = 2.2 + i * 1.25, r = R(y) + 0.02, d = [Math.sin(a), 0.1, Math.cos(a)]; if (i % 2) { p.add(G.torus(0.24, 0.10, 8, 18), c1, { pos: [lx(y) + d[0] * r, y, d[2] * r], dir: d, rot: [Math.PI / 2, 0, 0] }); p.add(G.cyl(0.2, 0.2, 0.08, 14), 0x2a1020, { pos: [lx(y) + d[0] * r, y, d[2] * r], dir: d }); } else p.add(G.sphere(0.62, 18, 10), c1, { pos: [lx(y) + d[0] * r, y, d[2] * r], scale: [1, 0.26, 1] }); }
        for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.5; p.add(G.capsule(0.3, 0.7 + (i % 2) * 0.5, 8, 14), i % 2 ? c1 : c2, { pos: [Math.sin(a) * 2.0, 0.4, Math.cos(a) * 2.0], dir: [Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35] }); }
        break;
      }
      case 'oldroot': { // petrified root, hung with lantern fungus
        p.add(G.tube([[0, -0.4, 0], [0.7, 2.6, 0.4], [-0.45, 5.4, -0.3], [0.35, 8.0, 0.3], [1.5, 9.1, 0.9]], 0.78, 56, 18), c1);
        for (let i = 0; i < 5; i++) { const a = i * 1.257 + rr.range(-0.3, 0.3), r = rr.range(1.5, 2.3); p.add(G.tube([[Math.sin(a) * 0.3, 1.9, Math.cos(a) * 0.3], [Math.sin(a) * 1.0, 1.0, Math.cos(a) * 1.0], [Math.sin(a) * r, -0.3, Math.cos(a) * r]], 0.26, 18, 10), c1); }
        for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.8, y = 5.6 + i * 1.0; p.add(G.tube([[0, y, 0], [Math.sin(a) * 1.0, y + 0.7, Math.cos(a) * 1.0], [Math.sin(a) * 2.0, y + 0.55, Math.cos(a) * 2.0], [Math.sin(a) * 2.3, y - 0.1, Math.cos(a) * 2.3]], 0.17, 24, 8), c1); }
        for (let i = 0; i < 8; i++) { const y = 1.4 + i * 0.82, a = i * 2.4 + variant, r = 0.80, k = rr.range(0.26, 0.5), cx = (i < 4 ? 0.35 : -0.1), pos = [cx + Math.sin(a) * r, y, Math.cos(a) * r]; p.add(G.hemi(k, Math.PI / 2, 20, 10), c2, { pos, scale: [1, 0.42, 1] }); p.glowAdd(G.cyl(k * 0.86, k * 0.5, 0.05, 18), glow, { pos: [pos[0], y - 0.03, pos[2]] }); }
        break;
      }
      case 'giantgear': // half-buried cogwheel with a painted face
        p.add(G.gear(4.0, 0.9, 16), c1, { pos: [0, 4.2, 0] }); for (const z of [-0.52, 0.52]) { p.add(G.torus(2.75, 0.16, 8, 44), c2, { pos: [0, 4.2, z] }); p.add(G.torus(1.42, 0.22, 8, 32), c2, { pos: [0, 4.2, z] }); for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3; p.add(G.sphere(0.26, 14, 10), 0xe8c060, { pos: [Math.sin(a) * 2.1, 4.2 + Math.cos(a) * 2.1, z], scale: [1, 1, 0.5] }); } }
        p.add(G.cyl(0.62, 0.62, 1.7, 20), 0xe8c060, { pos: [0, 4.2, 0], rot: [Math.PI / 2, 0, 0] });
        p.add(G.cyl(0.8, 1.2, 1.2, 32), c2, { pos: [0, 0.6, 0] }); p.add(G.blob(1.5, 0.2, variant + 6), c2, { pos: [0.9, 0.1, 0.5], scale: [1.3, 0.45, 1] });
        break;
      case 'ruin': { // a crooked terrace house nobody came back to
        const H = 6 + (variant % 3) * 2, lean = (variant % 2 ? 1 : -1) * 0.045, dark = 0x1c1420, trim = new THREE.Color(c1).lerp(new THREE.Color(0xffffff), 0.25).getHex(), roof = [0x8a4038, 0x3f5a62, 0x6a4a72][variant % 3], P = (x, y, z) => ({ pos: [x - y * Math.sin(lean), y, z], rot: [0, 0, lean] });
        p.add(G.roundBox(5, H, 4, 0.22), c1, P(0, H / 2, 0)); p.add(G.roundBox(5.3, 0.4, 4.3, 0.14), c2, P(0, 0.2, 0)); p.add(G.roundBox(5.4, 0.35, 4.4, 0.14), trim, P(0, H - 0.1, 0));
        p.add(G.cyl(0.25, 2.9, 1.9, 4), roof, { pos: [-H * Math.sin(lean), H + 0.95, 0], rot: [0, 0, lean], scale: [1.18, 1, 0.95] }); p.add(G.roundBox(0.7, 1.7, 0.7, 0.1), c2, P(1.4, H + 1.2, -0.6)); p.add(G.cyl(0.18, 0.18, 0.4, 12), 0xb06a48, P(1.4, H + 2.2, -0.6));
        for (const sz of [1, -1]) {
          for (let j = 0; j < (H > 7 ? 3 : 2); j++) for (let i = 0; i < 3; i++) { if (j === 0 && i === 1) continue; const x = -1.6 + i * 1.6, y = 1.8 + j * 2.15, lit = (i * 5 + j * 3 + variant) % 4 === 0; p.add(G.roundBox(1.12, 1.32, 0.16, 0.08), trim, P(x, y, 2.0 * sz)); (lit ? p.glowAdd(G.roundBox(0.84, 1.04, 0.1, 0.05), 0xffb850, P(x, y, 2.06 * sz)) : p.add(G.roundBox(0.84, 1.04, 0.1, 0.05), dark, P(x, y, 2.06 * sz))); p.add(G.roundBox(0.92, 0.09, 0.08, 0.03), c2, P(x, y, 2.12 * sz)); p.add(G.roundBox(1.3, 0.13, 0.36, 0.05), c2, P(x, y - 0.72, 2.12 * sz)); }
          p.add(G.roundBox(1.25, 2.3, 0.2, 0.1), c2, P(0, 1.15, 2.0 * sz)); p.add(G.roundBox(0.95, 2.0, 0.14, 0.08), roof, P(0, 1.05, 2.08 * sz)); for (const k of [-0.35, 0.3]) p.add(G.roundBox(1.5, 0.2, 0.08, 0.04), 0x9a7a50, { pos: [0, 1.3 + k, 2.2 * sz], rot: [0, 0, k] });
        }
        p.add(G.blob(1.6, 0.2, variant + 2), c2, { pos: [2.4, 0.3, 1.9], scale: [1, 0.5, 1] }); for (let i = 0; i < 4; i++) p.add(G.roundBox(0.5, 0.3, 0.35, 0.05), i % 2 ? c1 : 0xa85a48, { pos: [2.4 + Math.sin(i * 2) * 0.9, 0.75 - (i % 2) * 0.4, 2.2 + Math.cos(i * 2) * 0.8], rot: [0.3 * i, i, 0.2] });
        break;
      }
      case 'postbox': { // a pillar box as tall as a house, stuffed until it burst
        const w = 0.05 * (variant % 2 ? 1 : -1), P = (y, x = 0, z = 0) => ({ pos: [x - y * w, y, z], rot: [0, 0, w] });
        p.add(G.cyl(1.75, 1.8, 0.9, 32), 0x24202c, P(0.35)); p.add(G.cyl(1.5, 1.5, 6.6, 36), c1, P(3.9)); p.add(G.cyl(1.78, 1.6, 0.45, 36), c2, P(7.1)); p.add(G.hemi(1.72, Math.PI / 2, 36, 12), c1, { ...P(7.3), scale: [1, 0.55, 1] }); p.add(G.sphere(0.3, 16, 12), c2, P(8.4));
        p.add(G.roundBox(1.9, 0.62, 0.7, 0.2), c2, P(5.7, 0, 1.25)); p.add(G.roundBox(1.5, 0.26, 0.2, 0.08), 0x120c16, P(5.66, 0, 1.55)); p.add(G.roundBox(1.35, 2.0, 0.2, 0.1), c2, P(3.2, 0, 1.42)); p.add(G.roundBox(1.1, 1.7, 0.2, 0.08), c1, P(3.2, 0, 1.48)); p.add(G.cyl(0.13, 0.13, 0.1, 14), 0xe8c060, { pos: [0.35 - 3.2 * w, 3.2, 1.6], rot: [Math.PI / 2, 0, 0] });
        for (let i = 0; i < 6; i++) { const a = -0.55 + i * 0.22; p.add(G.roundBox(0.75, 0.05, 0.5, 0.02), i % 2 ? 0xf4ead2 : 0xdfe6f0, { pos: [Math.sin(a) * 1.1 - 5.7 * w, 5.7 + (i % 3) * 0.09, 1.75 + (i % 2) * 0.16], rot: [0.25 + i * 0.09, a, 0.1 * i] }); }
        for (let i = 0; i < 12; i++) { const a = i * 2.4 + variant, r = 1.9 + (i % 4) * 0.35; p.add(G.roundBox(0.85, 0.06, 0.55, 0.02), [0xf4ead2, 0xdfe6f0, 0xf2cfc4][i % 3], { pos: [Math.sin(a) * r, 0.06 + (i % 3) * 0.08, Math.cos(a) * r], rot: [0.1 * (i % 3), a * 2, 0.12 * (i % 2)] }); }
        break;
      }
      case 'parcels': { // a leaning stack of string-tied parcels
        let y = 0; const cs = [0xc89a62, 0xb07a48, 0xd8b07a]; for (let i = 0; i < 3 + (variant % 2); i++) { const w = 1.35 - i * 0.24, h = 0.72 - i * 0.08, a = (variant + i) * 0.7, x = Math.sin(i * 2 + variant) * 0.12; const t = (dy = 0) => ({ pos: [x, y + h / 2 + dy, 0], rot: [0, a, 0] }); p.add(G.roundBox(w, h, w * 0.8, 0.07), cs[(i + variant) % 3], t()); p.add(G.roundBox(w + 0.03, h + 0.03, 0.10, 0.03), c1, t()); p.add(G.roundBox(0.10, h + 0.03, w * 0.8 + 0.03, 0.03), c1, t()); p.add(G.roundBox(0.34, 0.03, 0.24, 0.01), 0xf6efdc, { pos: [x + Math.sin(a + 1) * 0.28, y + h + 0.01, Math.cos(a + 1) * 0.28], rot: [0, a, 0] }); y += h; }
        for (const k of [-1, 1]) p.add(G.torus(0.13, 0.035, 8, 16), c1, { pos: [k * 0.13, y + 0.1, 0], rot: [0.3, 0, k * 0.5] }); break;
      }
      case 'lettertree': { // envelopes for leaves
        const h = 3.4 + rr.range(0, 1.2); p.add(G.tube([[0, -0.1, 0], [0.3, h * 0.4, 0.1], [-0.2, h * 0.75, 0], [0, h, 0]], 0.22, 26, 12), c2); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.4; p.add(new THREE.CapsuleGeometry(0.12, 0.4, 2, 6), c2, { pos: [Math.sin(a) * 0.3, 0.1, Math.cos(a) * 0.3], dir: [Math.sin(a), 0.42, Math.cos(a)] }); }
        for (let i = 0; i < 5; i++) { const a = i * 1.257 + variant, y = h * 0.72 + (i % 3) * 0.4; p.add(G.tube([[0, y - 0.3, 0], [Math.sin(a) * 0.7, y + 0.3, Math.cos(a) * 0.7], [Math.sin(a) * 1.4, y + 0.5, Math.cos(a) * 1.4]], 0.08, 12, 7), c2); }
        for (let i = 0; i < 26; i++) { const a = i * 2.4, t = i / 26, r = 0.6 + 1.25 * Math.sin(t * 2.7 + 0.25), y = h - 0.55 + t * 2.2; p.add(new THREE.BoxGeometry(0.72, 0.46, 0.05), [0xf4ead2, 0xdfe6f0, c1][i % 3], { pos: [Math.sin(a) * r, y, Math.cos(a) * r], rot: [0.5 * Math.sin(i * 3), a, 0.4 * Math.cos(i * 5)] }); if (i % 4 === 0) p.glowAdd(G.sphere(0.07, 8, 6), glow, { pos: [Math.sin(a) * (r + 0.05), y, Math.cos(a) * (r + 0.05)] }); }
        break;
      }
      case 'belltree': { // a tree that grows bells
        p.add(G.tube([[0, -0.2, 0], [0.25, 1.6, 0.1], [-0.15, 3.4, -0.1], [0.05, 5.0, 0]], 0.24, 36, 14), c2); p.add(G.cyl(0.3, 0.62, 0.6, 20), c2, { pos: [0, 0.2, 0] });
        const bell = (x, y, z, k) => { p.add(G.lathe([[0, 0.34], [0.07, 0.33], [0.13, 0.26], [0.16, 0.06], [0.25, -0.12], [0.245, -0.16], [0.2, -0.14], [0, -0.10]], 24), c1, { pos: [x, y, z], scale: [k, k, k] }); p.glowAdd(G.sphere(0.065 * k, 12, 8), glow, { pos: [x, y - 0.17 * k, z] }); };
        for (let i = 0; i < 7; i++) {
          const a = i * 0.898 + variant, r = rr.range(1.3, 2.3), y = 3.1 + (i % 4) * 0.55, x = Math.sin(a), z = Math.cos(a);
          p.add(G.tube([[0, y, 0], [x * r * 0.45, y + 0.85, z * r * 0.45], [x * r * 0.9, y + 0.7, z * r * 0.9], [x * r, y + 0.1, z * r]], 0.075, 22, 8), c2);
          bell(x * r, y - 0.32, z * r, rr.range(1.1, 1.9)); if (i % 2) bell(x * r * 0.55, y + 0.40, z * r * 0.55, 0.9);
        }
        bell(0.05, 5.15, 0, 2.3);
        break;
      }
      case 'tower':
        p.add(G.cyl(3, 3.6, 22, 48), c1, { pos: [0, 11, 0] });
        p.add(G.cyl(4.2, 4.2, 1.2, 48), c2, { pos: [0, 22.4, 0] });
        p.add(G.cone(3.5, 6, 48), c2, { pos: [0, 26, 0] });
        for (let i = 0; i < 4; i++) p.glowAdd(G.torus(3.25 - i * 0.05, 0.12, 8, 48), glow, { pos: [0, 4 + i * 5, 0], rot: [Math.PI / 2, 0, 0] });
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; p.glowAdd(G.roundBox(0.6, 1.4, 0.1, 0.06), 0xfff1b0, { pos: [Math.sin(a) * 3.3, 15, Math.cos(a) * 3.3], rot: [0, a, 0] }); }
        break;
      case 'postmark': // half a perforated stamp with a wavy cancellation
        p.add(G.roundBox(0.62, 0.74, 0.06, 0.03), 0xf8eed8); p.add(G.roundBox(0.48, 0.60, 0.08, 0.03), 0xc8343a); p.add(G.torus(0.15, 0.03, 8, 24), 0xf8eed8, { pos: [0, 0.04, 0] }); for (const y of [-0.16, 0.0, 0.16]) p.add(G.tube([[-0.36, y, 0.05], [-0.18, y + 0.05, 0.055], [0, y, 0.055], [0.18, y + 0.05, 0.055], [0.36, y, 0.05]], 0.016, 16, 6), 0x24226a);
        for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { p.add(G.sphere(0.045, 8, 6), 0xf8eed8, { pos: [s * 0.31, -0.3 + i * 0.15, 0], scale: [1, 1, 0.6] }); p.add(G.sphere(0.045, 8, 6), 0xf8eed8, { pos: [-0.24 + i * 0.12, s * 0.37, 0], scale: [1, 1, 0.6] }); }
        p.glowAdd(G.torus(0.52, 0.025, 6, 30), 0xffd070); break;
      case 'part':
        p.add(G.gear(0.2, 0.08, 8), 0xa8b0b8);
        break;
      case 'healthorb':
        p.glowAdd(G.sphere(0.22, 24, 18), 0xff5a7a);
        p.add(G.torus(0.25, 0.03, 8, 28), 0xffffff, { rot: [Math.PI / 2, 0, 0] });
        break;
      case 'flora': { // the common plant of each world; a glowing bulb is instanced on top at 1.1
        const ball = (r) => new THREE.SphereGeometry(r, 7, 5), pale = new THREE.Color(c1).lerp(new THREE.Color(0xffffff), 0.35).getHex(), leaf = (a, l, w, c, y = 0.05, up = 0.5) => p.add(new THREE.OctahedronGeometry(1, 1), c, { pos: [Math.sin(a) * l * 0.5, y + l * up * 0.5, Math.cos(a) * l * 0.5], dir: [Math.sin(a), up, Math.cos(a)], scale: [w, l * 0.55, 0.05] });
        const stalk = (r = 0.05) => p.add(G.tube([[0, 0, 0], [0.12, 0.4, 0.05], [-0.06, 0.8, 0], [0, 1.08, 0]], r, 14, 7), c2);
        switch (palette.kind) {
          case 'toadstool': stalk(0.09); p.add(G.lathe([[0, 0.24], [0.26, 0.16], [0.42, -0.06], [0.36, -0.10], [0, 0.0]], 18), c1, { pos: [0, 1.02, 0] }); for (const [x, z, k] of [[0.42, 0.1, 0.6], [-0.3, 0.32, 0.45]]) { p.add(G.cyl(0.05, 0.07, k, 8), c2, { pos: [x, k / 2, z] }); p.add(G.hemi(0.24, Math.PI / 2, 14, 6), pale, { pos: [x, k - 0.03, z], scale: [1, 0.7, 1] }); } break;
          case 'coral': for (let i = 0; i < 5; i++) { const a = i * 1.257, h = 0.5 + (i % 3) * 0.22; p.add(G.cyl(0.12, 0.08, h, 12), i % 2 ? c1 : pale, { pos: [Math.sin(a) * 0.26, h / 2, Math.cos(a) * 0.26], dir: [Math.sin(a) * 0.35, 1, Math.cos(a) * 0.35] }); } stalk(0.07); break;
          case 'cactus': p.add(new THREE.CapsuleGeometry(0.19, 0.62, 2, 8), c1, { pos: [0, 0.48, 0] }); for (const k of [-1, 1]) p.add(G.tube([[0, 0.42 + k * 0.08, 0], [k * 0.34, 0.44 + k * 0.08, 0], [k * 0.38, 0.72 + k * 0.08, 0]], 0.085, 14, 8), c1); for (let i = 0; i < 8; i++) p.add(new THREE.ConeGeometry(0.03, 0.13, 3, 1, true), 0xf4e4c0, { pos: [Math.sin(i * 2.4) * 0.2, 0.25 + i * 0.09, Math.cos(i * 2.4) * 0.2], dir: [Math.sin(i * 2.4), 0.2, Math.cos(i * 2.4)] }); p.add(G.cyl(0.06, 0.06, 0.2, 8), c2, { pos: [0, 0.98, 0] }); break;
          case 'bloom': stalk(0.045); for (let i = 0; i < 6; i++) { const a = i * 1.047; p.add(ball(0.17), i % 2 ? c1 : pale, { pos: [Math.sin(a) * 0.25, 1.08, Math.cos(a) * 0.25], scale: [1, 0.35, 1] }); } leaf(0.6, 0.7, 0.13, c2); leaf(3.4, 0.6, 0.13, c2); break;
          case 'thistle': p.add(G.tube([[0, 0, 0], [0.14, 0.45, 0], [-0.05, 0.85, 0], [0.02, 1.06, 0]], 0.05, 14, 6), c2); for (let i = 0; i < 6; i++) leaf(i * 1.047, 0.55 + (i % 2) * 0.25, 0.09, i % 2 ? c1 : c2, 0, 0.75); break;
          case 'aerial': p.add(G.cyl(0.05, 0.07, 1.05, 8), c2, { pos: [0, 0.52, 0] }); p.add(G.roundBox(0.5, 0.22, 0.5, 0.06), c2, { pos: [0, 0.1, 0] }); for (let i = 0; i < 3; i++) p.add(G.torus(0.20 - i * 0.045, 0.028, 6, 18), c1, { pos: [0, 0.48 + i * 0.18, 0], rot: [Math.PI / 2, 0, 0] }); break;
          case 'quill': stalk(0.045); for (let i = 0; i < 6; i++) { const a = i * 1.047, l = 0.75 + (i % 2) * 0.3; leaf(a, l, 0.10, i % 2 ? c1 : pale, 0, 1.3); } break;
          default: stalk(); p.add(G.sphere(0.2, 16, 12), c1, { pos: [0, 0.1, 0], scale: [1.4, 0.4, 1.4] });
        }
        break;
      }
      case 'grass':
        for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; p.add(G.cone(0.05, 0.6, 6), c1, { pos: [Math.sin(a) * 0.12, 0.28, Math.cos(a) * 0.12], rot: [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3] }); }
        break;
      default:
        p.add(G.roundBox(1, 1, 1, 0.1), c1, { pos: [0, 0.5, 0] });
    }
  });
}
