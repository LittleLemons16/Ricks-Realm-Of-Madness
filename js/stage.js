// =============================================================================
// stage.js — set dressing: the title screen's alien outcrop and the lived-in
// clutter, pipework and lighting of the garage.
// =============================================================================
import * as THREE from 'three';
import { G, buildStatic, toonMaterial, makeRng, damp, clamp, TAU } from './models.js';
import { gfx, noiseTexture } from './gfx.js';
import { LOOKS, makeSky, makePlanet, makeSkyline, terrainMaterial, makeGrass, makeField, makeMotes, Environment } from './environment.js';

/** Painted wall: block courses below, plaster above, grime where it meets floor and ceiling. */
export function wallMaterial(color = 0xd8c8a8, low = 0x56666c, height = 7) {
  const m = toonMaterial({ color: 0xffffff }), lowC = new THREE.Color(low), hi = new THREE.Color(color);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tNoise: { value: noiseTexture() }, lowC: { value: lowC }, hiC: { value: hi }, wallH: { value: height } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = mat3(modelMatrix) * normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform sampler2D tNoise; uniform vec3 lowC, hiC; uniform float wallH;')
      .replace('#include <color_fragment>', /* glsl */`
        { float u = abs(vWN.x) > 0.5 ? vWP.z : vWP.x, y = vWP.y; vec2 q = vec2(u, y);
          float n = texture2D(tNoise, q * 0.055).g, n2 = texture2D(tNoise, q * vec2(0.21, 0.13)).r, streak = texture2D(tNoise, vec2(u * 0.16, y * 0.018)).g;
          vec2 b = vec2(u / 0.9 + 0.5 * mod(floor(y / 0.42), 2.0), y / 0.42), fb = abs(fract(b) - 0.5), fw = fwidth(b) + 0.0001;
          float mortar = max(smoothstep(0.5 - 0.028 - fw.x, 0.5 - 0.012, fb.x), smoothstep(0.5 - 0.055 - fw.y, 0.5 - 0.02, fb.y)) * (1.0 - smoothstep(0.25, 0.8, max(fw.x, fw.y)));
          float tone = fract(sin(dot(floor(b), vec2(12.98, 78.23))) * 43758.5);
          vec3 lo = lowC * (0.84 + 0.24 * tone + (n2 - 0.5) * 0.35) * (1.0 - 0.45 * mortar), up = hiC * (0.90 + (n - 0.5) * 0.30) * (1.0 - 0.20 * smoothstep(0.52, 0.8, streak));
          float line = smoothstep(2.50, 2.53, y); vec3 c = mix(lo, up, line); c = mix(c, vec3(0.10, 0.11, 0.12), smoothstep(2.46, 2.48, y) * (1.0 - smoothstep(2.60, 2.62, y)));
          c *= mix(0.52, 1.0, smoothstep(0.0, 1.0, y + (n - 0.5) * 0.6)) * mix(0.55, 1.0, smoothstep(0.0, 1.5, wallH - y));
          diffuseColor.rgb = c; }`);
  };
  m.customProgramCacheKey = () => 'garage-wall';
  return m;
}

/** Everything in the garage that is not a station: beams, pipes, crates, cables, lamps, signs. One mesh + one glow mesh. */
export function garageDecor(W, D, H) {
  return buildStatic('garage_decor', (p) => {
    const steel = 0x59646e, dark = 0x2b3239, wood = 0x6b4a30, green = 0x6cff4c, cyan = 0x40e0ff, amber = 0xffb040;
    const rb = (w, h, d, c, pos, rot) => p.add(G.roundBox(w, h, d, Math.min(0.06, w / 3, h / 3, d / 3), 12), c, { pos, rot });
    // ceiling: joists, a duct with hangers, conduit
    for (let i = -3; i <= 3; i++) rb(0.32, 0.46, D * 2, wood, [i * 4, H - 0.24, 0]);
    p.add(G.cyl(0.42, 0.42, W * 2 - 1.2, 20), 0x8c98a2, { pos: [0, H - 0.98, -D + 2.4], rot: [0, 0, Math.PI / 2] });
    for (let i = -5; i <= 5; i++) p.add(G.torus(0.43, 0.035, 6, 24), 0x5d6871, { pos: [i * 2.4, H - 0.98, -D + 2.4], rot: [0, Math.PI / 2, 0] });
    for (const [z, c] of [[-D + 0.55, 0xa8552c], [-D + 0.85, 0x3e5a66]]) p.add(G.cyl(0.09, 0.09, W * 2 - 1, 10), c, { pos: [0, H - 1.65 - (z + D) * 0.4, z], rot: [0, 0, Math.PI / 2] });
    for (const sx of [-1, 1]) { p.add(G.tube([[sx * (W - 0.4), 0.1, -6.8], [sx * (W - 0.4), 3, -6.8], [sx * (W - 0.4), 4.9, -6.4], [sx * (W - 0.4), 5.1, -2], [sx * (W - 0.4), 5.1, 9]], 0.08, 40, 8), steel); p.add(G.tube([[sx * (W - 0.36), 0.1, 8.2], [sx * (W - 0.36), 4.2, 8.2], [sx * (W - 0.36), 4.5, 7.6], [sx * (W - 0.36), 4.5, -5]], 0.05, 40, 8), 0x9a4a2a); }
    // portal bay: heavy ring, feet, coils, warning lamps, cables to the console
    p.add(G.torus(2.75, 0.22, 12, 56), dark, { pos: [0, 2.35, -9.55] }); p.add(G.torus(2.75, 0.09, 8, 56), steel, { pos: [0, 2.35, -9.3] });
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.26, x = Math.cos(a) * 2.75, y = 2.35 + Math.sin(a) * 2.75; if (y < 0.4) continue; p.add(G.roundBox(0.5, 0.3, 0.62, 0.06, 10), i % 3 ? 0x46525c : 0xc7932e, { pos: [x, y, -9.5], rot: [0, 0, a + Math.PI / 2] }); if (i % 3) p.glowAdd(G.roundBox(0.18, 0.07, 0.05, 0.02, 8), green, { pos: [x, y, -9.17], rot: [0, 0, a + Math.PI / 2] }); }
    for (const sx of [-1, 1]) { rb(1.0, 0.75, 1.3, dark, [sx * 2.35, 0.37, -9.5]); p.add(G.cyl(0.26, 0.26, 0.9, 18), 0xa86a30, { pos: [sx * 3.35, 0.45, -9.7] }); for (let k = 0; k < 4; k++) p.add(G.torus(0.28, 0.035, 6, 20), 0x3a2414, { pos: [sx * 3.35, 0.18 + k * 0.18, -9.7], rot: [Math.PI / 2, 0, 0] }); }
    rb(5.4, 0.10, 2.0, 0x39424a, [0, 0.06, -9.1]);
    for (let i = 0; i < 9; i++) p.add(G.roundBox(0.3, 0.02, 0.32, 0.01, 6), i % 2 ? 0x1d2125 : 0xe0b030, { pos: [-2.4 + i * 0.6, 0.12, -8.2] });
    for (const [ox, h] of [[0, 0.05], [0.18, 0.045], [-0.2, 0.05]]) p.add(G.tube([[4.6 + ox, h, -8.7], [3.9 + ox, h, -7.7 + ox], [3.1, h, -8.2 + ox], [2.5, 0.2, -9.0]], 0.055, 26, 7), ox ? 0x1c2024 : 0x2f6a2c);
    // console desk monitors
    for (const [x, y, r] of [[6.9, 3.4, -0.18], [8.5, 3.55, -0.3], [6.95, 4.7, -0.18], [8.55, 4.75, -0.3]]) { p.add(G.roundBox(1.45, 1.0, 0.16, 0.05, 12), dark, { pos: [x, y, -10.45], rot: [0.12, r, 0] }); }
    [[6.9, 3.4, -0.18, cyan], [8.5, 3.55, -0.3, amber], [6.95, 4.7, -0.18, green], [8.55, 4.75, -0.3, 0xff5a7a]].forEach(([x, y, r, c], k) => { for (let j = 0; j < 5; j++) p.glowAdd(G.roundBox(0.18 + ((j * 7 + k * 5) % 6) * 0.16, 0.045, 0.02, 0.01, 6), c, { pos: [x - 0.34 + Math.sin(r) * 0.1 + ((j * 7 + k * 5) % 6) * 0.08, y + 0.32 - j * 0.15, -10.34], rot: [0.12, r, 0] }); });
    // crates, drums, tyres, tool chest
    rb(1.5, 1.3, 1.4, 0x7d5a36, [-12.4, 0.65, 9.2]); rb(1.2, 1.0, 1.1, 0x92693f, [-12.5, 1.8, 9.3], [0, 0.25, 0]); rb(1.1, 0.9, 1.1, 0x86603a, [-10.9, 0.45, 9.6], [0, -0.2, 0]);
    for (const [x, y, z] of [[-12.4, 0.65, 9.2], [-12.5, 1.8, 9.3]]) for (const o of [-0.35, 0.35]) rb(1.56, 0.1, 1.46, 0x5b4024, [x, y + o, z]);
    for (const [x, z, c] of [[12.6, 9.6, 0x3c6f8f], [11.4, 10.0, 0x9a3a30], [12.7, 8.4, 0x55606a]]) { p.add(G.cyl(0.52, 0.52, 1.45, 24), c, { pos: [x, 0.72, z] }); for (const y of [0.1, 0.5, 0.95, 1.4]) p.add(G.torus(0.525, 0.035, 6, 24), 0x22282d, { pos: [x, y, z], rot: [Math.PI / 2, 0, 0] }); }
    for (let i = 0; i < 4; i++) p.add(G.torus(0.46, 0.19, 10, 26), 0x1d2023, { pos: [9.4 + (i % 2) * 0.05, 0.19 + i * 0.36, 10.0], rot: [Math.PI / 2, 0, 0] });
    rb(1.5, 1.5, 0.8, 0xb02f2a, [-13.1, 0.95, 0.6], [0, Math.PI / 2, 0]); for (let i = 0; i < 5; i++) rb(0.04, 0.05, 1.1, 0xd4d9dd, [-12.66, 0.45 + i * 0.27, 0.6]);
    // jars of things that should not be in a garage, on the shelves
    [[-8.2, 3.05, green], [-7.4, 3.05, 0xff6ad8], [-6.4, 3.05, cyan], [6.0, 3.05, amber], [6.9, 3.05, green], [7.9, 3.05, 0xff5a5a]].forEach(([x, y, c]) => { p.glowAdd(G.cyl(0.17, 0.17, 0.42, 16), c, { pos: [x, y + 0.24, -10.2] }); p.add(G.cyl(0.19, 0.19, 0.08, 16), 0x3a3f45, { pos: [x, y + 0.49, -10.2] }); });
    // wall: whiteboard with a plan, notes, a neon portal sign, a clock
    rb(3.4, 2.0, 0.1, 0xb8c0c4, [-13.7, 4.4, 5.0], [0, Math.PI / 2, 0]); rb(3.2, 1.8, 0.1, 0xf2f5f4, [-13.66, 4.4, 5.0], [0, Math.PI / 2, 0]);
    const mark = (z, y, w, h, c) => p.add(G.roundBox(0.02, h, w, 0.008, 6), c, { pos: [-13.59, y, z] });
    for (let i = 0; i < 4; i++) mark(5.9 - i * 0.05, 4.95 - i * 0.19, 0.7 + (i % 3) * 0.2, 0.03, 0x2c4b9c); p.add(G.torus(0.42, 0.018, 5, 30), 0x2b8a3a, { pos: [-13.59, 4.35, 4.5], rot: [0, Math.PI / 2, 0] }); p.add(G.torus(0.22, 0.016, 5, 24), 0x2b8a3a, { pos: [-13.59, 4.35, 4.5], rot: [0, Math.PI / 2, 0] }); mark(5.3, 4.02, 0.8, 0.025, 0xb0302c); mark(4.2, 3.75, 0.9, 0.025, 0x2c4b9c);
    [[3.6, 0xffe26a], [3.25, 0xff9ac2], [2.9, 0x9be0ff]].forEach(([z, c], i) => rb(0.02, 0.28, 0.28, c, [-13.76, 4.9 - i * 0.33, z], [0.06 * i, 0, 0]));
    p.glowAdd(G.torus(0.95, 0.045, 8, 48), green, { pos: [13.72, 5.0, 0.8], rot: [0, Math.PI / 2, 0] }); p.glowAdd(G.tube(Array.from({ length: 26 }, (_, i) => { const a = i * 0.52, r = 0.08 + i * 0.027; return [13.72, 5.0 + Math.sin(a) * r, 0.8 + Math.cos(a) * r]; }), 0.035, 70, 6), 0xa8ff8c);
    p.add(G.cyl(0.42, 0.42, 0.08, 28), 0xf0f2f0, { pos: [13.74, 5.2, -7.6], rot: [0, 0, Math.PI / 2] }); p.add(G.torus(0.42, 0.045, 8, 28), dark, { pos: [13.7, 5.2, -7.6], rot: [0, Math.PI / 2, 0] }); rb(0.03, 0.3, 0.035, dark, [13.68, 5.3, -7.6]); rb(0.03, 0.035, 0.22, dark, [13.68, 5.2, -7.5]);
    // server rack beside the terminal
    rb(1.0, 2.9, 1.1, 0x22282e, [13.1, 1.45, 7.0]); for (let i = 0; i < 9; i++) { rb(0.05, 0.2, 0.95, 0x343c44, [12.58, 0.4 + i * 0.29, 7.0]); for (let j = 0; j < 4; j++) p.glowAdd(G.sphere(0.025, 6, 5), [green, cyan, green, amber][(i * 3 + j) % 4], { pos: [12.54, 0.4 + i * 0.29, 6.65 + j * 0.12] }); }
    // work lamps over the bench and the ship
    for (const [x, z] of [[-11.4, -4], [-4.5, 2.5]]) { p.add(G.cyl(0.015, 0.015, 2.1, 6), 0x111417, { pos: [x, H - 1.3, z] }); p.add(G.cone(0.55, 0.42, 26), 0x2d4a3c, { pos: [x, H - 2.4, z] }); p.glowAdd(G.sphere(0.17, 14, 10), 0xffe0a0, { pos: [x, H - 2.6, z] }); }
  });
}
/** Coloured pools of light: work lamps, the portal bay, the cloning pod, the terminal. */
export function garageLights(H) {
  const L = [[-11.2, H - 2.9, -4, 0xffc274, 32, 13], [11.0, 3.0, -4, 0x58ffcf, 26, 11], [-4.5, H - 2.9, 2.5, 0xffd9a0, 15, 12], [0, 3.6, -8, 0x7dff5c, 24, 13], [11.0, 3.4, 5.4, 0x48d6ff, 20, 10]];
  return L.slice(0, gfx.lights > 2 ? 5 : gfx.lights ? 3 : 2).map(([x, y, z, c, i, r]) => { const l = new THREE.PointLight(c, i, r, 1.6); l.position.set(x, y, z); return l; });
}

/* ----------------------------------------------------------------------------
 * Title screen
 * ------------------------------------------------------------------------- */
export class TitleStage {
  constructor(makePortal) {
    const L = this.look = LOOKS.title, s = this.scene = new THREE.Scene(), rng = makeRng(77);
    s.fog = new THREE.Fog(L.fog, L.near, L.far);
    s.add(new THREE.HemisphereLight(L.hemi[0], L.hemi[1], L.hemiI));
    const key = new THREE.DirectionalLight(0xffe0c0, 2.1); key.position.set(4, 5, 7); s.add(key);
    const rim = new THREE.DirectionalLight(0x7dff5c, 3.0); rim.position.set(-3, 3.5, -7); s.add(rim);
    this.glow = new THREE.PointLight(0x7dff5c, 90, 26, 1.5); this.glow.position.set(-1.0, 3.6, -5); s.add(this.glow);
    s.add(makeSky(L), makeSkyline(L, 11));
    this.env = new Environment();
    this.planets = [[0xd08a5a, 62, 190, 118, -330, true], [0x7a6ad8, 15, -150, 190, -330, false]].map(([c, r, x, y, z, ring]) => { const o = makePlanet(c, L, r, ring); o.position.set(x, y, z); s.add(o); return { o, off: new THREE.Vector3(x, y, z) }; });
    // outcrop
    const size = 110, n = 96, geo = new THREE.PlaneGeometry(size, size, n - 1, n - 1); geo.rotateX(-Math.PI / 2);
    const P = geo.attributes.position, hs = new Float32Array(n * n), de = new Float32Array(n * n), H = (x, z) => { const r = Math.hypot(x * 0.8, z); return (Math.sin(x * 0.31 + 1.3) * Math.cos(z * 0.27) * 0.9 + Math.sin(x * 0.11 - z * 0.17) * 1.6) * clamp((r - 3.5) / 9, 0, 1) - Math.max(0, r - 24) * 0.10; };
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), h = H(x, z); P.setY(i, h); hs[i] = h; const path = Math.abs(x + 0.6 + Math.sin(z * 0.3)) < 1.5 ? 0 : 1; de[i] = path * clamp((Math.hypot(x, z) - 1.9) / 1.4, 0, 1); }
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, terrainMaterial(L, { vertexColors: false, color: L.ground[1], trail: false })); ground.receiveShadow = true; s.add(ground);
    const grass = makeGrass(L, makeField(size, n, hs, de), Math.min(gfx.grass, 14000)); if (grass) { s.add(grass); this.env.add(grass); }
    const motes = makeMotes(L, Math.max(gfx.motes, 60), { box: [26, 12, 26], fixed: new THREE.Vector3(0, 4, -3) }); if (motes) { s.add(motes); this.env.add(motes); }
    for (let i = 0; i < 26; i++) { const a = rng() * TAU, r = 6.5 + rng() * 24, x = Math.cos(a) * r, z = Math.sin(a) * r - 3, sc = 0.35 + rng() * 1.5; if (z > 1 && Math.abs(x) < 9) continue; const m = new THREE.Mesh(G.blob(sc, 0.35, i, 1.2, 20, 14), toonMaterial({ color: new THREE.Color(L.ground[0]).lerp(new THREE.Color(L.ground[1]), rng()) })); m.position.set(x, H(x, z) + sc * 0.1, z); m.scale.y = 0.7 + rng() * 1.1; m.rotation.y = rng() * 6; s.add(m); }
    // crystals that catch the portal light
    const cry = buildStatic('title_crystals', (p) => { for (let i = 0; i < 16; i++) { const a = rng() * TAU, r = rng() * 0.8, h = 0.5 + rng() * 1.3; p.glowAdd(G.cone(0.10 + rng() * 0.09, h, 6), i % 3 ? 0x4adf9a : 0x9affd8, { pos: [Math.cos(a) * r, h * 0.4, Math.sin(a) * r], rot: [Math.sin(a) * r * 0.7, 0, -Math.cos(a) * r * 0.7] }); } }, { outline: false });
    for (const [x, z, k] of [[4.6, -3.4, 0.9], [-7.4, -6.5, 1.5], [7.4, -8.5, 1.9], [1.6, -5.6, 0.6]]) { const c = cry.clone(); c.position.set(x, H(x, z) - 0.05, z); c.scale.setScalar(k); c.rotation.y = x; s.add(c); }
    const portal = this.portal = makePortal(4.2); portal.position.set(-0.4, -1.1, -7.5); portal.rotation.y = 0.12; s.add(portal);
    this.cam = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 1400);
    this.pos = null; this.mx = this.my = 0; addEventListener('pointermove', (e) => { this.mx = e.clientX / innerWidth - 0.5; this.my = e.clientY / innerHeight - 0.5; }, { passive: true });
  }
  /** mode 'title': hero right of the menu. 'chars': hero left of the panel. */
  update(dt, t, mode) {
    const c = this.cam, tall = c.aspect < 0.9, side = mode === 'chars' ? 1 : -1, wide = Math.min(1, c.aspect / 1.78);
    const off = tall ? 0 : side * 1.75 * wide * (mode === 'chars' ? 0.95 : 1), dist = tall ? 8.4 : 6.9, up = tall ? -1.45 : 0;
    const want = [off + 0.9 * side * -0.4 + Math.sin(t * 0.13) * 0.25 + this.mx * 0.5, 1.35 + Math.sin(t * 0.17) * 0.08 - this.my * 0.25, dist], look = [off, 1.35 + up, 0];
    if (!this.pos) { this.pos = [...want]; this.pos[2] += 3.5; this.pos[1] += 0.9; this.lk = [...look]; }
    for (let i = 0; i < 3; i++) { this.pos[i] = damp(this.pos[i], want[i], 2.2, dt); this.lk[i] = damp(this.lk[i], look[i], 2.6, dt); }
    c.position.set(...this.pos); c.lookAt(...this.lk);
    for (const p of this.planets) p.o.position.copy(p.off).add(c.position);
    this.glow.intensity = 82 + Math.sin(t * 3.1) * 10 + Math.sin(t * 7.7) * 5;
    this.env.follow(c);
  }
}
