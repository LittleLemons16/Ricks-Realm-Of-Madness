// =============================================================================
// models.js — smooth procedural 3D builders (characters, weapons, armor,
// enemies, bosses, props) + shared math / noise / toon-shading utilities.
// Every model is built from high-segment smooth primitives, merged per bone
// into vertex-coloured geometry, shaded with MeshToonMaterial and given a
// crisp black ink hull outline.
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
let _gradient = null, _charGradient = null;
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
/** Characters: tighter terminator, extra half-tone step, strong rim light, soft key highlight and an optional dissolve. */
function charGradient() { return (_charGradient ||= lightRamp([[0, 0.12], [0.42, 0.20], [0.53, 0.62], [0.66, 0.70], [0.74, 0.93], [1, 1]])); }
export function rimToonMaterial(opts = {}) {
  const m = new THREE.MeshToonMaterial({ gradientMap: charGradient(), ...opts });
  m.defines = { RIM_K: '0.62', RIM_LO: '0.56', RIM_HI: '0.80' };
  const dz = { value: 0 }, dc = { value: new THREE.Color(0x6cff4c) };
  m.userData.dissolve = dz; m.userData.dissolveColor = dc;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.dissolve = dz; sh.uniforms.dissolveColor = dc;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float dissolve; uniform vec3 dissolveColor; varying vec3 vOP;')
      .replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        vec3 viewDirR = normalize(vViewPosition);
        vec3 halfR = normalize(directionalLights[0].direction + viewDirR);
        float specR = pow(max(dot(normal, halfR), 0.0), 46.0);
        outgoingLight += reflectedLight.directDiffuse * smoothstep(0.35, 0.8, specR) * 0.28;
      #endif
      if (dissolve > 0.0) { // burns away along a cheap 3D cell pattern with a hot HDR edge
        vec3 q = vOP * 7.0; float nz = 0.5 + 0.25 * (sin(q.x + 1.7 * sin(q.y * 1.3)) * cos(q.z * 1.1 + q.y) + sin(q.y * 2.1 + 2.0 * sin(q.x * 0.9 + q.z)));
        float e = nz - dissolve * 1.15 + 0.08; if (e < 0.0) discard;
        outgoingLight = mix(outgoingLight, dissolveColor * 5.0, smoothstep(0.14, 0.0, e) * step(0.001, dissolve));
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rimToon';
  return m;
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
 * Rig system: bones are pivot groups; each bone holds a merged geometry.
 * ------------------------------------------------------------------------- */
const rigCache = new Map();
export function buildRig(key, defFn) {
  let c = rigCache.get(key);
  if (!c) {
    const def = defFn();
    c = { bones: def.bones, dims: def.dims, geos: {} };
    for (const name in def.parts) c.geos[name] = def.parts[name].build();
    rigCache.set(key, c);
  }
  const material = rimToonMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const root = new THREE.Group();
  const bones = {};
  for (const [name, b] of Object.entries(c.bones)) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(...b.pos);
    if (b.rot) g.rotation.set(...b.rot);
    g.userData.rest = { pos: g.position.clone(), rot: g.rotation.clone() };
    bones[name] = g;
    (b.parent ? bones[b.parent] : root).add(g);
    const geos = c.geos[name];
    if (geos) {
      if (geos.solid) { const m = new THREE.Mesh(geos.solid, material); m.castShadow = !b.noOutline; if (!b.noOutline) addOutline(m); g.add(m); }
      if (geos.glow) { g.add(new THREE.Mesh(geos.glow, glowMaterial)); }
    }
  }
  return { root, bones, material, glowMaterial, dims: c.dims };
}

/* ----------------------------------------------------------------------------
 * Humanoid generator
 * Tapered limbs with elbow/knee bones, sculpted torso, mitten hands,
 * two-tone shoes and expressive eyes on their own 'eyes' bone (for blinking).
 * ------------------------------------------------------------------------- */
const tint = (c, k) => { const o = new THREE.Color(c); return k >= 0 ? o.lerp(new THREE.Color(0xffffff), k) : o.multiplyScalar(1 + k); };
const lum = (c) => { const o = new THREE.Color(c); return 0.3 * o.r + 0.59 * o.g + 0.11 * o.b; };
/** Resample a lathe profile through a smooth spline so toon bands stay clean (no facets). */
function smoothProfile(pts, n = 36) {
  const c = new THREE.SplineCurve(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  return c.getPoints(n).map((v) => [Math.max(0.0001, v.x), v.y]);
}
/** Smooth tapered limb segment hanging down from its pivot: radius r0 at the joint, r1 at the far end, rounded caps. */
function taper(r0, r1, len, seg = 32) {
  const pts = [], n = 10;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * (Math.PI / 2); pts.push([Math.max(0.0001, Math.cos(a) * r1), -len + Math.sin(a) * r1]); }
  for (let i = 1; i <= n; i++) { const a = (i / n) * (Math.PI / 2); pts.push([Math.max(0.0001, Math.cos(a) * r0), Math.sin(a) * r0]); }
  return G.lathe(pts, seg);
}
/** Blink factor (eye height scale) for a rig at time t: quick close every few seconds. */
export function blinkRig(rig, t, seed = 0) {
  const e = rig.bones.eyes; if (!e) return;
  seed = Number.isFinite(+seed) ? Math.abs(+seed) : String(seed).length;
  const period = 3.1 + (seed % 7) * 0.37;
  const ph = (t + seed * 1.37) % period;
  const k = ph < 0.13 ? Math.abs(ph / 0.065 - 1) : 1;
  e.scale.y = 0.08 + 0.92 * k;
}
function humanoid(key, opts, extra) {
  return buildRig(key, () => {
    const d = Object.assign({
      legLen: 0.82, legR: 0.1, hipW: 0.13, torsoLen: 0.62, torsoR: 0.22, torsoScale: [1.12, 1, 0.82],
      shoulderW: 0.29, armLen: 0.64, armR: 0.075, armY: null, headR: 0.25, headScale: [1, 1.05, 1], neck: 0.07,
      skin: 0xf2c9a0, shirt: 0x8888cc, pants: 0x553322, shoes: 0x222222, hands: null, sleeves: true,
      eyeScale: 1, eyeWhite: 0xffffff, pupil: 0x111111, iris: null, brows: null, browTilt: 0, ears: false, nose: 0, lids: 0,
      belt: undefined, noEyes: false, noTorso: false, noNeck: false,
    }, opts);
    const armY = d.armY != null ? d.armY : d.torsoLen - 0.05;
    const upper = d.armLen * 0.5, lower = d.armLen - upper;
    const thigh = d.legLen * 0.5, shin = d.legLen - thigh;
    const hs = d.headScale;
    const hc = [0, d.headR * hs[1] * 0.92, 0];
    const hr = [d.headR * hs[0], d.headR * hs[1], d.headR * hs[2]];
    const surf = (dir, k = 1) => { const v = new THREE.Vector3(...dir).normalize(); return [hc[0] + v.x * hr[0] * k, hc[1] + v.y * hr[1] * k, hc[2] + v.z * hr[2] * k]; };
    const eyeY = surf([0.36, 0.16, 0.92], 0.9)[1];
    const bones = {
      hips: { parent: null, pos: [0, d.legLen, 0] },
      torso: { parent: 'hips', pos: [0, 0, 0] },
      head: { parent: 'torso', pos: [0, d.torsoLen + d.neck, 0] },
      eyes: { parent: 'head', pos: [0, eyeY, 0], noOutline: true },
      armL: { parent: 'torso', pos: [d.shoulderW, armY, 0] },
      armR: { parent: 'torso', pos: [-d.shoulderW, armY, 0] },
      foreL: { parent: 'armL', pos: [0, -upper, 0] },
      foreR: { parent: 'armR', pos: [0, -upper, 0] },
      handL: { parent: 'foreL', pos: [0, -lower, 0] },
      handR: { parent: 'foreR', pos: [0, -lower, 0] },
      legL: { parent: 'hips', pos: [d.hipW, 0, 0] },
      legR: { parent: 'hips', pos: [-d.hipW, 0, 0] },
      shinL: { parent: 'legL', pos: [0, -thigh, 0] },
      shinR: { parent: 'legR', pos: [0, -thigh, 0] },
      shoulderR: { parent: 'torso', pos: [-d.shoulderW * 0.85, armY + 0.1, -0.02] },
      back: { parent: 'torso', pos: [0, d.torsoLen * 0.6, -d.torsoR * d.torsoScale[2]] },
    };
    const P = {}; for (const k in bones) P[k] = new PartBuilder();
    const sleeve = d.sleeves ? d.shirt : d.skin;
    const hand = d.hands ?? d.skin;
    const sole = lum(d.shoes) < 0.35 ? tint(d.shoes, 0.32) : tint(d.shoes, -0.28);
    const pantsDistinct = d.pants !== d.skin && d.pants !== d.shoes;
    for (const s of ['L', 'R']) {
      const sx = s === 'L' ? 1 : -1;
      // legs: thigh + shin with a soft knee, pant cuff, shoe with sole + toe cap
      P['leg' + s].add(taper(d.legR * 1.12, d.legR * 0.96, thigh), d.pants, { pos: [0, 0.02, 0] });
      P['shin' + s].add(taper(d.legR * 0.96, d.legR * 0.8, shin - 0.09), d.pants);
      if (pantsDistinct) P['shin' + s].add(G.torus(d.legR * 0.84, d.legR * 0.17, 10, 28), tint(d.pants, -0.18), { pos: [0, -shin + 0.11, 0], rot: [Math.PI / 2, 0, 0] });
      P['shin' + s].add(G.sphere(d.legR * 1.3, 26, 18), d.shoes, { pos: [0, -shin + 0.08, 0.05], scale: [1, 0.66, 1.6] });
      P['shin' + s].add(G.sphere(d.legR * 1.2, 22, 14), d.shoes, { pos: [0, -shin + 0.065, d.legR * 1.05], scale: [0.98, 0.62, 0.9] });
      P['shin' + s].add(G.sphere(d.legR * 1.36, 26, 12), sole, { pos: [0, -shin + 0.03, 0.06], scale: [1.03, 0.22, 1.66] });
      // arms: upper arm + forearm with soft elbow, cuff, mitten hand with thumb
      P['arm' + s].add(G.sphere(d.armR * 1.18, 22, 16), sleeve, { scale: [1, 0.95, 1] });
      P['arm' + s].add(taper(d.armR * 1.05, d.armR * 0.94, upper), sleeve);
      P['fore' + s].add(taper(d.armR * 0.94, d.armR * 0.8, lower - d.armR * 0.6), sleeve);
      if (d.sleeves && d.shirt !== d.skin) P['fore' + s].add(G.torus(d.armR * 0.84, d.armR * 0.2, 10, 24), tint(d.shirt, -0.15), { pos: [0, -lower + d.armR * 0.75, 0], rot: [Math.PI / 2, 0, 0] });
      // hand: palm + three relaxed, curled fingers + thumb
      const ar = d.armR;
      P['hand' + s].add(G.sphere(ar * 1.12, 32, 24), hand, { pos: [0, -ar * 0.15, 0.01], scale: [0.95, 1.05, 0.72] });
      for (let f = 0; f < 3; f++) {
        const fx = (f - 1) * ar * 0.56;
        P['hand' + s].add(G.capsule(ar * 0.27, ar * 0.42, 8, 16), hand, { pos: [fx, -ar * 1.02, ar * 0.12], dir: [fx * 0.6, -1, 0.42] });
        P['hand' + s].add(G.sphere(ar * 0.27, 16, 12), hand, { pos: [fx * 1.05, -ar * 1.42, ar * 0.42] });
      }
      P['hand' + s].add(G.capsule(ar * 0.3, ar * 0.5, 8, 16), hand, { pos: [-sx * ar * 0.62, -ar * 0.32, ar * 0.5], dir: [-sx * 0.45, -0.6, 1] });
    }
    if (!d.noTorso) {
      const r = d.torsoR, L = d.torsoLen;
      const prof = smoothProfile([[0.0001, -0.06], [0.7 * r, -0.04], [0.92 * r, 0.06], [0.9 * r, 0.3 * L], [0.97 * r, 0.55 * L], [1.03 * r, 0.75 * L], [1.0 * r, 0.9 * L], [0.8 * r, 0.99 * L], [0.4 * r, L + 0.035], [0.0001, L + 0.05]], 40);
      P.torso.add(G.lathe(prof, 44), d.shirt, { scale: d.torsoScale });
      // deltoids bridge the torso into the arms so shoulders read as one body, not ball joints
      for (const sx of [1, -1]) P.torso.add(G.sphere(d.armR * 1.32, 24, 16), sleeve, { pos: [sx * (d.shoulderW - d.armR * 0.4), armY + d.armR * 0.1, 0], scale: [1.18, 0.9, 1.02] });
      P.torso.add(G.torus(r * 0.36, r * 0.09, 10, 28), tint(d.shirt, -0.12), { pos: [0, L + 0.025, 0], rot: [Math.PI / 2, 0, 0], scale: [d.torsoScale[0], d.torsoScale[2], 1] });
      P.hips.add(G.sphere(r * 0.95, 30, 18), d.pants, { pos: [0, 0.02, 0], scale: [d.torsoScale[0] * 1.02, 0.6, d.torsoScale[2] * 1.05] });
      const belt = d.belt !== undefined ? d.belt : (d.pants !== d.shirt ? tint(d.pants, -0.45).getHex() : null);
      if (belt != null) {
        P.hips.add(G.torus(r * 0.93, r * 0.11, 10, 40), belt, { pos: [0, 0.07, 0], rot: [Math.PI / 2, 0, 0], scale: [d.torsoScale[0] * 1.0, d.torsoScale[2] * 1.06, 1] });
        P.hips.add(G.roundBox(r * 0.42, r * 0.3, r * 0.12, 0.02, 12), 0xd8c070, { pos: [0, 0.07, r * 0.98 * d.torsoScale[2]] });
      }
    }
    if (!d.noNeck) P.torso.add(G.cyl(d.headR * 0.3, d.headR * 0.36, d.neck + 0.12, 24), d.skin, { pos: [0, d.torsoLen + d.neck / 2, 0] });
    P.head.add(G.sphere(d.headR, 64, 48), d.skin, { pos: hc, scale: hs });
    if (d.nose) P.head.add(G.sphere(d.headR * 0.13 * d.nose, 24, 18), tint(d.skin, -0.04), { pos: surf([0, -0.08, 1], 0.99), scale: [0.85, 1.05, 1.15] });
    if (d.ears) {
      for (const sx of [1, -1]) {
        const ep = surf([sx, 0.02, 0.05], 0.96);
        P.head.add(G.sphere(d.headR * 0.17, 18, 12), d.skin, { pos: ep, scale: [0.55, 1, 0.75] });
        P.head.add(G.sphere(d.headR * 0.1, 14, 10), tint(d.skin, -0.2), { pos: [ep[0] + sx * d.headR * 0.035, ep[1], ep[2] + d.headR * 0.02], scale: [0.4, 0.9, 0.6] });
      }
    }
    if (!d.noEyes) {
      for (const sx of [1, -1]) {
        const er = d.headR * 0.21 * d.eyeScale;
        const ep = surf([0.36 * sx, 0.16, 0.92], 0.9); ep[1] -= eyeY;
        P.eyes.add(G.sphere(er, 36, 28), d.eyeWhite, { pos: ep, scale: [1, 1.1, 0.75] });
        if (d.lids) {
          // upper-lid crease line and a soft lower-lid line: gives the face definition
          P.head.add(G.torus(er * 1.08, er * 0.085, 8, 32, Math.PI * 0.8), tint(d.skin, -0.32), { pos: [ep[0], ep[1] + eyeY + er * 0.12, ep[2] - er * 0.05], rot: [-0.35, 0, Math.PI * 0.1] });
          if (d.lids > 1) P.head.add(G.torus(er * 0.95, er * 0.07, 8, 28, Math.PI * 0.6), tint(d.skin, -0.18), { pos: [ep[0], ep[1] + eyeY - er * 0.25, ep[2] - er * 0.05], rot: [0.25, 0, Math.PI * 1.2] });
        }
        const front = [ep[0] - sx * er * 0.05, ep[1], ep[2] + er * 0.6];
        if (d.iris != null) P.eyes.add(G.sphere(er * 0.46, 18, 12), d.iris, { pos: [front[0], front[1], front[2] - er * 0.04], scale: [1, 1, 0.5] });
        P.eyes.add(G.sphere(er * (d.iris != null ? 0.26 : 0.34), 16, 12), d.pupil, { pos: [front[0], front[1], front[2] + er * 0.05], scale: [1, 1, 0.6] });
        P.eyes.add(G.sphere(er * 0.12, 10, 8), 0xffffff, { pos: [front[0] + er * 0.13, front[1] + er * 0.15, front[2] + er * 0.17] });
        if (d.brows != null) {
          const bp = surf([0.36 * sx, 0.5, 0.86], 1.0);
          P.head.add(G.capsule(er * 0.22, er * 1.05, 6, 12), d.brows, { pos: bp, rot: [0, 0, Math.PI / 2 + sx * d.browTilt] });
        }
      }
    }
    const ctx = { d, P, bones, hc, hr, surf, eyeY };
    if (extra) extra(ctx);
    const height = d.legLen + d.torsoLen + d.neck + d.headR * hs[1] * 2;
    return { bones, parts: P, dims: { ...d, height, hc, hr } };
  });
}

/* ----------------------------------------------------------------------------
 * Playable characters
 * ------------------------------------------------------------------------- */
const CHAR_BUILDERS = {
  rick: (variant) => humanoid('rick' + variant, {
    legLen: 0.92, legR: 0.095, torsoLen: 0.66, torsoR: 0.2, shoulderW: 0.28, armLen: 0.7, headR: 0.25, headScale: [0.95, 1.18, 1.02],
    skin: 0xead6be, shirt: 0x9fd4e8, pants: 0x7a5233, shoes: 0x3a2a1e, sleeves: true, ears: true, lids: 2,
  }, ({ d, P, surf, hc }) => {
    const coat = 0xf4f6f6;
    // flared lab coat, open at the front
    P.torso.add(G.lathe([[0.22, -0.62], [0.34, -0.6], [0.32, -0.2], [0.27, 0.22], [0.27, 0.5], [0.25, 0.62], [0.2, 0.7], [0.12, 0.74]], 48, 0.6, TAU - 1.2), coat, { scale: [1.15, 1, 0.95] });
    P.torso.add(G.roundBox(0.05, 0.07, 0.02, 0.008, 8), 0x3a6ec8, { pos: [-0.17, d.torsoLen - 0.24, 0.24], rot: [-0.1, -0.35, 0] });
    for (const s of ['L', 'R']) {
      P['arm' + s].add(G.sphere(d.armR * 1.42, 22, 16), coat);
      const sx = s === 'L' ? 1 : -1;
      P.torso.add(G.sphere(d.armR * 1.6, 24, 16), coat, { pos: [sx * (d.shoulderW - d.armR * 0.4), d.torsoLen - 0.05 + d.armR * 0.1, 0], scale: [1.18, 0.92, 1.05] });
      P['arm' + s].add(taper(d.armR * 1.3, d.armR * 1.22, d.armLen * 0.5), coat);
      P['fore' + s].add(taper(d.armR * 1.22, d.armR * 1.2, d.armLen * 0.36), coat);
    }
    // spiky blue-grey hair
    const hair = 0xa6d5e6;
    const spikes = [[0, 0.95, -0.25], [0.45, 0.75, -0.45], [-0.45, 0.75, -0.45], [0.75, 0.35, -0.55], [-0.75, 0.35, -0.55], [0.3, 0.45, -0.85], [-0.3, 0.45, -0.85], [0, 0.65, -0.75], [0.85, 0.05, -0.4], [-0.85, 0.05, -0.4],
      [0.22, 0.95, 0.05], [-0.22, 0.95, 0.05], [0.6, 0.6, -0.1], [-0.6, 0.6, -0.1], [0, 0.3, -1], [0.55, 0.1, -0.8], [-0.55, 0.1, -0.8], [0.9, -0.2, -0.25], [-0.9, -0.2, -0.25]];
    P.head.add(G.hemi(d.headR * 1.02, 1.4, 48, 28), hair, { pos: [hc[0], hc[1] + 0.02, hc[2] - 0.03], rot: [-0.5, 0, 0], scale: [0.98, 1.2, 1.02] });
    spikes.forEach((sp, i) => {
      const base = surf([sp[0] * 0.6, sp[1] * 0.6 + 0.3, sp[2] * 0.6], 0.82);
      const len = 0.3 + ((i * 37) % 11) * 0.012, r = 0.075 + ((i * 13) % 5) * 0.004;
      P.head.add(G.cone(r, len, 32), i % 3 === 0 ? tint(hair, 0.12) : hair, { pos: [base[0] + sp[0] * 0.12, base[1] + sp[1] * 0.12, base[2] + sp[2] * 0.12], dir: sp });
    });
    // unibrow, mouth with lip, long nose, tired under-eye bags
    P.head.add(G.capsule(0.032, 0.3, 10, 20), 0x8fb9c8, { pos: surf([0, 0.42, 0.86], 0.99), rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.8] });
    P.head.add(G.capsule(0.022, 0.13, 10, 16), 0x5a2a2a, { pos: surf([0, -0.45, 0.88], 0.99), rot: [0, 0, Math.PI / 2] });
    P.head.add(G.capsule(0.013, 0.11, 8, 12), tint(d.skin, -0.25), { pos: surf([0, -0.56, 0.86], 1.0), rot: [0, 0, Math.PI / 2] });
    P.head.add(G.sphere(0.045, 28, 20), tint(d.skin, -0.05), { pos: surf([0, -0.08, 1], 1.03), scale: [0.9, 1.55, 1.2] });
    for (const sx of [1, -1]) P.head.add(G.torus(0.04, 0.006, 6, 24, Math.PI * 0.7), tint(d.skin, -0.28), { pos: surf([0.36 * sx, -0.06, 0.93], 1.0), rot: [0.2, 0, Math.PI * 1.15] });
  }),
  morty: (variant) => humanoid('morty' + variant, {
    legLen: 0.56, legR: 0.1, torsoLen: 0.5, torsoR: 0.21, shoulderW: 0.26, armLen: 0.5, headR: 0.31, headScale: [1.05, 0.98, 1],
    skin: 0xf3cfa4, shirt: variant === 'evil' ? 0x2e2f4a : 0xf3dc4b, pants: variant === 'evil' ? 0x1c1c28 : 0x2f63b8, shoes: 0xeeeeee,
    eyeScale: 1.15, ears: true, brows: 0x5a3216, browTilt: -0.12, lids: 1, nose: 0.8,
  }, ({ d, P, surf, hc }) => {
    const mhair = 0x6a3d1c;
    P.head.add(G.hemi(d.headR * 1.04, 1.45, 56, 28), mhair, { pos: [hc[0], hc[1] + 0.03, hc[2] - 0.03], rot: [-0.45, 0, 0], scale: [1.05, 1.02, 1.06] });
    // sideburns so the cut doesn't read as a helmet
    for (const sx of [1, -1]) P.head.add(G.capsule(d.headR * 0.08, d.headR * 0.2, 8, 12), mhair, { pos: surf([0.97 * sx, 0.15, 0.12], 1.0) });
    P.head.add(G.capsule(0.022, 0.1, 6, 10), 0x7a3a3a, { pos: surf([0, -0.42, 0.9], 0.99), rot: [0, 0, Math.PI / 2] });
    if (variant === 'evil') {
      const ep = surf([-0.36, 0.16, 0.92], 0.98);
      P.head.add(G.sphere(0.085, 20, 14), 0x050505, { pos: ep, scale: [1.1, 1, 0.4] });
      P.head.add(G.torus(d.headR * 1.0, 0.012, 8, 48), 0x050505, { pos: [hc[0], hc[1] + 0.05, hc[2]], rot: [0.25, 0, 0.3] });
    }
  }),
  summer: (variant) => humanoid('summer' + variant, {
    legLen: 0.78, legR: 0.09, torsoLen: 0.56, torsoR: 0.18, shoulderW: 0.24, armLen: 0.6, armR: 0.065, headR: 0.25,
    skin: 0xf3cfa4, shirt: 0xf26aa2, pants: 0xf6f6f6, shoes: 0x333344, sleeves: false, ears: true, brows: 0xb8471f, browTilt: 0.1, iris: 0x3a7a4a, lids: 1, nose: 0.7,
  }, ({ d, P, surf, hc }) => {
    const hair = 0xd9562a;
    P.head.add(G.hemi(d.headR * 1.05, 1.6, 36, 20), hair, { pos: [hc[0], hc[1] + 0.02, hc[2] - 0.04], rot: [-0.6, 0, 0], scale: [1.04, 1.06, 1.08] });
    P.head.add(G.capsule(0.08, 0.32, 8, 16), hair, { pos: [0, hc[1] + 0.05, -d.headR * 1.15], rot: [0.5, 0, 0] });
    P.head.add(G.torus(0.07, 0.025, 10, 24), 0xffffff, { pos: [0, hc[1] + 0.18, -d.headR * 1.0], rot: [0.9, 0, 0] });
    for (const sx of [1, -1]) P.head.add(G.capsule(0.05, 0.17, 8, 14), hair, { pos: surf([0.92 * sx, -0.15, 0.12], 1.0), rot: [0.1, 0, -0.12 * sx] });
    P.head.add(G.sphere(d.headR * 0.55, 28, 16), hair, { pos: surf([0.25, 0.72, 0.62], 0.93), scale: [1.5, 0.42, 0.75], rot: [0.5, 0, -0.25] });
    P.head.add(G.torus(0.04, 0.011, 8, 20, Math.PI), 0x8a3a3a, { pos: surf([0, -0.42, 0.9], 0.99), rot: [0, 0, Math.PI] });
  }),
  birdperson: (variant) => humanoid('birdperson' + variant, {
    legLen: 0.95, legR: 0.09, torsoLen: 0.72, torsoR: 0.22, shoulderW: 0.3, armLen: 0.7, headR: 0.22, headScale: [0.9, 1.08, 1.15],
    skin: variant === 'phoenix' ? 0xe0542a : 0x8a5a33, shirt: variant === 'phoenix' ? 0x3a2b44 : 0x8a5a33, pants: variant === 'phoenix' ? 0x2b2233 : 0x5a3a22, shoes: 0xe7b53b, hands: 0xe7b53b, belt: null,
    eyeWhite: variant === 'phoenix' ? 0xff4040 : 0xfff3c0, eyeScale: 0.8,
  }, ({ d, P, surf, hc }) => {
    const phoenix = variant === 'phoenix';
    P.torso.add(G.sphere(d.torsoR * 0.95, 28, 20), phoenix ? 0x6e6e80 : 0xc7a27a, { pos: [0, d.torsoLen * 0.55, d.torsoR * 0.35], scale: [1, 1.3, 0.6] });
    P.head.add(G.cone(0.07, 0.3, 24), 0xe7b53b, { pos: surf([0, -0.15, 1], 1.15), dir: [0, -0.3, 1] });
    P.head.add(G.cone(0.045, 0.18, 18), 0xc9962a, { pos: surf([0, -0.38, 1], 1.08), dir: [0, -0.55, 1] });
    const crest = phoenix ? 0xffa020 : 0xb3402f;
    for (let i = 0; i < 4; i++) {
      const p = surf([0, 0.7 - i * 0.15, -0.4 - i * 0.2], 0.9);
      const dir = [0, 0.6 - i * 0.1, -1];
      if (phoenix) P.head.glowAdd(G.cone(0.05, 0.36, 18), crest, { pos: p, dir });
      else P.head.add(G.cone(0.05, 0.34, 18), crest, { pos: p, dir });
    }
    P.torso.add(G.torus(d.torsoR * 1.12, 0.032, 12, 48), 0x3a2a1a, { pos: [0, d.torsoLen * 0.55, 0.01], rot: [Math.PI / 2, 0.62, 0], scale: [1.12, 0.86, 1] });
    for (const sx of [1, -1]) {
      const wing = [0.38 * sx, -0.1, -0.06];
      const tint = phoenix ? 0xff6a1a : 0x7a4a2a;
      P.back.add(G.sphere(0.5, 32, 20), tint, { pos: wing, rot: [0.25, 0.35 * sx, -0.5 * sx], scale: [0.55, 1.15, 0.12] });
      if (phoenix) P.back.glowAdd(G.sphere(0.34, 24, 16), 0xffd050, { pos: [0.62 * sx, -0.5, -0.1], rot: [0.25, 0.35 * sx, -0.5 * sx], scale: [0.4, 0.7, 0.1] });
      else P.back.add(G.sphere(0.4, 24, 16), 0x5e3a22, { pos: [0.55 * sx, -0.45, -0.08], rot: [0.25, 0.35 * sx, -0.5 * sx], scale: [0.4, 0.7, 0.1] });
    }
    if (phoenix) P.head.glowAdd(G.sphere(0.05, 16, 12), 0xff2020, { pos: surf([-0.36, 0.16, 0.92], 1.02) });
  }),
  squanchy: (variant) => humanoid('squanchy' + variant, {
    legLen: 0.5, legR: 0.11, torsoLen: 0.5, torsoR: 0.24, shoulderW: 0.28, armLen: 0.52, armR: 0.085, headR: 0.3, headScale: [1.08, 0.95, 1],
    skin: 0xe8892e, shirt: 0xe8892e, pants: 0xe8892e, shoes: 0xe8892e, sleeves: false, eyeScale: 1.05, belt: null,
  }, ({ d, P, surf, hc }) => {
    for (const sx of [1, -1]) {
      P.head.add(G.cone(0.11, 0.3, 24), 0xe8892e, { pos: surf([0.55 * sx, 0.8, -0.05], 0.85), dir: [0.35 * sx, 1, 0] });
      P.head.add(G.cone(0.06, 0.2, 18), 0xf3b3a0, { pos: surf([0.55 * sx, 0.8, 0.05], 0.9), dir: [0.35 * sx, 1, 0.2] });
      for (let w = 0; w < 3; w++) P.head.add(G.cyl(0.006, 0.006, 0.28, 6), 0x222222, { pos: surf([0.38 * sx, -0.3 - w * 0.06, 0.92], 1.0), rot: [0, 0, Math.PI / 2 + (w - 1) * 0.18 * sx] });
    }
    P.head.add(G.sphere(0.13, 24, 16), 0xf6efe2, { pos: surf([0, -0.35, 0.95], 0.95), scale: [1.3, 0.85, 0.8] });
    P.head.add(G.sphere(0.04, 16, 12), 0x7a2a2a, { pos: surf([0, -0.2, 1], 1.06), scale: [1.3, 0.9, 1] });
    P.torso.add(G.sphere(d.torsoR * 0.8, 24, 16), 0xf6efe2, { pos: [0, d.torsoLen * 0.5, d.torsoR * 0.45], scale: [0.9, 1.25, 0.55] });
    P.hips.add(G.tube([[0, 0, -0.15], [0, 0.1, -0.45], [0, 0.45, -0.6], [0, 0.75, -0.5]], 0.06, 32, 12), 0xe8892e);
  }),
  poopybutthole: (variant) => humanoid('poopybutthole' + variant, {
    legLen: 0.36, legR: 0.07, torsoLen: 0.14, torsoR: 0.12, shoulderW: 0.4, armLen: 0.42, armR: 0.055, armY: 0.48, headR: 0.44,
    headScale: [1, 1, 0.95], neck: -0.12, skin: 0xf2cf3a, shirt: 0xf2cf3a, pants: 0xf2cf3a, shoes: 0x141414, sleeves: false,
    eyeScale: 1.15, noNeck: true,
  }, ({ d, P, surf, hc }) => {
    P.head.add(G.cyl(0.25, 0.27, 0.42, 36), 0x151515, { pos: [0, hc[1] + d.headR * 0.98 + 0.21, -0.02] });
    P.head.add(G.cyl(0.42, 0.42, 0.03, 40), 0x151515, { pos: [0, hc[1] + d.headR * 0.98, -0.02] });
    P.head.add(G.cyl(0.272, 0.272, 0.07, 36), 0xc23b3b, { pos: [0, hc[1] + d.headR * 0.98 + 0.06, -0.02] });
    P.head.add(G.torus(0.06, 0.012, 8, 24, Math.PI), 0x5a2a1a, { pos: surf([0, -0.35, 0.93], 1.0), rot: [0, 0, Math.PI] });
  }),
};
export const CHARACTER_IDS = Object.keys(CHAR_BUILDERS);
export function buildCharacter(id, variant = '') {
  const b = CHAR_BUILDERS[id] || CHAR_BUILDERS.rick;
  return b(variant);
}

/* ----------------------------------------------------------------------------
 * Weapons (held at hand; forward = +Z)
 * ------------------------------------------------------------------------- */
const WEAPON_BUILDERS = {
  plasma_pistol: (p) => {
    p.add(G.roundBox(0.12, 0.14, 0.36, 0.04), 0x5a6b7a, { pos: [0, 0.03, 0.12] });
    p.add(G.capsule(0.04, 0.1, 6, 12), 0x2a2a33, { pos: [0, -0.06, 0.0], rot: [0.3, 0, 0] });
    p.add(G.cyl(0.035, 0.04, 0.22, 20), 0x3a3f4a, { pos: [0, 0.05, 0.36], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.torus(0.055, 0.016, 10, 24), 0x5dff7a, { pos: [0, 0.05, 0.3] });
    p.glowAdd(G.sphere(0.03, 12, 10), 0x5dff7a, { pos: [0, 0.05, 0.48] });
  },
  twin_plasma: (p) => {
    p.add(G.roundBox(0.12, 0.16, 0.6, 0.05), 0x6a4a2a, { pos: [0, 0.03, 0.2] });
    p.add(G.cyl(0.04, 0.045, 0.34, 20), 0x2e2e38, { pos: [0, 0.06, 0.62], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.capsule(0.035, 0.18, 6, 12), 0xffb347, { pos: [0, 0.13, 0.15], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.sphere(0.035, 12, 10), 0xffb347, { pos: [0, 0.06, 0.8] });
  },
  neutrino_bomb: (p) => {
    p.add(G.sphere(0.16, 32, 24), 0x3c4652, { pos: [0, 0.05, 0.08] });
    p.glowAdd(G.torus(0.165, 0.02, 10, 40), 0x4cffd2, { pos: [0, 0.05, 0.08], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.torus(0.165, 0.02, 10, 40), 0x4cffd2, { pos: [0, 0.05, 0.08] });
    p.add(G.cyl(0.03, 0.03, 0.08, 16), 0x222222, { pos: [0, 0.24, 0.08] });
  },
  particle_beam: (p) => {
    p.add(G.torus(0.085, 0.03, 12, 32), 0x333344, { pos: [0, 0.1, 0], rot: [Math.PI / 2, 0, 0] });
    p.add(G.cyl(0.07, 0.07, 0.05, 28), 0xc0c8d0, { pos: [0, 0.12, 0.08], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.cyl(0.055, 0.055, 0.02, 28), 0xff4fd8, { pos: [0, 0.12, 0.11], rot: [Math.PI / 2, 0, 0] });
  },
  snake_holster: (p) => {
    p.add(G.cyl(0.07, 0.08, 0.3, 24), 0x6b4423, { pos: [0, 0, 0.05], rot: [Math.PI / 2.4, 0, 0] });
    p.add(G.tube([[0, 0, 0.15], [0, 0.08, 0.28], [0, 0.04, 0.38]], 0.035, 24, 10), 0x58b84a);
    p.add(G.sphere(0.05, 16, 12), 0x58b84a, { pos: [0, 0.05, 0.42], scale: [1, 0.8, 1.3] });
    p.glowAdd(G.sphere(0.012, 8, 6), 0xffe040, { pos: [0.025, 0.08, 0.45] });
    p.glowAdd(G.sphere(0.012, 8, 6), 0xffe040, { pos: [-0.025, 0.08, 0.45] });
  },
  laser_whip: (p) => {
    p.add(G.cyl(0.035, 0.035, 0.24, 18), 0x2a2a33, { pos: [0, 0, 0.0], rot: [Math.PI / 2, 0, 0] });
    p.add(G.sphere(0.05, 16, 12), 0x8a8a99, { pos: [0, 0, 0.13] });
    p.glowAdd(G.tube([[0, 0, 0.14], [0.05, -0.08, 0.35], [-0.06, -0.25, 0.45], [0.04, -0.45, 0.4], [0, -0.6, 0.3]], 0.016, 48, 8), 0xff3355);
  },
  cane_whip: (p) => {
    p.add(G.cyl(0.022, 0.022, 0.95, 16), 0x3a2414, { pos: [0, -0.2, 0.15], rot: [Math.PI / 2.6, 0, 0] });
    p.add(G.torus(0.07, 0.022, 10, 24, Math.PI), 0x3a2414, { pos: [0, 0.1, -0.02], rot: [0, Math.PI / 2, 0] });
    p.add(G.sphere(0.03, 12, 10), 0xd4af37, { pos: [0, -0.62, 0.52] });
  },
  freeze_ray: (p) => {
    p.add(G.roundBox(0.16, 0.18, 0.4, 0.06), 0xdfe8ee, { pos: [0, 0.04, 0.12] });
    p.add(G.capsule(0.04, 0.1, 6, 12), 0x2a3440, { pos: [0, -0.08, 0.0], rot: [0.3, 0, 0] });
    p.add(G.lathe([[0.02, 0], [0.08, 0.06], [0.14, 0.16], [0.15, 0.18]], 32), 0x9fb8c8, { pos: [0, 0.05, 0.32], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.sphere(0.06, 16, 12), 0x8fe9ff, { pos: [0, 0.05, 0.42] });
  },
  shrink_ray: (p) => {
    p.add(G.capsule(0.07, 0.22, 8, 18), 0xc9a24a, { pos: [0, 0.05, 0.12], rot: [Math.PI / 2, 0, 0] });
    p.add(G.capsule(0.04, 0.1, 6, 12), 0x3a2a44, { pos: [0, -0.08, 0.0], rot: [0.3, 0, 0] });
    for (let i = 0; i < 3; i++) p.glowAdd(G.torus(0.06 + i * 0.025, 0.012, 8, 28), 0xc47bff, { pos: [0, 0.05, 0.3 + i * 0.06] });
    p.add(G.cone(0.03, 0.12, 16), 0xc9a24a, { pos: [0, 0.05, 0.36], rot: [Math.PI / 2, 0, 0] });
  },
  scattergun: (p) => {
    p.add(G.roundBox(0.14, 0.16, 0.5, 0.05), 0x7a4a2a, { pos: [0, 0.03, 0.14] });
    p.add(G.cyl(0.06, 0.07, 0.34, 20), 0x3a3f4a, { pos: [0, 0.07, 0.42], rot: [Math.PI / 2, 0, 0] });
    p.add(G.capsule(0.04, 0.1, 6, 12), 0x2a2a33, { pos: [0, -0.08, 0.0], rot: [0.3, 0, 0] });
    p.glowAdd(G.torus(0.07, 0.014, 8, 24), 0xffd23a, { pos: [0, 0.07, 0.3] });
  },
  portal_katana: (p) => {
    p.add(G.cyl(0.025, 0.025, 0.22, 14), 0x2a2a33, { pos: [0, 0, 0.05], rot: [Math.PI / 2, 0, 0] });
    p.add(G.roundBox(0.14, 0.03, 0.04, 0.012), 0xd4af37, { pos: [0, 0, 0.17] });
    p.add(G.roundBox(0.02, 0.05, 0.78, 0.008), 0xeaf2f6, { pos: [0, 0, 0.58] });
    p.glowAdd(G.roundBox(0.012, 0.012, 0.74, 0.005), 0x6cff4c, { pos: [0, 0.028, 0.58] });
  },
  acid_sprayer: (p) => {
    p.add(G.roundBox(0.13, 0.15, 0.32, 0.05), 0x4a6a2a, { pos: [0, 0.03, 0.1] });
    p.add(G.cyl(0.07, 0.07, 0.2, 20), 0x9aff2a, { pos: [0, 0.14, 0.1], rot: [Math.PI / 2, 0, 0] });
    p.add(G.cyl(0.03, 0.04, 0.2, 16), 0x2a2a33, { pos: [0, 0.03, 0.34], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.sphere(0.03, 12, 10), 0x9aff2a, { pos: [0, 0.03, 0.45] });
  },
  disintegrator: (p) => {
    p.add(G.roundBox(0.12, 0.16, 0.5, 0.04), 0x3a3f4a, { pos: [0, 0.03, 0.15] });
    p.add(G.cyl(0.03, 0.04, 0.6, 18), 0x6a7480, { pos: [0, 0.06, 0.62], rot: [Math.PI / 2, 0, 0] });
    p.add(G.roundBox(0.06, 0.08, 0.2, 0.02), 0x2a2a33, { pos: [0, 0.14, 0.2] });
    p.glowAdd(G.torus(0.05, 0.012, 8, 22), 0xff6a3a, { pos: [0, 0.06, 0.45] });
    p.glowAdd(G.sphere(0.03, 12, 10), 0xff6a3a, { pos: [0, 0.06, 0.93] });
  },
  gravity_hammer: (p) => {
    p.add(G.cyl(0.03, 0.03, 0.7, 14), 0x5a4a3a, { pos: [0, 0, 0.3], rot: [Math.PI / 2, 0, 0] });
    p.add(G.roundBox(0.2, 0.2, 0.34, 0.05), 0x6a7480, { pos: [0, 0, 0.72] });
    p.glowAdd(G.sphere(0.07, 16, 12), 0x7a8aff, { pos: [0.11, 0, 0.72] });
    p.glowAdd(G.sphere(0.07, 16, 12), 0x7a8aff, { pos: [-0.11, 0, 0.72] });
  },
  plumbus_launcher: (p) => {
    p.add(G.capsule(0.09, 0.32, 8, 18), 0xff8ac8, { pos: [0, 0.05, 0.16], rot: [Math.PI / 2, 0, 0] });
    p.add(G.cyl(0.11, 0.09, 0.14, 20), 0xc0508a, { pos: [0, 0.05, 0.42], rot: [Math.PI / 2, 0, 0] });
    p.add(G.capsule(0.04, 0.1, 6, 12), 0x2a2a33, { pos: [0, -0.1, 0.0], rot: [0.3, 0, 0] });
    p.glowAdd(G.sphere(0.04, 12, 10), 0xffe0f0, { pos: [0, 0.05, 0.5] });
  },
  portal_gun: (p) => {
    p.add(G.capsule(0.06, 0.24, 8, 18), 0xe8e8e8, { pos: [0, 0.03, 0.12], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.capsule(0.045, 0.12, 6, 14), 0x6cff4c, { pos: [0, 0.1, 0.08], rot: [Math.PI / 2, 0, 0] });
    p.add(G.cyl(0.05, 0.06, 0.08, 20), 0x444444, { pos: [0, 0.03, 0.32], rot: [Math.PI / 2, 0, 0] });
    p.glowAdd(G.sphere(0.04, 14, 10), 0x6cff4c, { pos: [0, 0.03, 0.37] });
  },
};
export function buildWeapon(id) {
  return buildStatic('weapon_' + id, WEAPON_BUILDERS[id] || WEAPON_BUILDERS.plasma_pistol);
}

/* ----------------------------------------------------------------------------
 * Armor sets — returns attachments keyed by bone, sized to the rig dims
 * ------------------------------------------------------------------------- */
export function buildArmor(id, dims) {
  const key = `armor_${id}_${dims.torsoLen.toFixed(2)}_${dims.headR.toFixed(2)}_${dims.torsoR.toFixed(2)}`;
  const tl = dims.torsoLen, tr = dims.torsoR, hr = dims.headR, hc = dims.hc;
  const parts = {};
  const mk = (bone, fn) => { parts[bone] = buildStatic(key + bone, fn); };
  if (id === 'purge_suit') {
    mk('torso', (p) => {
      p.add(G.roundBox(tr * 2.5, tl * 0.75, tr * 1.9, 0.08), 0x2a1f3d, { pos: [0, tl * 0.55, 0.01] });
      p.add(G.sphere(0.13, 24, 16), 0x3d2a5a, { pos: [tr * 1.25, tl * 0.92, 0], scale: [1.2, 0.7, 1] });
      p.add(G.sphere(0.13, 24, 16), 0x3d2a5a, { pos: [-tr * 1.25, tl * 0.92, 0], scale: [1.2, 0.7, 1] });
      p.glowAdd(G.capsule(0.02, tl * 0.4, 4, 8), 0xff2a5a, { pos: [0, tl * 0.55, tr * 0.98] });
    });
    mk('head', (p) => {
      p.add(G.hemi(hr * 1.12, 1.9, 36, 24), 0x2a1f3d, { pos: [hc[0], hc[1] + 0.02, hc[2] - 0.02], rot: [-0.5, 0, 0], scale: [1, 1.05, 1.05] });
      p.glowAdd(G.capsule(0.03, hr * 0.9, 6, 12), 0xff2a5a, { pos: [0, hc[1] + hr * 0.15, hr * 1.02], rot: [0, 0, Math.PI / 2] });
    });
  } else if (id === 'cyber_rick') {
    mk('torso', (p) => {
      p.add(G.roundBox(tr * 2.1, tl * 0.5, tr * 1.6, 0.06), 0x707a88, { pos: [0, tl * 0.7, 0.02] });
      p.glowAdd(G.cyl(0.06, 0.06, 0.02, 24), 0x40e0ff, { pos: [0, tl * 0.72, tr * 0.86], rot: [Math.PI / 2, 0, 0] });
    });
    mk('shoulderR', (p) => {
      p.add(G.sphere(0.12, 24, 16), 0x5a6470, { pos: [0, 0.05, 0], scale: [1.1, 0.8, 1.1] });
      p.add(G.roundBox(0.12, 0.12, 0.28, 0.04), 0x8a94a2, { pos: [0, 0.18, 0.05] });
      p.add(G.cyl(0.03, 0.035, 0.22, 16), 0x333a44, { pos: [0, 0.19, 0.26], rot: [Math.PI / 2, 0, 0] });
      p.glowAdd(G.sphere(0.03, 12, 10), 0xff3040, { pos: [0, 0.19, 0.38] });
    });
    mk('head', (p) => {
      p.glowAdd(G.sphere(hr * 0.18, 16, 12), 0xff3040, { pos: [-hr * 0.42, hc[1] + hr * 0.18, hr * 0.85] });
      p.add(G.torus(hr * 0.2, 0.018, 8, 24), 0x707a88, { pos: [-hr * 0.42, hc[1] + hr * 0.18, hr * 0.86] });
    });
  } else if (id === 'federation') {
    mk('torso', (p) => {
      p.add(G.roundBox(tr * 2.4, tl * 0.8, tr * 1.85, 0.1), 0xe9eef5, { pos: [0, tl * 0.55, 0.01] });
      p.add(G.sphere(0.14, 24, 16), 0x2f5fb8, { pos: [tr * 1.25, tl * 0.92, 0], scale: [1.25, 0.65, 1.1] });
      p.add(G.sphere(0.14, 24, 16), 0x2f5fb8, { pos: [-tr * 1.25, tl * 0.92, 0], scale: [1.25, 0.65, 1.1] });
      p.glowAdd(G.torus(0.06, 0.015, 8, 24), 0x4fa8ff, { pos: [0, tl * 0.62, tr * 0.95] });
    });
    mk('head', (p) => {
      p.add(G.hemi(hr * 1.14, 1.75, 36, 24), 0xe9eef5, { pos: [hc[0], hc[1] + 0.03, hc[2] - 0.03], rot: [-0.5, 0, 0], scale: [1, 1.05, 1.05] });
      p.add(G.cone(0.03, 0.2, 12), 0x2f5fb8, { pos: [0, hc[1] + hr * 1.3, -hr * 0.2], dir: [0, 1, -0.3] });
    });
  } else if (id === 'cromulon_mask') {
    mk('head', (p) => {
      const R = hr * 1.45;
      p.add(G.sphere(R, 40, 30), 0xf0c08a, { pos: [0, hc[1] + 0.05, 0.02], scale: [1, 1.1, 1] });
      for (const sx of [1, -1]) {
        p.add(G.sphere(R * 0.28, 24, 18), 0xffffff, { pos: [sx * R * 0.38, hc[1] + R * 0.35, R * 0.82], scale: [1, 1.15, 0.6] });
        p.add(G.sphere(R * 0.11, 16, 12), 0x101010, { pos: [sx * R * 0.36, hc[1] + R * 0.33, R * 0.97] });
        p.add(G.capsule(R * 0.05, R * 0.25, 6, 12), 0x8a5a3a, { pos: [sx * R * 0.38, hc[1] + R * 0.68, R * 0.72], rot: [0, 0, Math.PI / 2 - sx * 0.25] });
      }
      p.add(G.torus(R * 0.22, R * 0.07, 12, 32), 0xd8707a, { pos: [0, hc[1] - R * 0.42, R * 0.86], scale: [1.4, 0.7, 1] });
      p.add(G.sphere(R * 0.14, 20, 14), 0xe8a870, { pos: [0, hc[1] - R * 0.02, R * 1.0], scale: [1, 1.3, 1] });
    });
  }
  return parts;
}

/* ----------------------------------------------------------------------------
 * Gadget models
 * ------------------------------------------------------------------------- */
export function buildGadgetModel(id) {
  return buildStatic('gadget_' + id, (p) => {
    if (id === 'meeseeks_box') {
      p.add(G.roundBox(0.5, 0.42, 0.5, 0.06), 0x3f7fd6);
      p.add(G.sphere(0.09, 20, 14), 0x2a4f8a, { pos: [0, 0.26, 0], scale: [1, 0.5, 1] });
      p.glowAdd(G.sphere(0.06, 16, 12), 0x9fe2ff, { pos: [0, 0.29, 0], scale: [1, 0.5, 1] });
    } else if (id === 'portal_gun') {
      WEAPON_BUILDERS.portal_gun(p);
    } else if (id === 'time_crystal') {
      p.glowAdd(new THREE.OctahedronGeometry(0.22, 0), 0xb18cff, { scale: [0.7, 1.4, 0.7] });
      p.add(G.torus(0.25, 0.03, 10, 32), 0xd8c090, { rot: [Math.PI / 2, 0, 0] });
    } else if (id === 'plumbus') {
      p.add(G.lathe([[0.0, 0], [0.12, 0.05], [0.16, 0.18], [0.08, 0.3], [0.12, 0.42], [0.05, 0.5], [0, 0.52]], 36), 0xf0a0b8);
      p.add(G.sphere(0.07, 18, 12), 0xd26a8a, { pos: [0.12, 0.2, 0], scale: [1.2, 0.7, 0.8] });
      p.add(G.cyl(0.02, 0.02, 0.25, 10), 0xc06080, { pos: [-0.12, 0.32, 0], rot: [0, 0, 0.9] });
    }
  });
}

/* ----------------------------------------------------------------------------
 * Allies, summons, vehicles
 * ------------------------------------------------------------------------- */
export function buildMeeseeks(rogue = false) {
  return humanoid('meeseeks' + (rogue ? '_rogue' : ''), {
    legLen: 0.86, legR: 0.07, torsoLen: 0.72, torsoR: 0.16, shoulderW: 0.22, armLen: 0.72, armR: 0.055, headR: 0.3,
    skin: rogue ? 0x5aa9e0 : 0x6fc8f2, shirt: rogue ? 0x5aa9e0 : 0x6fc8f2, pants: rogue ? 0x5aa9e0 : 0x6fc8f2,
    shoes: rogue ? 0x4a8fc4 : 0x5ab4e0, sleeves: false, neck: 0.05, eyeScale: 1.1, pupil: rogue ? 0x660000 : 0x111111,
  }, ({ P, surf }) => {
    const brow = rogue ? 0x1a2f60 : 0x3c78b0;
    P.head.add(G.capsule(0.025, 0.13, 6, 10), brow, { pos: surf([0.36, 0.48, 0.85], 0.98), rot: [0, 0, rogue ? -0.5 : 0.25] });
    P.head.add(G.capsule(0.025, 0.13, 6, 10), brow, { pos: surf([-0.36, 0.48, 0.85], 0.98), rot: [0, 0, rogue ? 0.5 : -0.25] });
    P.head.add(G.sphere(0.07, 18, 12), rogue ? 0x2a1010 : 0x8a2a3a, { pos: surf([0, -0.45, 0.9], 0.96), scale: [1.4, rogue ? 0.5 : 0.9, 0.6] });
  });
}

export function buildCar() {
  return buildStatic('morty_car', (p) => {
    p.add(G.roundBox(1.5, 0.55, 2.6, 0.24), 0xf3dc4b, { pos: [0, 0.6, 0] });
    p.add(G.roundBox(1.25, 0.5, 1.3, 0.22), 0xf3dc4b, { pos: [0, 1.05, -0.2] });
    p.glowAdd(G.roundBox(1.27, 0.32, 1.1, 0.14), 0x9ee6ff, { pos: [0, 1.08, -0.2] });
    for (const sx of [0.72, -0.72]) for (const sz of [0.85, -0.85]) {
      p.add(G.torus(0.24, 0.12, 14, 32), 0x1a1a1a, { pos: [sx, 0.34, sz], rot: [0, Math.PI / 2, 0] });
      p.add(G.cyl(0.14, 0.14, 0.18, 24), 0xc0c0c0, { pos: [sx, 0.34, sz], rot: [0, 0, Math.PI / 2] });
    }
    p.glowAdd(G.sphere(0.1, 16, 12), 0xfff6c0, { pos: [0.5, 0.65, 1.3] });
    p.glowAdd(G.sphere(0.1, 16, 12), 0xfff6c0, { pos: [-0.5, 0.65, 1.3] });
    p.add(G.sphere(0.32, 24, 16), 0xf3cfa4, { pos: [0, 1.55, -0.2] });
    p.add(G.hemi(0.33, 1.4, 24, 14), 0x6a3d1c, { pos: [0, 1.58, -0.22] });
  });
}

export function buildTurret() {
  return buildRig('rick_turret', () => {
    const bones = { base: { parent: null, pos: [0, 0, 0] }, head: { parent: 'base', pos: [0, 0.9, 0] } };
    const P = { base: new PartBuilder(), head: new PartBuilder() };
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      P.base.add(G.capsule(0.04, 0.8, 6, 12), 0x5a6470, { pos: [Math.sin(a) * 0.25, 0.4, Math.cos(a) * 0.25], rot: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4] });
    }
    P.base.add(G.cyl(0.14, 0.18, 0.15, 24), 0x707a88, { pos: [0, 0.85, 0] });
    P.head.add(G.sphere(0.24, 28, 20), 0xd8dde3, { scale: [1, 0.85, 1.15] });
    P.head.add(G.cyl(0.05, 0.06, 0.4, 18), 0x3a3f4a, { pos: [0, 0, 0.32], rot: [Math.PI / 2, 0, 0] });
    P.head.glowAdd(G.sphere(0.07, 14, 10), 0x5dff7a, { pos: [0, 0.06, 0.2] });
    P.head.glowAdd(G.sphere(0.035, 10, 8), 0x5dff7a, { pos: [0, 0, 0.54] });
    return { bones, parts: P, dims: { height: 1.2 } };
  });
}

/* ----------------------------------------------------------------------------
 * Enemies
 * ------------------------------------------------------------------------- */
const ENEMY_BUILDERS = {
  gromflomite: () => humanoid('gromflomite', {
    legLen: 0.8, legR: 0.08, torsoLen: 0.6, torsoR: 0.19, shoulderW: 0.26, armLen: 0.62, armR: 0.06, headR: 0.25, headScale: [1.05, 0.95, 1.15],
    skin: 0x9cc5c9, shirt: 0x2b3f73, pants: 0x22325c, shoes: 0x111622, noEyes: true, belt: 0xd4af37,
  }, ({ P, surf, hc, d }) => {
    const GOLD = 0xd4af37, NAVY2 = 0x34508c;
    for (const sx of [1, -1]) {
      // faceted compound eyes: dark dome studded with tiny lenses
      const ec = surf([0.55 * sx, 0.15, 0.75], 0.92);
      P.head.add(G.sphere(0.12, 36, 26), 0x2a0e1a, { pos: ec, scale: [0.9, 1.15, 0.85] });
      for (let i = 0; i < 22; i++) {
        const u = (i % 5 - 2) * 0.32, v = (Math.floor(i / 5) - 2) * 0.3 + (i % 2) * 0.1;
        const n = new THREE.Vector3(0.55 * sx + u * 0.5 * sx, 0.15 + v * 0.6, 0.75).normalize();
        const p0 = [ec[0] + n.x * 0.1, ec[1] + n.y * 0.125, ec[2] + n.z * 0.09];
        P.head.add(G.sphere(0.018, 8, 6), i % 3 ? 0x4a1a2e : 0x6a2440, { pos: p0, scale: [1, 1, 0.5] });
      }
      P.head.glowAdd(G.sphere(0.025, 10, 8), 0xff5e7a, { pos: surf([0.5 * sx, 0.3, 0.92], 1.08) });
      // antennae with glowing tips
      P.head.add(G.cyl(0.012, 0.009, 0.35, 10), 0x7fa9ad, { pos: surf([0.25 * sx, 1, 0.2], 1.05), rot: [0.3, 0, -0.4 * sx] });
      P.head.glowAdd(G.sphere(0.03, 12, 10), 0xa0f0ff, { pos: [0.33 * sx, hc[1] + d.headR * 1.25, 0.12] });
      // mandibles
      P.head.add(G.cone(0.025, 0.14, 14), 0x6a8f93, { pos: surf([0.2 * sx, -0.8, 0.7], 1.0), dir: [0.3 * sx, -1, 0.6] });
      P.head.add(G.cone(0.014, 0.08, 10), 0x4f6e72, { pos: surf([0.1 * sx, -0.85, 0.8], 1.02), dir: [-0.2 * sx, -1, 0.4] });
      // wings with veins
      P.back.add(G.sphere(0.3, 30, 20), 0xcfe8ef, { pos: [0.2 * sx, 0.05, -0.05], rot: [0.2, 0.3 * sx, -0.6 * sx], scale: [0.4, 1, 0.06] });
      for (let v = 0; v < 3; v++) P.back.add(G.capsule(0.006, 0.4 - v * 0.08, 4, 6), 0x8fb0b8, { pos: [(0.2 + v * 0.03) * sx, 0.05 - v * 0.05, -0.08], rot: [0.2, 0.3 * sx, -0.6 * sx - (v - 1) * 0.35 * sx] });
      // gold-trimmed shoulder pads and arm stripes
      P['arm' + (sx > 0 ? 'L' : 'R')].add(G.sphere(d.armR * 1.75, 24, 14), NAVY2, { pos: [0, 0.03, 0], scale: [1.15, 0.6, 1.1] });
      P['arm' + (sx > 0 ? 'L' : 'R')].add(G.torus(d.armR * 1.55, 0.008, 6, 28), GOLD, { pos: [0, 0.0, 0], rot: [Math.PI / 2, 0, 0], scale: [1.15, 1.1, 1] });
      P['fore' + (sx > 0 ? 'L' : 'R')].add(G.torus(d.armR * 0.95, 0.012, 6, 24), GOLD, { pos: [0, -d.armLen * 0.25, 0], rot: [Math.PI / 2, 0, 0] });
      P['shin' + (sx > 0 ? 'L' : 'R')].add(G.roundBox(d.legR * 1.6, 0.16, d.legR * 0.8, 0.03, 10), NAVY2, { pos: [0, -0.02, d.legR * 0.7] });
    }
    // chest: insignia medallion, collar, piping
    P.torso.add(G.torus(0.09, 0.02, 10, 32), GOLD, { pos: [0, 0.45, 0.17] });
    P.torso.add(G.cyl(0.07, 0.07, 0.02, 24), 0x1a2448, { pos: [0, 0.45, 0.17], rot: [Math.PI / 2, 0, 0] });
    P.torso.add(G.torus(d.torsoR * 0.62, 0.025, 8, 32), GOLD, { pos: [0, d.torsoLen + 0.01, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.9, 1] });
    for (const sx of [1, -1]) P.torso.add(G.capsule(0.008, d.torsoLen * 0.55, 4, 8), GOLD, { pos: [sx * d.torsoR * 0.55, d.torsoLen * 0.45, d.torsoR * 0.78] });
    // blaster: body, barrel, grip, glowing charge strip
    P.handR.add(G.roundBox(0.08, 0.1, 0.3, 0.03), 0x3a3f4a, { pos: [0, 0, 0.13] });
    P.handR.add(G.cyl(0.022, 0.026, 0.14, 16), 0x23262e, { pos: [0, 0.01, 0.33], rot: [Math.PI / 2, 0, 0] });
    P.handR.add(G.roundBox(0.05, 0.1, 0.06, 0.015, 8), 0x23262e, { pos: [0, -0.07, 0.06], rot: [0.3, 0, 0] });
    P.handR.glowAdd(G.roundBox(0.012, 0.02, 0.2, 0.006, 6), 0xff3a5a, { pos: [0.042, 0.02, 0.13] });
    P.handR.glowAdd(G.sphere(0.03, 12, 10), 0xff3a5a, { pos: [0, 0.01, 0.41] });
  }),
  cronenberg: () => humanoid('cronenberg', {
    legLen: 0.6, legR: 0.14, hipW: 0.2, torsoLen: 0.55, torsoR: 0.3, shoulderW: 0.5, armLen: 0.8, armR: 0.1, headR: 0.3,
    skin: 0xe3a0a6, shirt: 0xe3a0a6, pants: 0xc67b86, shoes: 0xb35e6b, sleeves: false, noEyes: true, noTorso: true, neck: -0.05,
  }, ({ P, hc, d }) => {
    const FLESH = 0xe3a0a6, DARK = 0xb35e6b, MID = 0xc67b86, VEIN = 0x9a3a5a;
    P.torso.add(G.blob(0.62, 0.22, 3, 1.8, 64, 44), FLESH, { pos: [0, 0.35, 0], scale: [1.1, 0.95, 0.95] });
    P.torso.add(G.blob(0.3, 0.3, 7, 2.2, 40, 28), DARK, { pos: [0.35, 0.65, 0.3] });
    P.torso.add(G.blob(0.25, 0.3, 9, 2.2, 40, 28), MID, { pos: [-0.4, 0.2, 0.35] });
    P.torso.add(G.blob(0.2, 0.35, 17, 2.4, 32, 22), 0xf0b4b8, { pos: [-0.2, 0.75, -0.35] });
    P.torso.add(G.blob(0.16, 0.35, 19, 2.4, 32, 22), DARK, { pos: [0.45, 0.15, -0.3] });
    const rr = makeRng(42);
    // bulging veins over the mass
    for (let i = 0; i < 7; i++) {
      const a0 = rr.range(-2.6, 2.6), y0 = rr.range(0.05, 0.75), a1 = a0 + rr.range(-0.8, 0.8), y1 = y0 + rr.range(-0.3, 0.3);
      const pt = (a, y, k) => [Math.sin(a) * 0.66 * k, y, Math.cos(a) * 0.6 * k];
      P.torso.add(G.tube([pt(a0, y0, 1), pt((a0 + a1) / 2, (y0 + y1) / 2 + 0.05, 1.05), pt(a1, y1, 1)], 0.014, 16, 6), VEIN);
    }
    // eyes of different sizes, each with iris, pupil and a glint
    for (let i = 0; i < 7; i++) {
      const a = rr.range(-1.2, 1.2), y = rr.range(0.1, 0.8);
      const pos = [Math.sin(a) * 0.62, y, Math.cos(a) * 0.55];
      const s = rr.range(0.06, 0.12);
      const out = [Math.sin(a), 0, Math.cos(a)];
      P.torso.add(G.sphere(s * 1.15, 22, 16), DARK, { pos: [pos[0] - out[0] * s * 0.2, pos[1], pos[2] - out[2] * s * 0.2] });
      P.torso.add(G.sphere(s, 24, 18), 0xfffaf0, { pos });
      const f = (k) => [pos[0] + out[0] * s * k, pos[1], pos[2] + out[2] * s * k];
      P.torso.add(G.sphere(s * 0.5, 16, 12), [0x5a8a3a, 0x3a6ab8, 0x8a5a2a][i % 3], { pos: f(0.62), scale: [1, 1, 0.6] });
      P.torso.add(G.sphere(s * 0.26, 12, 10), 0x101010, { pos: f(0.82), scale: [1, 1, 0.6] });
      P.torso.add(G.sphere(s * 0.1, 8, 6), 0xffffff, { pos: [f(0.9)[0] + s * 0.15, pos[1] + s * 0.18, f(0.9)[2]] });
    }
    // warts
    for (let i = 0; i < 12; i++) { const a = rr.range(-3, 3), y = rr.range(0, 0.85); P.torso.add(G.sphere(rr.range(0.025, 0.05), 12, 8), MID, { pos: [Math.sin(a) * 0.66, y, Math.cos(a) * 0.6] }); }
    // gaping mouth: lips, gum, teeth, tongue
    P.head.add(G.blob(0.36, 0.25, 5, 1.6, 48, 32), FLESH, { pos: [0, hc[1], 0.05] });
    P.head.add(G.sphere(0.15, 28, 20), 0x3a0a18, { pos: [0, hc[1] - 0.05, 0.3], scale: [1.25, 0.75, 0.5] });
    P.head.add(G.torus(0.14, 0.05, 14, 36), 0x7a2a3a, { pos: [0, hc[1] - 0.05, 0.32], scale: [1.3, 0.8, 1] });
    P.head.add(G.sphere(0.08, 20, 14), 0xd05a7a, { pos: [0, hc[1] - 0.1, 0.33], scale: [1.4, 0.5, 0.8] });
    for (let i = 0; i < 9; i++) {
      const a = -1.0 + (i / 8) * 2.0;
      P.head.add(G.cone(0.022 + (i % 2) * 0.008, 0.1 + (i % 3) * 0.02, 12), 0xfff6e0, { pos: [Math.sin(a) * 0.17, hc[1] + 0.035, 0.33 + Math.cos(a) * 0.02], dir: [0, -1, 0.2] });
      if (i % 2) P.head.add(G.cone(0.02, 0.07, 10), 0xf0e6c8, { pos: [Math.sin(a) * 0.15, hc[1] - 0.13, 0.33 + Math.cos(a) * 0.02], dir: [0, 1, 0.2] });
    }
    // drool
    P.head.glowAdd(G.capsule(0.012, 0.12, 6, 8), 0xd8f4ff, { pos: [0.08, hc[1] - 0.2, 0.36] });
    // lumpy fists with knuckle bumps
    for (const [h, r, seed] of [['handL', 0.16, 11], ['handR', 0.2, 13]]) {
      P[h].add(G.blob(r, 0.3, seed, 1.6, 36, 24), DARK, { pos: [0, 0.05, 0.05] });
      for (let k = 0; k < 3; k++) P[h].add(G.sphere(r * 0.28, 14, 10), MID, { pos: [(k - 1) * r * 0.55, -r * 0.55, r * 0.6] });
    }
  }),
  gear: () => humanoid('gearperson', {
    legLen: 0.82, legR: 0.09, torsoLen: 0.62, torsoR: 0.21, shoulderW: 0.3, armLen: 0.64, armR: 0.07, headR: 0.22,
    skin: 0xa8b0b8, shirt: 0x7d8792, pants: 0x5a6470, shoes: 0x3a4048, sleeves: true, noEyes: true, belt: 0x8a7448,
  }, ({ P, hc, d }) => {
    const BRASS = 0xb8a070, DBRASS = 0x8a7448, STEEL = 0x5a6470, BOLT = 0xd8d0b0;
    P.head.add(G.gear(0.32, 0.14, 10), BRASS, { pos: [0, hc[1] + 0.02, 0] });
    P.head.add(G.gear(0.14, 0.08, 8), DBRASS, { pos: [0.24, hc[1] + 0.22, -0.06], rot: [0, 0, 0.3] });
    // eye lens with bezel and bolts
    P.head.add(G.torus(0.085, 0.022, 10, 32), DBRASS, { pos: [0, hc[1] + 0.02, 0.12] });
    P.head.glowAdd(G.sphere(0.07, 20, 14), 0xffb030, { pos: [0, hc[1] + 0.02, 0.12] });
    P.head.add(G.sphere(0.028, 12, 10), 0x3a1a00, { pos: [0, hc[1] + 0.02, 0.185] });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; P.head.add(G.sphere(0.012, 8, 6), BOLT, { pos: [Math.cos(a) * 0.12, hc[1] + 0.02 + Math.sin(a) * 0.12, 0.13] }); }
    // chest plate with rivets, gear and steam pipes
    P.torso.add(G.roundBox(d.torsoR * 1.7, d.torsoLen * 0.55, 0.05, 0.02, 12), STEEL, { pos: [0, d.torsoLen * 0.6, d.torsoR * 0.78] });
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.torso.add(G.sphere(0.014, 8, 6), BOLT, { pos: [x * d.torsoR * 0.75, d.torsoLen * 0.6 + y * d.torsoLen * 0.23, d.torsoR * 0.78 + 0.028] });
    P.torso.add(G.gear(0.16, 0.06, 8), BRASS, { pos: [0, 0.4, d.torsoR * 0.78 + 0.04] });
    P.torso.add(G.cyl(0.03, 0.03, 0.03, 16), BOLT, { pos: [0, 0.4, d.torsoR * 0.78 + 0.08], rot: [Math.PI / 2, 0, 0] });
    for (const sx of [1, -1]) {
      P.back.add(G.cyl(0.035, 0.035, 0.42, 16), DBRASS, { pos: [sx * 0.08, 0.02, -0.03] });
      P.back.add(G.cyl(0.045, 0.04, 0.05, 16), BRASS, { pos: [sx * 0.08, 0.25, -0.03] });
    }
    // geared joints at shoulders, elbows and knees
    for (const s of ['L', 'R']) {
      P['arm' + s].add(G.torus(0.09, 0.03, 10, 28), BRASS, { rot: [Math.PI / 2, 0, 0] });
      P['fore' + s].add(G.gear(0.075, 0.04, 7), BRASS, { pos: [(s === 'L' ? 1 : -1) * d.armR * 0.95, 0, 0], rot: [0, Math.PI / 2, 0] });
      P['shin' + s].add(G.gear(0.09, 0.04, 8), BRASS, { pos: [0, 0, d.legR * 0.95] });
      P['shin' + s].add(G.cyl(0.02, 0.02, 0.06, 12), BOLT, { pos: [0, 0, d.legR * 0.95 + 0.03], rot: [Math.PI / 2, 0, 0] });
    }
  }),
  gazorpazorpian: () => humanoid('gazorpazorpian', {
    legLen: 0.95, legR: 0.15, hipW: 0.2, torsoLen: 0.82, torsoR: 0.36, torsoScale: [1.3, 1, 0.95], shoulderW: 0.58, armLen: 0.9, armR: 0.14,
    headR: 0.28, headScale: [1.1, 0.95, 1.25], skin: 0xb4472e, shirt: 0xb4472e, pants: 0x5c2015, shoes: 0x3a140c, sleeves: false, eyeWhite: 0xffd23a, pupil: 0x330000, eyeScale: 0.8,
    brows: 0x7a2a18, browTilt: -0.45, hands: 0xa03d28, belt: 0x3a2412,
  }, ({ P, surf, hc, d }) => {
    const HIDE = 0xa03d28, DARKH = 0x8a3020, BONE = 0xf0e6c8, LEATHER = 0x6b4a2a;
    // snout with nostrils, heavy brow ridge, tusks and teeth
    P.head.add(G.sphere(0.16, 32, 22), HIDE, { pos: surf([0, -0.35, 1], 1.0), scale: [1.3, 0.9, 1.2] });
    for (const sx of [1, -1]) P.head.add(G.sphere(0.03, 12, 10), 0x2a0806, { pos: surf([0.18 * sx, -0.22, 1.25], 1.0), scale: [1, 0.7, 0.6] });
    P.head.add(G.capsule(0.06, 0.32, 8, 16), DARKH, { pos: surf([0, 0.35, 0.95], 0.98), rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.8] });
    for (const sx of [1, -1]) P.head.add(G.cone(0.035, 0.18, 16), BONE, { pos: surf([0.42 * sx, -0.65, 0.9], 1.0), dir: [0.25 * sx, 1, 0.3] });
    for (let i = 0; i < 6; i++) {
      const sx = i % 2 ? 1 : -1;
      P.head.add(G.cone(0.02, 0.09, 10), BONE, { pos: surf([0.18 * sx * (1 + (i >> 1) * 0.4), -0.6, 1.05], 1.05), dir: [0, -1, 0] });
    }
    // horns
    for (const sx of [1, -1]) {
      P.head.add(G.cone(0.06, 0.3, 18), 0x3a2a20, { pos: surf([0.6 * sx, 0.75, -0.1], 0.9), dir: [0.6 * sx, 1, -0.4] });
      P.head.add(G.torus(0.055, 0.012, 6, 18), 0x5a4030, { pos: surf([0.6 * sx, 0.75, -0.1], 0.95), dir: [0.6 * sx, 1, -0.4], rot: [Math.PI / 2, 0, 0] });
    }
    // back spikes, shoulder plates with studs, pecs and abs
    for (let i = 0; i < 5; i++) P.torso.add(G.cone(0.07 - i * 0.006, 0.32 - i * 0.03, 18), BONE, { pos: [0, d.torsoLen * (0.98 - i * 0.18), -d.torsoR * 0.85], dir: [0, 0.5, -1] });
    for (const sx of [1, -1]) {
      P.torso.add(G.sphere(0.24, 30, 20), 0x9a3a24, { pos: [d.shoulderW * 0.85 * sx, d.torsoLen * 0.92, 0], scale: [1.2, 0.9, 1] });
      P.torso.add(G.hemi(0.27, 1.2, 28, 14), 0x4a3020, { pos: [d.shoulderW * 0.85 * sx, d.torsoLen * 0.95, 0], scale: [1.2, 0.7, 1.05] });
      for (let k = 0; k < 3; k++) P.torso.add(G.cone(0.03, 0.1, 10), 0xd8d0c0, { pos: [d.shoulderW * 0.85 * sx + (k - 1) * 0.1, d.torsoLen * 0.95 + 0.17, 0], dir: [sx * 0.3, 1, 0] });
      P.torso.add(G.sphere(0.17, 26, 18), DARKH, { pos: [sx * 0.17, d.torsoLen * 0.72, d.torsoR * 0.72], scale: [1.2, 0.8, 0.5] });
      for (let k = 0; k < 2; k++) P.torso.add(G.sphere(0.07, 16, 12), DARKH, { pos: [sx * 0.08, d.torsoLen * (0.45 - k * 0.15), d.torsoR * 0.86], scale: [1.1, 0.8, 0.45] });
      // spiked bracers and claws
      const S = sx > 0 ? 'L' : 'R';
      P['fore' + S].add(G.cyl(d.armR * 1.05, d.armR * 1.15, 0.22, 24), LEATHER, { pos: [0, -d.armLen * 0.3, 0] });
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU; P['fore' + S].add(G.cone(0.025, 0.08, 10), 0xd8d0c0, { pos: [Math.cos(a) * d.armR * 1.15, -d.armLen * 0.3, Math.sin(a) * d.armR * 1.15], dir: [Math.cos(a), 0, Math.sin(a)] }); }
      for (let k = 0; k < 3; k++) P['hand' + S].add(G.cone(0.025, 0.12, 12), BONE, { pos: [(k - 1) * d.armR * 0.55, -d.armR * 1.55, d.armR * 0.55], dir: [0, -0.6, 1] });
      // knee guards
      P['shin' + S].add(G.hemi(d.legR * 1.2, 1.3, 24, 10), LEATHER, { pos: [0, 0, d.legR * 0.5], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6] });
    }
    // loincloth with armoured plates
    P.hips.add(G.cyl(0.42, 0.5, 0.35, 40, 1, true), LEATHER, { pos: [0, -0.1, 0] });
    for (let k = 0; k < 5; k++) { const a = -0.8 + (k / 4) * 1.6; P.hips.add(G.roundBox(0.14, 0.2, 0.03, 0.02, 10), 0x5a5048, { pos: [Math.sin(a) * 0.5, -0.12, Math.cos(a) * 0.48], rot: [0.12, a, 0] }); }
    P.hips.add(G.sphere(0.06, 16, 12), BONE, { pos: [0, 0.07, 0.5], scale: [1, 1.2, 0.5] });
  }),
  meeseeks: () => buildMeeseeks(true),
};
export function buildEnemy(type) {
  return (ENEMY_BUILDERS[type] || ENEMY_BUILDERS.gromflomite)();
}

/* ----------------------------------------------------------------------------
 * Bosses
 * ------------------------------------------------------------------------- */
export function buildBoss(type) {
  switch (type) {
    case 'phoenixperson': return buildCharacter('birdperson', 'phoenix');
    case 'tammy': return humanoid('tammy', {
      legLen: 0.82, legR: 0.09, torsoLen: 0.56, torsoR: 0.18, shoulderW: 0.24, armLen: 0.6, armR: 0.06, headR: 0.24,
      skin: 0xf6d2b0, shirt: 0xff7ab8, pants: 0x3a5aa0, shoes: 0xffffff, sleeves: false, ears: true, brows: 0xc8a840, lids: 1, nose: 0.7, iris: 0x4a7ac8,
    }, ({ P, hc, d, surf }) => {
      const HAIR = 0xf7dd6a;
      P.head.add(G.hemi(d.headR * 1.06, 1.7, 48, 26), HAIR, { pos: [hc[0], hc[1] + 0.02, hc[2] - 0.05], rot: [-0.6, 0, 0], scale: [1.05, 1.08, 1.1] });
      P.head.add(G.capsule(0.11, 0.36, 12, 20), HAIR, { pos: [0, hc[1] - 0.18, -d.headR * 0.85] });
      P.head.add(G.torus(0.1, 0.022, 8, 24), 0xff7ab8, { pos: [0, hc[1] + 0.02, -d.headR * 0.88], rot: [Math.PI / 2, 0, 0] });
      P.head.add(G.sphere(d.headR * 0.5, 28, 16), HAIR, { pos: surf([-0.3, 0.7, 0.62], 0.93), scale: [1.6, 0.4, 0.75], rot: [0.5, 0, 0.3] });
      for (const sx of [1, -1]) {
        P.head.add(G.capsule(0.045, 0.16, 8, 12), HAIR, { pos: surf([0.92 * sx, -0.1, 0.15], 1.0) });
        P.head.add(G.torus(0.022, 0.006, 6, 16), 0xffd040, { pos: surf([1, -0.38, 0.05], 1.02).map((v, i) => (i === 0 ? v * sx : v)), rot: [0, Math.PI / 2, 0] });
      }
      P.head.add(G.torus(0.045, 0.012, 8, 20, Math.PI), 0xc0405a, { pos: surf([0, -0.42, 0.9], 0.99), rot: [0, 0, Math.PI] });
      P.torso.add(G.torus(d.torsoR * 1.0, 0.012, 6, 36), 0xffffff, { pos: [0, d.torsoLen * 0.02, 0], rot: [Math.PI / 2, 0, 0], scale: [d.torsoScale[0], d.torsoScale[2], 1] });
      for (const s of ['L', 'R']) P['fore' + s].add(G.torus(d.armR * 0.95, 0.015, 6, 20), 0xff7ab8, { pos: [0, -d.armLen * 0.38, 0], rot: [Math.PI / 2, 0, 0] });
      // Federation blaster
      P.handR.add(G.roundBox(0.08, 0.1, 0.3, 0.03), 0xe9eef5, { pos: [0, 0, 0.13] });
      P.handR.add(G.cyl(0.024, 0.028, 0.14, 16), 0x9aa6b4, { pos: [0, 0.01, 0.33], rot: [Math.PI / 2, 0, 0] });
      P.handR.add(G.roundBox(0.05, 0.1, 0.06, 0.015, 8), 0x2f5fb8, { pos: [0, -0.07, 0.06], rot: [0.3, 0, 0] });
      P.handR.glowAdd(G.roundBox(0.012, 0.02, 0.2, 0.006, 6), 0x4fa8ff, { pos: [0.042, 0.02, 0.13] });
      P.handR.glowAdd(G.sphere(0.03, 12, 10), 0x4fa8ff, { pos: [0, 0.01, 0.41] });
    });
    case 'devil': return humanoid('devil', {
      legLen: 0.9, legR: 0.1, torsoLen: 0.68, torsoR: 0.23, shoulderW: 0.3, armLen: 0.68, headR: 0.24, headScale: [0.95, 1.12, 1],
      skin: 0xd8826a, shirt: 0x1d1a24, pants: 0x1d1a24, shoes: 0x0c0c0c, eyeWhite: 0xfff2a0, pupil: 0xb00000, ears: true, brows: 0x2a0a0a, browTilt: -0.35, lids: 2, nose: 1.2,
    }, ({ P, surf, hc, d }) => {
      const GOLD = 0xd4af37;
      for (const sx of [1, -1]) {
        // ridged horns, pointed ear tips
        const hb = surf([0.45 * sx, 0.85, 0.2], 0.85), hd = [0.45 * sx, 1, 0.15];
        P.head.add(G.cone(0.055, 0.3, 28), 0x2a0a0a, { pos: hb, dir: hd });
        for (let k = 0; k < 3; k++) P.head.add(G.torus(0.05 - k * 0.012, 0.007, 6, 18), 0x4a1a1a, { pos: [hb[0] + hd[0] * 0.07 * (k - 1.2), hb[1] + 0.07 * (k - 1.2), hb[2] + hd[2] * 0.07 * (k - 1.2)], dir: hd, rot: [Math.PI / 2, 0, 0] });
        P.head.add(G.cone(0.035, 0.1, 14), d.skin, { pos: surf([1, 0.25, 0.0], 1.0).map((v, i) => (i === 0 ? v * sx : v)), dir: [sx, 0.8, -0.2] });
        // slicked side hair
        P.head.add(G.capsule(0.03, 0.14, 8, 12), 0xd8d8d8, { pos: surf([0.95 * sx, 0.3, -0.2], 1.0), rot: [0.4, 0, 0] });
      }
      P.head.add(G.cone(0.07, 0.22, 24), 0x4a3a3a, { pos: surf([0, -0.95, 0.4], 1.02), dir: [0, -1, 0.3] });
      P.head.add(G.capsule(0.012, 0.11, 6, 10), 0x4a3a3a, { pos: surf([0, -0.38, 0.92], 1.0), rot: [0, 0, Math.PI / 2] });
      P.head.add(G.hemi(d.headR * 1.03, 1.35, 44, 22), 0xd8d8d8, { pos: [hc[0], hc[1] + 0.03, hc[2] - 0.04], rot: [-0.55, 0, 0] });
      P.head.add(G.torus(0.05, 0.01, 8, 20, Math.PI * 0.8), 0x5a1a1a, { pos: surf([0, -0.5, 0.88], 1.0), rot: [0, 0, Math.PI * 1.1] });
      // suit: white shirt front, lapels, red tie with knot, pocket square, cufflinks
      P.torso.add(G.roundBox(0.1, d.torsoLen * 0.3, 0.02, 0.01, 10), 0xd8d4cc, { pos: [0, d.torsoLen * 0.8, d.torsoR * 0.84] });
      P.torso.add(G.sphere(0.035, 14, 10), 0xb01010, { pos: [0, d.torsoLen * 0.95, d.torsoR * 0.92], scale: [1, 0.8, 0.6] });
      P.torso.add(G.cone(0.05, 0.4, 16), 0xb01010, { pos: [0, d.torsoLen * 0.72, d.torsoR * 0.94], dir: [0, -1, 0.1] });
      P.torso.add(G.roundBox(0.06, 0.03, 0.015, 0.006, 6), 0xb01010, { pos: [-0.14, d.torsoLen * 0.76, d.torsoR * 0.88], rot: [0, -0.3, 0] });
      for (const s of ['L', 'R']) P['fore' + s].add(G.sphere(0.018, 10, 8), GOLD, { pos: [0, -d.armLen * 0.42, d.armR * 0.85] });
      // cane: shaft, gold collar, glowing orb
      P.handR.add(G.cyl(0.018, 0.016, 1.0, 16), 0x2a1a0a, { pos: [0, -0.45, 0.04] });
      P.handR.add(G.cyl(0.026, 0.022, 0.05, 16), GOLD, { pos: [0, 0.03, 0.04] });
      P.handR.add(G.cyl(0.024, 0.024, 0.03, 12), GOLD, { pos: [0, -0.95, 0.04] });
      P.handR.glowAdd(G.sphere(0.06, 24, 16), 0xff3010, { pos: [0, 0.1, 0.04] });
      P.handR.add(G.torus(0.062, 0.008, 6, 24), GOLD, { pos: [0, 0.1, 0.04], rot: [Math.PI / 2, 0, 0] });
      P.hips.add(G.tube([[0, 0, -0.18], [0, -0.3, -0.5], [0, -0.5, -0.6], [0.1, -0.55, -0.85]], 0.025, 24, 8), 0xb01010);
    });
    case 'evilmorty': return buildCharacter('morty', 'evil');
    case 'zeep': return buildRig('zeep_mech', () => {
      const bones = {
        hips: { parent: null, pos: [0, 2.6, 0] }, torso: { parent: 'hips', pos: [0, 0.2, 0] }, head: { parent: 'torso', pos: [0, 2.0, 0.1] },
        armL: { parent: 'torso', pos: [1.55, 1.5, 0] }, armR: { parent: 'torso', pos: [-1.55, 1.5, 0] },
        handL: { parent: 'armL', pos: [0, -1.4, 0.3] }, handR: { parent: 'armR', pos: [0, -1.4, 0.3] },
        legL: { parent: 'hips', pos: [0.75, 0, 0] }, legR: { parent: 'hips', pos: [-0.75, 0, 0] },
      };
      const P = {}; for (const k in bones) P[k] = new PartBuilder();
      const M1 = 0x7e8a96, M2 = 0x4a5562, ACC = 0xe6b84a;
      P.hips.add(G.roundBox(1.8, 0.6, 1.2, 0.25), M2);
      P.torso.add(G.roundBox(2.6, 1.9, 1.8, 0.5), M1, { pos: [0, 1.1, 0] });
      P.torso.add(G.roundBox(1.4, 0.8, 0.3, 0.14), ACC, { pos: [0, 1.0, 0.92] });
      P.torso.glowAdd(G.cyl(0.25, 0.25, 0.06, 32), 0x40e0ff, { pos: [0, 1.15, 1.08], rot: [Math.PI / 2, 0, 0] });
      for (const s of ['L', 'R']) {
        const sx = s === 'L' ? 1 : -1;
        P['arm' + s].add(G.sphere(0.5, 28, 20), M2);
        P['arm' + s].add(G.capsule(0.34, 1.0), M1, { pos: [0.1 * sx, -0.7, 0] });
        P['hand' + s].add(G.cyl(0.32, 0.36, 0.9, 28), M2, { rot: [Math.PI / 2, 0, 0] });
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU;
          P['hand' + s].add(G.cyl(0.08, 0.08, 0.6, 16), 0x2a2f36, { pos: [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.55], rot: [Math.PI / 2, 0, 0] });
        }
        P['hand' + s].glowAdd(G.sphere(0.14, 16, 12), 0xff6a20, { pos: [0, 0, 0.88] });
        P['leg' + s].add(G.capsule(0.4, 1.2), M1, { pos: [0, -0.9, 0] });
        P['leg' + s].add(G.roundBox(0.9, 0.4, 1.4, 0.18), M2, { pos: [0, -2.35, 0.2] });
        P['leg' + s].add(G.sphere(0.42, 24, 16), ACC, { pos: [0, -1.5, 0.1] });
      }
      P.head.add(G.cyl(0.9, 1.0, 0.25, 40), M2);
      P.head.glowAdd(G.hemi(0.88, Math.PI / 2, 40, 16), 0x9ee6ff, { pos: [0, 0.12, 0] });
      P.head.add(G.sphere(0.32, 28, 20), 0xb06f4a, { pos: [0, 0.45, 0] });
      P.head.add(G.hemi(0.33, 1.3, 24, 12), 0x2a1a10, { pos: [0, 0.5, -0.02] });
      for (const sx of [1, -1]) {
        P.head.add(G.sphere(0.06, 16, 12), 0xffffff, { pos: [0.12 * sx, 0.5, 0.27] });
        P.head.add(G.sphere(0.028, 12, 10), 0x101010, { pos: [0.12 * sx, 0.5, 0.32] });
        P.head.add(G.capsule(0.015, 0.07, 6, 8), 0x2a1a10, { pos: [0.12 * sx, 0.6, 0.27], rot: [0, 0, Math.PI / 2 + sx * 0.3] });
      }
      // cockpit frame, antenna, panel seams, bolts
      P.head.add(G.torus(0.9, 0.06, 10, 48), ACC, { pos: [0, 0.12, 0], rot: [Math.PI / 2, 0, 0] });
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; P.head.add(G.capsule(0.03, 0.75, 6, 8), M1, { pos: [Math.cos(a) * 0.62, 0.42, Math.sin(a) * 0.62], rot: [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75] }); }
      P.head.add(G.cyl(0.03, 0.02, 0.8, 10), M2, { pos: [0.6, 0.6, -0.4] });
      P.head.glowAdd(G.sphere(0.07, 14, 10), 0xff3040, { pos: [0.6, 1.02, -0.4] });
      const SEAM = 0x2e3640, BOLT = 0xc8ccd0, GLOW = 0x40e0ff;
      for (const y of [0.55, 1.65]) P.torso.add(G.roundBox(2.62, 0.03, 1.82, 0.015, 8), SEAM, { pos: [0, y, 0] });
      for (const sx of [1, -1]) {
        P.torso.add(G.roundBox(0.03, 1.5, 0.04, 0.012, 6), SEAM, { pos: [sx * 0.75, 1.1, 0.9] });
        for (const y of [0.4, 1.8]) for (const x of [0.45, 1.05]) P.torso.add(G.cyl(0.05, 0.05, 0.04, 12), BOLT, { pos: [sx * x, y, 0.91], rot: [Math.PI / 2, 0, 0] });
        // side vents
        for (let k = 0; k < 4; k++) P.torso.add(G.roundBox(0.06, 0.08, 0.9, 0.02, 6), SEAM, { pos: [sx * 1.31, 0.75 + k * 0.18, 0] });
        // exhaust stacks on the back
        P.torso.add(G.cyl(0.16, 0.2, 0.9, 24), M2, { pos: [sx * 0.6, 2.0, -0.95] });
        P.torso.add(G.torus(0.17, 0.035, 8, 24), ACC, { pos: [sx * 0.6, 2.45, -0.95], rot: [Math.PI / 2, 0, 0] });
        P.torso.glowAdd(G.cyl(0.11, 0.11, 0.02, 16), 0xff7a30, { pos: [sx * 0.6, 2.46, -0.95] });
      }
      P.torso.add(G.torus(0.3, 0.05, 10, 36), ACC, { pos: [0, 1.15, 1.09] });
      for (let k = 0; k < 3; k++) P.torso.glowAdd(G.roundBox(0.5, 0.04, 0.02, 0.01, 6), GLOW, { pos: [0, 0.82 - k * 0.1, 1.08] });
      for (const s of ['L', 'R']) {
        const sx = s === 'L' ? 1 : -1;
        // shoulder armour with warning stripe, elbow piston, cannon ring
        P['arm' + s].add(G.hemi(0.62, 1.4, 32, 16), M1, { pos: [0, 0.08, 0], scale: [1.1, 0.8, 1.05] });
        P['arm' + s].add(G.torus(0.6, 0.04, 8, 36), ACC, { pos: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0], scale: [1.1, 1.05, 1] });
        P['arm' + s].add(G.cyl(0.07, 0.07, 0.9, 14), 0xb0b8c0, { pos: [-0.3 * sx, -0.75, 0.25], rot: [0.15, 0, 0] });
        P['hand' + s].add(G.torus(0.36, 0.05, 10, 32), ACC, { pos: [0, 0, 0.42] });
        P['hand' + s].add(G.torus(0.33, 0.04, 10, 32), SEAM, { pos: [0, 0, -0.42] });
        // knee plate, shin piston, toes
        P['leg' + s].add(G.roundBox(0.6, 0.5, 0.25, 0.1, 12), M2, { pos: [0, -1.5, 0.42] });
        P['leg' + s].add(G.cyl(0.09, 0.09, 0.8, 14), 0xb0b8c0, { pos: [0.3 * sx, -1.95, -0.25] });
        for (let t = 0; t < 3; t++) P['leg' + s].add(G.roundBox(0.24, 0.24, 0.4, 0.08, 10), M1, { pos: [(t - 1) * 0.3, -2.45, 0.95] });
        P['leg' + s].glowAdd(G.roundBox(0.05, 0.4, 0.02, 0.01, 6), GLOW, { pos: [0, -0.9, 0.42] });
      }
      return { bones, parts: P, dims: { height: 6.2, torsoLen: 2, headR: 0.9, torsoR: 1.2 } };
    });
    case 'cromulon': return buildRig('cromulon_head', () => {
      const R = 5.2;
      const bones = { hips: { parent: null, pos: [0, 0, 0] }, head: { parent: 'hips', pos: [0, 0, 0] }, jaw: { parent: 'head', pos: [0, -R * 0.38, R * 0.55] }, eyeL: { parent: 'head', pos: [R * 0.38, R * 0.3, R * 0.8] }, eyeR: { parent: 'head', pos: [-R * 0.38, R * 0.3, R * 0.8] } };
      const P = {}; for (const k in bones) P[k] = new PartBuilder();
      const SKIN = 0xf0c08a;
      P.head.add(G.sphere(R, 56, 42), SKIN, { scale: [1, 1.12, 0.96] });
      for (const sx of [1, -1]) {
        P.head.add(G.sphere(R * 0.24, 28, 20), 0xe6ae78, { pos: [sx * R * 0.98, 0, 0], scale: [0.5, 1, 0.8] });
        P.head.add(G.capsule(R * 0.06, R * 0.32, 8, 14), 0x7a4a2a, { pos: [sx * R * 0.4, R * 0.66, R * 0.74], rot: [0, 0, Math.PI / 2 - sx * 0.18] });
      }
      P.head.add(G.sphere(R * 0.17, 32, 24), 0xe8a870, { pos: [0, -R * 0.02, R * 0.98], scale: [0.9, 1.3, 1] });
      for (const s of ['L', 'R']) {
        P['eye' + s].add(G.sphere(R * 0.24, 48, 36), 0xffffff, { scale: [1, 1.18, 0.6] });
        P['eye' + s].add(G.sphere(R * 0.12, 32, 24), 0x7a4a24, { pos: [0, -R * 0.02, R * 0.1], scale: [1, 1, 0.5] });
        P['eye' + s].add(G.sphere(R * 0.075, 24, 18), 0x101010, { pos: [0, -R * 0.02, R * 0.13], scale: [1, 1, 0.5] });
        P['eye' + s].glowAdd(G.sphere(R * 0.03, 12, 10), 0xffffff, { pos: [R * 0.04, R * 0.03, R * 0.16] });
        P['eye' + s].glowAdd(G.sphere(R * 0.014, 10, 8), 0xffffff, { pos: [-R * 0.03, -R * 0.05, R * 0.15] });
        // heavy upper lid + lower lid crease
        P['eye' + s].add(G.hemi(R * 0.255, 1.0, 40, 14), 0xe6ae78, { pos: [0, R * 0.01, -R * 0.01], rot: [0.55, 0, 0], scale: [1, 1.18, 0.66] });
        P['eye' + s].add(G.torus(R * 0.24, R * 0.012, 8, 40, Math.PI * 0.7), 0xc08858, { pos: [0, -R * 0.03, R * 0.06], rot: [0.3, 0, Math.PI * 1.15], scale: [1, 1.15, 1] });
      }
      // forehead wrinkles, nostrils, cheek bulges, ear canals
      for (let k = 0; k < 3; k++) { const e = 0.62 + k * 0.1; P.head.add(G.capsule(R * 0.014, R * (0.42 - k * 0.06), 6, 10), 0xd8a070, { pos: [0, R * 1.12 * Math.sin(e) * 1.005, R * 0.96 * Math.cos(e) * 1.005], rot: [-e, 0, Math.PI / 2] }); }
      for (const sx of [1, -1]) {
        P.head.add(G.sphere(R * 0.04, 16, 12), 0x8a4a2a, { pos: [sx * R * 0.07, -R * 0.2, R * 1.08], scale: [1, 0.6, 0.6] });
        P.head.add(G.sphere(R * 0.2, 32, 22), 0xf4c894, { pos: [sx * R * 0.48, -R * 0.2, R * 0.78], scale: [1, 0.8, 0.6] });
        P.head.add(G.sphere(R * 0.09, 18, 12), 0xb07848, { pos: [sx * R * 1.08, 0, R * 0.02], scale: [0.4, 1, 0.7] });
      }
      // lips, upper teeth, gums; jaw with lower teeth and tongue
      P.head.add(G.torus(R * 0.24, R * 0.07, 20, 64), 0xd8707a, { pos: [0, -R * 0.4, R * 0.9], scale: [1.5, 0.6, 1] });
      for (let k = 0; k < 6; k++) P.head.add(G.roundBox(R * 0.07, R * 0.08, R * 0.03, R * 0.012, 8), 0xfff8ec, { pos: [(k - 2.5) * R * 0.075, -R * 0.4, R * 0.93] });
      P.jaw.add(G.sphere(R * 0.3, 40, 26), 0x5a1a2a, { pos: [0, 0, R * 0.25], scale: [1.4, 0.55, 0.3] });
      P.jaw.add(G.sphere(R * 0.18, 32, 20), 0xe06a7a, { pos: [0, -R * 0.08, R * 0.28], scale: [1.4, 0.4, 0.4] });
      for (let k = 0; k < 6; k++) P.jaw.add(G.roundBox(R * 0.065, R * 0.06, R * 0.03, R * 0.012, 8), 0xf4ecdc, { pos: [(k - 2.5) * R * 0.072, R * 0.08, R * 0.33] });
      return { bones, parts: P, dims: { height: R * 2.2, headR: R } };
    });
    default: return buildEnemy('gromflomite');
  }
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
