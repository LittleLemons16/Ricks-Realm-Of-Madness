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
  const key = `prop_${type}_${variant}_${palette.key || ''}`;
  return buildStatic(key, (p) => {
    const rr = makeRng(variant * 7919 + type.length * 31);
    const c1 = palette.c1 ?? 0x8a6a4a, c2 = palette.c2 ?? 0x5a4a3a, glow = palette.glow ?? 0x6cff4c;
    switch (type) {
      case 'crate':
        p.add(G.roundBox(1.3, 1.3, 1.3, 0.12), c1, { pos: [0, 0.65, 0] });
        for (const y of [0.25, 1.05]) p.add(G.roundBox(1.36, 0.14, 1.36, 0.06), c2, { pos: [0, y, 0] });
        p.glowAdd(G.roundBox(0.36, 0.36, 0.05, 0.08), glow, { pos: [0, 0.65, 0.66] });
        break;
      case 'crystal': {
        const n = 3 + (variant % 3);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU + rr.range(0, 0.6), tilt = rr.range(0.15, 0.5), h = rr.range(1.2, 2.6);
          p.glowAdd(G.cyl(0, 0.28, h, 6, 1), glow, { pos: [Math.sin(a) * 0.3, h * 0.42, Math.cos(a) * 0.3], rot: [Math.cos(a) * tilt, 0, -Math.sin(a) * tilt] });
        }
        p.add(G.blob(0.55, 0.25, variant + 3), c2, { pos: [0, 0.1, 0], scale: [1, 0.45, 1] });
        break;
      }
      case 'scrap':
        p.add(G.blob(0.9, 0.3, variant + 11), c2, { pos: [0, 0.2, 0], scale: [1.2, 0.5, 1] });
        p.add(G.gear(0.5, 0.14, 9), c1, { pos: [0.3, 0.6, 0.1], rot: [1.1, 0.3, 0] });
        p.add(G.cyl(0.08, 0.08, 1.6, 16), 0x6a6a72, { pos: [-0.3, 0.6, 0], rot: [0.3, 0, 1.0] });
        p.add(G.roundBox(0.6, 0.3, 0.5, 0.08), 0x8a3a2a, { pos: [-0.2, 0.55, 0.45], rot: [0.2, 0.6, 0.1] });
        p.add(G.torus(0.3, 0.09, 12, 32), 0x2a2a2a, { pos: [0.5, 0.35, -0.4], rot: [1.3, 0, 0.2] });
        break;
      case 'tree': {
        const h = 3 + rr.range(0, 1.5);
        p.add(G.tube([[0, 0, 0], [rr.range(-0.3, 0.3), h * 0.4, rr.range(-0.3, 0.3)], [rr.range(-0.4, 0.4), h * 0.8, rr.range(-0.4, 0.4)], [0, h, 0]], 0.22, 32, 14), c2);
        p.add(G.cyl(0.35, 0.5, 0.4, 24), c2, { pos: [0, 0.15, 0] });
        const blobs = 3 + (variant % 3);
        for (let i = 0; i < blobs; i++) {
          const a = (i / blobs) * TAU;
          p.add(G.blob(rr.range(0.9, 1.4), 0.15, variant * 3 + i, 1.4, 32, 22), c1, { pos: [Math.sin(a) * 0.8, h + rr.range(-0.2, 0.6), Math.cos(a) * 0.8] });
        }
        p.add(G.blob(1.4, 0.15, variant + 77, 1.4, 32, 22), c1, { pos: [0, h + 0.8, 0] });
        if (palette.fruit) for (let i = 0; i < 5; i++) p.glowAdd(G.sphere(0.14, 16, 12), glow, { pos: [rr.range(-1.2, 1.2), h + rr.range(-0.2, 1.2), rr.range(-1.2, 1.2)] });
        break;
      }
      case 'deadtree': {
        const h = 3.2 + rr.range(0, 1.2);
        p.add(G.tube([[0, 0, 0], [0.2, h * 0.5, 0.1], [-0.1, h, 0]], 0.2, 32, 12), c2);
        for (let i = 0; i < 4; i++) {
          const a = rr.range(0, TAU), y = rr.range(h * 0.45, h * 0.9);
          p.add(G.tube([[0, y, 0], [Math.sin(a) * 0.7, y + 0.5, Math.cos(a) * 0.7], [Math.sin(a) * 1.3, y + 0.6, Math.cos(a) * 1.3]], 0.07, 16, 8), c2);
        }
        break;
      }
      case 'boulder':
        p.add(G.blob(1.2, 0.28, variant + 5, 1.3), c2, { pos: [0, 0.6, 0], scale: [1.2, 0.85, 1] });
        p.add(G.blob(0.6, 0.28, variant + 9, 1.3), c1, { pos: [0.9, 0.3, 0.3] });
        break;
      case 'barricade':
        for (let i = -1; i <= 1; i++) p.add(G.roundBox(0.9, 1.6, 0.35, 0.1), c1, { pos: [i * 0.95, 0.8, 0], rot: [0, 0, i * 0.05] });
        p.add(G.roundBox(3.0, 0.22, 0.42, 0.08), c2, { pos: [0, 1.2, 0] });
        for (const sx of [-1.2, 0, 1.2]) p.add(G.cone(0.08, 0.5, 14), 0xd8d8d8, { pos: [sx, 1.75, 0] });
        p.glowAdd(G.sphere(0.1, 16, 12), 0xff3040, { pos: [0, 1.45, 0.2] });
        break;
      case 'chest':
        p.add(G.roundBox(1.3, 0.7, 0.85, 0.12), 0x3a4a5a, { pos: [0, 0.35, 0] });
        p.add(G.roundBox(1.36, 0.12, 0.9, 0.05), 0xd4af37, { pos: [0, 0.68, 0] });
        p.glowAdd(G.roundBox(0.24, 0.24, 0.06, 0.06), 0x6cff4c, { pos: [0, 0.45, 0.44] });
        break;
      case 'chestLid':
        p.add(G.lathe([[0.0, 0], [0.42, 0], [0.43, 0.05], [0.38, 0.22], [0.2, 0.33], [0, 0.35]], 32, 0, Math.PI), 0x3a4a5a, { rot: [0, 0, Math.PI / 2], scale: [1, 1.55, 1] });
        p.add(G.torus(0.42, 0.04, 10, 32, Math.PI), 0xd4af37, { pos: [0.55, 0, 0], rot: [0, Math.PI / 2, 0] });
        p.add(G.torus(0.42, 0.04, 10, 32, Math.PI), 0xd4af37, { pos: [-0.55, 0, 0], rot: [0, Math.PI / 2, 0] });
        break;
      case 'pillar':
        p.add(G.cyl(0.9, 1.1, 8, 40), c1, { pos: [0, 4, 0] });
        p.add(G.torus(1.0, 0.18, 14, 40), c2, { pos: [0, 0.3, 0], rot: [Math.PI / 2, 0, 0] });
        p.add(G.torus(0.92, 0.16, 14, 40), c2, { pos: [0, 7.8, 0], rot: [Math.PI / 2, 0, 0] });
        p.glowAdd(G.torus(0.93, 0.05, 8, 40), glow, { pos: [0, 4, 0], rot: [Math.PI / 2, 0, 0] });
        break;
      case 'spire':
        p.add(G.lathe([[2.0, 0], [1.6, 2], [1.0, 6], [0.6, 10], [0.2, 13], [0, 13.5]], 40), c2);
        p.add(G.blob(1.6, 0.3, variant + 4), c1, { pos: [0.8, 0.5, 0.5] });
        break;
      case 'fleshpillar':
        p.add(G.tube([[0, 0, 0], [0.6, 3, 0.4], [-0.4, 6, -0.3], [0.2, 9, 0.2]], 0.9, 48, 20), c1);
        for (let i = 0; i < 4; i++) { const y = 1.5 + i * 2; p.add(G.sphere(0.3, 18, 12), 0xffffff, { pos: [0.8 * Math.sin(i * 2), y, 0.8 * Math.cos(i * 2)] }); p.add(G.sphere(0.13, 12, 10), 0x111111, { pos: [1.02 * Math.sin(i * 2), y, 1.02 * Math.cos(i * 2)] }); }
        break;
      case 'giantgear':
        p.add(G.gear(4.0, 0.9, 16), c1, { pos: [0, 4.2, 0] });
        p.add(G.cyl(0.8, 1.2, 1.2, 32), c2, { pos: [0, 0.6, 0] });
        p.add(G.cyl(0.35, 0.35, 3.2, 24), c2, { pos: [0, 2.2, 0] });
        break;
      case 'ruin':
        p.add(G.roundBox(5, 6 + variant % 3 * 2, 4, 0.3), c1, { pos: [0, 3 + (variant % 3), 0] });
        for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) p.add(G.roundBox(0.9, 1.1, 0.2, 0.08), 0x1a1a1a, { pos: [-1.5 + i * 1.5, 2 + j * 2.2, 2.02] });
        p.add(G.blob(1.6, 0.3, variant + 2), c2, { pos: [2.2, 0.5, 1.8], scale: [1, 0.5, 1] });
        break;
      case 'candytree': {
        p.add(G.cyl(0.25, 0.35, 4, 24), 0xffffff, { pos: [0, 2, 0] });
        for (let i = 0; i < 5; i++) p.add(G.torus(0.3, 0.06, 10, 24), 0xff5a8a, { pos: [0, 0.6 + i * 0.75, 0], rot: [Math.PI / 2, 0, 0.3] });
        p.add(G.sphere(1.8, 40, 30), c1, { pos: [0, 5.2, 0], scale: [1, 0.85, 1] });
        p.glowAdd(G.torus(1.82, 0.08, 10, 48), glow, { pos: [0, 5.2, 0], rot: [Math.PI / 2, 0, 0] });
        break;
      }
      case 'tower':
        p.add(G.cyl(3, 3.6, 22, 48), c1, { pos: [0, 11, 0] });
        p.add(G.cyl(4.2, 4.2, 1.2, 48), c2, { pos: [0, 22.4, 0] });
        p.add(G.cone(3.5, 6, 48), c2, { pos: [0, 26, 0] });
        for (let i = 0; i < 4; i++) p.glowAdd(G.torus(3.25 - i * 0.05, 0.12, 8, 48), glow, { pos: [0, 4 + i * 5, 0], rot: [Math.PI / 2, 0, 0] });
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; p.glowAdd(G.roundBox(0.6, 1.4, 0.1, 0.06), 0xfff1b0, { pos: [Math.sin(a) * 3.3, 15, Math.cos(a) * 3.3], rot: [0, a, 0] }); }
        break;
      case 'cell':
        p.add(G.cyl(1.7, 1.7, 0.3, 40), 0x4a5562, { pos: [0, 0.15, 0] });
        p.add(G.cyl(1.7, 1.7, 0.3, 40), 0x4a5562, { pos: [0, 3.25, 0] });
        for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; p.add(G.cyl(0.06, 0.06, 3, 12), 0xa8b0b8, { pos: [Math.sin(a) * 1.6, 1.7, Math.cos(a) * 1.6] }); }
        p.glowAdd(G.torus(1.62, 0.05, 8, 48), 0xff3040, { pos: [0, 1.7, 0], rot: [Math.PI / 2, 0, 0] });
        break;
      case 'keycard':
        p.add(G.roundBox(0.5, 0.7, 0.06, 0.06), 0xe9eef5);
        p.glowAdd(G.roundBox(0.36, 0.14, 0.07, 0.04), 0x40e0ff, { pos: [0, 0.18, 0] });
        p.add(G.sphere(0.08, 16, 12), 0x8fb9c8, { pos: [0, -0.12, 0.03], scale: [1, 1, 0.3] });
        break;
      case 'megaseed':
        p.add(G.sphere(0.25, 28, 20), 0x9a5a2a, { scale: [1, 1.4, 1] });
        p.glowAdd(G.torus(0.26, 0.03, 8, 28), 0xffe060, { rot: [Math.PI / 2, 0, 0] });
        break;
      case 'coin':
        p.add(G.cyl(0.22, 0.22, 0.06, 28), 0xe8c44a, { rot: [Math.PI / 2, 0, 0] });
        p.add(G.torus(0.2, 0.025, 8, 28), 0xb8902a);
        break;
      case 'part':
        p.add(G.gear(0.2, 0.08, 8), 0xa8b0b8);
        break;
      case 'healthorb':
        p.glowAdd(G.sphere(0.22, 24, 18), 0xff5a7a);
        p.add(G.torus(0.25, 0.03, 8, 28), 0xffffff, { rot: [Math.PI / 2, 0, 0] });
        break;
      case 'flora': // glowing alien plant (stalk + bulb solid part)
        p.add(G.tube([[0, 0, 0], [0.1, 0.4, 0.05], [-0.05, 0.8, 0], [0, 1.1, 0.05]], 0.05, 16, 8), c2);
        p.add(G.sphere(0.2, 16, 12), c1, { pos: [0, 0.1, 0], scale: [1.4, 0.4, 1.4] });
        break;
      case 'grass':
        for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; p.add(G.cone(0.05, 0.6, 6), c1, { pos: [Math.sin(a) * 0.12, 0.28, Math.cos(a) * 0.12], rot: [Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3] }); }
        break;
      default:
        p.add(G.roundBox(1, 1, 1, 0.1), c1, { pos: [0, 0.5, 0] });
    }
  });
}
