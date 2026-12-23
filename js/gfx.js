// =============================================================================
// gfx.js — shared rendering foundation. Patches three's shader library once so
// EVERY material in the game gets the same aerial perspective (distance +
// height haze that glows toward the sun), drifting cloud shadows, back-lit rim
// light and HDR emissives. Import this before any material is compiled.
// =============================================================================
import * as THREE from 'three';

/* ----------------------------------------------------------------------------
 * Shared atmosphere block. It is a Float32Array on purpose: three clones
 * uniform *objects* per material but passes typed arrays by reference, so one
 * write here updates every material in the scene.
 *   [0] sun direction xyz, time
 *   [1] sun haze colour rgb, strength
 *   [2] height fog: base height, falloff, density, haze curve
 *   [3] cloud shadows: scale, strength, wind x, wind z
 *   [4] player position xyz, rim strength
 *   [5] zenith haze colour rgb, max haze opacity
 * ------------------------------------------------------------------------- */
export const ATMOS = new Float32Array(24);
const sunHaze = new THREE.Color(0xffffff), zenithHaze = new THREE.Color(0x8899aa);
export const atmosState = {
  sunDir: new THREE.Vector3(0.5, 0.6, -0.6).normalize(), sunHaze, zenithHaze, sunStrength: 0.8,
  baseY: 0, falloff: 0.12, density: 0.004, curve: 1.5, cloudScale: 0.02, cloudStrength: 0.35, wind: new THREE.Vector2(1.2, 0.5), rim: 1, maxHaze: 1,
};
const _c = new THREE.Color();
/** Upload atmosphere state. `linear` is true when rendering into the HDR buffer, false when drawing straight to the canvas. */
export function syncAtmos(time, playerPos, linear) {
  const a = atmosState, A = ATMOS;
  A[0] = a.sunDir.x; A[1] = a.sunDir.y; A[2] = a.sunDir.z; A[3] = time;
  _c.copy(a.sunHaze); if (!linear) _c.convertLinearToSRGB();
  A[4] = _c.r; A[5] = _c.g; A[6] = _c.b; A[7] = a.sunStrength;
  A[8] = a.baseY; A[9] = a.falloff; A[10] = a.density; A[11] = a.curve;
  A[12] = a.cloudScale; A[13] = a.cloudStrength; A[14] = a.wind.x; A[15] = a.wind.y;
  if (playerPos) { A[16] = playerPos.x; A[17] = playerPos.y; A[18] = playerPos.z; }
  A[19] = a.rim;
  _c.copy(a.zenithHaze); if (!linear) _c.convertLinearToSRGB();
  A[20] = _c.r; A[21] = _c.g; A[22] = _c.b; A[23] = a.maxHaze;
}

export const ATMOS_PARS = /* glsl */`
uniform vec4 atmos[6];
/** Soft drifting cloud pattern in world space: 0 = clear, 1 = under a cloud. Three warped sines are far cheaper than noise. */
float atmosCloud(vec2 p) {
  p = p * atmos[3].x + atmos[3].zw * atmos[0].w * atmos[3].x;
  float n = sin(p.x + 1.7 * sin(p.y * 0.8 + 0.6)) * sin(p.y * 1.1 + 1.3 * sin(p.x * 0.7 + 2.0));
  n += 0.5 * sin(p.x * 2.3 + p.y * 1.1 + 1.2 * sin(p.y * 1.9));
  return smoothstep(0.05, 0.75, n * 0.5 + 0.25) * atmos[3].y;
}`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
C.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;
#endif`;
C.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${ATMOS_PARS}
  /** rgb = haze colour, a = amount. */
  vec4 atmosHaze(vec3 wp) {
    vec3 d = wp - cameraPosition;
    float dist = length(d);
    vec3 dir = d / max(dist, 0.001);
    #ifdef FOG_EXP2
      float k = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
    #else
      float k = 1.0 - exp(-pow(max(dist - fogNear, 0.0) / (fogFar - fogNear), atmos[2].w) * 2.6);
    #endif
    // height haze: integral of exp(-falloff * y) along the view ray, so it pools in valleys
    float b = atmos[2].y, dy = d.y * b;
    float t = abs(dy) > 0.001 ? (1.0 - exp(-dy)) / dy : 1.0;
    float h = atmos[2].z * exp(-clamp((cameraPosition.y - atmos[2].x) * b, -3.0, 20.0)) * dist * t;
    k = 1.0 - (1.0 - k) * exp(-h);
    float s = max(dot(dir, atmos[0].xyz), 0.0);
    vec3 col = mix(fogColor, atmos[5].rgb, clamp(dir.y * 2.2, 0.0, 0.7));
    col = mix(col, atmos[1].rgb, (pow(s, 5.0) * 0.55 + pow(s, 28.0) * 0.45) * atmos[1].w);
    return vec4(col, min(k, atmos[5].w));
  }
#endif`;
C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  { vec4 hz = atmosHaze(vFogWorld); gl_FragColor.rgb = mix(gl_FragColor.rgb, hz.rgb, hz.a); }
#endif`;

// every built-in material gets the shared block
for (const id in THREE.ShaderLib) { const l = THREE.ShaderLib[id]; if (l.uniforms) l.uniforms.atmos = { value: ATMOS }; }

/* ---- toon materials: cloud shadows + rim light that wraps around back-lit silhouettes ---- */
const TOON_RIM = /* glsl */`
#if NUM_DIR_LIGHTS > 0
{
  vec3 vdR = normalize(vViewPosition);
  float frR = 1.0 - saturate(dot(normal, vdR));
  float backR = saturate(dot(directionalLights[0].direction, -vdR) * 0.6 + 0.4);
  float upR = saturate(dot(normal, directionalLights[0].direction) * 0.6 + 0.55);
  float rimR = smoothstep(RIM_LO, RIM_HI, frR) * backR * upR;
  outgoingLight += directionalLights[0].color * (diffuseColor.rgb * 0.75 + 0.12) * rimR * RIM_K;
}
#endif
#include <opaque_fragment>`;
{
  const toon = THREE.ShaderLib.toon;
  toon.fragmentShader = toon.fragmentShader
    .replace('#include <opaque_fragment>', TOON_RIM)
    .replace('#define TOON', '#define TOON\n#ifndef RIM_K\n#define RIM_K 0.16\n#define RIM_LO 0.62\n#define RIM_HI 0.92\n#endif');
  C.lights_fragment_begin = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n#if ( defined( TOON ) || defined( HERO ) ) && defined( USE_FOG )\n directLight.color *= 1.0 - atmosCloud(vFogWorld.xz);\n#endif');
}
/* ---- unlit "glow" materials output HDR values so bright emissives feed the bloom; dark colours are left alone ---- */
{
  const basic = THREE.ShaderLib.basic;
  basic.fragmentShader = basic.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
  { float gl = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); outgoingLight *= 1.0 + GLOW_BOOST * smoothstep(0.12, 0.85, gl); }
  #include <opaque_fragment>`).replace('uniform vec3 diffuse;', '#ifndef GLOW_BOOST\n#define GLOW_BOOST 0.7\n#endif\nuniform vec3 diffuse;');
}

/* ----------------------------------------------------------------------------
 * Tiling noise texture (generated once): R = soft fbm, G = fine fbm,
 * B = ridged fbm, A = cellular cracks. Used by terrain, sky, smoke, dissolve.
 * ------------------------------------------------------------------------- */
let _noise = null;
export function noiseTexture() {
  if (_noise) return _noise;
  const N = 256, data = new Uint8Array(N * N * 4);
  const lattice = (p, s) => { const t = new Float32Array(p * p); let h = (s * 2654435761) >>> 0; for (let i = 0; i < t.length; i++) { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0; t[i] = ((h ^ (h >>> 13)) >>> 0) / 4294967295; } return t; };
  const layer = (p, s) => {
    const t = lattice(p, s), out = new Float32Array(N * N), k = p / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k, y0 = Math.floor(fy) % p, y1 = (y0 + 1) % p; let v = fy - Math.floor(fy); v = v * v * v * (v * (v * 6 - 15) + 10);
      for (let x = 0; x < N; x++) {
        const fx = x * k, x0 = Math.floor(fx) % p, x1 = (x0 + 1) % p; let u = fx - Math.floor(fx); u = u * u * u * (u * (u * 6 - 15) + 10);
        const a = t[y0 * p + x0], b = t[y0 * p + x1], c = t[y1 * p + x0], d = t[y1 * p + x1];
        out[y * N + x] = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
      }
    }
    return out;
  };
  const L = [4, 8, 16, 32, 64, 128].map((p, i) => layer(p, i * 97 + 13));
  const px = [], CN = 10; { let h = 7; const r = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6D2B79F5 >>> 0; return ((h ^ (h >>> 14)) >>> 0) / 4294967295; }; for (let i = 0; i < CN * CN; i++) px.push(r(), r()); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const soft = L[0][i] * 0.5 + L[1][i] * 0.27 + L[2][i] * 0.14 + L[3][i] * 0.09;
    const fine = L[2][i] * 0.4 + L[3][i] * 0.3 + L[4][i] * 0.2 + L[5][i] * 0.1;
    const rg = (v) => 1 - Math.abs(v * 2 - 1);
    const ridged = rg(L[1][i]) * 0.5 + rg(L[2][i]) * 0.3 + rg(L[3][i]) * 0.2;
    // distance between the two nearest cell points: thin dark lines = cracks
    const gx = x / N * CN, gy = y / N * CN, cx = Math.floor(gx), cy = Math.floor(gy); let d1 = 9, d2 = 9;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const ix = ((cx + ox) % CN + CN) % CN, iy = ((cy + oy) % CN + CN) % CN, q = (iy * CN + ix) * 2;
      const dx = cx + ox + px[q] - gx, dy = cy + oy + px[q + 1] - gy, d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    data[i * 4] = Math.max(0, Math.min(255, (soft - 0.5) * 1.5 * 255 + 127));
    data[i * 4 + 1] = Math.max(0, Math.min(255, (fine - 0.5) * 1.6 * 255 + 127));
    data[i * 4 + 2] = Math.min(255, ridged * 255);
    data[i * 4 + 3] = Math.min(255, (d2 - d1) * 1.6 * 255);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return (_noise = t);
}

/* ----------------------------------------------------------------------------
 * Quality tiers. `low` draws straight to the canvas; the rest go through the
 * HDR post pipeline.
 * ------------------------------------------------------------------------- */
export const QUALITY = {
  low: { post: false, pixelRatio: 1, msaa: 0, ao: false, shafts: false, bloomMips: 0, shadow: 1024, grass: 0, motes: 90, lights: 0, detail: 0.5, terrain: 0, outlineFar: 34 },
  medium: { post: true, pixelRatio: 1.5, msaa: 2, ao: false, shafts: false, bloomMips: 4, shadow: 1024, grass: 7000, motes: 220, lights: 1, detail: 0.7, terrain: 1, outlineFar: 48 },
  high: { post: true, pixelRatio: 1.5, msaa: 4, ao: true, shafts: true, bloomMips: 5, shadow: 2048, grass: 22000, motes: 480, lights: 2, detail: 1, terrain: 1, outlineFar: 80 },
  ultra: { post: true, pixelRatio: 2, msaa: 4, ao: true, shafts: true, bloomMips: 6, shadow: 4096, grass: 46000, motes: 800, lights: 3, detail: 1, terrain: 1, outlineFar: 160 },
};
export const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'];
export const QUALITY_NAMES = { low: 'Performance', medium: 'Balanced', high: 'High', ultra: 'Ultra' };
/** The active tier (mutable singleton so world/fx code can read it without plumbing). */
export const gfx = { tier: 'high', ...QUALITY.high };
export function setTier(id) { gfx.tier = QUALITY[id] ? id : 'high'; Object.assign(gfx, QUALITY[gfx.tier]); return gfx; }
