// Shared shape helpers for characters and machines.
import { L, C, D, mix, clamp, lerp, sstep, noise, fbm, S, sph, ell, cap, box, cbox, cyl, rod, prism, tor, half, tube, strip, uni, sub, inter, off, shell, mir, flipX, move, scl, turn, plate, band, growBox, ring, barrel, extr } from '../kit.mjs';
import { skeleton, humanModel, W, hands, handAt, trousers, boots, sleeve, face, eyes, brows, hair, folds, around, rnd, add } from '../human.mjs';
const { sin, cos, PI, abs, max, min, hypot, atan2, sqrt } = Math;

/** Smooth clothed torso; returned as a shape so coats, belts and armour can hug it. */
export function torsoShape(r, o = {}) {
  const { d, at } = r, y = at.hips[1], T = d.torsoLen, R = d.torsoR, sw = d.shoulderW, ay = at.armL[1], q = { chest: 1, waist: 1, depth: 1, belly: 0, ...o };
  return uni(0.085, ell([0, y + T * 0.66, 0], [R * 1.16 * q.chest, T * 0.36, R * 0.90 * q.depth]), ell([0, y + T * 0.22, 0.004], [R * 0.98 * q.waist, T * 0.34, R * 0.80 * q.depth]), cap([-sw + 0.055, ay - 0.01, -0.008], [sw - 0.055, ay - 0.01, -0.008], 0.062), ell([0, y + T * 0.93, -0.018], [R * 0.72, 0.07, R * 0.42]), ...(q.belly ? [ell([0, y + T * 0.30, R * 0.3], [R * 0.8, T * 0.26, R * q.belly])] : []));
}
export const grad = (s) => (p) => { const e = 0.004, f = s.f, g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = hypot(...g) || 1; return g.map((v) => v / l); };
/** Push a point onto the surface of a shape (plus an offset). */
export const onto = (s, p, k = 0) => { const n = grad(s); p = p.slice(); for (let i = 0; i < 6; i++) { const d = s.f(...p) - k, g = n(p); p = p.map((v, j) => v - g[j] * d * 0.9); } return p; };
/** Flared skirt of a coat from y1 down to y0 with hanging folds. */
export const skirt = (y0, y1, a, b, n = 7, fold = 0.05, ph = 0) => S((x, y, z) => { const t = clamp((y1 - y) / (y1 - y0), 0, 1), th = atan2(x, z), k = 1 + fold * sstep(0.1, 1, t) * (sin(th * n + ph) + 0.4 * sin(th * (n * 2 + 1) + 2)), rx = lerp(a[0], b[0], t ** 1.1) * k, rz = lerp(a[1], b[1], t ** 1.1) * k; return max((hypot(x / rx, z / rz) - 1) * min(rx, rz), y - y1); }, [-b[0] * 1.15, y0 - 0.05, -b[1] * 1.15, b[0] * 1.15, y1, b[1] * 1.15]);
export const coatBones = (legLen, hipW) => ({ coatL: { parent: 'hips', pos: [hipW * 0.7, 0, 0], sim: { follow: 'legL', k: 0.62, max: 0.9 } }, coatR: { parent: 'hips', pos: [-hipW * 0.7, 0, 0], sim: { follow: 'legR', k: 0.62, max: 0.9 } }, coatB: { parent: 'hips', pos: [0, 0, -0.10], sim: { follow: 'back', k: 0.5, max: 0.9 } } });
/** Coat weights: the chest follows the torso, panels follow their own bones. */
export const coatW = (r) => { const h = r.at.hips[1]; return (x, y, z) => { const up = sstep(h + 0.02, h + 0.14, y), dn = sstep(h + 0.02, h - 0.12, y), bk = sstep(0.02, -0.12, z), L2 = sstep(-0.07, 0.07, x); return [['torso', up], ['hips', (1 - up) * (1 - dn)], ['coatB', dn * bk], ['coatL', dn * (1 - bk) * L2], ['coatR', dn * (1 - bk) * (1 - L2)]].sort((a, b) => b[1] - a[1]).slice(0, 4); }; };

/** Bare arm shapes for characters whose skin or fur runs unbroken from the chest. */
export const armShape = (r, s, R, wrist, muscle) => { const a = r.at['arm' + s], e = r.at['fore' + s], h = r.at['hand' + s], sx = s === 'L' ? 1 : -1; return [ell([a[0] - sx * R * 0.05, a[1] - 0.008, 0], [R * 1.12, R * 1.18, R * 1.15]), cap(a, e, R, R * 0.84), cap(e, add(h, [0, -0.01, 0]), R * 0.86, R * wrist), ...(muscle ? [ell([a[0] + sx * 0.006, lerp(a[1], e[1], 0.5), 0.018], [R * 0.72, 0.075, R * 0.75]), ell([a[0] + sx * 0.006, lerp(e[1], h[1], 0.28), 0], [R * 0.96, 0.075, R * 0.92])] : [])]; };
const Z = { dir: [0, 0, 1] };
export const slab = (y0, y1) => S((x, y) => Math.max(y0 - y, y - y1), [-1e9, y0, -1e9, 1e9, y1, 1e9]);
/** Spur gear with n square teeth around local Y. */
export const gearS = (c, R, h, n, rot, tooth = 0.14, hub = 0) => { const s = S((x, y, z) => { const l = hypot(x, z), a = atan2(x, z), q = clamp(cos(a * n) * 2.4, -1, 1), r = R * (1 - tooth / 2 + (q * tooth) / 2); let d = max((l - r) * 0.8, abs(y) - h); if (hub) d = max(d, hub * R - l); return d - 0.0006; }, [-R, -h, -R, R, h, R]); return turn(s, rot, c); };
export const over = (body, t, ...regions) => regions.reduce((a, r) => inter(a, r, 0.004), off(body, t));
export const front = (w, z = 0) => S((x, y, zz) => max(abs(x) - w, z - zz), [-w, -1e9, z, w, 1e9, 1e9]);
export const held = (r, s) => turn(s, [PI / 2, 0, 0], add(r.at.handR, [0, -0.04, 0.02]));
export function sidearm(m, r, col, accent, glowC, k = 1) {
  const H = (s) => held(r, scl(s, k)), w = 'handR', o = { res: 0.0032, w, group: 'gun', ao: 0.05 }, b = m.layer('gunbody', 'paint', col, { ...o, tris: 1100 }), d = m.layer('gundark', 'gun', 0x1d2024, { ...o, tris: 1000 });
  b.add(H(extr([[-0.08, 0.030], [0.25, 0.030], [0.29, 0.046], [0.28, 0.080], [0.20, 0.098], [-0.05, 0.100], [-0.09, 0.076]], 0.032, 0.008, [0, 0, 0], true))).cut(H(mir(box([0.032, 0.064, 0.09], [0.006, 0.010, 0.085], 0.004))), 0.002, C(0x08080a)).add(H(mir(box([0.031, 0.044, 0.18], [0.005, 0.010, 0.05], 0.003))), 0.002, C(accent)); d.add(H(box([0, -0.05, 0.015], [0.018, 0.062, 0.027], 0.012, [0.2, 0, 0]))).add(H(extr([[-0.05, 0.002], [0.16, 0.002], [0.19, 0.034], [-0.06, 0.034]], 0.023, 0.005, [0, 0, 0], true)), 0.002).add(H(barrel([[0.020, 0.27], [0.020, 0.36], [0.030, 0.365], [0.030, 0.415], [0.025, 0.422]], [0, 0.062, 0], 0.001)), 0).cut(H(cyl([0, 0.062, 0.42], 0.018, 0.03, 0.002, Z)), 0.001).add(H(tube([[0, 0.002, 0.115, 0.006], [0, -0.038, 0.105, 0.006], [0, -0.048, 0.065, 0.006], [0, -0.040, 0.035, 0.006]], 4)), 0.002).add(H(box([0, 0.112, 0.05], [0.010, 0.012, 0.055], 0.004)), 0.002);
  m.layer('gunglow', 'gloss', 0xffffff, { ...o, glow: true, tris: 160, paint: () => glowC }).add(H(mir(box([0.0275, 0.064, 0.09], [0.004, 0.0062, 0.078], 0.002)))).add(H(cyl([0, 0.062, 0.405], 0.0165, 0.006, 0.002, Z)), 0);
}
/** Loose eyeball pointing along n. */
export function eyeball(m, c, R, n, iris, w, o = {}) {
  const pos = [], nor = [], col = [], mat = [], idx = [], irC = C(iris), wh = C(o.white ?? 0xefe6cc), A = [0, 0.13, 0.20, 0.21, 0.34, 0.46, 0.50, 0.54, 0.75, 1.05, 1.4, 1.75], SEG = 22, up = abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let X = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]]; const l = hypot(...X); X = X.map((v) => v / l); const Y = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2], n[0] * X[1] - n[1] * X[0]];
  A.forEach((a, i) => { for (let j = 0; j <= SEG; j++) { const t = (j / SEG) * PI * 2, s = sin(a), v = X.map((_, k) => X[k] * s * cos(t) + Y[k] * s * sin(t) + n[k] * cos(a)); for (let k = 0; k < 3; k++) { pos.push(c[k] + v[k] * R); } nor.push(...v); let q; if (i < 3) q = [0.004, 0.004, 0.006]; else if (i < 7) q = irC.map((x) => x * (0.7 + 0.5 * noise(cos(t) * 6, sin(t) * 6, a * 5)) * (i === 6 ? 0.3 : 1)); else { const vein = sstep(0.06, 0.0, abs(noise(cos(t) * 4, sin(t) * 4, a * 5))) * sstep(0.6, 1.2, a); q = mix(wh, C(0xa02a2a), vein * 0.8); } const dot2 = hypot(s * cos(t) + 0.24, s * sin(t) - 0.26) < 0.12 && i > 0; if (dot2) q = [1, 1, 1]; col.push(...q, 1); mat.push(0.05, 0, 0, 0.5); } });
  for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j < SEG; j++) { const a = i * (SEG + 1) + j, b = a + SEG + 1; if (i) idx.push(a, b, a + 1); idx.push(b, b + 1, a + 1); }
  m.addRaw({ pos, nor, col: o.glow ? col.map((v, i) => (i % 4 === 3 ? 1 : v * o.glow)) : col, mat, idx, w, glow: !!o.glow });
}
