// =============================================================================
// environment.js — everything that makes a dimension feel like a place:
// art direction per world (LOOKS), volumetric-looking sky, distant skylines,
// detailed terrain shading, GPU grass field and drifting ambient particles.
// All of it is cosmetic: gameplay geometry and RNG live in world.js, so every
// quality tier and every co-op peer still gets the identical map.
// =============================================================================
import * as THREE from 'three';
import { makeRng, TAU, toonGradient } from './models.js';
import { ATMOS, ATMOS_PARS, noiseTexture, gfx } from './gfx.js';

const TIME = { value: 0 }; // advanced by Environment.update
const col = (h) => new THREE.Color(h);

/* ----------------------------------------------------------------------------
 * Art direction. Each world gets its own time of day, palette contrast, haze,
 * weather and grade instead of one flat hue.
 *   sun: [azimuth from -Z toward +X, elevation] in radians
 * ------------------------------------------------------------------------- */
export const LOOKS = {
  mire: { // late sun through swamp mist
    sun: [0.62, 0.36], sunColor: 0xffdf9a, sunI: 3.2, haze: 0xffe29a, hazeK: 0.85, hemi: [0x9cbcae, 0x2c3218], hemiI: 1.25,
    skyTop: 0x173a40, skyMid: 0x6f9474, fog: 0x98a87a, zenith: 0x4f7468, near: 24, far: 400, height: [0.10, 0.0068, -3], maxHaze: 0.97,
    cloudLit: 0xf6ebbc, cloudDark: 0x3f5a50, cover: 0.52, cloudScale: 0.55, cloudSpeed: 0.008, cloudShadow: 0.34,
    ground: [0x2a3019, 0x53602e, 0x968e4c], trail: 0x7c6540, style: 0, skyline: 'bog', skylineColor: 0x3a4c36,
    grass: { root: 0x2b3d1c, tip: 0xc6bc56, h: 0.66, w: 0.05, density: 0.78, bend: 0.5 }, motes: { color: 0xffe48a, n: 1, size: 2.4, rise: 0.35, swirl: 0.5, glow: 2.2 },
    grade: { exposure: 1.02, contrast: 0.34, saturation: 1.1, shadowTint: [-0.006, 0.006, 0.014], lightTint: [0.018, 0.012, -0.014], vignette: 0.4 },
  },
  saltglass: { // white salt, shallow teal pools, coral cliffs
    sun: [-0.55, 0.34], sunColor: 0xffe0b8, sunI: 3.0, haze: 0xffe2c4, hazeK: 0.9, hemi: [0xa6dbe6, 0x4f7a78], hemiI: 1.15,
    skyTop: 0x14608a, skyMid: 0x92ccd6, fog: 0xcfd9cf, zenith: 0x7db6c6, near: 32, far: 480, height: [0.09, 0.0042, -4], maxHaze: 0.95,
    cloudLit: 0xfff1df, cloudDark: 0xc79a9c, cover: 0.6, cloudScale: 0.4, cloudSpeed: 0.006, cloudShadow: 0.24,
    ground: [0x2f7f82, 0xb6bfae, 0xe9dcc4], trail: 0xd6ac8a, style: 1, skyline: 'mesa', skylineColor: 0xb0705e,
    grass: { root: 0x2f7470, tip: 0xf0a282, h: 0.5, w: 0.035, density: 0.34, bend: 0.8 }, motes: { color: 0xfff2dc, n: 0.8, size: 1.7, rise: 0.1, swirl: 1.6, glow: 1.4 },
    grade: { exposure: 0.95, contrast: 0.36, saturation: 1.12, shadowTint: [-0.008, 0.008, 0.026], lightTint: [0.016, 0.008, -0.010], vignette: 0.34 },
  },
  kiln: { // terracotta cavern country under furnace smoke
    sun: [0.85, 0.40], sunColor: 0xffc488, sunI: 3.1, haze: 0xffb674, hazeK: 0.8, hemi: [0xd2a48c, 0x44210f], hemiI: 1.3,
    skyTop: 0x38243c, skyMid: 0xc27c52, fog: 0xc88e68, zenith: 0x84565a, near: 24, far: 400, height: [0.11, 0.0062, -3], maxHaze: 0.97,
    cloudLit: 0xffdab0, cloudDark: 0x60363a, cover: 0.47, cloudScale: 0.5, cloudSpeed: 0.012, cloudShadow: 0.4,
    ground: [0x46241a, 0x8c4a30, 0xc68658], trail: 0x6c5040, style: 2, skyline: 'gears', skylineColor: 0x6c4034,
    grass: { root: 0x523420, tip: 0xd2a04c, h: 0.36, w: 0.03, density: 0.2, bend: 0.3 }, motes: { color: 0xffa040, n: 0.8, size: 1.6, rise: 0.9, swirl: 0.8, glow: 3.4 },
    grade: { exposure: 1.02, contrast: 0.36, saturation: 1.08, shadowTint: [0.002, 0.0, 0.020], lightTint: [0.022, 0.010, -0.014], vignette: 0.4 },
  },
  chime: {
    sun: [0.7, 0.62], sunColor: 0xfff0d0, sunI: 3.1, haze: 0xffe6d8, hazeK: 0.55, hemi: [0xb8d8ff, 0x6ab07a], hemiI: 1.4,
    skyTop: 0x2f74e0, skyMid: 0x9cd0ff, fog: 0xcfe0ff, zenith: 0x8fbcff, near: 34, far: 520, height: [0.12, 0.0028, -5], maxHaze: 0.94,
    cloudLit: 0xffffff, cloudDark: 0xd0b4ec, cover: 0.5, cloudScale: 0.5, cloudSpeed: 0.009, cloudShadow: 0.3,
    ground: [0x2f9a62, 0x62c878, 0xc8e08a], trail: 0xf4dca0, style: 3, skyline: 'globes', skylineColor: 0x8ab0e8,
    grass: { root: 0x2a8a58, tip: 0xb4f08a, h: 0.6, w: 0.05, density: 1, bend: 0.7 }, motes: { color: 0xfff6c0, n: 1, size: 2.0, rise: 0.25, swirl: 0.9, glow: 1.7 },
    grade: { exposure: 1.0, contrast: 0.24, saturation: 1.14, shadowTint: [0.0, 0.0, 0.02], lightTint: [0.012, 0.008, 0.0], vignette: 0.24 },
  },
  ashfall: {
    sun: [-0.7, 0.24], sunColor: 0xffb060, sunI: 3.3, haze: 0xffbe70, hazeK: 0.95, hemi: [0x98a890, 0x3a2a1c], hemiI: 1.15,
    skyTop: 0x3c4a4a, skyMid: 0xa89868, fog: 0xb8a070, zenith: 0x74786a, near: 20, far: 380, height: [0.10, 0.0075, -3], maxHaze: 0.97,
    cloudLit: 0xf8d8a0, cloudDark: 0x5a5648, cover: 0.44, cloudScale: 0.55, cloudSpeed: 0.014, cloudShadow: 0.42,
    ground: [0x3e3226, 0x6e5c42, 0xa08e66], trail: 0x4c4a48, style: 4, skyline: 'ruins', skylineColor: 0x5a5648,
    grass: { root: 0x54452a, tip: 0xc0a860, h: 0.5, w: 0.035, density: 0.46, bend: 0.9 }, motes: { color: 0xffa050, n: 1, size: 1.5, rise: 0.5, swirl: 1.4, glow: 2.4 },
    grade: { exposure: 1.02, contrast: 0.38, saturation: 1.0, shadowTint: [-0.008, 0.006, 0.014], lightTint: [0.026, 0.014, -0.02], vignette: 0.44 },
  },
  nullspire: {
    sun: [0.5, 0.5], sunColor: 0xc4d4ff, sunI: 2.9, haze: 0x6a9aff, hazeK: 0.45, hemi: [0x8aa4f0, 0x3a4668], hemiI: 1.7,
    skyTop: 0x04061a, skyMid: 0x1a2c66, fog: 0x2c4078, zenith: 0x141c44, near: 34, far: 440, height: [0.14, 0.006, -1], maxHaze: 0.94,
    cloudLit: 0x5a78d0, cloudDark: 0x101838, cover: 0.62, cloudScale: 0.35, cloudSpeed: 0.004, cloudShadow: 0.2, stars: 1,
    ground: [0x4a5668, 0x66748a, 0x8494aa], trail: 0x8a98b0, style: 5, skyline: 'nullspire', skylineColor: 0x2a3a6a,
    grass: null, motes: { color: 0xb49aff, n: 0.7, size: 1.6, rise: 0.4, swirl: 0.4, glow: 3.0 },
    grade: { exposure: 1.1, contrast: 0.34, saturation: 1.14, shadowTint: [0.0, 0.004, 0.03], lightTint: [0.0, 0.01, 0.02], vignette: 0.4, bloom: 0.65 },
  },
  lostpost: { // a rose dusk over a violet sorting hall with no walls
    sun: [-0.45, 0.42], sunColor: 0xffe0c0, sunI: 3.0, haze: 0xffc0a8, hazeK: 0.7, hemi: [0xc8b4f0, 0x5a4470], hemiI: 1.4,
    skyTop: 0x3a2a86, skyMid: 0xe08aa4, fog: 0xd8a4b8, zenith: 0x9a78c0, near: 30, far: 440, height: [0.11, 0.004, -4], maxHaze: 0.95,
    cloudLit: 0xfff0e0, cloudDark: 0xb47ab0, cover: 0.44, cloudScale: 0.5, cloudSpeed: 0.010, cloudShadow: 0.22,
    ground: [0x4a3c78, 0x7c64a0, 0xb892b4], trail: 0xe8cfa8, style: 8, skyline: 'post', skylineColor: 0x8a5a92,
    grass: { root: 0x5a4a90, tip: 0x9ab0f0, h: 0.5, w: 0.045, density: 0.6, bend: 0.8 }, motes: { color: 0xfff0d8, n: 1, size: 2.2, rise: -0.25, swirl: 1.3, glow: 1.3 },
    grade: { exposure: 1.0, contrast: 0.28, saturation: 1.12, shadowTint: [0.0, 0.0, 0.02], lightTint: [0.014, 0.008, -0.004], vignette: 0.28 },
  },
  title: { // an alien outcrop at dusk, lit by an open rift
    sun: [0.62, 0.10], sunColor: 0xffb27a, sunI: 2.0, haze: 0xff8a5a, hazeK: 0.75, hemi: [0x6a86c8, 0x243a34], hemiI: 1.25,
    skyTop: 0x050a22, skyMid: 0x2a3a74, fog: 0x54567c, zenith: 0x1c2450, near: 30, far: 420, height: [0.16, 0.010, -2], maxHaze: 0.92,
    cloudLit: 0xff9a78, cloudDark: 0x2a2450, cover: 0.50, cloudScale: 0.45, cloudSpeed: 0.004, cloudShadow: 0, stars: 1,
    ground: [0x2c3440, 0x46505c, 0x6a7078], trail: 0x6a6a70, style: 4, skyline: 'mesa', skylineColor: 0x3a3a60,
    grass: { root: 0x232c3e, tip: 0x8a86a0, h: 0.42, w: 0.030, density: 0.85, bend: 0.8 }, motes: { color: 0xffc070, n: 1, size: 1.4, rise: 0.35, swirl: 0.5, glow: 3.0 },
    grade: { exposure: 1.06, contrast: 0.36, saturation: 1.14, shadowTint: [0.0, 0.008, 0.026], lightTint: [0.012, 0.006, -0.004], vignette: 0.46, bloom: 0.6 },
  },
  hub: {
    sun: [2.5, 0.55], sunColor: 0xfff0d2, sunI: 2.6, haze: 0xfff0d0, hazeK: 0.4, hemi: [0xaec4e4, 0x5c5244], hemiI: 0.72,
    skyTop: 0x2f6ac8, skyMid: 0x9ccaf4, fog: 0xc4dcf4, zenith: 0x94bce8, near: 40, far: 420, height: [0.2, 0.0005, 0], maxHaze: 0.94,
    cloudLit: 0xffffff, cloudDark: 0xa8bcd8, cover: 0.52, cloudScale: 0.5, cloudSpeed: 0.006, cloudShadow: 0,
    ground: [0x4a8a3a, 0x5aa04a, 0x7ab85a], trail: 0x9a9a94, style: 6, skyline: 'suburb', skylineColor: 0x6a9a70,
    grass: { root: 0x3a7a34, tip: 0x9ad06a, h: 0.34, w: 0.032, density: 0.9, bend: 0.7 }, motes: { color: 0xfff4d8, n: 0.35, size: 1.1, rise: 0.02, swirl: 0.25, glow: 0.9 },
    grade: { exposure: 1.0, contrast: 0.32, saturation: 1.1, shadowTint: [-0.004, 0.002, 0.018], lightTint: [0.014, 0.008, -0.008], vignette: 0.4 },
  },
};
export function sunVector([az, el]) { return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); }

/* ----------------------------------------------------------------------------
 * Sky: gradient that melts into the ground haze, a drawn sun, puffy flat clouds,
 * optional stars + nebula. The dome follows the camera.
 * ------------------------------------------------------------------------- */
export function makeSky(L) {
  const m = new THREE.ShaderMaterial({
    uniforms: {
      atmos: { value: ATMOS }, tNoise: { value: noiseTexture() }, time: TIME, sunDir: { value: sunVector(L.sun) }, sunColor: { value: col(L.sunColor) }, haze: { value: col(L.haze) }, hazeK: { value: L.hazeK },
      top: { value: col(L.skyTop) }, mid: { value: col(L.skyMid) }, fogC: { value: col(L.fog) }, zenith: { value: col(L.zenith) }, lit: { value: col(L.cloudLit) }, dark: { value: col(L.cloudDark) },
      cover: { value: L.cover }, cs: { value: new THREE.Vector2(L.cloudScale, L.cloudSpeed) },
    },
    defines: L.stars ? { STARS: 1 } : {},
    vertexShader: /* glsl */`varying vec3 vP; void main(){ vP = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww * vec4(1.0, 1.0, 0.999999, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tNoise; uniform float time; uniform vec3 sunDir, sunColor, haze, top, mid, fogC, zenith, lit, dark; uniform float hazeK, cover; uniform vec2 cs; varying vec3 vP;
      float H(float n){ return fract(sin(n * 91.3458 + 1.7) * 47453.5453); }
      float puff(vec2 p){ return min(min(length(p - vec2(-0.92, 0.0)) - 0.40, length(p - vec2(-0.36, 0.22)) - 0.52), min(length(p - vec2(0.30, 0.30)) - 0.60, length(p - vec2(0.90, 0.02)) - 0.42)); }
      void main(){
        vec3 d = normalize(vP); float y = d.y, s = max(dot(d, sunDir), 0.0);
        vec3 c = mix(mid, top, smoothstep(0.06, 0.62, y));
        #ifdef STARS
          vec2 q = vec2(atan(d.z, d.x) * 1.6, y * 2.4);
          float neb = texture2D(tNoise, q * 0.16 + 0.1, 2.0).r; float nv = smoothstep(0.50, 0.51, neb) * 0.35 + smoothstep(0.58, 0.59, neb) * 0.35 + smoothstep(0.66, 0.67, neb) * 0.3; // drawn in flat steps
          c += mix(vec3(0.20, 0.10, 0.50), vec3(0.08, 0.42, 0.46), smoothstep(0.3, 0.7, texture2D(tNoise, q * 0.07, 2.0).g)) * nv * 0.55;
          vec3 sp = d * 190.0; vec3 ip = floor(sp); float h = fract(sin(dot(ip, vec3(12.99, 78.23, 37.72))) * 43758.55);
          float st = smoothstep(0.42, 0.0, length(fract(sp) - 0.5)) * step(0.9925, h);
          c += vec3(0.8, 0.9, 1.0) * st * (1.6 + 1.4 * sin(time * 2.0 + h * 900.0)) * smoothstep(0.02, 0.2, y);
        #endif
        // sun: a flat disc with a paler ring around it
        c += sunColor * (smoothstep(0.9988, 0.9990, s) * 7.0 + smoothstep(0.9945, 0.9948, s) * 0.16 + smoothstep(0.985, 0.9853, s) * 0.08 + pow(s, 7.0) * 0.14);
        // puffy clouds: a few circles each, two flat tones, three rows deep
        float el = asin(clamp(y, -1.0, 1.0)), az = atan(d.z, d.x) / 6.28318 + 0.5;
        if (y > 0.0) for (int i = 2; i >= 0; i--) {
          float n = i == 0 ? 7.0 : i == 1 ? 11.0 : 17.0, row = i == 0 ? 0.56 : i == 1 ? 0.33 : 0.17;
          float x = az * n + time * cs.y * (i == 0 ? 0.9 : 0.5), id = mod(floor(x), n) + float(i) * 31.0, h = H(id), h2 = H(id + 7.7); if (h < cover - 0.12) continue;
          float w = 6.28318 / n, sz = w * (0.20 + 0.17 * h2); vec2 q2 = vec2((fract(x) - 0.5) * w, el - row - (h2 - 0.5) * 0.10) / sz; q2.x *= cos(el);
          float df = max(puff(q2), -q2.y - 0.24), sh = max(puff(q2 - vec2(-0.10, 0.24)), -q2.y); float aa = 0.0016 / sz, a = smoothstep(aa, -aa, df); if (a <= 0.0) continue;
          vec3 cc = mix(lit, mix(dark, lit, 0.35), smoothstep(-aa, aa, sh)); c = mix(c, mix(cc, mid, float(i) * 0.22), a);
        }
        vec3 hz = mix(fogC, zenith, clamp(y * 2.2, 0.0, 0.7));
        hz = mix(hz, haze, (pow(s, 5.0) * 0.55 + pow(s, 28.0) * 0.45) * hazeK);
        c = mix(hz, c, smoothstep(-0.02, 0.20, y));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m);
  dome.frustumCulled = false; dome.renderOrder = -10; dome.name = 'sky';
  return dome;
}

/** A cartoon planet: flat bands, a few craters, one hard shadow and an ink rim. */
export function makePlanet(color, L, r, ring) {
  const g = new THREE.Group();
  const m = new THREE.ShaderMaterial({
    uniforms: { c: { value: col(color) }, sunDir: { value: sunVector(L.sun) }, sky: { value: col(L.skyMid).lerp(col(L.skyTop), 0.45) }, tNoise: { value: noiseTexture() } },
    vertexShader: `varying vec3 vN, vW, vO; void main(){ vO = normalize(position); vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 c, sunDir, sky; uniform sampler2D tNoise; varying vec3 vN, vW, vO;
      void main(){ vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
        float b = sin(vO.y * 9.0 + sin(vO.x * 3.0 + vO.z * 2.0) * 0.5); float aa = fwidth(b); vec3 a = mix(c * 0.86, mix(c, vec3(1.0), 0.28), smoothstep(-aa, aa, b - 0.2));
        float k = min(length(vO - normalize(vec3(0.5, 0.35, 0.8))) - 0.24, min(length(vO - normalize(vec3(-0.6, -0.2, 0.75))) - 0.17, length(vO - normalize(vec3(0.1, -0.6, -0.8))) - 0.28)); aa = fwidth(k); a = mix(a, c * 0.62, smoothstep(aa, -aa, k));
        float l = dot(n, normalize(sunDir * 0.75 + v * 0.42)); aa = fwidth(l); l = smoothstep(-aa, aa, l - 0.12); float f = dot(n, v); aa = fwidth(f);
        vec3 o = a * (0.42 + 0.62 * l); o = mix(o, c * 0.22, smoothstep(0.20 + aa, 0.20, f)); o = mix(o, sky, 0.30);
        gl_FragColor = vec4(o, 1.0);
        #include <colorspace_fragment>
      }`, fog: false, toneMapped: false, depthWrite: false,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), m); ball.renderOrder = -9; g.add(ball);
  if (ring) {
    const rm = new THREE.ShaderMaterial({
      uniforms: { c: { value: col(color).lerp(col(0xffffff), 0.5) }, sky: { value: col(L.skyMid) }, tNoise: { value: noiseTexture() }, r0: { value: r } },
      vertexShader: `varying float vR; void main(){ vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 c, sky; uniform sampler2D tNoise; uniform float r0; varying float vR; void main(){ float t = (vR / r0 - 1.35) / 0.95; float a = texture2D(tNoise, vec2(t * 0.8, 0.5)).g; a = smoothstep(0.3, 0.7, a) * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.85, t); gl_FragColor = vec4(mix(c, sky, 0.3), a * 0.75);
        #include <colorspace_fragment>
      }`, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false,
    });
    const rg = new THREE.Mesh(new THREE.RingGeometry(r * 1.35, r * 2.3, 96, 1), rm); rg.rotation.set(1.25, 0.35, 0); rg.renderOrder = -8; g.add(rg);
  }
  return g;
}

/* ----------------------------------------------------------------------------
 * Distant skyline: silhouettes drawn by a fragment shader on open cylinders,
 * three layers deep, dissolving into the haze.
 * ------------------------------------------------------------------------- */
const SKY_SHAPE = {
  bog: `float shape(vec2 p, float sd){ float h = 16.0 + 26.0 * N(p.x * 0.0016 + sd).r + 10.0 * N(p.x * 0.006 + sd).g; float c = floor(p.x / 74.0), f = fract(p.x / 74.0) - 0.5; float r = R(c + sd * 9.0); float bend = sin(p.y * 0.055 + r * 9.0) * 7.0; float w = 5.0 + r * 5.0 + 3.0 * sin(p.y * 0.21 + r * 20.0); float th = 40.0 + r * 75.0; float t = max(abs(f * 74.0 + (r - 0.5) * 30.0 + bend) - w * (1.25 - 0.6 * p.y / th), p.y - th); float bulb = length(vec2(f * 74.0 + (r - 0.5) * 30.0 + sin(th * 0.055 + r * 9.0) * 7.0, p.y - th)) - (7.0 + r * 9.0); return max(h - p.y, max(-t, -bulb)); }`,
  mesa: `float shape(vec2 p, float sd){ float h = 10.0 + 18.0 * N(p.x * 0.0014 + sd).r; float n = N(p.x * 0.0021 + sd * 1.7).r; float m = smoothstep(0.50, 0.545, n) * (44.0 + 34.0 * step(0.60, n)) + 5.0 * N(p.x * 0.02 + sd).g; float c = floor(p.x / 96.0), f = abs(fract(p.x / 96.0) - 0.5) * 96.0; float r = R(c + sd * 5.0); float sp = step(0.45, r) * (60.0 + 80.0 * r) * pow(max(0.0, 1.0 - f / (9.0 + r * 10.0)), 0.75); return max(h + m, sp) - p.y; }`,
  gears: `float shape(vec2 p, float sd){ float h = 12.0 + 10.0 * N(p.x * 0.002 + sd).r + 9.0 * step(0.5, R(floor(p.x / 17.0) + sd)); float c = floor(p.x / 130.0); float r = R(c + sd * 7.0); vec2 q = vec2((fract(p.x / 130.0) - 0.5) * 130.0, p.y - 14.0 - r * 16.0); float a = atan(q.y, q.x) + time * (r > 0.5 ? 0.03 : -0.03); float rad = 34.0 + r * 28.0; float teeth = rad + 5.0 * smoothstep(-0.25, 0.25, sin(a * 14.0)); float l = length(q); float g = min(teeth - l, max(l - rad * 0.72, min(rad * 0.24 - l, 99.0))); g = max(g, 3.0 - abs(sin(a * 2.5)) * l * 0.35 - step(rad * 0.8, l) * 99.0); float c2 = floor(p.x / 58.0); float r2 = R(c2 + sd * 3.0); float ch = step(0.55, r2) * (4.0 + r2 * 3.0) - abs(fract(p.x / 58.0) - 0.5) * 58.0; ch = min(ch, 50.0 + r2 * 40.0 - p.y); return max(max(h - p.y, g), ch); }`,
  globes: `float shape(vec2 p, float sd){ float h = 14.0 + 46.0 * pow(N(p.x * 0.0011 + sd).r, 1.4) + 8.0 * sin(p.x * 0.013 + sd * 8.0); float c = floor(p.x / 88.0); float r = R(c + sd * 4.0); vec2 q = vec2((fract(p.x / 88.0) - 0.5) * 88.0 + (r - 0.5) * 30.0, p.y - 44.0 - r * 44.0); float ball = (9.0 + r * 11.0) - length(q); float stick = min(1.6 - abs(q.x), -q.y); return max(h - p.y, step(0.35, r) * max(ball, stick) - step(r, 0.35) * 99.0); }`,
  ruins: `float shape(vec2 p, float sd){ float h = 7.0 + 8.0 * N(p.x * 0.004 + sd).r; float c = floor(p.x / 24.0), f = fract(p.x / 24.0); float r = R(c + sd * 11.0), r2 = R(c * 1.7 + sd); float top = step(0.32, r) * (18.0 + 92.0 * r * r2 + 6.0) - 14.0 * N(vec2(p.x * 0.012, r)).g * r2 - 10.0 * abs(f - r2) * step(0.6, r2); float w = min(f, 1.0 - f) * 24.0 - 0.8 - r2 * 3.0; float b = min(top - p.y, w); return max(h - p.y, b); }`,
  nullspire: `float shape(vec2 p, float sd){ float h = 10.0 + 8.0 * step(0.5, R(floor(p.x / 30.0) + sd)); float c = floor(p.x / 38.0); float r = R(c + sd * 3.0), r2 = R(c * 2.3 + sd); float x = abs(fract(p.x / 38.0) - 0.5) * 38.0; float th = 30.0 + 130.0 * r * r2; float w = (5.0 + 9.0 * r2) * (p.y > th * 0.62 ? 0.62 : 1.0) * (p.y > th * 0.88 ? 0.35 : 1.0); float t = min(w - x, th - p.y); float disc = min(w * 2.0 + 4.0 - x, 2.4 - abs(p.y - th * 0.62)); return max(h - p.y, max(t, step(0.5, r) * disc - step(r, 0.5) * 99.0)); }`,
  post: `float shape(vec2 p, float sd){ float h = 12.0 + 22.0 * N(p.x * 0.0013 + sd).r; float c = floor(p.x / 84.0); float r = R(c + sd * 6.0), r2 = R(c * 1.9 + sd); vec2 q = vec2((fract(p.x / 84.0) - 0.5) * 84.0 + (r2 - 0.5) * 26.0, p.y); float th = 44.0 + r * 60.0, w = 9.0 + r2 * 6.0; float body = min(w - abs(q.x), th - q.y); float cap = min(w + 3.0 - abs(q.x), min(th + 2.0 - q.y, q.y - th + 5.0)); float dome = w - length(vec2(q.x, max(q.y - th - 1.0, 0.0) * 1.7 + step(q.y, th) * 99.0)); float slot = max(abs(q.x) - w * 0.62, abs(q.y - th + 13.0) - 1.8); return max(h - p.y, step(0.3, r) * min(max(body, max(cap, dome)), max(slot, 0.0) * 9.0 + min(slot, 0.0)) - step(r, 0.3) * 99.0); }`,
  suburb: `float shape(vec2 p, float sd){ float h = 12.0 + 30.0 * N(p.x * 0.0012 + sd).r; float t = 9.0 * N(p.x * 0.01 + sd).r + 5.0 * abs(sin(p.x * 0.13 + 4.0 * N(p.x * 0.004).r)); return h + t - p.y; }`,
};
export function makeSkyline(L, seed) {
  const g = new THREE.Group();
  const glow = { ruins: 0, nullspire: 1, gears: 0.6 }[L.skyline] || 0;
  [[265, 170, 0.0], [350, 215, 0.37], [470, 270, 0.71]].forEach(([r, h, k], i) => {
    const per = Math.round(TAU * r);
    const m = new THREE.ShaderMaterial({
      uniforms: { atmos: { value: ATMOS }, tNoise: { value: noiseTexture() }, time: TIME, base: { value: col(L.skylineColor).multiplyScalar(1 - i * 0.05) }, fogC: { value: col(L.fog) }, zenith: { value: col(L.zenith) }, haze: { value: col(L.haze) }, sunC: { value: col(L.sunColor) },
        P: { value: new THREE.Vector4(per, h, k + (seed % 97) / 97, [0.30, 0.52, 0.74][i]) }, glow: { value: glow }, lite: { value: col(L.skyline === 'nullspire' ? 0xb79bff : 0xffb860) } },
      vertexShader: `varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tNoise; uniform float time, glow; uniform vec4 P; uniform vec3 base, fogC, zenith, haze, sunC, lite; varying vec2 vU; varying vec3 vW;
        ${ATMOS_PARS}
        vec4 N(float x){ return texture2D(tNoise, vec2(x, x * 0.37 + 0.13)); } vec4 N(vec2 x){ return texture2D(tNoise, x); }
        float R(float n){ return fract(sin(n * 91.3458 + 1.7) * 47453.5453); }
        ${SKY_SHAPE[L.skyline] || SKY_SHAPE.mesa}
        void main(){
          vec2 p = vec2(vU.x * P.x, vU.y * P.y - 24.0); float sd = P.z;
          float s = shape(p, sd); float aa = fwidth(s) + 0.05; float a = smoothstep(-aa, aa, s);
          if (a < 0.01) discard;
          vec3 d = normalize(vW - cameraPosition); float sn = max(dot(d, atmos[0].xyz), 0.0);
          vec3 c = base * mix(0.80, 1.0, smoothstep(5.0, 5.3, s)); c = mix(c, c * 1.22 + sunC * 0.05, step(s, 2.6)); // flat fill, light edge
          if (glow > 0.0) { vec2 w = p / vec2(2.7, 3.9); vec2 f = fract(w); float on = step(0.80, R(floor(w.x) * 3.7 + floor(w.y) * 11.3 + sd)); c += lite * on * step(0.3, f.x) * step(0.4, f.y) * step(2.0, s) * 1.6 * glow; }
          vec3 hz = mix(fogC, zenith, clamp(d.y * 2.2, 0.0, 0.7)); hz = mix(hz, haze, (pow(sn, 5.0) * 0.55 + pow(sn, 28.0) * 0.45) * atmos[1].w);
          float k = mix(P.w, 1.0, exp(-max(p.y, 0.0) * 0.05) * 0.75);
          gl_FragColor = vec4(mix(c, hz, k), a);
          #include <colorspace_fragment>
        }`,
      transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    });
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 72, 1, true), m);
    cyl.position.y = h / 2 - 24; cyl.renderOrder = -7 - i; cyl.frustumCulled = false; g.add(cyl);
  });
  g.name = 'skyline';
  return g;
}

/* ----------------------------------------------------------------------------
 * Terrain material: flat drawn patches with hard edges, layered rock on slopes and
 * small hand-drawn marks per world (puddles, cracks, flowers), all per pixel.
 * ------------------------------------------------------------------------- */
const STYLE = [
  /* 0 peat: puddles and moss dots */ `
    float w = blob(wp * 0.15 + 4.0), pud = ED(w - 0.52) * flatG; c = mix(c, c * 0.62, ED(w - 0.44) * flatG); c = mix(c, vec3(0.055, 0.135, 0.115), pud); c = mix(c, vec3(0.20, 0.36, 0.26), pud * ED(w - 0.66) * (1.0 - ED(w - 0.71)));
    vec3 q = cel(wp, 1.7); float dt = EM(0.10 + 0.16 * fract(q.z * 7.0) - length(q.xy * vec2(1.0, 1.4))); c = mix(c, c * vec3(0.72, 0.86, 0.60), dt * (1.0 - pud) * step(0.55, q.z) * near0);`,
  /* 1 salt flats: teal pools, wind strokes, starfish */ `
    float w = blob(wp * 0.10 + 1.0), pud = ED(w - 0.48) * flatG; c = mix(c, vec3(0.86, 0.83, 0.72), ED(w - 0.40) * flatG); c = mix(c, vec3(0.10, 0.50, 0.50), pud); c = mix(c, vec3(0.32, 0.74, 0.70), pud * ED(w - 0.62) * (1.0 - ED(w - 0.655)));
    vec3 q = cel(wp, 2.3); float st = EM(0.030 - abs(q.y - 0.10 * sin(q.x * 3.6 + q.z * 6.0))) * step(abs(q.x), 0.40 + 0.3 * q.z); c = mix(c, c * 0.84, st * (1.0 - pud) * near0);
    vec3 r = cel(wp + 31.0, 7.0); float a = atan(r.y, r.x); float sf = EM(0.20 + 0.10 * cos(a * 5.0 + r.z * 9.0) - length(r.xy)); c = mix(c, vec3(0.80, 0.24, 0.13), sf * step(0.62, r.z) * (1.0 - pud) * near0);`,
  /* 2 baked clay: big plates, ink cracks */ `
    vec4 v = tn(wp * 0.016); float crk = smoothstep(0.075, 0.055, v.a) * flatG; c = mix(c, c * 0.42, crk * near1);
    vec3 q = cel(wp, 2.6); float ck = EM(0.028 - sg(q.xy, vec2(-0.3, 0.1), vec2(0.0, -0.08))) + EM(0.028 - sg(q.xy, vec2(0.0, -0.08), vec2(0.28, 0.05))); c = mix(c, c * 0.62, clamp(ck, 0.0, 1.0) * step(0.45, q.z) * near0);
    vec3 r = cel(wp + 17.0, 4.0); c = mix(c, c * 1.22, EM(0.14 + 0.2 * fract(r.z * 5.0) - length(r.xy * vec2(1.0, 1.5))) * step(0.6, r.z) * near0);`,
  /* 3 meadow: tufts and flowers */ `
    vec3 q = cel(wp, 1.5); c = mix(c, c * vec3(0.66, 0.84, 0.62), tuft(q) * step(0.35, q.z) * near0);
    vec3 r = cel(wp + 13.0, 2.1); float a = atan(r.y, r.x), l = length(r.xy); vec3 fc = r.z > 0.86 ? vec3(1.0, 0.82, 0.22) : r.z > 0.72 ? vec3(1.0, 0.42, 0.68) : vec3(1.0, 0.95, 0.92);
    float on = step(0.58, r.z) * near0 * flatG; c = mix(c, fc, EM(0.115 + 0.045 * cos(a * 5.0 + r.z * 20.0) - l) * on); c = mix(c, vec3(0.95, 0.55, 0.08), EM(0.045 - l) * on);`,
  /* 4 dead earth: mud plates and pale ash */ `
    vec4 v = tn(wp * 0.024); float w = blob(wp * 0.09 + 7.0), ash = ED(w - 0.34) * flatG; float crk = smoothstep(0.085, 0.060, v.a) * flatG; c = mix(c, c * 0.50, crk * (1.0 - ash) * near1);
    c = mix(c, vec3(0.42, 0.37, 0.36), ash); c = mix(c, vec3(0.56, 0.50, 0.47), ash * ED(w - 0.50));
    vec3 q = cel(wp, 1.9); c = mix(c, c * 0.72, tuft(q) * step(0.6, q.z) * near0);`,
  /* 5 nullspire plaza: tiles + light seams */ `
    vec2 cell = wp / 4.0; vec2 f = abs(fract(cell) - 0.5); float seam = smoothstep(0.476, 0.482, max(f.x, f.y)); float id = fract(sin(dot(floor(cell), vec2(12.9, 78.2))) * 437.5);
    c *= 0.86 + floor(id * 3.0) * 0.09; c = mix(c, c * 0.42, seam); c = mix(c, c * 1.35, ED(0.02 - abs(f.x + f.y - 0.72)) * step(0.7, id) * near0);
    vec2 g = abs(fract(wp / 24.0) - 0.5); float ln = smoothstep(0.4925, 0.4965, max(g.x, g.y)); float run = smoothstep(0.86, 1.0, sin((g.x > g.y ? wp.y : wp.x) * 0.11 - time * 1.6)); glowC += vec3(0.62, 0.36, 1.0) * ln * (0.55 + 2.6 * run);`,
  /* 6 lawn */ `
    c *= 0.94 + ED(sin(wp.x * 1.4)) * 0.10; vec3 q = cel(wp, 1.3); c = mix(c, c * 0.76, tuft(q) * step(0.4, q.z) * near0);
    vec3 r = cel(wp + 13.0, 3.2); float l = length(r.xy), on = step(0.72, r.z) * near0; c = mix(c, vec3(1.0, 0.97, 0.92), EM(0.075 + 0.03 * cos(atan(r.y, r.x) * 6.0) - l) * on); c = mix(c, vec3(1.0, 0.72, 0.10), EM(0.032 - l) * on);`,
  /* 7 workshop concrete: joints, one oil stain, tyre marks */ `
    vec2 f = abs(fract((wp + vec2(0.0, 1.0)) / vec2(7.0, 5.5)) - 0.5) * vec2(7.0, 5.5); float j = ED(0.035 - min(3.5 - f.x, 2.75 - f.y)); c *= 1.0 - 0.45 * j;
    float st = ED(1.35 + 0.35 * blob(wp * 1.4) - length(wp - vec2(-3.4, 3.2))); c *= 1.0 - st * 0.55; gloss = st * 0.8;
    float ty = ED(0.17 - abs(abs(wp.x) - 1.5)) * smoothstep(1.0, 7.0, wp.y) * step(0.35, fract(wp.y * 1.6 + step(0.0, abs(wp.x) - 1.5) * 0.5)); c *= 1.0 - ty * 0.22;
    vec3 q = cel(wp, 3.4); c = mix(c, c * 0.80, EM(0.024 - sg(q.xy, vec2(-0.3, 0.0), vec2(0.25, 0.12))) * step(0.72, q.z));`,
  /* 8 lost post: faded floorboards of the old sorting hall, stamps and stray letters */ `
    vec2 cb = vec2(wp.x / 1.1, wp.y / 5.5); cb.y += fract(sin(floor(cb.x) * 12.9) * 437.5); float id = fract(sin(dot(floor(cb), vec2(12.9, 78.2))) * 437.5); vec2 f = 0.5 - abs(fract(cb) - 0.5); float bd = ED(blob(wp * 0.07 + 2.0) + 0.25) * flatG;
    c = mix(c, vec3(0.36, 0.26, 0.40) * (0.86 + floor(id * 3.0) * 0.12) * mix(1.0, 0.45, max(EM((0.035 - f.x) * 1.1), EM((0.010 - f.y) * 5.5)) * near1), bd);
    vec3 q = cel(wp + 5.0, 3.6); vec2 e = rot(q.xy, q.z * 40.0), u = abs(e); float env = min(0.42 - u.x, 0.27 - u.y); float on = step(0.60, q.z) * near0 * flatG; c = mix(c, vec3(0.10, 0.07, 0.14), EM(env + 0.03) * on); c = mix(c, vec3(0.93, 0.87, 0.74), EM(env) * on);
    c = mix(c, vec3(0.55, 0.45, 0.45), EM(0.014 - abs(e.y - 0.27 + 0.62 * (0.42 - u.x))) * EM(env) * on); c = mix(c, vec3(0.86, 0.20, 0.18), EM(0.055 - length(e - vec2(0.0, 0.0))) * on);`,
];
const GROUND = /* glsl */`
#define ED(v) smoothstep(-fwidth(v) * 0.7 - 0.0001, fwidth(v) * 0.7 + 0.0001, v)
float gPx = 0.02;
#define EM(v) smoothstep(-gPx, gPx, v)
float blob(vec2 p){ return 0.5 * sin(p.x * 2.0 + 1.9 * sin(p.y * 1.46 + 0.5)) + 0.5 * sin(p.y * 2.26 + 1.6 * sin(p.x * 1.22 + 2.1)); }
float sg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
vec2 rot(vec2 p, float a){ float s = sin(a), k = cos(a); return vec2(p.x * k - p.y * s, p.x * s + p.y * k); }
vec3 cel(vec2 p, float s){ p /= s; float h = fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); return vec3((fract(p) - 0.5 + (vec2(fract(h * 31.7), fract(h * 17.3)) - 0.5) * 0.5) * s, h); }
float tuft(vec3 q){ float d = min(sg(q.xy, vec2(0.0), vec2(0.02, 0.24)), min(sg(q.xy, vec2(-0.05, 0.0), vec2(-0.15, 0.17)), sg(q.xy, vec2(0.05, 0.0), vec2(0.16, 0.16)))); return EM(0.026 - d); }
`;

export function terrainMaterial(L, { style = L.style, zones = [], vertexColors = true, color = 0xffffff, trail = true } = {}) {
  const m = new THREE.MeshToonMaterial({ gradientMap: toonGradient(), vertexColors, color });
  const zv = Array.from({ length: 8 }, (_, i) => { const z = zones[i]; return new THREE.Vector4(z?.x || 0, z?.z || 0, z ? z.r : -1, z ? (z.kind === 'boss' ? 1 : z.kind === 'camp' ? 0 : -1) : -1); });
  m.userData.zones = zv;
  m.defines = { RIM_K: '0.0', RIM_LO: '0.5', RIM_HI: '1.0' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tNoise: { value: noiseTexture() }, time: TIME, zoneV: { value: zv }, trailC: { value: col(L.trail) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWN; varying vec3 vTW; ${trail ? 'attribute float aTrail; varying float vTrail;' : ''}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\nvWN = normalize(mat3(modelMatrix) * normal); vTW = (modelMatrix * vec4(position, 1.0)).xyz; ${trail ? 'vTrail = aTrail;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D tNoise; uniform float time; uniform vec4 zoneV[8]; uniform vec3 trailC; varying vec3 vWN; varying vec3 vTW; ${trail ? 'varying float vTrail;' : ''}\nvec4 tn(vec2 p){ return texture2D(tNoise, p); }\n${GROUND}\nfloat gGloss = 0.0; vec3 gGlow = vec3(0.0);`)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      {
        vec2 wp = vTW.xz; gPx = 0.4 * length(fwidth(wp)) + 0.001; float eye = length(vTW - cameraPosition); float near0 = 1.0 - smoothstep(14.0, 42.0, eye), near1 = 1.0 - smoothstep(50.0, 150.0, eye);
        float up = normalize(vWN).y, slope = ED(0.80 - up + 0.05 * blob(wp * 0.6)), flatG = 1.0 - slope, gloss = 0.0; vec3 glowC = vec3(0.0);
        vec3 c = diffuseColor.rgb; ${style === 7 ? '' : 'c *= mix(0.90, 1.05, ED(blob(wp * 0.085) - 0.12)); c *= 1.0 + 0.11 * ED(blob(wp * 0.19 + 9.0) - 0.50) * near1;'}
        ${STYLE[style] || ''}
        // steep ground: layered rock in two flat tones
        float ly = sin(vTW.y * 1.9 + blob(wp * 0.12) * 1.3); c = mix(c, diffuseColor.rgb * mix(vec3(0.62, 0.56, 0.62), vec3(0.88, 0.80, 0.78), ED(ly)), slope);
        ${trail ? `float te = vTrail - 0.5 + 0.13 * blob(wp * 0.55), tr = ED(te); c = mix(c, trailC * mix(0.92, 1.06, ED(blob(wp * 0.3 + 3.0))), tr); c *= 1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.05, abs(te + 0.03))) * near1; gloss *= 1.0 - tr;
        vec3 pb = cel(wp + 3.0, 1.9); c = mix(c, c * 0.80, tr * step(0.5, pb.z) * near0 * EM(0.07 + 0.09 * fract(pb.z * 9.0) - length(pb.xy * vec2(1.0, 1.5))));` : ''}
        // encounter boundaries: crisp animated ground markings
        for (int i = 0; i < 8; i++) { vec4 z = zoneV[i]; if (z.w < -0.5) continue; vec2 q = wp - z.xy; float dz = abs(length(q) - z.z); if (dz > 1.2) continue;
          float aa = 0.02 + eye * 0.0022; float ln = smoothstep(0.07 + aa, 0.07, dz) + 0.5 * smoothstep(0.03 + aa, 0.03, abs(dz - 0.38)); float a = atan(q.y, q.x); ln *= smoothstep(-0.55, -0.35, sin(a * (z.w > 0.5 ? 44.0 : 26.0) + time * (z.w > 0.5 ? 1.2 : -0.5)));
          glowC += (z.w > 0.5 ? vec3(1.5, 0.10, 0.16) : vec3(1.25, 0.62, 0.10)) * ln * 0.9; }
        diffuseColor.rgb = c; gGloss = gloss; gGlow = glowC;
      }`)
      .replace('#include <opaque_fragment>', /* glsl */`
      #if NUM_DIR_LIGHTS > 0
      if (gGloss > 0.0) { vec3 hv = normalize(directionalLights[0].direction + normalize(vViewPosition)); float sp = pow(max(dot(normal, hv), 0.0), 60.0); outgoingLight += reflectedLight.directDiffuse * smoothstep(0.15, 0.6, sp) * gGloss * 1.6; }
      #endif
      outgoingLight += gGlow;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `terrain${style}${trail ? 1 : 0}`;
  return m;
}

/* ----------------------------------------------------------------------------
 * GPU grass: one instanced mesh that wraps around the camera. The vertex shader
 * reads terrain height + density from a texture, sways in the wind and parts
 * around the player, so the CPU does nothing per frame.
 * ------------------------------------------------------------------------- */
export function makeGrass(L, field, count) {
  const gr = L.grass; if (!gr || !count) return null;
  const area = count > 30000 ? 84 : count > 12000 ? 66 : 40;
  const geo = new THREE.InstancedBufferGeometry();
  // tuft of three tapered blades
  const pos = [], side = [], idx = [], rng = makeRng(5);
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * TAU + rng() * 0.8, lx = Math.cos(a), lz = Math.sin(a), base = pos.length / 3, ox = (rng() - 0.5) * 0.26, oz = (rng() - 0.5) * 0.26, hh = 0.75 + rng() * 0.4, lean = 0.18 + rng() * 0.3;
    for (const [t, w] of [[0, 1], [0.42, 0.78], [0.76, 0.46]]) for (const s of [-1, 1]) { pos.push(ox + lx * s * w - lz * lean * t * t, t * hh, oz + lz * s * w + lx * lean * t * t); side.push(lx * s * w, lz * s * w, t); }
    pos.push(ox - lz * lean, hh, oz + lx * lean); side.push(0, 0, 1);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4, base + 4, base + 5, base + 6);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  const inst = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { inst[i * 4] = rng(); inst[i * 4 + 1] = rng(); inst[i * 4 + 2] = rng(); inst[i * 4 + 3] = rng(); }
  geo.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
  geo.instanceCount = count;
  const m = new THREE.MeshToonMaterial({ gradientMap: toonGradient(), side: THREE.DoubleSide });
  m.defines = { RIM_K: '0.0', RIM_LO: '0.5', RIM_HI: '1.0' };
  const uni = { tField: { value: field.tex }, tNoise: { value: noiseTexture() }, G: { value: new THREE.Vector4(area, field.size, gr.h * 0.92, gr.density * 0.62) }, G2: { value: new THREE.Vector4(gr.w * 1.9, gr.bend, 0, 0) }, center: { value: new THREE.Vector2() }, rootC: { value: col(gr.root) }, tipC: { value: col(gr.tip) }, time: TIME };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aInst; attribute vec3 aSide; uniform sampler2D tField, tNoise; uniform vec4 G, G2; uniform vec2 center; uniform float time; uniform vec4 atmos[6]; varying vec3 vGr;`)
      .replace('#include <begin_vertex>', /* glsl */`
        vec2 gp = mod(aInst.xy * G.x - center + G.x * 0.5, G.x) - G.x * 0.5 + center;
        vec4 fld = texture2D(tField, gp / G.y + 0.5);
        float dC = length(gp - cameraPosition.xz);
        float patchN = texture2D(tNoise, gp * 0.021).r; float want = fld.g * G.w * smoothstep(0.30, 0.58, patchN + 0.10 * G.w);
        float fade = 1.0 - smoothstep(G.x * 0.30, G.x * 0.485, length(gp - center));
        float sc = step(aInst.z, want) * fade * smoothstep(0.7, 2.6, dC);
        float hgt = G.z * (0.55 + aInst.w * 0.75) * (0.7 + patchN * 0.6) * sc; float an = aInst.z * 57.0; mat2 rt = mat2(cos(an), sin(an), -sin(an), cos(an));
        vec2 off = rt * (position.xz - aSide.xy) * (0.6 + aInst.w) * sc + rt * aSide.xy * G2.x * sc; float t = aSide.z;
        float gust = texture2D(tNoise, gp * 0.011 - vec2(time * 0.055, time * 0.022)).r; vec2 wd = normalize(atmos[3].zw + 0.001);
        vec2 sway = wd * (smoothstep(0.35, 0.75, gust) * 0.95 + 0.10 * sin(time * 3.1 + gp.x * 0.7 + aInst.w * 6.0)) * G2.y;
        vec2 pd = gp - atmos[4].xz; float pl = length(pd); sway += pd / max(pl, 0.05) * smoothstep(1.5, 0.25, pl) * 1.25 * step(abs(fld.r - atmos[4].y), 1.4);
        float t2 = t * t; float bendL = length(sway) * t2;
        vec3 transformed = vec3(gp.x + off.x + sway.x * t2 * hgt, fld.r - 0.05 + position.y * hgt / (1.0 + bendL * 0.55), gp.y + off.y + sway.y * t2 * hgt);
        vGr = vec3(t, patchN, smoothstep(0.35, 0.75, gust));`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGr; uniform vec3 rootC, tipC;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(mix(rootC, tipC, 0.18) * 0.9, mix(tipC, rootC, 0.30 * step(0.5, vGr.y)), smoothstep(0.46, 0.50, vGr.x));')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <opaque_fragment>', /* glsl */`
      #if NUM_DIR_LIGHTS > 0
        { float tr = pow(max(dot(-normalize(vViewPosition), directionalLights[0].direction), 0.0), 3.0); outgoingLight += tipC * directionalLights[0].color * tr * vGr.x * vGr.x * 0.20; } // light through the tips
      #endif
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'grass';
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = 'grass';
  mesh.userData.follow = (cam, fwd) => { uni.center.value.set(cam.position.x + fwd.x * area * 0.30, cam.position.z + fwd.z * area * 0.30); };
  return mesh;
}
/** Pack terrain height (R) and plant density (G) into a half-float texture for the grass shader. */
export function makeField(size, n, heights, density) {
  const d = new Uint16Array(n * n * 2), H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < n * n; i++) { d[i * 2] = H(heights[i]); d[i * 2 + 1] = H(density[i]); }
  const tex = new THREE.DataTexture(d, n, n, THREE.RGFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, size: size * n / (n - 1) };
}

/* ----------------------------------------------------------------------------
 * Ambient motes: spores, embers, pollen, dust. One draw call, wraps around the
 * camera.
 * ------------------------------------------------------------------------- */
export function makeMotes(L, count, { box = [44, 18, 44], fixed = null } = {}) {
  const mo = L.motes; if (!mo || !count) return null;
  const n = Math.max(8, Math.round(count * mo.n)), rng = makeRng(31), a = new Float32Array(n * 3), b = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 3] = rng(); a[i * 3 + 1] = rng(); a[i * 3 + 2] = rng(); b[i * 2] = rng(); b[i * 2 + 1] = rng(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(b, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { time: TIME, c: { value: col(mo.color) }, box: { value: new THREE.Vector3(...box) }, P: { value: new THREE.Vector4(mo.size, mo.rise, mo.swirl, mo.glow) }, center: { value: new THREE.Vector3() }, H: { value: innerHeight } },
    vertexShader: /* glsl */`uniform float time, H; uniform vec3 box, center; uniform vec4 P; attribute vec2 aR; varying float vA;
      void main(){ vec3 p = position * box; p.y += time * P.y * (0.4 + aR.x); p.x += sin(time * 0.35 * (0.5 + aR.y) + aR.x * 40.0) * P.z * 1.6 + time * P.z * 0.35; p.z += cos(time * 0.3 * (0.5 + aR.x) + aR.y * 40.0) * P.z * 1.6;
        p = mod(p - center + box * 0.5, box) - box * 0.5 + center; vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vec3 e = abs(p - center) / (box * 0.5); vA = (1.0 - smoothstep(0.72, 1.0, max(e.x, max(e.y, e.z)))) * smoothstep(0.6, 2.2, -mv.z) * (0.45 + 0.55 * sin(time * (1.0 + aR.x * 2.0) + aR.y * 30.0));
        gl_PointSize = clamp(P.x * (0.5 + aR.x) * H * 0.022 / -mv.z, 1.0, 26.0); }`,
    fragmentShader: `uniform vec3 c; uniform vec4 P; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - d, 0.0), 1.8) * vA; if (a < 0.004) discard; gl_FragColor = vec4(c * P.w, a);
      #include <colorspace_fragment>
    }`, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; pts.name = 'motes';
  pts.userData.follow = (cam) => { m.uniforms.center.value.copy(fixed || cam.position); m.uniforms.H.value = innerHeight * (cam.projectionMatrix.elements[5] / 1.4); };
  return pts;
}

/** Per-frame driver for followers (grass, motes) and shader time. */
export class Environment {
  constructor() { this.items = []; this._f = new THREE.Vector3(); }
  clear() { this.items.length = 0; }
  add(o) { if (o?.userData.follow) this.items.push(o); return o; }
  tick(dt) { TIME.value += dt; }
  follow(cam) { if (!this.items.length) return; cam.getWorldDirection(this._f); this._f.y = 0; this._f.normalize(); for (const o of this.items) o.userData.follow(cam, this._f); }
}
