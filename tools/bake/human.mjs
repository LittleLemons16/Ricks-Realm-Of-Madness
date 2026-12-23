// =============================================================================
// human.mjs — shared anatomy for two-legged characters: skeleton, hands, face,
// eyes with moving lids, hair locks, trousers, boots, sleeves, straps.
// All shapes are placed in rest-pose space: feet at y = 0, facing +Z, arms down.
// =============================================================================
import { Model, L, C, D, mix, clamp, lerp, sstep, fbm, noise, ridge, S, sph, ell, cap, box, cbox, cyl, rod, prism, tor, half, tube, strip, uni, sub, inter, off, shell, mir, flipX, move, scl, turn, plate, extr, band, uniBox, yBlend } from './kit.mjs';
const { sin, cos, PI, abs, max, min, hypot, sqrt, atan2 } = Math;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Skeleton with the joint names the game animates. Returns bone specs plus world positions of every joint. */
export function skeleton(o, extra = {}) {
  const d = { legLen: 0.82, hipW: 0.13, torsoLen: 0.62, torsoR: 0.22, torsoScale: [1.12, 1, 0.82], shoulderW: 0.29, armLen: 0.64, armR: 0.075, headR: 0.25, headScale: [1, 1.05, 1], neck: 0.07, ...o };
  const armY = d.armY ?? d.torsoLen - 0.05, up = d.armLen / 2, lo = d.armLen - up, th = d.legLen / 2, sh = d.legLen - th, hc = [0, d.headR * d.headScale[1] * 0.92, 0], eye = d.eye || { x: 0.36, y: 0.12, z: 0.62, r: 0.22 };
  const bones = {
    hips: { parent: null, pos: [0, d.legLen, 0] }, torso: { parent: 'hips', pos: [0, 0, 0] }, head: { parent: 'torso', pos: [0, d.torsoLen + d.neck, 0] },
    eyes: { parent: 'head', pos: [0, hc[1] + eye.y * d.headR, eye.z * d.headR] }, lids: { parent: 'head', pos: [0, hc[1] + eye.y * d.headR, eye.z * d.headR] },
    armL: { parent: 'torso', pos: [d.shoulderW, armY, 0] }, armR: { parent: 'torso', pos: [-d.shoulderW, armY, 0] }, foreL: { parent: 'armL', pos: [0, -up, 0] }, foreR: { parent: 'armR', pos: [0, -up, 0] }, handL: { parent: 'foreL', pos: [0, -lo, 0] }, handR: { parent: 'foreR', pos: [0, -lo, 0] },
    legL: { parent: 'hips', pos: [d.hipW, 0, 0] }, legR: { parent: 'hips', pos: [-d.hipW, 0, 0] }, shinL: { parent: 'legL', pos: [0, -th, 0] }, shinR: { parent: 'legR', pos: [0, -th, 0] },
    shoulderR: { parent: 'torso', pos: [-d.shoulderW * 0.85, armY + 0.1, -0.02] }, back: { parent: 'torso', pos: [0, d.torsoLen * 0.6, -d.torsoR * d.torsoScale[2]] }, ...extra,
  };
  const at = {}; const w = (n) => (at[n] ||= bones[n].parent ? add(w(bones[n].parent), bones[n].pos) : bones[n].pos.slice()); for (const n in bones) w(n);
  d.eye = eye; d.hc = hc; d.hr = [d.headR * d.headScale[0], d.headR * d.headScale[1], d.headR * d.headScale[2]]; d.height = d.legLen + d.torsoLen + d.neck + d.hr[1] * 2;
  const HC = add(at.head, hc); return { bones, d, at, HC, H: (s) => move(scl(s, d.headR), HC), Hp: (p) => [HC[0] + p[0] * d.headR, HC[1] + p[1] * d.headR, HC[2] + p[2] * d.headR] };
}
export const humanModel = (id, rig, o = {}) => new Model(id, { bones: rig.bones, dims: { height: rig.d.height, torsoR: rig.d.torsoR, torsoLen: rig.d.torsoLen, headR: rig.d.headR, hc: rig.d.hc, ...(o.dims || {}) }, ...o });

/* ---- weights ---- */
export const W = {
  arm: (r, s) => { const e = r.at['fore' + s][1], h = r.at['hand' + s][1]; return (x, y) => { const a = sstep(e - 0.05, e + 0.05, y), b = sstep(h + 0.012, h - 0.02, y); return [['arm' + s, a], ['fore' + s, (1 - a) * (1 - b)], ['hand' + s, b]]; }; },
  sleeve: (r, s) => { const e = r.at['fore' + s][1]; return (x, y) => { const a = sstep(e - 0.055, e + 0.055, y); return [['arm' + s, a], ['fore' + s, 1 - a]]; }; },
  legs: (r) => { const h = r.at.hips[1], k = r.at.shinL[1]; return (x, y) => { const s = x >= 0 ? 'L' : 'R', o = s === 'L' ? 'R' : 'L', a = sstep(h - 0.13, h + 0.05, y), c = sstep(k + 0.06, k - 0.06, y), side = sstep(-0.03, 0.03, abs(x)) * 0.5 + 0.5; return [['hips', a], ['leg' + s, (1 - a) * (1 - c) * side], ['leg' + o, (1 - a) * (1 - c) * (1 - side)], ['shin' + s, (1 - a) * c]]; }; },
  /** One continuous skin over torso, arms and legs. */
  full: (r) => { const L2 = W.legs(r), B = W.body(r), aL = W.arm(r, 'L'), aR = W.arm(r, 'R'), sx = r.d.shoulderW, h = r.at.hips[1], sy = r.at.armL[1]; return (x, y, z) => { const s = x >= 0 ? 'L' : 'R', k = y > h - 0.32 && abs(x) > sx * 0.55 ? sstep(sx * 0.70, sx * 0.98, abs(x) - max(0, y - sy) * 0.4) : 0; const arm = k > 0 ? (s === 'L' ? aL : aR)(x, y).map(([b, w]) => [b, w * k]) : []; const up = sstep(h - 0.04, h + 0.10, y); const rest = up > 0.999 ? B(x, y) : up < 0.001 ? L2(x, y, z) : [...B(x, y).map(([b, w]) => [b, w * up]), ...L2(x, y, z).map(([b, w]) => [b, w * (1 - up)])]; const m = {}; for (const [b, w] of [...arm, ...rest.map(([b, w]) => [b, w * (1 - k)])]) m[b] = (m[b] || 0) + w; return Object.entries(m); }; },
  /** Body and legs only, for thick-armed figures whose arms are separate pieces (an arm fused to the flank would drag the skin with it). */
  trunk: (r) => { const L2 = W.legs(r), B = W.body(r), h = r.at.hips[1]; return (x, y, z) => { const up = sstep(h - 0.04, h + 0.10, y), m = {}; for (const [b, w] of [...B(x, y).map(([b, w]) => [b, w * up]), ...L2(x, y, z).map(([b, w]) => [b, w * (1 - up)])]) if (w > 0) m[b] = (m[b] || 0) + w; return Object.entries(m); }; },
  bothArms: (r) => { const a = W.arm(r, 'L'), b = W.arm(r, 'R'); return (x, y) => (x > 0 ? a : b)(x, y); },
  neck: (r) => { const y0 = r.at.head[1]; return (x, y) => { const k = sstep(y0 - 0.05, y0 + 0.05, y); return [['torso', 1 - k], ['head', k]]; }; },
  body: (r, w = 0.06) => { const y0 = r.at.hips[1] + 0.06; return (x, y) => { const k = sstep(y0 - w, y0 + w, y); return [['hips', 1 - k], ['torso', k]]; }; },
};

/** A left and right arm layer that match a body layer. */
export const armLayers = (m, r, name, mat, col, o) => ({ L: m.layer(name + 'L', mat, col, { ...o, w: W.arm(r, 'L'), group: 'armL', sees: ['body'] }), R: m.layer(name + 'R', mat, col, { ...o, w: W.arm(r, 'R'), group: 'armR', sees: ['body'] }) });

/* ---- hands: authored for the right hand around the wrist; +X is towards the body, -Y is down the arm ---- */
export function hand(kind, k = 1) {
  const o = [], z = [0.014, -0.012, -0.038, -0.062], R = [0.0150, 0.0158, 0.0152, 0.0134];
  o.push(uni(0.03, cap([0, 0.02, 0], [-0.004, -0.03, -0.012], 0.030, 0.034), ell([-0.014, -0.058, -0.024], [0.023, 0.046, 0.052]), ell([0.004, -0.035, 0.016], [0.024, 0.036, 0.026])));
  if (kind === 'fist') {
    z.forEach((q, i) => o.push(tube([[-0.026, -0.078, q, R[i] * 1.08], [-0.019, -0.108, q, R[i] * 1.04], [0.006, -0.118, q, R[i] * 1.02], [0.029, -0.102, q + 0.001, R[i] * 0.98], [0.031, -0.076, q + 0.002, R[i] * 0.90], [0.016, -0.066, q + 0.003, R[i] * 0.8]], 4)));
    o.push(tube([[0.002, -0.018, 0.026, 0.022], [0.022, -0.042, 0.036, 0.019], [0.036, -0.070, 0.030, 0.0165], [0.036, -0.094, 0.018, 0.0125]], 4));
  } else if (kind === 'open') {
    const l = [0.92, 1, 0.95, 0.78]; z.forEach((q, i) => { const s = (i - 1.4) * -0.010; o.push(tube([[-0.020, -0.085, q, R[i] * 1.05], [-0.020, -0.085 - 0.034 * l[i], q + s * 0.6, R[i] * 0.98], [-0.010, -0.085 - 0.064 * l[i], q + s, R[i] * 0.9], [0.006, -0.085 - 0.088 * l[i], q + s * 1.3, R[i] * 0.72]], 4)); });
    o.push(tube([[0.002, -0.020, 0.026, 0.022], [0.018, -0.048, 0.046, 0.018], [0.024, -0.078, 0.054, 0.016], [0.024, -0.100, 0.056, 0.0115]], 4));
  } else { // relaxed curl
    z.forEach((q, i) => { const c = 1 + i * 0.10; o.push(tube([[-0.022, -0.082, q, R[i] * 1.06], [-0.022, -0.116, q, R[i] * 1.02], [-0.010, -0.146 + i * 0.004, q - 0.002, R[i] * 0.97], [0.010 * c, -0.166 + i * 0.008, q - 0.004, R[i] * 0.88], [0.024 * c, -0.172 + i * 0.011, q - 0.005, R[i] * 0.70]], 4)); });
    o.push(tube([[0.002, -0.018, 0.026, 0.022], [0.020, -0.046, 0.043, 0.019], [0.030, -0.078, 0.046, 0.0165], [0.036, -0.100, 0.040, 0.0115]], 4));
  }
  return o.map((s) => scl(s, k));
}
/** Hand shapes moved to a wrist joint. */
export const handAt = (r, s, kind, k) => hand(kind, k ?? r.d.armR / 0.075).map((q) => move(s === 'L' ? flipX(q) : q, r.at['hand' + s]));
/** Skin or glove layers for both hands. */
export function hands(m, r, mat, col, o = {}) {
  const k = o.k ?? r.d.armR / 0.075;
  for (const s of ['L', 'R']) { const l = m.layer('hand' + s, mat, col, { res: 0.0032, tris: 1500, w: W.arm(r, s), group: 'arm' + s, sees: ['body'], ao: 0.06, l1: 0.3, l2: 0.06, ...o.layer }); handAt(r, s, o[s] || (s === 'R' ? 'fist' : 'curl'), k).forEach((q, i) => l.add(q, i ? (i === 5 ? 0.016 : 0.008) * k : 0)); if (o.extra) o.extra(l, s, r.at['hand' + s], k); }
}

/* ---- cloth folds ---- */
export const folds = (amp, sx, sy, sz, mask = () => 1, ph = 0) => (x, y, z) => { const m = mask(x, y, z); return m <= 0.001 ? 0 : amp * m * (ridge(x * sx + ph, y * sy + noise(x * 5, y * 5 + ph, z * 5) * 1.2, z * sz) - 0.62) * 1.6; };
export const around = (y0, w) => (x, y) => { const t = (y - y0) / w; return Math.exp(-t * t); };

/** Trousers: hips, two legs with a soft knee, bunching over the boots. */
export function trousers(m, r, mat, col, o = {}) {
  const { at, d } = r, hy = at.hips[1], ky = at.shinL[1], R = o.r ?? 0.1, bot = o.bottom ?? 0.17, l = m.layer(o.name || 'trousers', mat, col, { res: 0.005, tris: 2400, w: W.legs(r), curv: 0.012, ...o.layer }), hx = d.hipW;
  l.add(ell([0, hy + 0.02, -0.005], [hx + R * 1.02, 0.125, R * 1.42]), 0.05); l.add(mir(ell([hx * 0.55, hy - 0.05, -R * 0.55], [R * 0.95, 0.12, R * 0.95])), 0.06);
  l.add(mir(cap([hx * 0.86, hy - 0.05, 0], [hx, ky + 0.03, 0.012], R * 1.12, R * 0.86)), 0.045); l.add(mir(cap([hx, ky + 0.05, 0.014], [hx, bot + 0.03, -0.012], R * 0.88, R * (o.taper ?? 0.74))), 0.05); l.add(mir(ell([hx, ky + 0.01, 0.036], [R * 0.74, 0.075, R * 0.66])), 0.05); l.add(mir(ell([hx, (ky + bot) / 2 + 0.03, -0.034], [R * 0.74, 0.12, R * 0.66])), 0.05);
  l.cut(half([0, bot, 0], [0, 1, 0]), 0.008);
  l.warp(folds((o.fold ?? 1) * 0.012, 7, 19, 7, (x, y) => 0.25 + around(bot + 0.06, 0.09)(x, y) + 0.8 * around(ky - 0.03, 0.06)(x, y) + 0.7 * around(hy - 0.13, 0.05)(x, y)), 0.02);
  return l;
}
/** Boots with a heel, tread, straps. Returns the leather layer so callers can add to it. */
export function boots(m, r, mat, col, o = {}) {
  const x = r.d.hipW, h = o.h ?? 0.24, k = o.k ?? 1, sole = o.sole ?? 0x1c1a19, w = (s) => 'shin' + s, wf = (X) => (X >= 0 ? 'shinL' : 'shinR'), M = (s) => mir(move(scl(s, k), [x, 0, 0]));
  const l = m.layer('boots', mat, col, { res: 0.0045, tris: 2000, w: wf, ...o.layer });
  l.add(M(cap([0, h / k, -0.018], [0, 0.10, -0.022], o.shaft ?? 0.082, 0.062)), 0); l.add(M(ell([0, 0.066, -0.034], [0.056, 0.062, 0.062])), 0.04); l.add(M(cap([0, 0.105, 0.012], [0, 0.066, 0.110], 0.056, 0.046)), 0.05); l.add(M(ell([0, 0.058, 0.140], [0.063, 0.044, 0.082])), 0.04);
  l.cut(half([0, 0.028 * k, 0], [0, 1, 0]), 0.003); l.cut(half([0, h, 0], [0, -1, 0]), 0.006); // flat below, open top
  l.warp((X, y, z) => { const t = around(0.115 * k, 0.045)(X, y) * sstep(-0.02, 0.03, z); return 0.004 * t * sin(y * 210 / k + z * 60); }, 0.006);
  if (o.cap !== false) l.seam(M(sph([0, 0.03, 0.215], 0.092)), 0.0014, 0.0022);
  const s2 = m.layer('soles', 'sole', sole, { res: 0.004, tris: 900, w: wf, l2: 0.12 }); const out = (c, rx, rz, y0, y1) => { const e = S((X, y, z) => { const q = hypot(X / rx, z / rz); return (q - 1) * min(rx, rz) * 0.9; }, [-rx, y0, -rz, rx, y1, rz]); return move(S((X, y, z) => max(e.f(X, y, z), abs(y - (y0 + y1) / 2) - (y1 - y0) / 2), [-rx, y0, -rz, rx, y1, rz]), c); };
  s2.add(M(uni(0.02, out([0, 0, 0.128], 0.070, 0.098, 0.004, 0.032), box([0, 0.018, 0.04], [0.050, 0.014, 0.10], 0.01), out([0, 0, -0.036], 0.060, 0.068, 0.0, 0.040))), 0); s2.cut(M(box([0, 0, 0.034], [0.09, 0.014, 0.026], 0.004)), 0.004); for (let i = 0; i < 5; i++) s2.cut(M(box([0, 0, 0.085 + i * 0.028], [0.09, 0.010, 0.004], 0.001)), 0.001);
  return l;
}
/** A sleeve (or bare arm) from shoulder to wrist. */
export function sleeve(m, r, s, mat, col, o = {}) {
  const a = r.at['arm' + s], e = r.at['fore' + s], h = r.at['hand' + s], R = o.r ?? r.d.armR * 1.15, sx = s === 'L' ? 1 : -1, end = o.end ?? 0.03;
  const l = m.layer((o.name || 'sleeve') + s, mat, col, { res: 0.0045, tris: 1500, w: W.sleeve(r, s), group: 'arm' + s, sees: ['body'], curv: 0.011, ...o.layer });
  l.add(ell([a[0] - sx * R * 0.12, a[1] - 0.005, 0], [R * (o.sh ?? 1.12), R * 1.14, R * 1.16]), 0); l.add(cap(a, add(e, [0, 0.02, 0]), R * 1.06, R * 0.90), 0.03); l.add(cap(add(e, [0, 0.03, -0.004]), add(h, [0, end + 0.02, 0]), R * 0.95, R * (o.cuff ?? 0.80)), 0.035);
  if (o.muscle) { l.add(ell([a[0] + sx * 0.006, lerp(a[1], e[1], 0.55), 0.018], [R * 0.72, 0.085, R * 0.72]), 0.05); l.add(ell([a[0], lerp(a[1], e[1], 0.5), -0.02], [R * 0.7, 0.1, R * 0.66]), 0.05); l.add(ell([a[0] + sx * 0.008, lerp(e[1], h[1], 0.25), 0.004], [R * 0.86, 0.085, R * 0.86]), 0.05); }
  l.cut(half([0, h[1] + end, 0], [0, 1, 0]), 0.005); if (o.top) l.cut(half([0, o.top, 0], [0, -1, 0]), 0.004);
  if (o.fold !== 0) l.warp(folds((o.fold ?? 1) * 0.011, 8, 24, 8, (x, y) => 0.22 + around(e[1] + 0.01, 0.055)(x, y) + 0.7 * around(h[1] + end + 0.05, 0.05)(x, y) + 0.4 * around(a[1] - 0.09, 0.04)(x, y), sx * 3), 0.02);
  return l;
}

/* ----------------------------------------------------------------------------
 * Head. Units are head radii around the head centre: x right-to-left, y up, z front.
 * ------------------------------------------------------------------------- */
export function face(m, r, skin, o = {}) {
  const e = r.d.eye, hs = r.d.headScale, p = { jaw: 0.6, chin: 0.2, chinY: -0.84, chinZ: 0.5, cheek: 1, brow: 0.1, nose: 1, noseW: 1, noseL: 1, ears: 1, neck: 0.3, mouthY: -0.52, mouthW: 0.24, smile: 0.03, lips: 1, lip: null, age: 0, cranium: [0.82, 0.82, 0.92], gaunt: 0, brot: 0, ...o }, H = r.H, sk = C(skin), R = r.d.headR, Y = hs[1] / 1.05;
  const l = m.layer('face', 'skin', skin, { res: o.res ?? 0.0036, tris: o.tris ?? 4200, w: W.neck(r), group: 'head', sees: ['body'], ao: 0.1, curv: 0.007, l1: 0.34, l2: 0.1, ...o.layer });
  const A = (s, k, c, cs) => l.add(H(s), k * R, c, cs), X = (s, k, c, cs) => l.cut(H(s), k * R, c, cs);
  A(ell([0, 0.26 * Y, -0.10], [p.cranium[0], p.cranium[1] * Y, p.cranium[2]]), 0); A(ell([0, -0.22 * Y, 0.12], [p.jaw, 0.70 * Y, 0.64]), 0.34); A(ell([0, p.chinY * Y, p.chinZ], [p.chin * 1.15, p.chin * 0.8, p.chin]), 0.34); A(mir(ell([p.jaw * 0.72, -0.46 * Y, 0.02], [0.18, 0.30, 0.30])), 0.3);
  A(mir(ell([0.40, -0.14, 0.52], [0.25 * p.cheek, 0.17, 0.22])), 0.24); if (p.gaunt) X(mir(ell([0.70, -0.42, 0.50], [0.17, 0.22, 0.26])), 0.55 * p.gaunt);
  A(mir(tube([[0.07, e.y + e.r * 1.02 - 0.01, 0.80, p.brow * 0.95], [e.x, e.y + e.r * 1.25 + p.brot * 0.06, 0.78, p.brow], [e.x + e.r * 1.25, e.y + e.r * 0.75 + p.brot * 0.1, 0.52, p.brow * 0.7]], 5)), 0.16);
  const nl = p.noseL, nw = p.noseW, n = p.nose; if (n) { const by = e.y + 0.02, ty = by - 0.36 * nl; A(tube([[0, by + 0.08, 0.76, 0.075 * n], [0, by - 0.10, 0.88, 0.075 * n], [0, ty + 0.05, 0.96 + 0.09 * n, 0.090 * n], [0, ty, 0.93 + 0.08 * n, 0.085 * n]], 5), 0.12); A(mir(ell([0.082 * nw * n, ty - 0.02, 0.88 + 0.03 * n], [0.062 * n, 0.056 * n, 0.082 * n])), 0.05); X(mir(ell([0.044 * nw * n, ty - 0.075 * n, 0.92 + 0.04 * n], [0.024 * n, 0.028 * n, 0.032 * n])), 0.03); }
  // mouth
  const my = p.mouthY, mw = p.mouthW, mz = o.mouthZ ?? 0.80, sm = p.smile; A(ell([0, my, mz - 0.14], [mw * 1.2, 0.17, 0.18]), 0.2); const lipC = p.lip ? C(p.lip) : mix(sk, C(0x9c4a3c), 0.42);
  if (p.lips) { A(mir(tube([[0, my + 0.040, mz + 0.045, 0.030 * p.lips], [mw * 0.5, my + 0.042 + sm * 0.2, mz + 0.012, 0.028 * p.lips], [mw * 0.98, my + sm, mz - 0.085, 0.013]], 5)), 0.035, lipC, 0.012 * R); A(mir(tube([[0, my - 0.052, mz + 0.030, 0.040 * p.lips], [mw * 0.5, my - 0.040 + sm * 0.2, mz + 0.004, 0.034 * p.lips], [mw * 0.96, my + sm, mz - 0.085, 0.012]], 5)), 0.035, lipC, 0.012 * R); }
  X(mir(tube([[0, my, mz + 0.085, 0.013], [mw * 0.5, my + 0.006 + sm * 0.25, mz + 0.05, 0.012], [mw, my + sm, mz - 0.05, 0.012], [mw * 1.12, my + sm * 1.4, mz - 0.10, 0.007]], 6)), 0.022, C(0x3a1512), 0.010 * R);
  // eye sockets and lids
  X(mir(ell([e.x, e.y - e.r * 0.02, e.z + e.r * 0.98], [e.r * 1.10, e.r * 0.92, e.r * 0.62])), 0.12); X(mir(sph([e.x, e.y, e.z], e.r * 1.05)), 0.02); A(mir(tube([[e.x - e.r * 1.0, e.y - e.r * 0.30, e.z + e.r * 0.62, 0.016], [e.x, e.y - e.r * 0.74, e.z + e.r * 0.86, 0.030], [e.x + e.r * 0.98, e.y - e.r * 0.22, e.z + e.r * 0.42, 0.016]], 5)), 0.05);
  if (p.age) { const q = p.age * 0.8; for (const [y, z] of [[0.62, 0.70], [0.74, 0.60], [0.50, 0.77]]) X(tube([[-0.36, y - 0.02, z - 0.16, 0.006], [-0.16, y + 0.02, z, 0.013 * q], [0, y - 0.005, z + 0.03, 0.014 * q], [0.16, y + 0.02, z, 0.013 * q], [0.36, y - 0.02, z - 0.16, 0.006]], 4), 0.05); X(mir(tube([[0.13, -0.20, 0.90, 0.010], [0.24, -0.36, 0.80, 0.018 * q], [0.30, -0.54, 0.68, 0.014 * q], [0.27, -0.70, 0.60, 0.006]], 5)), 0.06);  }
  if (p.ears) { const k = p.ears; A(mir(turn(uni(0.04, ell([0, 0.02, 0], [0.050, 0.23 * k, 0.15 * k]), tor([0.022, 0.03, 0], 0.145 * k, 0.026, [0, 0, PI / 2], [1.35, 0.85]), ell([0.01, -0.17 * k, 0.03], [0.040, 0.075, 0.06])), [0, -0.38, -0.06], [0.80 * p.cranium[0] / 0.82, e.y - 0.10, -0.06])), 0.05); X(mir(turn(ell([0.05, 0.02, 0.03], [0.034, 0.11 * k, 0.065 * k]), [0, -0.38, -0.06], [0.80 * p.cranium[0] / 0.82, e.y - 0.10, -0.06])), 0.03, mix(sk, C(0x8a3a2c), 0.35), 0.01 * R); }
  if (p.neck) { const y0 = r.at.head[1]; l.add(cap([0, y0 + R * 0.55, -R * 0.10], [0, y0 - 0.09, -0.012], p.neck * R * 1.05, p.neck * R * 1.2), 0.035); l.add(mir(tube([[0.055 * R / 0.25, y0 + R * 0.35, -0.02, 0.012], [0.032, y0 - 0.03, 0.035, 0.012], [0.014, y0 - 0.075, 0.052, 0.010]], 4)), 0.03); if (p.adam) l.add(sph([0, y0 - 0.005, p.neck * R * 0.98], 0.014), 0.02); }
  const dist = (P, a, q) => hypot((P[0] - a[0]) / q[0], (P[1] - a[1]) / q[1], (P[2] - a[2]) / q[2]);
  l.o.pre = (P, N, s, c) => { // blood under the skin, tired eyes, stubble, freckles
    const q = [abs(P[0] - r.HC[0]) / R, (P[1] - r.HC[1]) / R, (P[2] - r.HC[2]) / R]; const bl = p.blush ?? 0.5, w = (a, k) => clamp(1 - dist(q, a, k), 0, 1);
    c = mix(c, [c[0] * 0.98, c[1] * 0.70, c[2] * 0.66], bl * (w([0.42, -0.20, 0.66], [0.34, 0.26, 0.4]) * 0.75 + w([0, e.y - 0.34 * p.noseL, 1.02], [0.2, 0.2, 0.3]) * 0.8 + w([0.84, e.y - 0.1, -0.06], [0.2, 0.3, 0.3]) * 0.6 + w([0, p.chinY, 0.7], [0.3, 0.2, 0.3]) * 0.25));
    c = mix(c, [c[0] * 0.62, c[1] * 0.50, c[2] * 0.60], (p.tired ?? 0.35) * 0.8 * w([e.x, e.y - e.r * 0.3, e.z + e.r], [e.r * 1.8, e.r * 1.6, 0.5]));
    if (p.stubble) { const j = sstep(-0.18, -0.42, q[1]) * sstep(-0.35, 0.1, q[2]) * sstep(-1.25, -1.0, q[1]); c = mix(c, C(p.stubbleC ?? 0x59606a), p.stubble * j * (0.55 + 0.45 * noise(P[0] * 420, P[1] * 420, P[2] * 420))); s.r = lerp(s.r, 0.75, j * p.stubble); }
    if (p.freckles) { const f = noise(P[0] * 150, P[1] * 150, P[2] * 150), z = w([0.30, -0.12, 0.8], [0.42, 0.22, 0.4]); c = mix(c, mix(c, C(0x9a5a34), 0.6), p.freckles * clamp(f * 3 - 1.1, 0, 1) * clamp(z * 2.4, 0, 1)); }
    const wet = w([0, my, mz], [mw, 0.12, 0.2]); s.r = lerp(s.r, 0.32, wet * 0.8) - 0.06 * w([0, 0.6, 0.6], [0.6, 0.5, 0.6]); return c; };
  return l;
}
/** Eyeballs (with iris, pupil and catch light) and rotating upper lids. */
export function eyes(m, r, o = {}) {
  const e = r.d.eye, R = r.d.headR, er = e.r * R, q = { iris: 0x4a86a8, white: 0xf4efe8, pupil: 0x050507, size: 0.52, pup: 0.45, lid: 0xe0b89a, open: 0.62, slant: 0, lash: null, glow: null, ...o }, rows = [0, 0.5, 0.94, 1, 1.0001, 1.5, 1.9, 1.96, 2.2, 2.7, 3.4, 4.4, 5.6, 7];
  const iA = Math.asin(q.size), pA = iA * q.pup, irC = C(q.iris), wh = C(q.white), pu = C(q.pupil), SEG = 28;
  for (const s of q.only || [1, -1]) {
    const c = [s * e.x * R, r.HC[1] + e.y * R, r.HC[2] + e.z * R], pos = [], nor = [], col = [], mat = [], idx = [], A = [0, pA * 0.6, pA * 0.97, pA, pA * 1.06, lerp(pA, iA, 0.35), lerp(pA, iA, 0.7), iA * 0.9, iA * 0.97, iA * 1.03, iA * 1.2, 0.85, 1.1, 1.4, 1.75]; void rows;
    A.forEach((a, i) => { for (let j = 0; j <= SEG; j++) { const t = (j / SEG) * PI * 2, sn = sin(a), n = [sn * cos(t), sn * sin(t), cos(a)], bulge = 1 + 0.045 * sstep(iA * 1.05, 0, a); const yaw = s * (q.div ?? -0.02); const nx = n[0] * cos(yaw) + n[2] * sin(yaw), nz = n[2] * cos(yaw) - n[0] * sin(yaw); pos.push(c[0] + nx * er * bulge, c[1] + n[1] * er * bulge, c[2] + nz * er * bulge); nor.push(nx, n[1], nz);
      let k; if (i < 4) k = pu; else if (i < 9) { const u = (a - pA) / (iA - pA), st = 0.78 + 0.34 * noise(cos(t) * 5 + 9, sin(t) * 5, u * 1.2 + 4); k = irC.map((v) => clamp(v * st * lerp(0.75, 1.35, sstep(0.0, 0.7, u)) * (1 + 0.75 * sstep(0.2, -1, n[1] / sn)), 0, 1)); if (i === 4) k = mix(k, pu, 0.45); if (i === 8) k = k.map((v) => v * 0.28); if (i === 7) k = k.map((v) => v * 0.6); } else { const ed = sstep(0.55, 1.35, a); k = mix(wh, C(0xc98a80), ed * 0.55); if (i === 9) k = mix(k, irC, 0.25); }
      const hl = hypot(n[0] * 1 + 0.17, n[1] - 0.20) < 0.085 ? 1 : 0; void hl; const sh = 1 - 0.55 * sstep(0.25, 0.95, n[1]); col.push(k[0] * sh, k[1] * sh, k[2] * sh, 1 - 0.35 * sstep(0.9, 1.6, a)); mat.push(0.05, 0, 0, 0.5); } });
    const st = SEG + 1; for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j < SEG; j++) { const a = i * st + j, b = a + st; if (i) idx.push(a, b, a + 1); idx.push(b, b + 1, a + 1); }
    // catch light: a small bright disc just above the surface so the eyes stay alive in any light
    const b0 = pos.length / 3; for (const [lx, ly, lr, v] of [[-0.20, 0.24, 0.115, 1], [0.16, -0.20, 0.055, 0.7]]) { const b = pos.length / 3, put = (x, y) => { const z = sqrt(max(0, 1 - x * x - y * y)); pos.push(c[0] + x * er * 1.05, c[1] + y * er * 1.05, c[2] + z * er * 1.05); nor.push(x, y, z); }; void put; const gp = [], gi = []; put(lx, ly); col.push(v, v, v, 1); mat.push(0.05, 0, 0, 0.5); for (let j = 0; j <= 10; j++) { const t = (j / 10) * PI * 2; put(lx + cos(t) * lr, ly + sin(t) * lr); col.push(v, v, v, 1); mat.push(0.05, 0, 0, 0.5); if (j) idx.push(b, b + j, b + j + 1); } void gp; void gi; } void b0;
    if (q.glow) m.addRaw({ pos, nor, col: col.map((v, i) => (i % 4 === 3 ? 1 : v * q.glow)), idx, w: 'eyes', glow: true }); else m.addRaw({ pos, nor, col, mat, idx, w: 'eyes' });
  }
  if (q.lid != null) { // lids open at rest; the game turns them down to blink
    const l = m.layer('lids', 'skin', q.lid, { res: er * 0.075, tris: 420, w: 'lids', group: 'head', ao: 0.04, l2: 0.1, d: D.none }), c = [e.x * R, r.HC[1] + e.y * R, r.HC[2] + e.z * R], a = q.open, n = [q.slant * 0.5, -cos(a), sin(a)];
    const only = (s) => (q.only ? move(q.only[0] > 0 ? s : flipX(s), [0, 0, 0]) : mir(s));
    l.add(only(sph(c, er * 1.13)), 0); l.cut(only(half(add(c, [0, 0, 0]), n.map((v) => -v))), 0.004); { const lc = q.lash != null ? C(q.lash) : C(q.lid).map((v) => v * 0.22); l.add(only(inter(tor([0, 0, 0], er * 1.095, er * 0.05, { dir: n }).b ? move(tor([0, 0, 0], er * 1.095, er * 0.05, { dir: n }), c) : null, half(add(c, [0, 0, er * 0.1]), [0, 0, -1]))), 0.002, lc, 0.0015); }
  }
}
/** Bushy brow from short overlapping strands. */
export function brows(m, r, col, o = {}) {
  const e = r.d.eye, R = r.d.headR, l = m.layer('brows', 'hair', col, { res: 0.0032, tris: 700, w: 'head', group: 'head', ao: 0.05, uv: true, l2: 0.12 }), t = o.t ?? 1, a = o.tilt ?? 0, n = o.n ?? 5, up = o.up ?? 0, z0 = o.z ?? 0.90;
  const at = (u, dy = 0, dz = 0) => [lerp(e.x - e.r * (o.in ?? 0.92), e.x + e.r * 1.35, u), e.y + e.r * 1.40 + up + sin(u * PI) * 0.06 - a * (0.5 - u) * 0.34 + dy, lerp(z0, 0.60, u ** 1.7) + 0.012 + dz];
  l.add(r.H(mir(strip([[...at(0), 0.040 * t, 0.030 * t], [...at(0.3), 0.052 * t, 0.036 * t], [...at(0.65), 0.040 * t, 0.030 * t], [...at(1), 0.012, 0.010]], [0, 0.2, 1], 5))), 0);
  if (n) for (let i = 0; i < n; i++) { const u = (i + 0.3) / n, L2 = 0.20 * (o.len ?? 1); l.add(r.H(mir(strip([[...at(u, -0.022 * t, 0.006), 0.016 * t, 0.022 * t], [...at(min(1, u + L2 * 0.6), 0.030 * t, 0.018 * t), 0.018 * t, 0.018 * t], [...at(min(1.08, u + L2 * 1.5), 0.052 * t, 0.010), 0.005, 0.005]], [0, 0.2, 1], 4))), 0.012 * R); }
  return l;
}
/** Locks of hair that hug the skull and then lift off. locks: [{ a: azimuth (0 = front, + = left), e: elevation, to: [x,y,z] flow, len, w, t, lift, curl }] */
export function hair(m, r, col, locks, o = {}) {
  const R = r.d.headR, cr = o.cranium || [0.82, 0.82 * r.d.headScale[1] / 1.05, 0.92], cc = [0, 0.26 * r.d.headScale[1] / 1.05, -0.10], g = o.grow ?? 0.026, surf = (a, e2, k = 0) => [cc[0] + sin(a) * cos(e2) * (cr[0] + k), cc[1] + sin(e2) * (cr[1] + k), cc[2] + cos(a) * cos(e2) * (cr[2] + k)];
  const l = m.layer(o.name || 'hair', 'hair', col, { res: o.res ?? 0.0042, tris: o.tris ?? 3600, w: o.w || 'head', group: 'head', ao: 0.09, curv: 0.007, uv: true, l1: 0.36, l2: 0.12, ...o.layer });
  if (o.cap !== false) { const c = sub(ell(cc, [cr[0] + g, cr[1] + g, cr[2] + g]), half([0, o.capY ?? 0.28, o.capZ ?? 0.35], o.capN || [0, 0.75, -0.66])); l.add(r.H(o.capCut ? sub(c, o.capCut, 0.03) : c), 0); }
  const nr = (p) => { const v = [(p[0] - cc[0]) / cr[0] ** 2, (p[1] - cc[1]) / cr[1] ** 2, (p[2] - cc[2]) / cr[2] ** 2], q = hypot(...v); return v.map((x) => x / q); };
  for (const k of locks) {
    let p = surf(k.a, k.e, 0.0), n = nr(p), f = k.to.slice(); const N = 7, L2 = k.len, st = L2 / (N - 1), pts = [], side = [f[1] * n[2] - f[2] * n[1], f[2] * n[0] - f[0] * n[2], f[0] * n[1] - f[1] * n[0]];
    for (let i = 0; i < N; i++) { const u = i / (N - 1), prof = (k.root ?? 0.7) + (1 - (k.root ?? 0.7)) * sstep(0, 0.35, u), tp = (1 - sstep(k.tip ?? 0.45, 1.02, u)) ** 0.8; pts.push([...p.map((v, j) => v + n[j] * 0.02), max(0.006, k.w * prof * tp), max(0.005, k.t * prof * tp)]); n = nr(p); let q = f.map((v, j) => v + side[j] * (k.curl || 0) * u * 2 + n[j] * ((k.lift || 0) * u * u * 2 - 0.0)); const h = q[0] * n[0] + q[1] * n[1] + q[2] * n[2]; if ((k.lift || 0) * u < 0.12) q = q.map((v, j) => v - n[j] * h); q[1] -= (k.drop || 0) * u; const ql = hypot(...q); p = p.map((v, j) => v + (q[j] / ql) * st); const inside = hypot((p[0] - cc[0]) / (cr[0] + 0.02), (p[1] - cc[1]) / (cr[1] + 0.02), (p[2] - cc[2]) / (cr[2] + 0.02)); if (inside < 1) p = p.map((v, j) => cc[j] + (v - cc[j]) / inside); }
    l.add(r.H(strip(pts, (q) => nr(q), 4, 0, k.ridge ?? 0.16)), (k.k ?? 0.018) * R, k.c ? C(k.c) : null, 0.003);
  }
  return l;
}
/** Deterministic random numbers for scattering details. */
export const rnd = (seed) => { let s = seed >>> 0; return (a = 0, b = 1) => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; let t = Math.imul(s ^ (s >>> 13), 3266489917); t ^= t >>> 16; return a + ((t >>> 0) / 4294967296) * (b - a); }; };
