// =============================================================================
// world.js — smooth open-world terrain, the Lantern Yard hub, structures,
// rift shaders, particle FX, pickups and selective destruction.
// =============================================================================
import * as THREE from 'three';
import {
  G, buildStatic, buildProp, toonMaterial, addOutline,
  fbm2, noise2, makeRng, clamp, lerp, smoothstep, TAU,
  withDetail,
} from './models.js';
import { buildCharacter, buildScenery, blinkRig } from './cast.js';
import { lodFor } from './assets.js';
import { gfx } from './gfx.js';
import { wallMaterial, yardDecor, yardLights } from './stage.js';
import { buildFair } from './fun.js';
import { buildEstate, indexYard, updateEstate, ESTATE_R, HOUSE } from './estate.js';
import { LOOKS, makeSky, makePlanet, makeSkyline, terrainMaterial, makeGrass, makeField, makeMotes } from './environment.js';

/* ----------------------------------------------------------------------------
 * Dimension definitions
 * ------------------------------------------------------------------------- */
export const DIMENSIONS = {
  mire: {
    id: 'mire', name: 'The Sunken Mire', boss: 'auctioneer', amp: 7, freq: 0.013, ridges: 4,
    enemies: [['bogmaw', 6], ['sporeling', 2], ['hoarfang', 1]],
    ground: [0x26301e, 0x4a5a30, 0x8a9358], sky: [0x0c1a18, 0x8aa05a], fog: 0x5a7050, fogFar: 210,
    sun: 0xf0e8b0, hemi: [0xb8d0a0, 0x1e2a1c],
    props: [['boulder', 3], ['crate', 2], ['crystal', 2], ['scrap', 1], ['tree', 1]], structures: [['oldroot', 12]],
    palette: { boulder: { c1: 0x6f7550, c2: 0x3f4a30 }, crystal: { glow: 0xffa040, c2: 0x3a3220 }, crate: { c1: 0x8a6a4a, c2: 0x5a3a2a, glow: 0xff5a7a }, tree: { c1: 0x5f7a34, c2: 0x3f3020, glow: 0xffe0a0, fruit: true }, scrap: { c1: 0x8a7a50, c2: 0x4a4a34 }, barricade: { c1: 0x7a5a4a, c2: 0x3a2a2a }, oldroot: { c1: 0x5a4630, c2: 0xc8b070, glow: 0xffb454 } },
    flora: { kind: 'toadstool', c1: 0x9ab04a, c2: 0x33451f, glow: [0xffc060, 0xb0ff80, 0xfff0c0] }, grass: 0x5f7436,
    planets: [0xc9c07a, 0x5a7a6a], music: { root: 45, mode: 'phrygian', bpm: 96 },
  },
  saltglass: {
    id: 'saltglass', name: 'Saltglass Reach', boss: 'brine', amp: 9, freq: 0.011, ridges: 7,
    enemies: [['hoarfang', 5], ['brinewarden', 3], ['sporeling', 1]],
    ground: [0x2a6a70, 0x9fc8c4, 0xf2ead8], sky: [0x0f3a5a, 0xffc9a0], fog: 0xb4cfcc, fogFar: 220,
    sun: 0xfff0d8, hemi: [0xd0f0f0, 0x3a5a5a],
    props: [['boulder', 4], ['barricade', 2], ['crate', 2], ['crystal', 2], ['deadtree', 1]], structures: [['spire', 10]],
    palette: { boulder: { c1: 0xe6dcc8, c2: 0x9aa8a4 }, crystal: { glow: 0x50f0d8, c2: 0x2a6a70 }, crate: { c1: 0x9a6a3a, c2: 0x5a3a1a, glow: 0xffb040 }, barricade: { c1: 0x8a4a2a, c2: 0x3a1a0a }, deadtree: { c2: 0x4a2a14 }, spire: { c1: 0xe8d8c4, c2: 0xd06a4a } },
    flora: { kind: 'coral', c1: 0xf08a6a, c2: 0x2f7a78, glow: [0x80ffe8, 0xffb090] }, grass: 0x6fae9e,
    planets: [0xffe0c0, 0x6ac0c0], music: { root: 43, mode: 'harmonicMinor', bpm: 104 },
  },
  kiln: {
    id: 'kiln', name: 'Kiln Hollow', boss: 'grinder', amp: 5, freq: 0.015, ridges: 3,
    enemies: [['kilnling', 6], ['brinewarden', 1], ['sporeling', 1]],
    ground: [0x5a2c1c, 0xa85a34, 0xd89a68], sky: [0x241018, 0xf0a868], fog: 0xc08a6a, fogFar: 200,
    sun: 0xffe0b8, hemi: [0xf0c8a0, 0x3a2018],
    props: [['scrap', 4], ['crate', 2], ['crystal', 1], ['barricade', 1]], structures: [['giantgear', 10], ['pillar', 4]],
    palette: { scrap: { c1: 0xa8703c, c2: 0x6a4a3c }, crate: { c1: 0x7d8792, c2: 0x4a5562, glow: 0xffb030 }, crystal: { glow: 0x40e0ff, c2: 0x3a4048 }, barricade: { c1: 0x7d8792, c2: 0x3a4048 }, giantgear: { c1: 0xa8703c, c2: 0x6a4030 }, pillar: { c1: 0x9a5a3e, c2: 0xb8864a, glow: 0xffb030 } },
    flora: { kind: 'cactus', c1: 0xc8a058, c2: 0x6a4a2c, glow: [0xffb030, 0x60c8c0] }, grass: 0xa8884a,
    planets: [0xb8a070, 0x6a8aa0], music: { root: 40, mode: 'dorian', bpm: 110 },
  },
  chime: {
    id: 'chime', name: 'The Chime Gardens', boss: 'carillon', amp: 11, freq: 0.009, ridges: 0,
    enemies: [['sporeling', 3], ['hoarfang', 1], ['bogmaw', 1], ['kilnling', 1]],
    ground: [0x4ac08a, 0x8ae0a0, 0xfff0b0], sky: [0x4a8aff, 0xffc0e0], fog: 0xe0b0f0, fogFar: 230,
    sun: 0xffffff, hemi: [0xe0f0ff, 0x5a8a6a],
    props: [['tree', 4], ['crystal', 2], ['crate', 1], ['boulder', 1]], structures: [['belltree', 12]],
    palette: { tree: { c1: 0xff8ad8, c2: 0x8a5a3a, glow: 0xffff80, fruit: true }, crystal: { glow: 0x80e0ff, c2: 0xffffff }, crate: { c1: 0xffb0d0, c2: 0xb06aa0, glow: 0x80ffd0 }, boulder: { c1: 0xb0a0ff, c2: 0x8a80e0 }, belltree: { c1: 0xd0a24c, c2: 0x6a4a34, glow: 0xfff0b0 } },
    flora: { kind: 'bloom', c1: 0xff9ad8, c2: 0x3a9a5a, glow: [0xffff80, 0x80ffff, 0xff80ff] }, grass: 0x5ad07a,
    planets: [0xffd0f0, 0xa0f0ff, 0xfff0a0], music: { root: 48, mode: 'lydian', bpm: 112 },
  },
  ashfall: {
    id: 'ashfall', name: 'Ashfall Flats', boss: null, amp: 6, freq: 0.012, ridges: 5,
    enemies: [['hoarfang', 2], ['bogmaw', 2], ['brinewarden', 2], ['kilnling', 2], ['sporeling', 2]],
    ground: [0x3a2e24, 0x6a5a44, 0x9a8a6a], sky: [0x2a1a10, 0xc08a50], fog: 0x8a6a4a, fogFar: 190,
    sun: 0xffc890, hemi: [0xd0a070, 0x2a2018],
    props: [['scrap', 3], ['deadtree', 3], ['crate', 2], ['boulder', 2], ['barricade', 2]], structures: [['ruin', 12]],
    palette: { scrap: { c1: 0x8a6a4a, c2: 0x4a3a2a }, deadtree: { c2: 0x3a2a1a }, crate: { c1: 0x6a5a44, c2: 0x3a2e24, glow: 0xff9a40 }, boulder: { c1: 0x7a6a5a, c2: 0x5a4a3a }, barricade: { c1: 0x6a5040, c2: 0x2a2018 }, ruin: { c1: 0x7a7066, c2: 0x5a4a3a } },
    flora: { kind: 'thistle', c1: 0x9a8a50, c2: 0x4a3a20, glow: [0xffa040, 0xa0ff60] }, grass: 0x7a6a40,
    planets: [0xc08a50], music: { root: 38, mode: 'aeolian', bpm: 92 },
  },
  lostpost: { // where every letter that never arrived ends up
    id: 'lostpost', name: 'The Lost Post', boss: 'postmaster', amp: 6, freq: 0.011, ridges: 0,
    enemies: [['foldling', 4], ['mislaid', 3], ['blotter', 3]],
    ground: [0x3a2f5a, 0x6a5488, 0xa888a8], sky: [0x241a50, 0xf0a0a8], fog: 0xb088a8, fogFar: 220,
    sun: 0xffe0c8, hemi: [0xe0c8f0, 0x3a2a48],
    props: [['parcels', 5], ['lettertree', 4], ['crate', 1], ['crystal', 1]], structures: [['postbox', 11]],
    palette: { parcels: { c1: 0xc8383c }, lettertree: { c1: 0xf0b0a8, c2: 0x5a4060, glow: 0xffd070 }, crate: { c1: 0x8a6a4a, c2: 0x5a3a2a }, crystal: { glow: 0x6a8aff, c2: 0x3a2f5a }, postbox: { c1: 0xc8383c, c2: 0x8a2430 }, pillar: { c1: 0xd8c4b0, c2: 0xc8383c, glow: 0xffd070 } },
    flora: { kind: 'quill', c1: 0x7a9ae0, c2: 0x4a3a70, glow: [0xffd070, 0xff90a0, 0x90c0ff] }, grass: 0x8a70a8,
    planets: [0xf0d0b0, 0x8a7ad0], music: { root: 46, mode: 'dorian', bpm: 108 },
  },
  nullspire: {
    id: 'nullspire', name: 'The Null Spire', boss: 'nullbot', amp: 0.6, freq: 0.02, ridges: 0, metal: true,
    enemies: [['brinewarden', 3], ['kilnling', 2], ['sporeling', 2], ['hoarfang', 1]],
    ground: [0x3a4450, 0x5a6672, 0x7a8692], sky: [0x02030a, 0x1a2a5a], fog: 0x1a2440, fogFar: 230,
    sun: 0xd8e8ff, hemi: [0x8aa0ff, 0x1a1a2a],
    props: [['crate', 3], ['barricade', 2], ['scrap', 1], ['crystal', 1]], structures: [['tower', 9], ['pillar', 6]],
    palette: { crate: { c1: 0x9aa4b0, c2: 0x4a5562, glow: 0x40e0ff }, barricade: { c1: 0x6a7480, c2: 0x2a3038 }, scrap: { c1: 0x8a94a2, c2: 0x4a5562 }, crystal: { glow: 0x9a6bff, c2: 0x3a4450 }, tower: { c1: 0xc8d0d8, c2: 0x6a7480, glow: 0x9a6bff }, pillar: { c1: 0xc8d0d8, c2: 0x6a7480, glow: 0x40e0ff } },
    flora: { kind: 'aerial', c1: 0x9a6bff, c2: 0x3a3650, glow: [0x9a6bff, 0x60b0ff] }, grass: 0x4a5562, stars: true,
    planets: [0x6a8aff, 0x4ac0a0], music: { root: 41, mode: 'minor', bpm: 118 },
  },
};
export const DIMENSION_IDS = ['mire', 'saltglass', 'kiln', 'chime', 'ashfall', 'lostpost'];

/* Props that come from models/models.bin, with the colours of their splinters. */
const SCULPTED = { crate: [0x8a6238, 0x6b4726, 0xffb040], barricade: [0x6f4f30, 0x9aa6b8, 0xffb040], cell: [0x4b5266, 0xe8b040, 0xff5a3a] };
/** Prop gameplay stats. isDestructible drives selective destruction. */
export const PROP_TYPES = {
  crate: { r: 0.95, h: 1.35, hp: 40, isDestructible: true, drops: { glints: [3, 8], parts: 0.45, health: 0.2 } },
  crystal: { r: 0.85, h: 2.4, hp: 60, isDestructible: true, drops: { glints: [6, 14], parts: 0.25, health: 0.3 } },
  scrap: { r: 1.15, h: 1.1, hp: 45, isDestructible: true, drops: { glints: [2, 5], parts: 1.0, partsMax: 3 } },
  tree: { r: 0.6, h: 5, hp: 80, isDestructible: true, drops: { glints: [2, 6], health: 0.45 } },
  deadtree: { r: 0.45, h: 4.5, hp: 50, isDestructible: true, drops: { glints: [1, 4], parts: 0.2 } },
  boulder: { r: 1.45, h: 1.6, hp: 110, isDestructible: true, drops: { glints: [5, 11], parts: 0.35, health: 0.15 } },
  barricade: { r: 1.6, h: 1.9, hp: 70, isDestructible: true, drops: { glints: [4, 9], parts: 0.5 } },
  pillar: { r: 1.15, h: 8, isDestructible: false },
  spire: { r: 2.0, h: 13, isDestructible: false },
  oldroot: { r: 1.1, h: 9, isDestructible: false },
  giantgear: { r: 1.3, h: 8, isDestructible: false },
  ruin: { r: 3.1, h: 9, isDestructible: false },
  postbox: { r: 1.8, h: 8.5, isDestructible: false },
  parcels: { r: 0.95, h: 2.0, hp: 40, isDestructible: true, drops: { glints: [3, 9], parts: 0.5, health: 0.25 } },
  lettertree: { r: 0.6, h: 5.5, hp: 70, isDestructible: true, drops: { glints: [3, 8], health: 0.45 } },
  belltree: { r: 0.6, h: 6.5, isDestructible: false },
  tower: { r: 3.7, h: 28, isDestructible: false },
  cell: { r: 1.8, h: 3.4, isDestructible: false, quest: true },
};

/* ----------------------------------------------------------------------------
 * Rift shader
 * ------------------------------------------------------------------------- */
export const SHARED_TIME = { value: 0 };
export const RIFT = 0xffa53a, RIFT_DEEP = 0x4a1c86;
export function createPortalMaterial(colorA = RIFT, colorB = RIFT_DEEP) {
  return new THREE.ShaderMaterial({
    uniforms: { time: SHARED_TIME, colorA: { value: new THREE.Color(colorA) }, colorB: { value: new THREE.Color(colorB) }, open: { value: 1 } },
    vertexShader: /* glsl */`
      uniform float time; uniform float open;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float a = atan(p.y, p.x);
        float r = length(p.xy);
        p.xy *= (1.0 + 0.045 * sin(a * 5.0 + time * 4.0) * r + 0.025 * sin(a * 9.0 - time * 6.0) * r) * open;
        p.z -= (1.0 - r) * 0.22; // slight funnel gives the surface real depth
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float time; uniform vec3 colorA; uniform vec3 colorB; uniform float open;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x) / 6.28318;
        // an iris: petals of light around the edge, rings that travel inward, all in flat colours
        float lr = log(r + 0.06);
        float th = a * 6.28318, petals = 0.5 + 0.5 * sin(th * 9.0 + sin(lr * 3.0 + time * 0.7) * 1.6), rings = 0.5 + 0.5 * sin(lr * 15.0 + time * 3.2 + sin(th * 9.0) * 0.7);
        float v = mix(rings, petals, smoothstep(0.35, 0.9, r)); float w = fwidth(v) + 0.01;
        vec3 mid = mix(colorB, colorA, 0.42), col = mix(colorB * 0.9, mid, smoothstep(0.30 - w, 0.30 + w, v)); col = mix(col, colorA, smoothstep(0.66 - w, 0.66 + w, v));
        float core = 0.24 + 0.03 * sin(th * 9.0 - time * 3.0), e = fwidth(r) + 0.004; col = mix(col, mix(colorA, vec3(1.0), 0.45), smoothstep(core + 0.08 + e, core + 0.08, r)); col = mix(col, vec3(1.0, 0.98, 0.90) * 1.4, smoothstep(core + e, core, r));
        col = mix(col, mix(colorA, vec3(1.0, 1.0, 0.8), 0.35) * 1.5, smoothstep(0.90, 0.90 + e, r + 0.02 * sin(th * 18.0 + time * 2.0)));
        float alpha = smoothstep(1.0, 0.95, r) * clamp(open, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
    transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
  });
}
/** A standing rift: rippling disc + glowing rim. */
export function makePortal(radius = 2, colorA = RIFT, colorB = RIFT_DEEP) {
  const group = new THREE.Group();
  const mat = createPortalMaterial(colorA, colorB);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 72), mat);
  disc.scale.setScalar(radius);
  disc.position.y = radius + 0.2;
  disc.renderOrder = 2;
  group.add(disc);
  const rim = new THREE.Mesh(G.torus(1, 0.028, 10, 72), new THREE.MeshBasicMaterial({ color: colorA }));
  rim.scale.setScalar(radius * 1.02);
  rim.position.copy(disc.position);
  group.add(rim);
  group.userData = { disc, rim, mat, radius, openT: 1 };
  return group;
}

/* ----------------------------------------------------------------------------
 * Workshop station models
 * ------------------------------------------------------------------------- */
function stationModel(kind) {
  return buildStatic('station_' + kind, (p) => {
    switch (kind) {
      case 'workbench':
        p.add(G.roundBox(4.2, 0.18, 1.6, 0.06), 0x8a5a33, { pos: [0, 1.0, 0] });
        for (const sx of [-1.9, 1.9]) for (const sz of [-0.65, 0.65]) p.add(G.cyl(0.07, 0.07, 1.0, 16), 0x4a4a52, { pos: [sx, 0.5, sz] });
        p.add(G.roundBox(4.0, 0.12, 1.4, 0.04), 0x5a3a22, { pos: [0, 0.3, 0] });
        p.add(G.roundBox(0.5, 0.3, 0.4, 0.06), 0x707a88, { pos: [-1.4, 1.25, 0.3] });
        p.add(G.cyl(0.05, 0.05, 0.6, 12), 0x707a88, { pos: [-1.4, 1.3, 0.3], rot: [0, 0, Math.PI / 2] });
        p.add(G.gear(0.3, 0.08, 9), 0xb8a070, { pos: [0.6, 1.4, -0.3], rot: [0.3, 0.2, 0] });
        p.glowAdd(G.sphere(0.16, 20, 14), 0xffb040, { pos: [1.4, 1.26, 0.2] });
        p.glowAdd(G.capsule(0.05, 0.4, 6, 12), 0x40e0ff, { pos: [0.0, 1.15, 0.4], rot: [0, 0, Math.PI / 2] });
        p.add(G.roundBox(4.2, 2.2, 0.12, 0.04), 0x6a4a2a, { pos: [0, 2.3, -0.8] });
        for (let i = 0; i < 6; i++) p.add(G.cyl(0.03, 0.03, 0.5, 8), 0x9aa4b0, { pos: [-1.6 + i * 0.6, 2.4, -0.7] });
        break;
      case 'armory':
        for (let i = -1; i <= 1; i++) {
          p.add(G.roundBox(1.1, 2.6, 0.9, 0.08), 0x4a6a8a, { pos: [i * 1.15, 1.3, 0] });
          p.add(G.roundBox(0.05, 0.3, 0.05, 0.02), 0xd8d8d8, { pos: [i * 1.15 + 0.4, 1.4, 0.46] });
          for (let j = 0; j < 3; j++) p.add(G.roundBox(0.6, 0.04, 0.02, 0.01), 0x2a3a4a, { pos: [i * 1.15, 2.3 - j * 0.1, 0.46] });
        }
        p.glowAdd(G.roundBox(3.2, 0.08, 0.05, 0.02), 0x40e0ff, { pos: [0, 2.7, 0.45] });
        break;
      case 'terminal':
        p.add(G.roundBox(2.2, 1.1, 1.0, 0.1), 0x3a4048, { pos: [0, 0.55, 0] });
        p.add(G.roundBox(2.0, 1.3, 0.2, 0.08), 0x2a2f36, { pos: [0, 1.9, -0.25], rot: [-0.2, 0, 0] });
        p.glowAdd(G.roundBox(1.75, 1.05, 0.05, 0.05), 0x2affb0, { pos: [0, 1.92, -0.13], rot: [-0.2, 0, 0] });
        for (let i = 0; i < 5; i++) p.glowAdd(G.sphere(0.05, 10, 8), [0xff4040, 0x40ff40, 0x4040ff, 0xffff40, 0xff40ff][i], { pos: [-0.7 + i * 0.35, 1.12, 0.3] });
        p.add(G.cyl(0.03, 0.03, 0.9, 8), 0x9aa4b0, { pos: [0.9, 2.9, -0.3] });
        p.add(G.sphere(0.12, 16, 12), 0x9aa4b0, { pos: [0.9, 3.35, -0.3] });
        break;
      case 'console':
        p.add(G.lathe([[0, 0], [0.9, 0], [0.95, 0.2], [0.7, 1.0], [0.85, 1.15], [0, 1.2]], 40), 0x5a6470);
        p.glowAdd(G.cyl(0.6, 0.6, 0.04, 36), 0xffa53a, { pos: [0, 1.22, 0] });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; p.add(G.cyl(0.07, 0.07, 0.12, 14), 0xd8d8d8, { pos: [Math.sin(a) * 0.72, 1.18, Math.cos(a) * 0.72] }); }
        break;
      case 'shelf':
        for (let i = 0; i < 4; i++) p.add(G.roundBox(3.2, 0.1, 0.8, 0.03), 0x7a5233, { pos: [0, 0.2 + i * 0.9, 0] });
        for (const sx of [-1.55, 1.55]) p.add(G.roundBox(0.1, 3.0, 0.8, 0.03), 0x5a3a22, { pos: [sx, 1.5, 0] });
        p.add(G.roundBox(0.6, 0.5, 0.5, 0.06), 0xc23b3b, { pos: [-0.9, 0.5, 0] });
        p.add(G.cyl(0.2, 0.2, 0.5, 18), 0x3a7ad6, { pos: [0.4, 1.35, 0] });
        p.add(G.sphere(0.25, 18, 14), 0x8a6ad0, { pos: [0.9, 2.3, 0] });
        p.add(G.roundBox(0.8, 0.4, 0.5, 0.05), 0x8a8a8a, { pos: [-0.5, 2.25, 0] });
        p.glowAdd(G.capsule(0.08, 0.3, 6, 12), 0xff4fd8, { pos: [0.9, 1.4, 0] });
        break;
    }
  });
}

/* ----------------------------------------------------------------------------
 * World
 * ------------------------------------------------------------------------- */
let _nextPickupId = 1;
export class World {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.kind = null;
    this.dim = null;
    this.seed = 1;
    this.edge = 140;
    this.flatZones = [];
    this.colliders = [];
    this.boxes = [];
    this.targets = []; // things on the shooting range that can be hit
    this.platforms = []; // raised floors in the yard: { minX, maxX, minZ, maxZ | x, z, r, y, bounce }
    this.props = [];
    this.interactables = [];
    this.chests = [];
    this.pickups = [];
    this.portals = [];
    this.camps = [];
    this.cells = [];
    this.bossArena = null;
    this.spawn = new THREE.Vector3();
    this.exitPortal = null;
    this.hubPortal = null;
    this.roomBox = null;
    this._ray = new THREE.Vector3();
    this.skyFollow = [];
  }

  /* ---------------- lifecycle ---------------- */
  clear() {
    for (const c of this.cells || []) { c.rig.root.removeFromParent(); c.rig.dispose(); } // their meshes are shared with every other copy
    this.root.traverse((o) => { if (o.geometry && !o.userData.geos) o.geometry.dispose(); if (o.material?.isShaderMaterial && o.material.name !== 'outline') o.material.dispose(); });
    this.scene.remove(this.root);
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.colliders = []; this.boxes = []; this.props = []; this.interactables = []; this.chests = [];
    this.pickups = []; this.portals = []; this.camps = []; this.cells = []; this.flatZones = [];
    this.bossArena = null; this.exitPortal = null; this.hubPortal = null; this.roomBox = null; this.floraChunks = null; this.platforms = []; this.targets = []; this.fair = null; this.estate = null; this.pieces = null; this.rooms = null; this.yardLamps = null;
    this.skyFollow = []; this.game.env?.clear(); this.field?.tex.dispose(); this.field = null; this.gradeZones = null;
  }

  /* ---------------- terrain height ---------------- */
  rawHeight(x, z) {
    const d = this.dim;
    let h = fbm2(x * d.freq, z * d.freq, 5, this.seed) * d.amp;
    if (d.ridges) h += (1 - Math.abs(noise2(x * 0.018, z * 0.018, this.seed + 5))) * d.ridges - d.ridges * 0.5;
    if (d.metal) h = Math.round(h * 2) / 2 * 0.3 + noise2(x * 0.05, z * 0.05, this.seed) * 0.1;
    return h;
  }
  heightAt(x, z) {
    if (this.kind !== 'dimension') { const f = this.platformAt(x, z); return f ? f.y : 0; }
    let h = this.rawHeight(x, z);
    for (const zn of this.flatZones) {
      const dx = x - zn.x, dz = z - zn.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < zn.r + 16) h = lerp(zn.h, h, smoothstep(zn.r, zn.r + 16, dist));
    }
    const r = Math.sqrt(x * x + z * z);
    if (r > this.edge) h += Math.pow(r - this.edge, 1.45) * 0.45;
    return h;
  }

  platformAt(x, z) {
    for (const f of this.platforms) if (f.r ? (x - f.x) ** 2 + (z - f.z) ** 2 < f.r * f.r : x > f.minX && x < f.maxX && z > f.minZ && z < f.maxZ) return f;
    return null;
  }
  /** The room (workshop or house) a spot is in, if any. */
  roomAt(p) { return this.rooms?.find((b) => p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ) || null; }

  /* ---------------- collision ---------------- */
  addCollider(x, z, r, h = 3, prop = null, y = null) {
    const c = { x, z, r, h, y: y ?? this.heightAt(x, z) - 0.5, prop, alive: true };
    this.colliders.push(c);
    return c;
  }
  addBox(minX, maxX, minZ, maxZ, h = 8) { const b = { minX, maxX, minZ, maxZ, h }; this.boxes.push(b); return b; }

  resolveCollision(pos, radius) {
    let hit = false;
    for (const c of this.colliders) {
      if (!c.alive || pos.y > c.y + c.h) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const rr = radius + c.r;
      const d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        const d = Math.sqrt(d2) || 0.0001;
        pos.x = c.x + (dx / d) * rr; pos.z = c.z + (dz / d) * rr;
        hit = true;
      }
    }
    for (const b of this.boxes) {
      if (pos.y > b.h) continue;
      const cx = clamp(pos.x, b.minX, b.maxX), cz = clamp(pos.z, b.minZ, b.maxZ);
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 < 1e-8) { // inside: push out along shallowest axis
          const pushes = [[b.minX - radius - pos.x, 0], [b.maxX + radius - pos.x, 0], [0, b.minZ - radius - pos.z], [0, b.maxZ + radius - pos.z]];
          pushes.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]));
          pos.x += pushes[0][0]; pos.z += pushes[0][1];
        } else {
          const d = Math.sqrt(d2);
          pos.x = cx + (dx / d) * radius; pos.z = cz + (dz / d) * radius;
        }
        hit = true;
      }
    }
    const limit = this.kind === 'hub' ? ESTATE_R : this.edge + 6;
    const room = this.kind === 'hub' && this.roomAt(pos); if (room && pos.y > room.h - 2.1) pos.y = room.h - 2.1; // no jumping through ceilings
    const r = Math.hypot(pos.x, pos.z);
    if (r > limit) { pos.x *= limit / r; pos.z *= limit / r; hit = true; }
    return hit;
  }

  /** Ray vs prop cylinders & boxes. Returns nearest {t, collider, box}. */
  raycastSolids(origin, dir, maxDist) {
    let best = null;
    const ox = origin.x, oz = origin.z, dx = dir.x, dz = dir.z;
    const a = dx * dx + dz * dz;
    if (a > 1e-8) {
      for (const c of this.colliders) {
        if (!c.alive) continue;
        const fx = ox - c.x, fz = oz - c.z;
        const b = 2 * (fx * dx + fz * dz);
        const cc = fx * fx + fz * fz - c.r * c.r;
        const disc = b * b - 4 * a * cc;
        if (disc < 0) continue;
        const t = (-b - Math.sqrt(disc)) / (2 * a);
        if (t < 0 || t > maxDist || (best && t >= best.t)) continue;
        const y = origin.y + dir.y * t;
        if (y < c.y || y > c.y + c.h) continue;
        best = { t, collider: c };
      }
      for (const bx of this.boxes) {
        let tmin = 0, tmax = maxDist;
        for (const [o, d, mn, mx] of [[ox, dx, bx.minX, bx.maxX], [oz, dz, bx.minZ, bx.maxZ]]) {
          if (Math.abs(d) < 1e-8) { if (o < mn || o > mx) { tmin = Infinity; break; } continue; }
          let t1 = (mn - o) / d, t2 = (mx - o) / d;
          if (t1 > t2) [t1, t2] = [t2, t1];
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) { tmin = Infinity; break; }
        }
        if (tmin === Infinity || tmin > maxDist) continue;
        const y = origin.y + dir.y * tmin;
        if (y > bx.h || y < 0) continue;
        if (!best || tmin < best.t) best = { t: tmin, box: bx };
      }
    }
    return best;
  }
  /** March along a ray until it goes below the terrain. */
  raycastTerrain(origin, dir, maxDist = 90) {
    const p = this._ray;
    for (let t = 0.5; t < maxDist; t += 0.75) {
      p.copy(origin).addScaledVector(dir, t);
      if (p.y < this.heightAt(p.x, p.z)) return t;
    }
    return null;
  }

  /* ---------------- hub: the Lantern Yard ---------------- */
  loadHub() {
    this.clear();
    this.kind = 'hub';
    this.dim = { id: 'hub', name: 'The Lantern Yard', music: { root: 45, mode: 'dorian', bpm: 88 } };
    const L = this.look = LOOKS.hub;
    this.game.setAtmosphere(L);
    this.root.add(makeSky(L));

    // yard
    const yard = new THREE.Mesh(new THREE.CircleGeometry(400, 64), terrainMaterial(L, { vertexColors: false, color: 0x5c9c48, trail: false }));
    yard.rotation.x = -Math.PI / 2; yard.receiveShadow = true; yard.userData.disposable = true;
    this.root.add(yard);
    // workshop shell (indestructible)
    const W = 14, D = 11, H = 7, T = 0.4;
    this.roomBox = { minX: -W, maxX: W, minZ: -D, maxZ: D, h: H }; this.rooms = [this.roomBox, HOUSE];
    const wallMat = wallMaterial(0xc9bb9e, 0x55676c, H);
    const wall = (w, h, d, x, y, z, color) => {
      const m = new THREE.Mesh(G.roundBox(w, h, d, 0.12, 20), color ? toonMaterial({ color }) : wallMat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; m.userData.disposable = true;
      addOutline(m);
      this.root.add(m);
    };
    wall(W * 2 + T, H, T, 0, H / 2, -D);
    wall(T, H, D * 2, -W, H / 2, 0);
    wall(T, H, D * 2, W, H / 2, 0);
    wall(W - 5 + T / 2, H, T, -(5 + (W - 5) / 2), H / 2, D);
    wall(W - 5 + T / 2, H, T, 5 + (W - 5) / 2, H / 2, D);
    wall(10, 1.6, T, 0, H - 0.8, D, 0xc0b090);
    wall(10.2, 1.0, 0.9, 0, H - 2.1, D - 0.2, 0xb0b8c0); // rolled-up workshop door
    this.addBox(-W - 0.3, W + 0.3, -D - 0.3, -D + 0.3, 20);
    this.addBox(-W - 0.3, -W + 0.3, -D, D, 20);
    this.addBox(W - 0.3, W + 0.3, -D, D, 20);
    this.addBox(-W, -5, D - 0.3, D + 0.3, 20);
    this.addBox(5, W, D - 0.3, D + 0.3, 20);
    // floor + roof
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), terrainMaterial(L, { vertexColors: false, color: 0x8d8a84, trail: false, style: 7 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = 0.03; floor.receiveShadow = true;
    this.root.add(floor);
    const oil = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), toonMaterial({ color: 0x6a6a64 }));
    oil.rotation.x = -Math.PI / 2; oil.position.set(-3, 0.04, 3); this.root.add(oil);
    const roof = new THREE.Mesh(G.roundBox(W * 2 + 1.5, 0.5, D * 2 + 1.5, 0.2, 20), toonMaterial({ color: 0x6a4a3a }));
    roof.position.set(0, H + 0.25, 0); roof.userData.disposable = true; roof.castShadow = true; addOutline(roof);
    this.root.add(roof);
    // fluorescent tubes (dimmed), plus pools of coloured light at each station
    for (const x of [-7, 7]) {
      const tube = new THREE.Mesh(G.capsule(0.07, 3.0, 6, 12), new THREE.MeshBasicMaterial({ color: 0xdff4ff }));
      tube.rotation.z = Math.PI / 2; tube.position.set(x, H - 0.62, 5.5); this.root.add(tube);
    }
    const mid = new THREE.PointLight(0xe8f2ff, 11, 24, 1.4); mid.position.set(0, H - 1.0, 5); this.root.add(mid);
    this.yardLamps = [mid, ...yardLights(H)]; for (const l of this.yardLamps) { this.root.add(l); l.userData.home = [l.position.clone(), l.color.getHex(), l.intensity, l.distance]; }
    this.root.add(yardDecor(W, D, H));
    const dust = makeMotes(L, gfx.motes, { box: [26, 6.5, 20], fixed: new THREE.Vector3(0, 3.4, 0) });
    if (dust) { this.root.add(dust); this.game.env.add(dust); }

    // the clutter against the workshop walls is solid too
    for (const [x0, x1, z0, z1, h] of [[-13.3, -10.3, 8.4, 10.3, 1.6], [10.8, 13.4, 7.8, 10.6, 1.5], [12.5, 13.7, 6.4, 7.6, 2.9], [-13.6, -12.6, -0.2, 1.4, 1.7], [8.9, 10, 9.4, 10.6, 1.5]]) this.addBox(x0, x1, z0, z1, h);
    buildEstate(this, L); buildFair(this);

    // stations (indestructible vendor stations)
    const station = (kind, x, z, rotY, label, action, r = 1.6) => {
      const m = kind === 'pod' ? buildScenery('wake_lantern') : stationModel(kind); m.position.set(x, 0, z); m.rotation.y = rotY; this.root.add(m);
      this.addCollider(x, z, r, 4, null, 0);
      this.interactables.push({ id: 'st_' + kind, kind: 'station', action, label, pos: new THREE.Vector3(x, 0, z), radius: r + 2.2, enabled: true });
      return m;
    };
    station('workbench', -11.6, -4, Math.PI / 2, 'Workbench — Upgrades', 'upgrades', 1.7);
    station('armory', -11.8, 5, Math.PI / 2, 'Armory — Inventory & Stash', 'inventory', 1.6);
    station('pod', 11.4, -4, -Math.PI / 2, 'Wake Lantern — Characters', 'characters', 1.3);
    station('terminal', 11.6, 5, -Math.PI / 2, 'Signal Desk — Multiplayer', 'coop', 1.4);
    station('console', 5.2, -8.6, 0, 'Rift Console — Missions', 'missions', 1.1);
    const skiff = buildScenery('skiff'); skiff.position.set(-4.5, 0, 2.5); skiff.rotation.y = 0.5; this.root.add(skiff);
    this.addCollider(-4.5, 2.5, 2.2, 3, null, 0);
    for (const [x, z] of [[-7, -10.2], [7, -10.2]]) { const s = stationModel('shelf'); s.position.set(x, 0, z); this.root.add(s); this.addBox(x - 1.6, x + 1.6, -10.8, -9.7, 4); }
    const stores = buildScenery('crate'); stores.position.set(-12.7, 0, -9.6); stores.rotation.y = 0.2; this.root.add(stores);
    for (const [x, z, r] of [[-7, 14, 1.57], [7, 14, -1.57], [-7, 23, 1.57], [7, 23, -1.57], [-7, 32, 1.57], [7, 32, -1.57]]) { const l = buildScenery('lamppost'); l.position.set(x, 0, z); l.rotation.y = r; this.root.add(l); this.addCollider(x, z, 0.3, 4, null, 0); }

    // hub portal (opens when a mission is selected)
    const portal = makePortal(2.1);
    portal.position.set(0, 0, -9.2);
    portal.userData.mat.uniforms.open.value = 0;
    portal.visible = false;
    this.root.add(portal);
    this.hubPortal = { group: portal, pos: portal.position.clone(), open: false };
    this.portals.push(portal);
    this.interactables.push({ id: 'hubportal', kind: 'hubportal', label: 'Enter the Rift', pos: new THREE.Vector3(0, 0, -8.6), radius: 2.6, enabled: false });

    indexYard(this); this._home = false; this.spawn.set(0, 0, 4);
    this.podPos = new THREE.Vector3(9.4, 0, -4);
  }
  setHubPortalOpen(open) {
    if (!this.hubPortal) return;
    this.hubPortal.open = open;
    this.hubPortal.group.visible = true;
    const it = this.interactables.find((i) => i.id === 'hubportal');
    if (it) it.enabled = open;
  }

  /* ---------------- procedural dimension ---------------- */
  loadDimension(dimId, seed, opts = {}) {
    this.clear();
    this.kind = 'dimension';
    this.dim = DIMENSIONS[dimId] || DIMENSIONS.mire;
    this.seed = seed | 0;
    this.edge = 138;
    const d = this.dim;
    const rng = makeRng(seed);
    const L = this.look = LOOKS[d.id] || LOOKS.ashfall;
    this.game.setAtmosphere(L);
    this.root.add(makeSky(L), makeSkyline(L, seed));

    // distant planets
    d.planets.forEach((c, i) => {
      const a = rng() * TAU, r = 380 + i * 40, size = 30 + rng() * 40, hi = rng(); // (three draws, so map layouts stay identical to earlier versions)
      // the first one hangs in the opening view, opposite the sun
      const az = i === 0 ? L.sun[0] + (L.sun[0] > 0 ? -1.05 : 1.05) + (a / TAU - 0.5) * 0.3 : a;
      const pl = makePlanet(c, L, size * (i === 0 ? 1.15 : 0.75), i === 0);
      pl.position.set(Math.sin(az) * r * 1.6, 150 + hi * 140, -Math.cos(az) * r * 1.6);
      this.root.add(pl); this.skyFollow.push({ o: pl, off: pl.position.clone() });
    });

    // points of interest (flattened zones)
    const zones = [];
    zones.push({ x: 0, z: 0, r: 13, kind: 'spawn' });
    const campCount = Math.min(5, 3 + Math.floor((opts.depth || 1) / 3));
    const baseAngle = rng() * TAU;
    for (let i = 0; i < campCount; i++) {
      const a = baseAngle + (i / campCount) * TAU * 0.78 + rng.range(-0.25, 0.25);
      const r = rng.range(48, 92);
      zones.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, r: 11, kind: 'camp' });
    }
    const bossA = baseAngle + TAU * 0.89;
    zones.push({ x: Math.cos(bossA) * 98, z: Math.sin(bossA) * 98, r: 28, kind: 'boss' });
    for (const zn of zones) { zn.h = this.rawHeight(zn.x, zn.z); }
    this.flatZones = zones;

    // terrain mesh
    const size = 360, seg = 210;
    const tg = new THREE.PlaneGeometry(size, size, seg, seg);
    tg.rotateX(-Math.PI / 2);
    const tp = tg.attributes.position;
    const colors = new Float32Array(tp.count * 3), trail = new Float32Array(tp.count), heights = new Float32Array(tp.count), density = new Float32Array(tp.count);
    const [cLow, cMid, cHigh] = L.ground.map((c) => new THREE.Color(c));
    const tmp = new THREE.Color();
    // worn trails link the spawn, every camp and the arena, so the landscape itself leads the player on
    const hubZ = zones[0], camps = zones.filter((q) => q.kind === 'camp'), bossZ = zones.find((q) => q.kind === 'boss');
    const paths = [...camps.map((c) => [hubZ, c]), ...camps.slice(1).map((c, i) => [camps[i], c]), [camps[camps.length - 1], bossZ], [hubZ, bossZ]];
    const trailAt = (x, z) => {
      const wx = x + noise2(x * 0.045, z * 0.045, this.seed + 21) * 9, wz = z + noise2(x * 0.045 + 40, z * 0.045, this.seed + 22) * 9; let best = 99;
      for (const [p, q] of paths) { const dx = q.x - p.x, dz = q.z - p.z, t = clamp(((wx - p.x) * dx + (wz - p.z) * dz) / (dx * dx + dz * dz), 0, 1); best = Math.min(best, Math.hypot(wx - p.x - dx * t, wz - p.z - dz * t)); }
      return 1 - smoothstep(1.4, 4.6, best);
    };
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), z = tp.getZ(i), rad = Math.sqrt(x * x + z * z);
      let h = this.heightAt(x, z);
      heights[i] = h;
      // beyond the playable edge the smooth bowl becomes broken cliffs with gaps, so the far skyline shows through
      if (rad > this.edge + 5) {
        const k = smoothstep(this.edge + 5, this.edge + 34, rad), ridge = 1 - Math.abs(noise2(x * 0.021, z * 0.021, this.seed + 31)), big = noise2(x * 0.0085, z * 0.0085, this.seed + 32) * 0.5 + 0.5;
        const base = this.rawHeight(x, z) + Math.pow(Math.min(rad, this.edge + 5) - this.edge, 1.45) * 0.45;
        h = base + k * (ridge * ridge * 34 * big + big * 20 - 3 + noise2(x * 0.09, z * 0.09, this.seed + 33) * 3) + smoothstep(this.edge + 5, this.edge + 14, rad) * 5;
        h = lerp(h, -14, smoothstep(168, 180, Math.max(Math.abs(x), Math.abs(z))));
      }
      tp.setY(i, h);
      const n = noise2(x * 0.08, z * 0.08, this.seed + 3) * 0.5 + 0.5;
      const k = clamp((h + d.amp) / (d.amp * 2.2 + 1), 0, 1);
      if (k < 0.5) tmp.copy(cLow).lerp(cMid, k * 2); else tmp.copy(cMid).lerp(cHigh, (k - 0.5) * 2);
      tmp.lerp(cMid, n * 0.25);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
      let tr = rad < this.edge + 8 ? trailAt(x, z) : 0, clear = 0;
      for (const zn of zones) { const dist = Math.hypot(x - zn.x, z - zn.z); const zr = zn.kind === 'spawn' ? 5 : zn.r, inZ = 1 - smoothstep(zr - 3, zr + 4, dist); clear = Math.max(clear, inZ); if (zn.kind !== 'spawn') tr = Math.max(tr, inZ * 0.62); }
      trail[i] = tr;
      density[i] = Math.max(0, 1 - tr * 1.5) * (1 - clear) * (rad < this.edge + 12 ? 1 : 0);
    }
    tg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    tg.setAttribute('aTrail', new THREE.BufferAttribute(trail, 1));
    tg.computeVertexNormals();
    // no plants on steep ground
    const tn = tg.attributes.normal;
    for (let i = 0; i < tp.count; i++) density[i] *= smoothstep(0.72, 0.9, tn.getY(i));
    const terrain = new THREE.Mesh(tg, terrainMaterial(L, { zones: zones.filter((q) => q.kind !== 'spawn') }));
    terrain.receiveShadow = true; terrain.name = 'terrain';
    this.root.add(terrain);
    // plains that run on to the horizon below the skyline
    const plain = new THREE.Mesh(new THREE.RingGeometry(150, 900, 64, 3), terrainMaterial(L, { vertexColors: false, color: L.ground[1], trail: false }));
    plain.rotation.x = -Math.PI / 2; plain.position.y = -12; this.root.add(plain);
    this.field = makeField(size, seg + 1, heights, density);
    const grass = makeGrass(L, this.field, gfx.grass);
    if (grass) { this.root.add(grass); this.game.env.add(grass); }
    const motes = makeMotes(L, gfx.motes);
    if (motes) { this.root.add(motes); this.game.env.add(motes); }

    // indestructible structures (main buildings / landmarks)
    let propId = 0;
    const place = (type, x, z, rotY, variant) => {
      const def = PROP_TYPES[type];
      const pal = { ...(d.palette[type] || {}), key: d.id };
      const made = SCULPTED[type], mesh = made ? buildScenery(type) : buildProp(type, variant, pal);
      const y = this.heightAt(x, z);
      mesh.position.set(x, y - 0.05, z); mesh.rotation.y = rotY;
      this.root.add(mesh);
      const prop = {
        id: propId++, type, mesh, pos: new THREE.Vector3(x, y, z), radius: def.r, height: def.h,
        isDestructible: !!def.isDestructible, hp: def.hp || Infinity, maxHp: def.hp || Infinity, alive: true,
        colors: made || [pal.c1 ?? 0x8a6a4a, pal.c2 ?? 0x5a4a3a, pal.glow ?? 0xffb040], drops: def.drops, quest: !!def.quest, wobble: 0,
      };
      prop.collider = this.addCollider(x, z, def.r, def.h, prop, y - 0.5);
      this.props.push(prop);
      return prop;
    };
    const okSpot = (x, z, r, pad = 2) => {
      if (Math.hypot(x, z) > this.edge - 6) return false;
      for (const zn of zones) if (Math.hypot(x - zn.x, z - zn.z) < zn.r + r + 3) return false;
      for (const c of this.colliders) if (Math.hypot(x - c.x, z - c.z) < c.r + r + pad) return false;
      return true;
    };
    for (const [type, count0] of d.structures) {
      const count = Math.ceil(count0 * 1.6);
      for (let i = 0, tries = 0; i < count && tries < 400; tries++) {
        const a = rng() * TAU, r = rng.range(24, this.edge - 10);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!okSpot(x, z, PROP_TYPES[type].r, 6)) continue;
        place(type, x, z, rng() * TAU, i); i++;
      }
    }
    // destructible props
    const propCount = 140 + (opts.depth || 1) * 4;
    const weights = d.props;
    for (let i = 0, tries = 0; i < propCount && tries < 2000; tries++) {
      const a = rng() * TAU, r = rng.range(15, this.edge - 6);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const type = rng.weighted(weights);
      if (!okSpot(x, z, PROP_TYPES[type].r)) continue;
      place(type, x, z, rng() * TAU, i % 6); i++;
    }
    // scattered clusters of scenery so the wasteland never feels empty
    for (let k = 0, ctries = 0; k < 16 && ctries < 200; ctries++) {
      const a = rng() * TAU, r = rng.range(20, this.edge - 14);
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      if (!okSpot(cx, cz, 2, 4)) continue;
      const n = 4 + Math.floor(rng() * 5);
      for (let j = 0, tr = 0; j < n && tr < 40; tr++) {
        const aa = rng() * TAU, rr = 1.5 + rng() * 6;
        const x = cx + Math.cos(aa) * rr, z = cz + Math.sin(aa) * rr;
        const type = rng.weighted(weights);
        if (!okSpot(x, z, PROP_TYPES[type].r, 1)) continue;
        place(type, x, z, rng() * TAU, (k + j) % 6); j++;
      }
      k++;
    }
    // camps: ring of barricades/crates (enemy barricades)
    zones.filter((z) => z.kind === 'camp').forEach((zn, ci) => {
      const camp = { id: ci, pos: new THREE.Vector3(zn.x, zn.h, zn.z), radius: zn.r + 6, state: 'idle', wave: 0, waves: 2 + Math.floor((opts.depth || 1) / 4), cell: null };
      const n = 5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rng.range(-0.2, 0.2);
        const x = zn.x + Math.cos(a) * (zn.r + 1.5), z = zn.z + Math.sin(a) * (zn.r + 1.5);
        place(i % 2 ? 'barricade' : 'crate', x, z, -a + Math.PI / 2, i);
      }
      // banner
      const banner = buildStatic('banner_' + d.id, (p) => {
        p.add(G.cyl(0.08, 0.1, 5, 16), 0x3a3a3a, { pos: [0, 2.5, 0] });
        p.add(G.roundBox(1.6, 1.0, 0.06, 0.04), 0xc23b3b, { pos: [0.85, 4.3, 0] });
        p.glowAdd(G.sphere(0.18, 16, 12), 0xffd040, { pos: [0, 5.1, 0] });
      });
      banner.position.set(zn.x, zn.h, zn.z); this.root.add(banner);
      this.addCollider(zn.x, zn.z, 0.3, 5, null, zn.h);
      this.camps.push(camp);
    });
    const bz = zones.find((z) => z.kind === 'boss');
    this.bossArena = { pos: new THREE.Vector3(bz.x, bz.h, bz.z), radius: bz.r, triggered: false };
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      place(d.id === 'nullspire' ? 'pillar' : (d.structures[0][0] === 'tower' ? 'pillar' : 'pillar'), bz.x + Math.cos(a) * (bz.r + 3.5), bz.z + Math.sin(a) * (bz.r + 3.5), a, i);
    }
    // carve entrances: remove two pillars facing spawn
    const toSpawn = Math.atan2(-bz.z, -bz.x);
    for (const p of this.props.slice(-10)) {
      const a = Math.atan2(p.pos.z - bz.z, p.pos.x - bz.x);
      if (Math.abs(((a - toSpawn + Math.PI * 3) % TAU) - Math.PI) < 0.5) { this.root.remove(p.mesh); p.alive = false; p.collider.alive = false; }
    }

    // nullspire: captured-ally cells at camps (quest props, indestructible)
    if (opts.cells && opts.cells.length) {
      opts.cells.forEach((allyId, i) => {
        const camp = this.camps[i % this.camps.length];
        const cx = camp.pos.x, cz = camp.pos.z;
        const cellProp = place('cell', cx + 3, cz, 0, i);
        const ally = buildCharacter(allyId);
        ally.root.position.set(cx + 3, cellProp.pos.y + 0.3, cz);
        ally.root.rotation.y = Math.atan2(-cx, -cz);
        this.root.add(ally.root);
        const cell = { id: i, allyId, prop: cellProp, rig: ally, freed: false, camp };
        camp.cell = cell;
        this.cells.push(cell);
        this.interactables.push({ id: 'cell' + i, kind: 'cell', cell, label: 'Free captive', pos: cellProp.pos.clone(), radius: 3.6, enabled: false });
      });
    }

    // loot chests
    const chestCount = 9 + Math.min(6, opts.depth || 1);
    for (let i = 0, tries = 0; i < chestCount && tries < 600; tries++) {
      const a = rng() * TAU, r = rng.range(18, this.edge - 12);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!okSpot(x, z, 1.2)) continue;
      this.addChest(new THREE.Vector3(x, this.heightAt(x, z), z), rng() * TAU, i < 2 ? 1 : 0); i++;
    }

    // flora & grass (instanced, decorative)
    this.scatterFlora(rng, zones);

    // arrival portal
    const arrival = makePortal(2.0);
    arrival.position.set(-4.6, this.heightAt(-4.6, 2.5), 2.5);
    arrival.rotation.y = Math.PI / 2; // beside the spawn, so it never blocks the opening view
    this.root.add(arrival); this.portals.push(arrival);
    this.spawn.set(0, this.heightAt(0, 2), 2);
  }

  /**
   * Instanced glowing flora + grass, split into a grid of chunks so each chunk
   * is frustum-culled and distance-culled past the fog (huge GPU saving).
   */
  scatterFlora(rng, zones) {
    const d = this.dim;
    const plantGeo = withDetail(0.6, () => buildProp('flora', 0, { ...d.flora, key: d.id })).userData.solid.geometry;
    const grassGeo = buildProp('grass', 0, { c1: (this.look.grass?.tip ?? d.grass), key: d.id }).userData.solid.geometry;
    const bulbGeo = G.sphere(0.17, 14, 10);
    const plantMat = toonMaterial({ vertexColors: true }), grassMat = toonMaterial({ vertexColors: true }), bulbMat = new THREE.MeshBasicMaterial({});
    const count = 520, gcount = 1300, N = 5, size = (this.edge * 2) / N;
    const chunkOf = (x, z) => clamp(Math.floor((x + this.edge) / size), 0, N - 1) + clamp(Math.floor((z + this.edge) / size), 0, N - 1) * N;
    const buckets = Array.from({ length: N * N }, () => ({ plants: [], grass: [] }));
    const dm = new THREE.Object3D();
    let pi = 0, gi = 0;
    for (let tries = 0; tries < 6000 && (pi < count || gi < gcount); tries++) {
      const a = rng() * TAU, r = Math.sqrt(rng()) * (this.edge - 4);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      let bad = false;
      for (const zn of zones) if (Math.hypot(x - zn.x, z - zn.z) < zn.r) { bad = true; break; }
      if (bad) continue;
      const y = this.heightAt(x, z);
      const sc = rng.range(0.7, 1.6), rot = rng() * TAU;
      const b = buckets[chunkOf(x, z)];
      if (pi < count && rng() < 0.32) { b.plants.push({ x, y, z, sc, rot, bs: sc * rng.range(0.8, 1.3), glow: rng.pick(d.flora.glow) }); pi++; }
      else if (gi < gcount) { b.grass.push({ x, y, z, sc, rot }); gi++; }
    }
    this.floraChunks = [];
    const col = new THREE.Color();
    buckets.forEach((b, i) => {
      if (!b.plants.length && !b.grass.length) return;
      const cx = -this.edge + (i % N + 0.5) * size, cz = -this.edge + (Math.floor(i / N) + 0.5) * size;
      const meshes = [];
      if (b.plants.length) {
        const plants = new THREE.InstancedMesh(plantGeo, plantMat, b.plants.length);
        const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, b.plants.length);
        b.plants.forEach((q, k) => {
          dm.position.set(q.x, q.y - 0.05, q.z); dm.rotation.set(0, q.rot, 0); dm.scale.setScalar(q.sc); dm.updateMatrix(); plants.setMatrixAt(k, dm.matrix);
          dm.position.y += 1.1 * q.sc; dm.scale.setScalar(q.bs); dm.updateMatrix(); bulbs.setMatrixAt(k, dm.matrix);
          bulbs.setColorAt(k, col.set(q.glow));
        });
        addOutline(plants);
        meshes.push(plants, bulbs);
      }
      if (b.grass.length && (!gfx.grass || !this.look.grass)) {
        const grass = new THREE.InstancedMesh(grassGeo, grassMat, b.grass.length);
        b.grass.forEach((q, k) => { dm.position.set(q.x, q.y - 0.05, q.z); dm.rotation.set(0, q.rot, 0); dm.scale.setScalar(q.sc); dm.updateMatrix(); grass.setMatrixAt(k, dm.matrix); });
        meshes.push(grass);
      }
      for (const m of meshes) {
        m.receiveShadow = true; m.computeBoundingSphere(); m.frustumCulled = true;
        for (const c of m.children) { c.boundingSphere = m.boundingSphere; c.frustumCulled = true; }
        this.root.add(m);
      }
      this.floraChunks.push({ x: cx, z: cz, r: size * 0.75, meshes });
    });
  }
  /** Hide flora chunks hidden by fog (called every frame). */
  cullFlora(cam) {
    if (!cam) return;
    for (const f of this.skyFollow) f.o.position.copy(f.off).add(cam.position); // infinitely distant: never shifts as you walk
    if (!this.floraChunks) return;
    const far = 236;
    for (const c of this.floraChunks) {
      const away = Math.hypot(cam.position.x - c.x, cam.position.z - c.z) - c.r, vis = away < far;
      for (const m of c.meshes) { m.visible = vis; for (const k of m.children) if (k.userData.outline) k.visible = away < gfx.outlineFar * 0.6; } // no ink on distant plants
    }
    for (const p of this.props) {
      if (!p.alive) continue;
      const dist = Math.hypot(cam.position.x - p.pos.x, cam.position.z - p.pos.z) - p.radius * 2;
      p.mesh.visible = dist < far;
      // ink outlines are invisible at range: skipping them halves the triangles of distant scenery
      if (p.mesh.userData.setLod) { const l = lodFor(dist, 1.5); if (l !== p.lod) { p.lod = l; p.mesh.userData.setLod(l); } }
      const ink = p.ink ??= p.mesh.userData.solid?.children.find((c) => c.userData.outline) || false;
      if (ink) ink.visible = dist < gfx.outlineFar;
    }
  }

  /* ---------------- chests & interactables ---------------- */
  addChest(pos, rotY = 0, bonus = 0) {
    const group = new THREE.Group();
    group.add(buildScenery('chest'));
    const lid = buildScenery('chest_lid');
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.70, -0.42);
    lid.position.set(0, 0, 0.42);
    lidPivot.add(lid);
    group.add(lidPivot);
    group.position.copy(pos); group.rotation.y = rotY;
    this.root.add(group);
    const chest = { id: this.chests.length, pos: pos.clone(), group, lidPivot, opened: false, openT: 0, bonus };
    this.chests.push(chest);
    this.addCollider(pos.x, pos.z, 0.8, 1, null, pos.y - 0.3);
    this.interactables.push({ id: 'chest' + chest.id, kind: 'chest', chest, label: bonus ? 'Open Rare Chest' : 'Open Loot Chest', pos: pos.clone(), radius: 2.4, enabled: true });
    return chest;
  }
  openChestVisual(chest) {
    if (chest.opened) return;
    chest.opened = true;
    const it = this.interactables.find((i) => i.chest === chest);
    if (it) it.enabled = false;
    this.game.fx.burst(chest.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffb040, 26, 7);
    this.game.fx.sparks(chest.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffe060, 14, 6);
  }
  openExitPortal(pos) {
    if (this.exitPortal) return this.exitPortal;
    const p = makePortal(2.4);
    p.position.copy(pos); p.position.y = this.heightAt(pos.x, pos.z);
    p.userData.mat.uniforms.open.value = 0;
    this.root.add(p); this.portals.push(p);
    this.exitPortal = { group: p, pos: p.position.clone() };
    this.interactables.push({ id: 'exitportal', kind: 'exitportal', label: 'Enter the Rift — Go Deeper', pos: p.position.clone(), radius: 3.2, enabled: true });
    this.interactables.push({ id: 'homeportal', kind: 'homeportal', label: 'Way Home — Bank Loot', pos: p.position.clone().add(new THREE.Vector3(5, 0, 0)), radius: 2.6, enabled: true });
    const home = makePortal(1.5, 0x40e0ff, 0x0a3a6a);
    home.position.copy(p.position).add(new THREE.Vector3(5, 0, 0)); home.position.y = this.heightAt(home.position.x, home.position.z);
    this.root.add(home); this.portals.push(home);
    this.game.fx.burst(p.position.clone().add(new THREE.Vector3(0, 2.4, 0)), RIFT, 40, 10);
    return this.exitPortal;
  }

  /* ---------------- selective destruction ---------------- */
  propsInRadius(pos, r) {
    const out = [];
    for (const p of this.props) {
      if (!p.alive) continue;
      const dx = p.pos.x - pos.x, dz = p.pos.z - pos.z;
      if (dx * dx + dz * dz < (r + p.radius) * (r + p.radius)) out.push(p);
    }
    return out;
  }
  propById(id) { return this.props.find((p) => p.id === id); }
  /** Damage a prop. Indestructible props (buildings, quest props, terrain) only spark. */
  damageProp(prop, amount, hitPos, byLocal = true) {
    if (!prop || !prop.alive) return false;
    const fxPos = hitPos || prop.pos.clone().add(new THREE.Vector3(0, 1, 0));
    if (!prop.isDestructible) { this.game.fx.sparks(fxPos, 0xffffff, 4, 4); return false; }
    prop.hp -= amount;
    prop.wobble = 0.25;
    this.game.fx.sparks(fxPos, prop.colors[2], 3, 5);
    if (prop.hp <= 0) { this.breakProp(prop, byLocal); return true; }
    return false;
  }
  breakProp(prop, byLocal = true) {
    if (!prop.alive) return;
    prop.alive = false;
    prop.collider.alive = false;
    this.root.remove(prop.mesh);
    const c = prop.pos.clone().add(new THREE.Vector3(0, Math.min(1.5, prop.height * 0.4), 0));
    this.game.fx.shatter(c, prop.colors, 18 + Math.floor(prop.radius * 6), 7);
    this.game.fx.smoke(prop.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 6, 0xd8d0c0, 0.9);
    this.game.audio.play('shatter', { pos: prop.pos, type: prop.type });
    this.dropLoot(prop.pos, prop.drops);
    this.game.onPropBroken(prop, byLocal);
  }

  /* ---------------- pickups ---------------- */
  dropLoot(pos, drops, luck = null) {
    if (!drops) return;
    const L = luck ?? (this.game.localPlayer ? this.game.localPlayer.stats.luck : 1);
    if (drops.glints) {
      const amt = Math.round(lerp(drops.glints[0], drops.glints[1], Math.random()) * (0.8 + L * 0.2) * 1.5);
      const coins = Math.min(6, Math.ceil(amt / 4));
      for (let i = 0; i < coins; i++) this.spawnPickup('glints', pos, Math.ceil(amt / coins));
    }
    if (drops.parts && Math.random() < drops.parts * L) {
      const n = drops.partsMax ? 1 + Math.floor(Math.random() * drops.partsMax) : 1;
      for (let i = 0; i < n; i++) this.spawnPickup('parts', pos, 1);
    }
    if (drops.health && Math.random() < drops.health * (0.8 + L * 0.2)) this.spawnPickup('health', pos, 20);
    if (drops.starseed) this.spawnPickup('starseed', pos, drops.starseed);
  }
  spawnPickup(kind, pos, amount) {
    const type = { parts: 'part', health: 'healthorb', keycard: this.game.run.chapter > 4 ? 'postmark' : '' }[kind], mesh = type ? buildProp(type) : buildScenery({ starseed: 'starseed', keycard: 'key' }[kind] || 'glint');
    const p = pos.clone(); p.y = Math.max(p.y, this.heightAt(p.x, p.z)) + 0.8;
    mesh.position.copy(p);
    if (kind === 'starseed' || kind === 'keycard') mesh.scale.setScalar(1.6);
    this.root.add(mesh);
    const ang = Math.random() * TAU;
    const pk = { id: _nextPickupId++, kind, amount, mesh, pos: p, vel: new THREE.Vector3(Math.cos(ang) * 3.5, 6 + Math.random() * 3, Math.sin(ang) * 3.5), t: 0, settled: false };
    this.pickups.push(pk);
    return pk;
  }

  /* ---------------- per-frame ---------------- */
  update(dt) {
    SHARED_TIME.value += dt;
    this.cullFlora(this.game.camera);
    if (this.estate) { updateEstate(this, dt, SHARED_TIME.value); this.lightRooms(); }
    // portals
    for (const p of this.portals) {
      const u = p.userData.mat.uniforms;
      const target = (this.hubPortal && p === this.hubPortal.group) ? (this.hubPortal.open ? 1 : 0) : 1;
      u.open.value = lerp(u.open.value, target, 1 - Math.exp(-4 * dt));
      p.userData.rim.visible = u.open.value > 0.05;
      p.userData.rim.scale.setScalar(p.userData.radius * 1.02 * u.open.value + 0.001);
      if (u.open.value > 0.5 && Math.random() < dt * 14) {
        const a = Math.random() * TAU, r = p.userData.radius;
        const v = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r + r + 0.2, 0).applyEuler(p.rotation).add(p.position);
        this.game.fx.emit('glow', { pos: v, vel: new THREE.Vector3(0, 1, 0), life: 0.7, size: 0.10, color: 0xffcf86, drag: 1, stretch: 0.1 });
      }
    }
    // prop hit wobble
    for (const p of this.props) {
      if (p.wobble > 0) { p.wobble -= dt; const k = Math.max(0, p.wobble) * 4; p.mesh.scale.set(1 + Math.sin(p.wobble * 60) * 0.05 * k, 1 - Math.sin(p.wobble * 60) * 0.04 * k, 1 + Math.sin(p.wobble * 60) * 0.05 * k); }
    }
    // chest lids
    for (const c of this.chests) {
      if (c.opened && c.openT < 1) { c.openT = Math.min(1, c.openT + dt * 2.5); c.lidPivot.rotation.x = -1.9 * (1 - Math.pow(1 - c.openT, 3)); }
    }
    // cells: captive allies idle bob
    for (const cell of this.cells) {
      if (!cell.freed) blinkRig(cell.rig, SHARED_TIME.value, cell.id + 1);
      if (!cell.freed) { cell.rig.bones.armL.rotation.z = 2.6 + Math.sin(SHARED_TIME.value * 3) * 0.2; cell.rig.bones.armR.rotation.z = -2.6 - Math.sin(SHARED_TIME.value * 3) * 0.2; }
    }
    // pickups
    const lp = this.game.localPlayer;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.t += dt;
      const ground = this.heightAt(pk.pos.x, pk.pos.z) + 0.5;
      let magnet = false;
      if (lp && lp.canAct && pk.t > 0.5) {
        const dx = lp.pos.x - pk.pos.x, dy = lp.pos.y + 1 - pk.pos.y, dz = lp.pos.z - pk.pos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const mr = 5 + (lp.stats.luck - 1) * 2 + this.game.fun.petRadius();
        if (dist < 1.2) {
          this.root.remove(pk.mesh); this.pickups.splice(i, 1);
          this.game.onPickup(pk.kind, pk.amount, pk.pos);
          continue;
        }
        if (dist < mr) { magnet = true; const sp = 16 * (1 - dist / mr) + 6; pk.vel.set(dx / dist * sp, dy / dist * sp, dz / dist * sp); }
      }
      if (!magnet) {
        pk.vel.y -= 20 * dt;
        if (pk.pos.y <= ground) { pk.pos.y = ground; pk.vel.y = Math.abs(pk.vel.y) > 2 ? -pk.vel.y * 0.4 : 0; pk.vel.x *= 0.85; pk.vel.z *= 0.85; }
      }
      pk.pos.addScaledVector(pk.vel, dt);
      pk.mesh.position.copy(pk.pos);
      pk.mesh.position.y += Math.sin(pk.t * 4 + pk.id) * 0.12;
      pk.mesh.rotation.y += dt * 3;
      if (pk.t > 90) { this.root.remove(pk.mesh); this.pickups.splice(i, 1); }
    }
  }

  /** The yard's few lamps follow the player: they light the house while someone is home, the workshop otherwise. */
  lightRooms() {
    const p = this.game.localPlayer; if (!p || !this.yardLamps) return;
    const home = p.pos.x < -17.5 && p.pos.x > -50 && p.pos.z > -12 && p.pos.z < 15; if (home === this._home) return; this._home = home;
    this.yardLamps.forEach((l, i) => { const [pos, c, k, d] = l.userData.home, h = HOUSE_LAMPS[i % HOUSE_LAMPS.length]; if (home) { l.position.set(h[0], h[1], h[2]); l.color.setHex(h[3]); l.intensity = i < HOUSE_LAMPS.length ? h[4] : 0; l.distance = 15; } else { l.position.copy(pos); l.color.setHex(c); l.intensity = k; l.distance = d; } });
  }

  /** How far along a line you get before a wall of the yard: 1 = all the way. */
  clearLine(from, to, pad = 0.25) {
    const dx = to.x - from.x, dz = to.z - from.z; let best = 1;
    for (const b of this.boxes) {
      if (b.h < 6) continue; let t0 = 0, t1 = best;
      for (const [o, d, mn, mx] of [[from.x, dx, b.minX - pad, b.maxX + pad], [from.z, dz, b.minZ - pad, b.maxZ + pad]]) {
        if (Math.abs(d) < 1e-6) { if (o < mn || o > mx) { t0 = 2; break; } continue; }
        const a = (mn - o) / d, c = (mx - o) / d; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); if (t0 > t1) { t0 = 2; break; }
      }
      if (t0 < best) best = t0;
    }
    return best;
  }
  /** Keep the camera under the ceiling of the room the player is in, and above the ground. */
  constrainCamera(cam, target) {
    if (this.kind === 'hub') { const room = this.roomAt(target); cam.y = clamp(cam.y, 0.6, room ? room.h - 0.35 : 400); return; }
    const g = this.heightAt(cam.x, cam.z) + 0.6;
    if (cam.y < g) cam.y = g;
  }
}
const HOUSE_LAMPS = [[-38, 3.1, 6, 0xffe2b0, 22], [-25.4, 3.1, 7.4, 0xfff0cc, 16], [-40.5, 3.1, -4, 0xffd0c0, 15], [-27.5, 3.1, -4, 0xffdfae, 16], [-44, 1.2, 4.5, 0xff9a40, 8]];
