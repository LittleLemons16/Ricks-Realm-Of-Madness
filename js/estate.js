// =============================================================================
// estate.js — the grounds around the Lantern Yard workshop: the house you can
// walk into, the back garden, the pond, the farm side and the street out front.
// =============================================================================
import * as THREE from 'three';
import { G, buildStatic, withDetail, makeRng, TAU } from './models.js';
import { terrainMaterial, makeGrass, makeField } from './environment.js';
import { buildCar, buildScenery } from './cast.js';
import { gfx } from './gfx.js';

export const ESTATE_R = 92;
/** The house: outer walls, and the ceiling height the camera must stay under. */
export const HOUSE = { minX: -46, maxX: -20, minZ: -9, maxZ: 11, h: 4.4 };
const POND = { x: -34, z: -38, r: 11 };
const DOCK = { minX: -36.2, maxX: -33.8, minZ: -34, maxZ: -25, y: 0.35 };
const TRAMPOLINE = { x: -60, z: 6, r: 2.3 };
const FIRE = { x: -6, z: -30 };
const ROAD = { z: 49, w: 10 };

const rb = (p) => (w, h, d, c, pos, rot) => p.add(G.roundBox(w, h, d, Math.min(0.06, w / 3, h / 3, d / 3), 10), c, { pos, rot });
/** Plain box for the many small flat pieces (pickets, planks, books): a tenth of the triangles. */
const sq = (p) => (w, h, d, c, pos, rot) => p.add(new THREE.BoxGeometry(w, h, d), c, { pos, rot });
/** Scenery pieces are baked in place, one mesh per area, so far areas are skipped as a whole. */
const area = (w, key, fn, opts) => { const g = withDetail(gfx.detail < 1 ? 0.34 : 0.55, () => buildStatic('estate_' + key, fn, opts)); w.root.add(g); if (key === 'house_inside') g.userData.hideFar = 16; return g; };

/* ----------------------------------------------------------------------------
 * The house
 * ------------------------------------------------------------------------- */
const OUT = 0xf2dcae, TRIM = 0xfbf6ea, T = 0.36;
const ROOM = { living: 0x7fb8a8, kitchen: 0xf4d27a, bedroom: 0xa99ad8, study: 0xc98a6a };
/**
 * A wall with doors and windows. `axis` is the way it runs, `at` its place on the other axis;
 * sides = colours facing the negative and positive direction. Openings: [from, to, sill, top].
 */
function wall(w, p, axis, at, a, b, sides, holes = []) {
  const box = rb(p), H = HOUSE.h, put = (s, e, lo, hi) => {
    if (e - s < 0.01 || hi - lo < 0.01) return;
    for (const k of [0, 1]) { const o = at + (k ? T / 4 : -T / 4), l = e - s, c = (s + e) / 2, y = (lo + hi) / 2; if (axis === 'x') box(l, hi - lo, T / 2, sides[k], [c, y, o]); else box(T / 2, hi - lo, l, sides[k], [o, y, c]); }
  };
  const solid = (s, e) => { if (e - s > 0.01) axis === 'x' ? w.addBox(s, e, at - T / 2, at + T / 2, 20) : w.addBox(at - T / 2, at + T / 2, s, e, 20); };
  let x = a, from = a;
  for (const [s, e, lo, hi] of holes) {
    put(x, s, 0, H); put(s, e, 0, lo); put(s, e, hi, H); x = e;
    if (lo < 0.1) { solid(from, s); from = e; }
    // frame, and a cross in the windows
    const f = (l, h, u, y) => (axis === 'x' ? box(l, h, T + 0.12, TRIM, [u, y, at]) : box(T + 0.12, h, l, TRIM, [at, y, u]));
    const m = (s + e) / 2; f(0.16, hi - lo, s, (lo + hi) / 2); f(0.16, hi - lo, e, (lo + hi) / 2); f(e - s + 0.32, 0.18, m, hi);
    if (lo > 0.1) { f(e - s + 0.4, 0.16, m, lo); f(0.07, hi - lo, m, (lo + hi) / 2); f(e - s, 0.07, m, (lo + hi) / 2); }
  }
  put(x, b, 0, H); solid(from, b);
}

function house(w) {
  const { minX: x0, maxX: x1, minZ: z0, maxZ: z1, h: H } = HOUSE, midZ = 1, win = (c, l = 1.1) => [c - l, c + l, 1.2, 3.1], R = ROOM;
  // Colliders are needed on every visit, but the drawing is cached: build it once and replay the walls.
  const walls = (p) => {
    wall(w, p, 'x', z1, x0, -30, [R.living, OUT], [win(-42.5), [-37, -34.4, 0, 3.0], win(-32)]); wall(w, p, 'x', z1, -30, x1, [R.kitchen, OUT], [win(-25, 1.5)]);
    wall(w, p, 'x', z0, x0, -35, [OUT, R.bedroom], [win(-41)]); wall(w, p, 'x', z0, -35, x1, [OUT, R.study], [win(-30), win(-24)]);
    wall(w, p, 'z', x0, z0, midZ, [OUT, R.bedroom], [win(-4)]); wall(w, p, 'z', x0, midZ, z1, [OUT, R.living], [win(6)]);
    wall(w, p, 'z', x1, z0, midZ, [R.study, OUT], [win(-4)]); wall(w, p, 'z', x1, midZ, z1, [R.kitchen, OUT], [[5.2, 7.8, 0, 3.0]]);
    wall(w, p, 'x', midZ, x0, -35, [R.bedroom, R.living], [[-42, -39.4, 0, 3.0]]);
    wall(w, p, 'x', midZ, -35, -30, [R.study, R.living], [[-34, -31.4, 0, 3.0]]);
    wall(w, p, 'x', midZ, -30, x1, [R.study, R.kitchen]);
    wall(w, p, 'z', -30, midZ, z1, [R.living, R.kitchen], [[4.6, 7.4, 0, 3.0]]);
    wall(w, p, 'z', -35, z0, midZ, [R.bedroom, R.study]);
  };
  let drawn = false;
  area(w, 'house', (p) => {
    drawn = true; walls(p); const b = rb(p), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b(0.6, H, 0.6, TRIM, [x, H / 2, z]);
    b(W + 0.6, 0.3, D + 0.6, 0xf6efdd, [cx, H + 0.15, cz]);
    // gable roof with rows of tiles, a chimney and an attic window
    const rise = 4.8, half = D / 2 + 1.1, len = Math.hypot(half, rise), a = Math.atan2(rise, half);
    for (const s of [-1, 1]) {
      b(W + 2.2, 0.3, len + 0.2, 0x9c4434, [cx, H + 0.3 + rise / 2, cz + s * half / 2], [s * a, 0, 0]);
      for (let i = 0; i < 9; i++) { const k = (i + 0.5) / 9; b(W + 2.35, 0.14, 0.34, i % 2 ? 0xb8543e : 0xa84a38, [cx, H + 0.36 + rise * (1 - k) + 0.14, cz + s * half * k], [s * a, 0, 0]); }
    }
    b(W + 2.4, 0.4, 0.6, 0x7c3428, [cx, H + rise + 0.5, cz]);
    const tri = new THREE.Shape(); tri.moveTo(-half + 0.9, 0); tri.lineTo(half - 0.9, 0); tri.lineTo(0, rise - 0.35); tri.closePath();
    for (const x of [x0, x1 - 0.3]) { const g = new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false }); p.add(g, OUT, { pos: [x, H + 0.3, cz], rot: [0, Math.PI / 2, 0] }); }
    for (const x of [x0 - 0.05, x1 + 0.05]) { p.add(G.torus(0.85, 0.12, 8, 28), TRIM, { pos: [x, H + 2.2, cz], rot: [0, Math.PI / 2, 0] }); p.glowAdd(G.cyl(0.8, 0.8, 0.06, 28), 0xffe6a0, { pos: [x, H + 2.2, cz], rot: [0, 0, Math.PI / 2] }); }
    b(1.7, 4.6, 1.7, 0xa85a44, [-43.6, H + 3.6, 4.5]); b(2.1, 0.4, 2.1, 0x7c3a2c, [-43.6, H + 6, 4.5]);
    // porch
    b(8, 0.24, 3.2, 0xb98452, [-35.7, 0.05, z1 + 1.7]); b(8.6, 0.24, 3.6, 0x9c4434, [-35.7, 3.6, z1 + 1.8], [0.12, 0, 0]);
    for (const x of [-39.3, -32.1]) { b(0.26, 3.5, 0.26, TRIM, [x, 1.75, z1 + 3.0]); b(0.5, 0.2, 0.5, TRIM, [x, 0.2, z1 + 3.0]); }
    for (const [m, l] of [[-38.4, 1.7], [-33, 1.7]]) { b(l, 0.1, 0.12, TRIM, [m, 1.05, z1 + 3.0]); for (let i = 0; i < 4; i++) b(0.09, 0.8, 0.09, TRIM, [m - l / 2 + 0.2 + i * 0.44, 0.62, z1 + 3.0]); }
    // both doors stand open
    b(0.12, 2.8, 2.3, 0xd2483a, [-37.15, 1.42, z1 + 1.3], [0, 0.12, 0]); p.add(G.sphere(0.09, 12, 9), 0xf2c14e, { pos: [-36.95, 1.35, z1 + 2.2] });
    b(2.3, 2.8, 0.12, 0x3f86a8, [x1 + 1.3, 1.42, 4.95]); p.add(G.sphere(0.09, 12, 9), 0xf2c14e, { pos: [x1 + 2.2, 1.35, 5.1] });
    b(1.8, 0.05, 1.0, 0x6a8a4a, [-35.7, 0.2, z1 + 1.2]);
  });
  if (!drawn) walls({ add() {} });

  area(w, 'house_inside', (p) => {
    const b = rb(p), f = sq(p), planks = (ax0, ax1, az0, az1, c1, c2) => { const n = Math.ceil((az1 - az0) / 0.9), s = (az1 - az0) / n; f(ax1 - ax0, 0.03, az1 - az0, 0x4a3020, [(ax0 + ax1) / 2, 0.035, (az0 + az1) / 2]); for (let i = 0; i < n; i++) f(ax1 - ax0, 0.05, s - 0.03, i % 2 ? c1 : c2, [(ax0 + ax1) / 2, 0.04, az0 + (i + 0.5) * s]); };
    planks(-45.8, -30, 1.1, 10.8, 0xb9824e, 0xc48d58); planks(-45.8, -35.1, -8.8, 0.9, 0xa87a92, 0xb286a0); planks(-34.9, -20.2, -8.8, 0.9, 0x8a5a3a, 0x946341);
    f(9.8, 0.03, 9.8, 0x3a5058, [-25, 0.035, 6]); for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) f(0.94, 0.05, 0.93, (i + j) % 2 ? 0xf4efe2 : 0x6fb0b8, [-29.4 + i * 0.98, 0.04, 1.65 + j * 0.97]);
    // living room: rug, sofa, television, fireplace, bookcase, plant
    p.add(G.cyl(2.9, 2.9, 0.05, 40), 0xe8604a, { pos: [-41.2, 0.08, 6.2] }); p.add(G.cyl(2.3, 2.3, 0.06, 40), 0xffd98a, { pos: [-41.2, 0.09, 6.2] }); p.add(G.cyl(1.7, 1.7, 0.07, 40), 0xe8604a, { pos: [-41.2, 0.1, 6.2] });
    b(4.2, 0.6, 1.5, 0x3d6fb0, [-41.4, 0.5, 9.3]); b(4.2, 1.1, 0.5, 0x3d6fb0, [-41.4, 1.15, 10.0]); for (const x of [-43.6, -39.2]) b(0.55, 0.95, 1.6, 0x33609c, [x, 0.65, 9.35]); b(0.9, 0.7, 0.25, 0xffc24a, [-42.7, 1.1, 9.6], [-0.3, 0.2, 0]); b(0.9, 0.7, 0.25, 0xf0668a, [-40.1, 1.1, 9.6], [-0.3, -0.2, 0]);
    b(2.0, 0.14, 1.1, 0x8a5430, [-41.2, 0.62, 6.4]); for (const x of [-42, -40.4]) b(0.14, 0.55, 0.9, 0x6e4024, [x, 0.33, 6.4]); p.add(G.cyl(0.14, 0.11, 0.26, 14), 0x4ac0a4, { pos: [-40.8, 0.82, 6.4] });
    b(1.0, 0.9, 1.7, 0x7a4a2c, [-45.3, 0.45, 4.6 + 3.6]); b(0.7, 1.35, 1.9, 0x8f5a36, [-45.35, 1.55, 8.2]); p.glowAdd(G.roundBox(0.1, 0.95, 1.2, 0.05, 10), 0x7fe0ff, { pos: [-44.98, 1.6, 8.0] }); for (const s of [-0.35, 0.35]) p.add(G.cyl(0.02, 0.02, 0.9, 6), 0x444a55, { pos: [-45.3, 2.6, 8.2 + s], rot: [s, 0, 0] });
    b(0.9, 2.6, 2.9, 0xa85a44, [-45.4, 1.3, 4.5]); b(1.1, 0.2, 3.2, 0x7a4a2c, [-45.3, 2.65, 4.5]); b(0.3, 1.3, 1.6, 0x24191a, [-44.98, 0.75, 4.5]); for (const [z, h, c] of [[4.2, 0.7, 0xff8a2a], [4.5, 1.0, 0xffc83a], [4.8, 0.65, 0xff7a2a]]) p.glowAdd(G.cone(0.2, h, 9), c, { pos: [-44.8, 0.2 + h / 2, z] });
    const books = (x, y, z, n, ax, seed) => { const r = makeRng(seed); let u = 0; for (let i = 0; i < n; i++) { const t = 0.10 + r() * 0.09, h = 0.42 + r() * 0.2, c = [0xd2483a, 0x3d6fb0, 0xf2c14e, 0x4a9a5a, 0x7a5fd0, 0xf4efe2][(r() * 6) | 0]; f(ax ? t : 0.34, h, ax ? 0.34 : t, c, ax ? [x + u, y + h / 2, z] : [x, y + h / 2, z + u]); u += t + 0.02; } };
    b(0.5, 3.2, 3.0, 0x7a4a2c, [-30.5, 1.6, 9.2]); for (let i = 0; i < 4; i++) { b(0.6, 0.08, 2.9, 0x935e3a, [-30.55, 0.45 + i * 0.75, 9.2]); books(-30.72, 0.5 + i * 0.75, 7.95, 14, 0, 11 + i); }
    p.add(G.cyl(0.4, 0.3, 0.6, 18), 0xe07a44, { pos: [-31, 0.3, 1.9] }); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; p.add(G.capsule(0.13, 0.9, 5, 10), i % 2 ? 0x4a9a4a : 0x62b254, { pos: [-31 + Math.cos(a) * 0.32, 1.25, 1.9 + Math.sin(a) * 0.32], rot: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5] }); }
    // kitchen: units, sink, cooker, fridge, table set for four
    b(6.4, 1.0, 1.0, 0x4fa3a8, [-25.4, 0.5, 1.85]); b(6.6, 0.12, 1.15, 0xf6efdd, [-25.4, 1.06, 1.85]); for (let i = 0; i < 4; i++) { b(1.35, 0.75, 0.06, 0x5cb6bb, [-27.8 + i * 1.6, 0.52, 2.38]); b(0.4, 0.06, 0.08, 0xf2c14e, [-27.8 + i * 1.6, 0.8, 2.44]); }
    b(6.4, 1.0, 0.6, 0x4fa3a8, [-25.4, 2.9, 1.55]); b(1.4, 1.02, 1.05, 0xe8ecf0, [-24.1, 0.52, 1.87]); for (const [x, z] of [[-24.4, 1.6], [-23.8, 1.6], [-24.4, 2.1], [-23.8, 2.1]]) p.add(G.torus(0.17, 0.03, 6, 18), 0x24282f, { pos: [x, 1.15, z], rot: [Math.PI / 2, 0, 0] }); p.add(G.cyl(0.3, 0.26, 0.4, 20), 0xd2483a, { pos: [-24.4, 1.36, 1.65] });
    b(1.1, 0.08, 0.7, 0x9aa6b8, [-27, 1.12, 1.85]); p.add(G.tube([[-27, 1.1, 1.5], [-27, 1.7, 1.5], [-27, 1.75, 1.8], [-27, 1.55, 1.9]], 0.05, 16, 7), 0xc8d0da);
    b(1.5, 3.0, 1.4, 0xf27a6a, [-21.2, 1.5, 2.0]); b(1.5, 0.05, 1.42, 0xb84a40, [-21.2, 1.95, 2.0]); for (const y of [1.3, 2.4]) b(0.08, 0.6, 0.1, 0xf4efe2, [-21.75, y, 2.74]);
    p.add(G.cyl(1.35, 1.35, 0.14, 36), 0xf6efdd, { pos: [-25.4, 1.0, 7.4] }); p.add(G.cyl(0.14, 0.4, 0.95, 16), 0x8a5430, { pos: [-25.4, 0.48, 7.4] });
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.785, x = -25.4 + Math.cos(a) * 1.95, z = 7.4 + Math.sin(a) * 1.95; p.add(G.cyl(0.36, 0.36, 0.12, 18), 0xffc24a, { pos: [x, 0.6, z] }); p.add(G.cyl(0.05, 0.05, 0.55, 8), 0x6e4024, { pos: [x, 0.3, z] }); p.add(G.cyl(0.26, 0.2, 0.05, 18), 0xffffff, { pos: [-25.4 + Math.cos(a) * 0.95, 1.1, 7.4 + Math.sin(a) * 0.95] }); }
    p.add(G.hemi(0.36), 0x3d6fb0, { pos: [-25.4, 1.4, 7.4], rot: [Math.PI, 0, 0] }); [[0.1, 0xd2483a], [-0.13, 0xffb02a], [0, 0x7ac04a]].forEach(([o, c], i) => p.add(G.sphere(0.14, 12, 9), c, { pos: [-25.4 + o, 1.45, 7.4 + (i - 1) * 0.14] }));
    // bedroom: bed, bedside lamp, wardrobe, star chart
    b(3.0, 0.5, 4.2, 0x7a4a2c, [-43.8, 0.35, -5.9]); b(2.8, 0.45, 4.0, 0xf6f2ff, [-43.8, 0.75, -5.9]); b(2.9, 0.3, 2.7, 0x5a4fc0, [-43.8, 0.92, -5.2]); b(3.1, 1.7, 0.22, 0x8f5a36, [-43.8, 0.95, -8.1]); for (const x of [-44.5, -43.1]) b(1.1, 0.3, 0.7, 0xffffff, [x, 1.1, -7.4]);
    b(0.9, 0.8, 0.9, 0x8f5a36, [-41.6, 0.4, -7.9]); p.add(G.cyl(0.06, 0.16, 0.5, 12), 0xf2c14e, { pos: [-41.6, 1.05, -7.9] }); p.glowAdd(G.cone(0.36, 0.42, 20), 0xffd98a, { pos: [-41.6, 1.45, -7.9] });
    b(1.1, 3.2, 3.2, 0x6f8fc8, [-35.8, 1.6, -6.4]); b(0.05, 2.9, 0.05, 0x3c5488, [-36.38, 1.6, -6.4]); for (const z of [-6.65, -6.15]) p.add(G.sphere(0.08, 10, 8), 0xf2c14e, { pos: [-36.42, 1.6, z] });
    p.add(G.cyl(1.4, 1.4, 0.05, 32), 0x3a3478, { pos: [-39.4, 0.08, -3] }); for (let i = 0; i < 9; i++) p.add(G.sphere(0.09, 8, 6), 0xffe89a, { pos: [-39.4 + Math.cos(i * 2.4) * (0.25 + i * 0.11), 0.1, -3 + Math.sin(i * 2.4) * (0.25 + i * 0.11)], scale: [1, 0.3, 1] });
    b(0.08, 1.5, 2.2, 0x24245a, [-45.72, 2.4, -0.7]); for (let i = 0; i < 8; i++) p.glowAdd(G.sphere(0.04, 8, 6), 0xffe89a, { pos: [-45.65, 1.9 + ((i * 37) % 10) * 0.1, -1.6 + ((i * 53) % 18) * 0.1] });
    // study: desk, globe, wall of books, half-built machine, map
    b(3.6, 0.14, 1.5, 0x6e4024, [-26.5, 1.0, -6.9]); for (const x of [-28.1, -24.9]) b(0.8, 0.95, 1.3, 0x82502e, [x, 0.48, -6.9]); b(0.9, 0.04, 0.6, 0xfdf6dc, [-26.7, 1.1, -6.7], [0, 0.2, 0]); p.add(G.cyl(0.05, 0.14, 0.5, 10), 0x4a9a5a, { pos: [-25.2, 1.3, -7.1] }); p.glowAdd(G.hemi(0.26), 0xb8ffb0, { pos: [-25.2, 1.55, -7.1] });
    p.add(G.sphere(0.5, 22, 16), 0x4a9ad0, { pos: [-22, 1.45, -7.4] }); for (const [a, y] of [[0.4, 0.1], [2.2, -0.12], [4.2, 0.16]]) p.add(G.sphere(0.24, 12, 8), 0x7ac04a, { pos: [-22 + Math.cos(a) * 0.34, 1.45 + y, -7.4 + Math.sin(a) * 0.34] }); p.add(G.torus(0.6, 0.04, 6, 26), 0xf2c14e, { pos: [-22, 1.45, -7.4], rot: [0, 0.6, 0.4] }); p.add(G.cyl(0.08, 0.4, 0.9, 16), 0x6e4024, { pos: [-22, 0.45, -7.4] });
    b(5.6, 3.4, 0.5, 0x5e3820, [-25, 1.7, 0.5]); for (let i = 0; i < 4; i++) { b(5.5, 0.08, 0.6, 0x7a4a2c, [-25, 0.45 + i * 0.8, 0.45]); books(-27.6, 0.5 + i * 0.8, 0.26, 30, 1, 31 + i); }
    p.add(G.gear(0.7, 0.16, 12), 0xf2c14e, { pos: [-33.6, 1.5, -6.6], rot: [0, 0.6, 0] }); p.add(G.gear(0.42, 0.14, 9), 0xd2703a, { pos: [-33.0, 2.25, -6.9], rot: [0, 0.6, 0] }); b(1.6, 0.9, 1.3, 0x4b5266, [-33.5, 0.45, -6.8]); p.glowAdd(G.sphere(0.2, 14, 10), 0x7fffe0, { pos: [-33.9, 1.1, -6.2] });
    b(0.08, 1.7, 2.6, 0xe8cf96, [-20.28, 2.3, -0.9]); for (const [y, z, c] of [[2.6, -1.4, 0x7ac04a], [2.1, -0.5, 0xd2703a], [2.5, -0.1, 0x5a8ad0]]) p.add(G.sphere(0.3, 12, 8), c, { pos: [-20.36, y, z], scale: [0.12, 0.8, 1.2] });
    // hanging lamps
    for (const [x, z, c] of [[-38, 6, 0xd2483a], [-25.4, 7.4, 0x3f86a8], [-40.5, -4, 0x5a4fc0], [-27.5, -4, 0x4a9a5a]]) { p.add(G.cyl(0.02, 0.02, 0.9, 6), 0x24282f, { pos: [x, H - 0.45, z] }); p.add(G.cone(0.5, 0.36, 22), c, { pos: [x, H - 0.95, z] }); p.glowAdd(G.sphere(0.15, 12, 9), 0xffe8b0, { pos: [x, H - 1.12, z] }); }
  });
  // furniture you cannot walk through
  for (const [a, b2, c, d, h] of [[-43.8, -38.9, 8.6, 10.8, 1.3], [-42.2, -40.2, 5.9, 6.9, 0.7], [-45.8, -44.8, 3, 9.2, 3], [-30.9, -30.2, 7.7, 10.7, 3.2], [-28.7, -20.4, 1.2, 2.5, 3], [-26.4, -24.4, 6.4, 8.4, 1.1], [-45.4, -42.3, -8.8, -3.8, 1.1], [-42.1, -41.1, -8.4, -7.4, 1.5], [-36.4, -35.2, -8, -4.8, 3.2], [-28.4, -24.6, -7.7, -6.1, 1.1], [-22.5, -21.5, -7.9, -6.9, 1.9], [-34.4, -32.6, -7.5, -6.1, 1.6], [-27.8, -22.2, 0.1, 0.9, 3.4]]) w.addBox(a, b2, c, d, h);
  w.addCollider(-31, 1.9, 0.4, 1.5, null, 0); for (const x of [-39.3, -32.1]) w.addCollider(x, z1 + 3, 0.2, 4, null, 0);
  // glass: tinted so the garden shows through
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
  for (const [x, z, l, ry] of [[-42.5, z1, 2.2, 0], [-32, z1, 2.2, 0], [-25, z1, 3, 0], [-41, z0, 2.2, 0], [-30, z0, 2.2, 0], [-24, z0, 2.2, 0], [x0, -4, 2.2, 1], [x0, 6, 2.2, 1], [x1, -4, 2.2, 1]]) { const g = glass.clone(); g.position.set(x, 2.15, z); g.scale.set(l, 1.9, 1); g.rotation.y = ry * Math.PI / 2; w.root.add(g); }
}

/* ----------------------------------------------------------------------------
 * The grounds
 * ------------------------------------------------------------------------- */
const tree = (p, x, z, s, rng, c = 0x4fa03e, fruit = 0) => {
  p.add(G.cyl(0.26 * s, 0.46 * s, 3.4 * s, 12), 0x7a4e30, { pos: [x, 1.7 * s, z] });
  const c2 = new THREE.Color(c).multiplyScalar(1.22).getHex(), a0 = rng() * TAU;
  p.add(G.blob(1.75 * s, 0.22, (x * 7 + z) | 0, 1.5, 20, 14), c, { pos: [x, 4.3 * s, z] });
  for (let i = 0; i < 4; i++) { const a = a0 + i * 1.6; p.add(G.blob(1.15 * s, 0.22, i + ((x * 3) | 0), 1.5, 16, 11), i % 2 ? c2 : c, { pos: [x + Math.cos(a) * 1.2 * s, (3.9 + (i % 3) * 0.75) * s, z + Math.sin(a) * 1.2 * s] }); }
  if (fruit) for (let i = 0; i < 9; i++) { const a = a0 + i * 2.4; p.add(G.sphere(0.17 * s, 8, 6), fruit, { pos: [x + Math.cos(a) * 1.95 * s, (3.3 + (i % 4) * 0.55) * s, z + Math.sin(a) * 1.95 * s] }); }
};
const flowers = (p, x, z, r, n, rng) => { for (let i = 0; i < n; i++) { const a = rng() * TAU, q = Math.sqrt(rng()) * r, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q, h = 0.35 + rng() * 0.3; p.add(G.cyl(0.02, 0.02, h, 5), 0x3f8a3a, { pos: [X, h / 2, Z] }); p.add(G.sphere(0.11, 7, 5), [0xff6a8a, 0xffd23a, 0xffffff, 0x9a7bff, 0xff8a3a][(rng() * 5) | 0], { pos: [X, h, Z], scale: [1, 0.55, 1] }); } };
const picket = (p, x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.85), a = Math.atan2(-(z1 - z0), x1 - x0), b = sq(p); for (let i = 0; i <= n; i++) { const k = i / n; b(0.28, 1.25, 0.1, TRIM, [x0 + (x1 - x0) * k, 0.62, z0 + (z1 - z0) * k], [0, a, 0]); } for (const y of [0.42, 0.92]) b(l, 0.12, 0.08, TRIM, [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, a, 0]); };
const house2 = (p, x, z, face, wallC, roofC) => {
  const b = rb(p), f = (dx, dz) => [x + dx, z + dz * face];
  b(13, 6.2, 10, wallC, [x, 3.1, z]); p.add(G.lathe([[0, 4], [8.4, 0], [0, 0]], 4, Math.PI / 4), roofC, { pos: [x, 6.2, z], scale: [1.2, 1, 0.95] }); b(1.3, 3, 1.3, 0xa85a44, [x + 3.6, 8.6, z]);
  for (const dx of [-4, 4]) for (const y of [1.9, 4.6]) { const [X, Z] = f(dx, 5.02); b(1.9, 1.7, 0.16, TRIM, [X, y, Z]); p.glowAdd(G.roundBox(1.5, 1.3, 0.1, 0.05, 8), 0xffeeb0, { pos: [X, y, Z + 0.06 * face] }); }
  { const [X, Z] = f(0, 5.05); b(1.7, 2.9, 0.2, 0x3f86a8, [X, 1.45, Z]); b(2.6, 0.2, 1.6, roofC, [X, 3.3, Z + 0.7 * face]); }
};

export function buildEstate(w, L) {
  const mat = (color, style) => terrainMaterial(L, { vertexColors: false, color, trail: false, style });
  const flat = (wd, dp, x, z, y, color, style = 6) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(wd, dp), mat(color, style)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; w.root.add(m); return m; };
  const disc = (r, x, z, y, color, style = 6) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), typeof color === 'number' ? mat(color, style) : color); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; w.root.add(m); return m; };
  // ground: drive, road, pavements, garden paths
  flat(10, 33, 0, 27.6, 0.03, 0x9a9a96, 7); flat(190, ROAD.w, 0, ROAD.z, 0.045, 0x5a5e68, 7);
  for (const s of [-1, 1]) flat(190, 1.8, 0, ROAD.z + s * (ROAD.w / 2 + 0.9), 0.055, 0xb8b4a8, 7);
  flat(2.6, 31, -35.7, 28.5, 0.035, 0xc9b48e); flat(31, 2.6, -20.5, 16.4, 0.04, 0xc9b48e);
  flat(3, 46, 18.5, -9, 0.035, 0xc09a68); flat(74, 3, -16, -16, 0.04, 0xc09a68); flat(3, 12, -35, -21.5, 0.036, 0xc09a68); flat(26, 3, 32, -16, 0.038, 0xc09a68);
  disc(4.6, FIRE.x, FIRE.z, 0.045, 0x9a7a56); disc(POND.r + 1.4, POND.x, POND.z, 0.03, 0xd8c08a);
  const water = new THREE.MeshBasicMaterial({ color: 0x3fa6cf, transparent: true, opacity: 0.86 }); disc(POND.r, POND.x, POND.z, 0.07, water); const shine = disc(POND.r * 0.72, POND.x + 1, POND.z - 1, 0.085, new THREE.MeshBasicMaterial({ color: 0x6fd0ea, transparent: true, opacity: 0.5 }));
  w.platforms.push(DOCK);

  house(w);

  // the street
  area(w, 'street', (p) => {
    const b = rb(p), r = makeRng(9);
    for (let i = -11; i <= 11; i++) sq(p)(3.2, 0.03, 0.28, 0xf4e08a, [i * 7.6, 0.07, ROAD.z]);
    house2(p, -46, 68, -1, 0x9fc8d8, 0x4a5a8a); house2(p, -16, 71, -1, 0xf0b0a0, 0x7a4a6a); house2(p, 16, 71, -1, 0xd8e0a0, 0x4a7a5a); house2(p, 46, 68, -1, 0xe8c890, 0x9c4434);
    for (const x of [-46, -16, 16, 46]) { picket(p, x - 9, 57.6, x - 2, 57.6); picket(p, x + 2, 57.6, x + 9, 57.6); flowers(p, x - 5, 59.5, 2, 12, r); }
    picket(p, -52, 41, -37.6, 41); picket(p, -33.8, 41, -6.4, 41); picket(p, 6.4, 41, 52, 41);
    // letter box and street sign
    b(0.16, 1.2, 0.16, 0x7a4a2c, [7.6, 0.6, 42.4]); p.add(G.capsule(0.32, 0.6, 6, 16), 0xd2483a, { pos: [7.6, 1.4, 42.4], rot: [Math.PI / 2, 0, 0] }); b(0.05, 0.4, 0.2, 0xf2c14e, [7.98, 1.6, 42.4]);
    p.add(G.cyl(0.07, 0.07, 3.2, 10), 0x6a7484, { pos: [-8, 1.6, 42.6] }); b(2.6, 0.55, 0.08, 0x2f7a4a, [-8, 3.1, 42.6]); b(2.2, 0.08, 0.1, 0xffffff, [-8, 3.1, 42.6]);
  });
  for (const [x, z] of [[-46, 68], [-16, 71], [16, 71], [46, 68]]) w.addBox(x - 6.5, x + 6.5, z - 5, z + 5, 20);
  for (const [a, b] of [[-52, -37.6], [-33.8, -6.4], [6.4, 52]]) w.addBox(a, b, 40.9, 41.1, 1.1);
  for (const x of [-62, -30, 30, 62]) { const l = buildScenery('lamppost'); l.position.set(x, 0, 43); w.root.add(l); w.addCollider(x, 43, 0.3, 4, null, 0); }

  // behind the house: pond, dock, campfire
  area(w, 'pond', (p) => {
    const b = rb(p), r = makeRng(21), P = POND;
    for (let i = 0; i < 34; i++) { const a = (i / 34) * TAU, x = P.x + Math.cos(a) * (P.r + 0.5), z = P.z + Math.sin(a) * (P.r + 0.5); if (z > P.z + 8 && Math.abs(x + 35) < 2.6) continue; p.add(G.blob(0.45 + r() * 0.35, 0.3, i, 1.3, 12, 8), [0x9aa0a8, 0xb0b4b8, 0x868c98][i % 3], { pos: [x, 0.12, z], scale: [1, 0.7, 1] }); }
    for (let i = 0; i < 16; i++) { const a = 2.6 + r() * 2.6, x = P.x + Math.cos(a) * (P.r - 0.8), z = P.z + Math.sin(a) * (P.r - 0.8), h = 1.2 + r() * 0.8; p.add(G.cyl(0.03, 0.04, h, 5), 0x4a8a3a, { pos: [x, h / 2, z], rot: [r() * 0.2, 0, r() * 0.2] }); p.add(G.capsule(0.08, 0.26, 4, 8), 0x7a4a2c, { pos: [x, h, z] }); }
    for (const [x, z, s] of [[-39, -41, 0.8], [-37.5, -43.4, 0.6], [-29, -44, 0.9], [-27, -37, 0.7], [-40.5, -36, 0.6]]) { p.add(G.cyl(s, s, 0.05, 18, 1), 0x4fa84a, { pos: [x, 0.11, z] }); p.add(G.sphere(0.2, 10, 7), 0xff9ac2, { pos: [x + 0.2, 0.22, z], scale: [1, 0.7, 1] }); }
    for (let i = 0; i < 12; i++) b(2.4, 0.1, 0.66, i % 2 ? 0xa8764a : 0xb98452, [-35, 0.3, DOCK.maxZ - 0.38 - i * 0.75]); for (const z of [-33.7, -29.5, -25.4]) for (const x of [-36.3, -33.7]) p.add(G.cyl(0.13, 0.13, 1.1, 10), 0x7a4e30, { pos: [x, 0.45, z] });
    p.add(G.tube([[-33.9, 0.5, -33.4], [-33.6, 1.6, -34.6], [-33.4, 2.2, -36.6]], 0.035, 16, 6), 0x6e4024); p.add(G.cyl(0.008, 0.008, 2.1, 4), 0xffffff, { pos: [-33.4, 1.15, -36.6] }); p.add(G.sphere(0.11, 10, 8), 0xff4a3a, { pos: [-33.4, 0.12, -36.6] }); p.add(G.cyl(0.22, 0.18, 0.35, 14), 0x9aa6b8, { pos: [-35.7, 0.55, -32.6] });
    // campfire with log seats
    const F = FIRE; for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; p.add(G.blob(0.28, 0.25, i + 40, 1.4, 10, 7), 0x8a8e98, { pos: [F.x + Math.cos(a) * 0.95, 0.12, F.z + Math.sin(a) * 0.95] }); }
    for (let i = 0; i < 4; i++) p.add(G.cyl(0.11, 0.11, 1.3, 8), 0x6e4024, { pos: [F.x, 0.22, F.z], rot: [Math.PI / 2 - 0.25, i * 0.8, 0] }); for (const [a, h, c] of [[0, 1.3, 0xffb02a], [2, 0.85, 0xff7a2a], [4, 0.95, 0xff8a2a]]) p.glowAdd(G.cone(0.32, h, 9), c, { pos: [F.x + Math.cos(a) * 0.2, 0.2 + h / 2, F.z + Math.sin(a) * 0.2] });
    for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.6; p.add(G.cyl(0.34, 0.34, 2.2, 14), 0x8a5a36, { pos: [F.x + Math.cos(a) * 3.1, 0.32, F.z + Math.sin(a) * 3.1], dir: [-Math.sin(a), 0, Math.cos(a)] }); }
  });
  w.addCollider(FIRE.x, FIRE.z, 1.0, 1.2, null, 0);

  // kitchen garden, greenhouse and orchard behind the workshop
  area(w, 'garden', (p) => {
    const b = rb(p), r = makeRng(31);
    for (let i = 0; i < 5; i++) { const z = -22 - i * 2.6; b(12, 0.3, 1.5, 0x6e4630, [7, 0.1, z]); for (let j = 0; j < 9; j++) { const x = 1.7 + j * 1.32; if (i === 0) { p.add(G.sphere(0.34, 12, 9), 0x7ac04a, { pos: [x, 0.42, z] }); p.add(G.torus(0.28, 0.1, 6, 14), 0x9ad86a, { pos: [x, 0.42, z], rot: [Math.PI / 2, 0, 0] }); } else if (i === 1) { p.add(G.cone(0.15, 0.4, 9), 0xff8a2a, { pos: [x, 0.32, z], rot: [Math.PI, 0, 0] }); p.add(G.cone(0.2, 0.55, 7), 0x4fa03e, { pos: [x, 0.75, z] }); } else if (i === 2) { p.add(G.cyl(0.04, 0.05, 1.4, 6), 0xa8764a, { pos: [x, 0.8, z] }); p.add(G.blob(0.4, 0.25, j, 1.6, 10, 8), 0x4a9a3a, { pos: [x, 1.0, z], scale: [0.8, 1.3, 0.8] }); for (let k = 0; k < 3; k++) p.add(G.sphere(0.12, 8, 6), 0xe8402a, { pos: [x + Math.cos(k * 2.1) * 0.34, 0.75 + k * 0.28, z + Math.sin(k * 2.1) * 0.34] }); } else if (i === 3) { if (j % 2) continue; p.add(G.sphere(0.55, 16, 12), 0xff8c1a, { pos: [x, 0.5, z], scale: [1, 0.75, 1] }); p.add(G.cyl(0.05, 0.07, 0.25, 6), 0x5a7a2a, { pos: [x, 0.98, z] }); } else { const h = 1.9 + r() * 0.5; p.add(G.cyl(0.05, 0.06, h, 6), 0x5a9a3a, { pos: [x, h / 2, z] }); p.add(G.cyl(0.42, 0.42, 0.08, 16), 0xffc82a, { pos: [x, h, z + 0.05], rot: [1.25, 0, 0] }); p.add(G.cyl(0.2, 0.2, 0.1, 12), 0x6a3a1a, { pos: [x, h + 0.02, z + 0.09], rot: [1.25, 0, 0] }); } } }
    // scarecrow
    b(0.14, 2.6, 0.14, 0x7a4e30, [14.4, 1.3, -26]); b(2.2, 0.13, 0.13, 0x7a4e30, [14.4, 1.8, -26]); b(1.0, 1.1, 0.5, 0x3d6fb0, [14.4, 1.6, -26]); p.add(G.sphere(0.42, 16, 12), 0xe8cf96, { pos: [14.4, 2.6, -26] }); p.add(G.cone(0.5, 0.75, 16), 0x7a4a2c, { pos: [14.4, 3.2, -26] }); p.add(G.cyl(0.75, 0.75, 0.05, 20), 0x7a4a2c, { pos: [14.4, 2.88, -26] }); for (const s of [-0.15, 0.15]) p.add(G.sphere(0.06, 8, 6), 0x15151a, { pos: [14.4 + s, 2.65, -25.6] });
    // greenhouse frame with glowing seed trays
    for (const x of [-2, 2]) for (const z of [-45, -42, -39]) b(0.14, 2.6, 0.14, TRIM, [x + 6, 1.3, z]); for (const z of [-45, -42, -39]) for (const s of [-1, 1]) b(2.45, 0.12, 0.12, TRIM, [6 + s * 1.05, 3.1, z], [0, 0, -s * 0.5]); b(0.14, 0.14, 6.2, TRIM, [6, 3.65, -42]); for (const x of [-2, 2]) b(0.12, 0.12, 6.2, TRIM, [6 + x, 2.6, -42]);
    for (const x of [4.8, 7.2]) { b(1.2, 0.7, 5, 0x8a5a36, [x, 0.35, -42]); for (let i = 0; i < 6; i++) { p.add(G.cyl(0.03, 0.04, 0.5, 5), 0x4fa03e, { pos: [x, 0.95, -44 + i * 0.8] }); p.glowAdd(G.sphere(0.17, 10, 8), [0x9a7bff, 0x6affc0, 0xff8ad0][i % 3], { pos: [x, 1.25, -44 + i * 0.8] }); } }
    for (const [x, z, f] of [[-18, -46, 0xe8402a], [-11, -52, 0xe8402a], [-3, -54, 0xffb02a], [-16, -60, 0xffb02a], [-5, -64, 0xe8402a], [6, -60, 0xe8402a], [14, -52, 0xffb02a], [17, -64, 0xe8402a]]) tree(p, x, z, 1.05, r, 0x4fa03e, f);
    for (const [x, z, t] of [[-10, -48, 1], [9, -54, 2]]) { b(1.2, 0.6, 0.9, 0xb98452, [x, 0.3, z]); for (let i = 0; i < 7; i++) p.add(G.sphere(0.17, 8, 6), t > 1 ? 0xffb02a : 0xe8402a, { pos: [x - 0.4 + (i % 4) * 0.27, 0.66, z - 0.2 + (i >> 2) * 0.3] }); }
  });
  for (const x of [4.8, 7.2]) w.addBox(x - 0.6, x + 0.6, -44.5, -39.5, 0.8);
  for (const [x, z] of [[-18, -46], [-11, -52], [-3, -54], [-16, -60], [-5, -64], [6, -60], [14, -52], [17, -64]]) w.addCollider(x, z, 0.5, 5, null, 0);
  w.addCollider(14.4, -26, 0.4, 3, null, 0);

  // farm side: barn, hay, windmill
  area(w, 'farm', (p) => {
    const b = rb(p), X = 50, Z = -22;
    b(0.4, 6, 12, 0xc03a30, [X - 7, 3, Z]); b(0.4, 6, 12, 0xc03a30, [X + 7, 3, Z]); b(14.4, 6, 0.4, 0xc03a30, [X, 3, Z - 6]); for (const s of [-1, 1]) b(4.4, 6, 0.4, 0xc03a30, [X + s * 5, 3, Z + 6]); b(6, 1.8, 0.4, 0xc03a30, [X, 5.1, Z + 6]);
    for (const s of [-1, 1]) { b(5.4, 0.35, 13.6, 0x5a4a52, [X + s * 5.6, 7.1, Z], [0, 0, -s * 0.85]); b(4.9, 0.35, 13.6, 0x6a5862, [X + s * 2.1, 9.1, Z], [0, 0, -s * 0.32]); for (const z of [Z - 6, Z + 6]) { b(3.8, 3.2, 0.3, 0xc03a30, [X + s * 1.9, 7.4, z]); b(2.6, 2, 0.3, 0xc03a30, [X + s * 4.6, 6.4, z]); } b(0.3, 4.2, 0.5, TRIM, [X + s * 3, 2.1, Z + 6.05]); }
    b(6.3, 0.3, 0.5, TRIM, [X, 4.25, Z + 6.05]); b(1.8, 1.8, 0.2, TRIM, [X, 7.2, Z + 6.2]); b(1.4, 1.4, 0.2, 0x3a2420, [X, 7.2, Z + 6.26]); b(14, 0.05, 11.6, 0xa8845a, [X, 0.04, Z]);
    for (const [x, y, z] of [[45, 0.7, -26], [47.3, 0.7, -26], [46.1, 2.1, -26], [55, 0.7, -25.5], [55, 0.7, -23]]) { p.add(G.cyl(0.95, 0.95, 1.5, 22), 0xf0c85a, { pos: [x, y + 0.25, z], rot: [Math.PI / 2, 0, 0] }); p.add(G.torus(0.6, 0.05, 5, 20), 0xc89a34, { pos: [x, y + 0.25, z + 0.76] }); }
    for (const [x, z] of [[34, -30], [40, -34], [30, -24], [66, -12]]) { p.add(G.cyl(1.1, 1.1, 1.8, 24), 0xf0c85a, { pos: [x, 1.1, z], rot: [Math.PI / 2, 0, x] }); }
    // windmill tower
    p.add(G.lathe([[0, 0], [2.6, 0], [2.4, 1], [1.7, 7.6], [0, 7.6]], 26), 0xf4efe2, { pos: [66, 0, 8] }); p.add(G.cone(2.1, 1.9, 24), 0x3d6fb0, { pos: [66, 8.5, 8] }); b(1.4, 2.4, 0.3, 0x7a4a2c, [66, 1.2, 10.4]); for (const y of [3.6, 5.4]) p.glowAdd(G.cyl(0.4, 0.4, 0.2, 18), 0xffeeb0, { pos: [66, y, 8 + 2.25 - y * 0.085], rot: [Math.PI / 2, 0, 0] });
    p.add(G.cyl(0.22, 0.22, 1.5, 12), 0x5a4a52, { pos: [66, 7.2, 10.2], rot: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 6; i++) picket(p, 24 + i * 7, 18, 24 + i * 7 + 5.6, 18);
  });
  for (const [a, b, c, d] of [[42.8, 43.2, -28, -16], [56.8, 57.2, -28, -16], [43, 57, -28.2, -27.8], [43, 47.2, -16.2, -15.8], [52.8, 57, -16.2, -15.8]]) w.addBox(a, b, c, d, 20);
  w.addBox(44, 48.3, -27, -25, 3); w.addBox(54, 56, -26.4, -22, 1.6); w.addCollider(66, 8, 2.6, 9, null, 0); for (const [x, z] of [[34, -30], [40, -34], [30, -24], [66, -12]]) w.addCollider(x, z, 1.2, 2.2, null, 0);
  for (let i = 0; i < 6; i++) w.addBox(24 + i * 7, 29.6 + i * 7, 17.9, 18.1, 1.1);
  const sails = withDetail(0.55, () => buildStatic('estate_sails', (p) => { const b = rb(p); for (let i = 0; i < 4; i++) { const a = i * TAU / 4, c = Math.cos(a), s = Math.sin(a); b(0.2, 5.4, 0.14, 0x7a4a2c, [-s * 2.7, c * 2.7, 0], [0, 0, a]); b(1.3, 4.2, 0.08, 0xfdf6e6, [-s * 3.1 + c * 0.6, c * 3.1 + s * 0.6, 0.04], [0, 0, a]); } p.add(G.sphere(0.4, 14, 10), 0xf2c14e); }));
  sails.position.set(66, 7.2, 11); w.root.add(sails);

  // west side: old oak with a treehouse, swing, trampoline
  area(w, 'treehouse', (p) => {
    const b = rb(p), X = -66, Z = -20, r = makeRng(51);
    p.add(G.lathe([[0, 0], [2.3, 0], [1.5, 1.2], [1.25, 4], [1.5, 7.5], [0, 7.5]], 18), 0x7a4e30, { pos: [X, 0, Z] }); for (let i = 0; i < 7; i++) { const a = i * 0.9, q = i ? 3.6 : 0; p.add(G.blob(3.3, 0.2, i + 60, 1.4, 20, 14), i % 2 ? 0x4a9a3a : 0x5cb04a, { pos: [X + Math.cos(a) * q, 10.6 + (i % 3) * 0.9, Z + Math.sin(a) * q] }); }
    b(6.4, 0.3, 5.4, 0xa8764a, [X + 1.6, 4.4, Z + 1.4]); b(3.6, 2.6, 3.2, 0xc48d58, [X + 2.2, 5.8, Z + 1.2]); for (const s of [-1, 1]) b(2.5, 0.22, 4, 0xd2483a, [X + 2.2 + s * 1.0, 7.6, Z + 1.2], [0, 0, -s * 0.6]); p.glowAdd(G.cyl(0.5, 0.5, 0.1, 18), 0xffe6a0, { pos: [X + 2.2, 6, Z + 2.84], rot: [Math.PI / 2, 0, 0] });
    for (const [x, z] of [[X + 4.5, Z + 3.8], [X - 1.2, Z + 3.8]]) p.add(G.cyl(0.16, 0.18, 4.4, 10), 0x7a4e30, { pos: [x, 2.2, z] }); for (let i = 0; i < 9; i++) b(1.0, 0.1, 0.14, 0xb98452, [X + 1.6, 0.4 + i * 0.47, Z + 4.3]); for (const s of [-0.5, 0.5]) b(0.1, 4.4, 0.1, 0x8a5a36, [X + 1.6 + s, 2.2, Z + 4.3]);
    for (const s of [-0.6, 0.6]) p.add(G.cyl(0.025, 0.025, 6.6, 5), 0xe8cf96, { pos: [X - 4 + s, 4, Z + 1] }); b(1.6, 0.12, 0.55, 0xd2483a, [X - 4, 0.75, Z + 1]);
    const P = TRAMPOLINE; p.add(G.torus(P.r, 0.16, 10, 36), 0x3d6fb0, { pos: [P.x, 0.7, P.z], rot: [Math.PI / 2, 0, 0] }); p.add(G.cyl(P.r - 0.1, P.r - 0.1, 0.05, 32), 0x24283a, { pos: [P.x, 0.66, P.z] }); p.add(G.torus(P.r * 0.4, 0.04, 6, 26), 0xffc24a, { pos: [P.x, 0.7, P.z], rot: [Math.PI / 2, 0, 0] }); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; p.add(G.cyl(0.06, 0.06, 0.7, 7), 0x9aa6b8, { pos: [P.x + Math.cos(a) * P.r, 0.35, P.z + Math.sin(a) * P.r] }); }
    flowers(p, -52, 16, 4, 30, r); flowers(p, -54, -8, 3, 20, r);
  });
  w.addCollider(-66, -20, 1.7, 8, null, 0); w.addCollider(-61.5, -16.2, 0.25, 4, null, 0); w.addCollider(-67.2, -16.2, 0.25, 4, null, 0);
  w.platforms.push({ x: TRAMPOLINE.x, z: TRAMPOLINE.z, r: TRAMPOLINE.r, y: 0.68, bounce: 15 });

  // front lawns: trees, hedges and flower beds; parked buggy
  const lawn = [[24, 24], [31, 36], [40, 26], [-20, 37], [-50, 34], [-44, 22], [-24, 26], [54, 34], [60, 24], [-62, 36], [24, 4], [30, -4], [38, 6], [46, 10], [-56, -34], [-60, -46], [-46, -56], [-30, -60], [42, -52], [56, -42], [28, -70], [44, -68], [68, -28], [74, 24], [-78, 12], [-76, -6], [-74, 28], [-74, -38], [-20, -76], [4, -80], [70, 40], [-72, 60], [72, 58], [0, 84], [-32, 82], [32, 82]].filter(([x, z]) => Math.hypot(x, z) < ESTATE_R - 3);
  for (let k = 0; k < 4; k++) area(w, 'trees' + k, (p) => { const r = makeRng(70 + k); for (const [x, z] of lawn.filter(([x, z]) => (x > 0 ? 1 : 0) + (z > 0 ? 2 : 0) === k)) tree(p, x, z, 0.95 + r() * 0.5, r, [0x4fa03e, 0x5cb04a, 0x3f8f48, 0x86b03a][(r() * 4) | 0]); });
  for (const [x, z] of lawn) w.addCollider(x, z, 0.6, 6, null, 0);
  area(w, 'beds', (p) => { const r = makeRng(81); for (const [x, z, q, n] of [[-42, 13, 1.6, 14], [-29, 13, 1.6, 14], [-24, 13.4, 1.6, 14], [16.5, 14, 1.3, 14], [-16.5, 13, 1, 9], [9, 38, 2, 16], [-10, 38, 2, 16], [16.8, 2, 1, 9]]) flowers(p, x, z, q, n, r); for (const [x, z] of [[-44.5, 12.6], [-31, 12.6], [-22, 12.6], [15.6, 8], [15.6, -8], [-47.6, -6], [-47.6, 8]]) p.add(G.blob(0.95, 0.2, (x + z) | 0, 1.6, 14, 10), 0x3f8f48, { pos: [x, 0.6, z] }); });
  // hedge around the edge of the grounds, open where the road leaves
  for (let k = 0; k < 4; k++) area(w, 'hedge' + k, (p) => { for (let i = 0; i < 40; i++) { const a = ((k + i / 40) / 4) * TAU, x = Math.cos(a) * (ESTATE_R + 1.8), z = Math.sin(a) * (ESTATE_R + 1.8); if (Math.abs(z - ROAD.z) < 7) continue; p.add(G.blob(2.5, 0.24, i * 3 + k, 1.4, 12, 9), i % 2 ? 0x3a8440 : 0x46944a, { pos: [x, 1.1, z] }); } }, { shadow: false });
  const car = buildCar(); car.position.set(10.5, 0, 23); car.rotation.y = 2.7; w.root.add(car); w.addCollider(10.5, 23, 1.7, 2, null, 0);

  // grass, thinned to nothing on paths, floors, road and water
  const n = 256, size = (ESTATE_R + 6) * 2, hs = new Float32Array(n * n), de = new Float32Array(n * n), bare = [[-15, 15, -12, 45], [-47, -19, -10, 14.6], [-37.4, -34, 12, 45], [-37, -4, 14.8, 18], [16.8, 20.2, -33, 15], [-54, 22, -17.8, -14.2], [-37, -33, -29, -15], [18, 46, -17.8, -14.2], [0.4, 14, -34, -20.6], [3.4, 8.6, -46, -38.5], [42.5, 57.5, -28.5, -13], [-200, 200, 41.4, 57], ...[-46, -16, 16, 46].map((x) => [x - 7, x + 7, 62, 77])], round = [[POND.x, POND.z, POND.r + 1.6], [FIRE.x, FIRE.z, 4.4], [66, 8, 3], [TRAMPOLINE.x, TRAMPOLINE.z, 2.4], [-66, -20, 2.5]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * size, z = (j / (n - 1) - 0.5) * size; de[j * n + i] = bare.some(([a, b, c, d]) => x > a && x < b && z > c && z < d) || round.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < r * r) ? 0 : 0.85; }
  w.field = makeField(size, n, hs, de); const grass = makeGrass(L, w.field, gfx.grass); if (grass) { w.root.add(grass); w.game.env.add(grass); }

  // things to poke at
  const say = (id, x, z, label, lines, radius = 2) => w.interactables.push({ id, kind: 'flavor', label, lines, pos: new THREE.Vector3(x, 0, z), radius, enabled: true });
  say('fridge', -21.2, 3.2, 'Open the fridge', ['One jar of pickles and a note: "Do NOT feed the pickles."', 'The light stays on when you close it. You checked. Twice.', 'Leftover gourd stew. It waves at you.', 'Someone labelled the milk "probably milk".']);
  say('tv', -44, 8.2, 'Watch some TV', ['Channel 9: Competitive Napping. The favourite is asleep at the wheel.', 'Tonight on Fix That Moon: it is not fixed.', 'The weather: sideways, with a chance of frogs.', 'An advert for doors. Just doors. You want one.']);
  say('bed', -41.4, -5, 'Bounce on the bed', ['Boing. Very mature.', 'You find a sock from a realm with three-footed people.', 'So soft. The realms can wait five minutes.']);
  say('desk', -26.5, -5.4, 'Read the notes', ['"Day 212: the machine works. Day 213: the machine wants a day off."', '"Rift theory: every door is a rift that got a proper job."', '"Shopping: bolts, tea, slightly bigger bolts."', '"If Barnaby offers a card game, count your fingers after."']);
  say('sofa', -41.4, 8, 'Check behind the cushions', ['Three buttons, a glint of dust and somebody\'s spare antenna.', 'The sofa growls. You put the cushion back.', 'A tiny map to... the other side of the sofa.'], 1.6);
  say('fish', -35, -33, 'Fish off the dock', ['You catch a boot. The boot looks disappointed.', 'Something nibbles, thinks about it, and writes you a rude bubble.', 'A fish! It hands you its business card and leaves.', 'You catch the pond\'s plug. You put it back quickly.'], 2.4);
  say('fire', FIRE.x, FIRE.z, 'Toast a marshmallow', ['Golden brown. Perfect. Do not mess with it.', 'It is on fire. That is how you know it is done.', 'Tarn says he has waited forty years for the right marshmallow.'], 3);
  say('scarecrow', 14.4, -26, 'Talk to the scarecrow', ['...', 'He is outstanding in his field.', 'You could swear he was facing the other way.'], 2.2);
  if (w.game.save.data.story.complete) { // thanks for playing: Null got its lantern
    const x = -10.5, z = 37; w.root.add(Object.assign(buildStatic('null_lantern', (p) => { p.add(G.cyl(0.42, 0.55, 0.3, 20), 0x4a4a68, { pos: [0, 0.15, 0] }); p.add(G.cyl(0.07, 0.09, 1.9, 12), 0x2c2a40, { pos: [0, 1.2, 0] }); p.add(G.cyl(0.34, 0.26, 0.12, 20), 0xc8d0e0, { pos: [0, 2.15, 0] }); p.glowAdd(G.sphere(0.27, 20, 14), 0xb49aff, { pos: [0, 2.48, 0] }); for (let i = 0; i < 4; i++) p.add(G.cyl(0.025, 0.025, 0.62, 8), 0xc8d0e0, { pos: [Math.sin(i * 1.571) * 0.3, 2.48, Math.cos(i * 1.571) * 0.3] }); p.add(G.cone(0.42, 0.34, 20), 0xc8d0e0, { pos: [0, 2.95, 0] }); p.add(G.sphere(0.07, 10, 8), 0xb49aff, { pos: [0, 3.16, 0] }); }), { name: 'null_lantern' })); w.root.children.at(-1).position.set(x, 0, z); w.addCollider(x, z, 0.5, 3, null, 0);
    say('nulllantern', x, z, 'Say hello to Null', ['"It is warm here. I had not planned for warm."', '"Barnaby taught me a card game. I now owe him the spire."', '"I counted the realms last night. All present."', '"Thank you for the post."'], 2.4);
  }
  w.estate = { sails, shine, fire: new THREE.Vector3(FIRE.x, 0, FIRE.z), smoke: 0, cull: 0 };
}

/** Note every piece of the yard, so its ink lines (or all of it, for the furniture) can be left out at a distance. */
export function indexYard(w) {
  w.pieces = [];
  for (const g of w.root.children) { const ink = []; g.traverse((m) => { if (m.userData.outline) ink.push(m); }); if (ink.length) w.pieces.push({ g, ink, hide: g.userData.hideFar || 0, box: new THREE.Box3().setFromObject(g) }); }
}
/** Small movements around the grounds, called every frame while the player is there. */
export function updateEstate(w, dt, time) {
  const e = w.estate; if (!e) return; const fx = w.game.fx, p = w.game.localPlayer;
  if ((e.cull -= dt) < 0 && p) { e.cull = 0.25; for (const q of w.pieces) { const d = q.box.distanceToPoint(p.pos); if (q.hide) q.g.visible = d < q.hide; for (const m of q.ink) m.visible = d < gfx.outlineFar; } }
  e.sails.rotation.z -= dt * 0.55; e.shine.scale.setScalar(1 + Math.sin(time * 0.9) * 0.05); e.shine.position.y = 0.085;
  if (!p) return;
  if (p.pos.distanceToSquared(e.fire) < 1600 && Math.random() < dt * 9) fx.emit('glow', { pos: e.fire.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.9, (Math.random() - 0.5) * 0.6)), vel: new THREE.Vector3(0, 1.8, 0), life: 1.1, size: 0.07, color: 0xffb04a, drag: 0.6, stretch: 0.1 });
  if ((e.smoke -= dt) < 0) { e.smoke = 0.7; if (p.pos.distanceTo(CHIMNEY) < 70) fx.smoke(CHIMNEY.clone(), 1, 0xe8ecf0, 0.8); }
}
const CHIMNEY = new THREE.Vector3(-43.6, HOUSE.h + 6.6, 4.5);
