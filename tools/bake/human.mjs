// =============================================================================
// human.mjs — shared anatomy for two-legged characters: skeleton, hands, face,
// eyes with moving lids, hair locks, trousers, boots, sleeves, straps.
// All shapes are placed in rest-pose space: feet at y = 0, facing +Z, arms down.
// =============================================================================
import { Model, L, C, D, lerp, sstep, S, sph, ell, cap, tor, half, tube, strip, uni, mir, flipX, move, scl } from './kit.mjs';
const { sin, cos, PI, abs, max, hypot } = Math;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** Skeleton with the joint names the game animates. Returns bone specs plus world positions of every joint. */
export function skeleton(o, extra = {}) {
  const d = { legLen: 0.82, hipW: 0.13, torsoLen: 0.62, torsoR: 0.22, torsoScale: [1.12, 1, 0.82], shoulderW: 0.29, armLen: 0.64, armR: 0.075, headR: 0.25, headScale: [1, 1.05, 1], neck: 0.07, ...o };
  const armY = d.armY ?? d.torsoLen - 0.05, up = d.armLen / 2, lo = d.armLen - up, th = d.legLen / 2, sh = d.legLen - th, hc = [0, d.headR * d.headScale[1] * 0.92, 0], eye = d.eye || { x: 0.35, y: 0.12, z: 0.62, r: 0.36 };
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

/* ---- cartoon hands, three fat fingers and a thumb: authored for the right hand around the wrist; +X is towards the body, -Y is down the arm ---- */
export function hand(kind, k = 1) {
  const o = [], z = [0.018, -0.018, -0.053], R = 0.0215;
  o.push(uni(0.03, cap([0, 0.02, 0], [-0.003, -0.03, -0.014], 0.031, 0.038), ell([-0.010, -0.058, -0.018], [0.030, 0.046, 0.056])));
  if (kind === 'fist') {
    z.forEach((q) => o.push(tube([[-0.026, -0.078, q, R], [-0.018, -0.110, q, R], [0.010, -0.118, q, R], [0.032, -0.098, q, R * 0.95], [0.028, -0.072, q, R * 0.85]], 4)));
    o.push(tube([[0.002, -0.018, 0.028, 0.024], [0.024, -0.046, 0.040, 0.022], [0.036, -0.078, 0.032, 0.020]], 4));
  } else {
    const c = kind === 'open' ? 0.2 : 1; z.forEach((q, i) => { const sp = (1 - i) * 0.010; o.push(tube([[-0.018, -0.084, q, R], [-0.018 + 0.004 * c, -0.122, q + sp, R], [-0.010 + 0.022 * c, -0.150 + i * 0.004, q + sp * 1.6, R * 0.92]], 4)); });
    o.push(tube([[0.002, -0.018, 0.028, 0.024], [0.020, -0.052, 0.052, 0.021], [0.028, -0.086, 0.056, 0.019]], 4));
  }
  return o.map((s) => scl(s, k));
}
/** Hand shapes moved to a wrist joint. */
export const handAt = (r, s, kind, k) => hand(kind, k ?? r.d.armR / 0.075).map((q) => move(s === 'L' ? flipX(q) : q, r.at['hand' + s]));
/** Skin or glove layers for both hands. */
export function hands(m, r, mat, col, o = {}) {
  const k = o.k ?? r.d.armR / 0.075;
  for (const s of ['L', 'R']) { const l = m.layer('hand' + s, mat, col, { res: 0.0036, tris: 900, w: W.arm(r, s), group: 'arm' + s, sees: ['body'], ao: 0.06, l1: 0.34, l2: 0.1, ...o.layer }); handAt(r, s, o[s] || (s === 'R' ? 'fist' : 'curl'), k).forEach((q, i) => l.add(q, i ? (i === 4 ? 0.014 : 0.006) * k : 0)); if (o.extra) o.extra(l, s, r.at['hand' + s], k); }
}

/* ---- cartoon clothes hang smooth: no wrinkles, just tubes ---- */
export const around = (y0, w) => (x, y) => { const t = (y - y0) / w; return Math.exp(-t * t); };

/** Trousers: a round seat and two straight tubes. */
export function trousers(m, r, mat, col, o = {}) {
  const { at, d } = r, hy = at.hips[1], R = o.r ?? 0.07, bot = o.bottom ?? 0.10, l = m.layer(o.name || 'trousers', mat, col, { res: 0.0056, tris: 1300, w: W.legs(r), ...o.layer }), hx = d.hipW;
  l.add(ell([0, hy + 0.015, 0], [hx + R * 1.02, 0.095, R * (o.seat ?? 1.55)]), 0.04); l.add(mir(cap([hx, hy - 0.03, 0], [hx, bot + 0.02, 0], R * 1.06, R * (o.taper ?? 0.92))), 0.04);
  l.cut(half([0, bot, 0], [0, 1, 0]), 0.006); return l;
}
/** Round cartoon shoes, or boots when h is raised. Returns the upper so callers can add to it. */
export function boots(m, r, mat, col, o = {}) {
  const x = r.d.hipW, h = o.h ?? 0.13, k = o.k ?? 1, sole = o.sole ?? 0xf1ead8, wf = (X) => (X >= 0 ? 'shinL' : 'shinR'), M = (s) => mir(move(scl(s, k), [x, 0, 0]));
  const l = m.layer('boots', mat, col, { res: 0.005, tris: 1100, w: wf, r: 0.7, ...o.layer });
  l.add(M(cap([0, h / k, -0.01], [0, 0.075, -0.015], o.shaft ?? 0.066, 0.064)), 0); l.add(M(ell([0, 0.066, 0.075], [0.078, 0.066, 0.125])), 0.04);
  l.cut(half([0, 0.030 * k, 0], [0, 1, 0]), 0.003); l.cut(half([0, h, 0], [0, -1, 0]), 0.006); if (o.cuff) l.add(mir(tor([x, h - 0.012, -0.01 * k], (o.shaft ?? 0.066) * k, 0.018)), 0.004, C(o.cuff));
  m.layer('soles', 'sole', sole, { res: 0.005, tris: 420, w: wf, l2: 0.2, d: D.none }).add(M(S((X, y, z) => max((hypot(X / 0.084, (z - 0.055) / 0.150) - 1) * 0.08, abs(y - 0.016) - 0.016), [-0.09, 0, -0.1, 0.09, 0.034, 0.21])), 0); return l;
}
/** A tube of a sleeve (or a bare arm) from shoulder to wrist. */
export function sleeve(m, r, s, mat, col, o = {}) {
  const a = r.at['arm' + s], e = r.at['fore' + s], h = r.at['hand' + s], R = o.r ?? r.d.armR, sx = s === 'L' ? 1 : -1, end = o.end ?? 0.03;
  const l = m.layer((o.name || 'sleeve') + s, mat, col, { res: 0.0048, tris: 800, w: W.sleeve(r, s), group: 'arm' + s, sees: ['body'], ...o.layer });
  l.add(ell([a[0] - sx * R * 0.12, a[1] - 0.004, 0], [R * (o.sh ?? 1.12), R * 1.12, R * 1.12]), 0); l.add(cap(a, e, R * 1.0, R * 0.95), 0.03); l.add(cap(e, add(h, [0, end + 0.01, 0]), R * 0.95, R * (o.cuff ?? 0.95)), 0.02);
  l.cut(half([0, h[1] + end, 0], [0, 1, 0]), 0.005); if (o.top) l.cut(half([0, o.top, 0], [0, -1, 0]), 0.004); return l;
}

/* ----------------------------------------------------------------------------
 * Head. Units are head radii around the head centre: x right-to-left, y up, z front.
 * ------------------------------------------------------------------------- */
/** A drawn ink line that lies on the front of a layer: pts are [x, y] (or [x, y, width]) in head units. */
export function drawn(m, r, l, pts, o = {}) {
  const R = r.d.headR, w = o.w ?? 0.026; l.finish(); const P = pts.map(([x, y, q]) => { const X = r.HC[0] + x * R, Yy = r.HC[1] + y * R; let z = r.HC[2] + 1.7 * R; for (let i = 0; i < 80; i++) { const f = l.f(X, Yy, z); if (f < 0.0004 || z < r.HC[2] - R) break; z -= Math.max(0.0006, f * 0.6); } return [X, Yy, z - (q ?? w) * R * 0.25, (q ?? w) * R]; });
  return m.layer(o.name || 'line', 'poly', o.c ?? 0x2a1014, { res: 0.0042, tris: o.tris ?? 260, w: o.bone || 'head', group: 'line', d: D.none, r: 0.95, l1: 0.6, l2: 0.3 }).add(tube(P, 5), 0);
}
export function face(m, r, skin, o = {}) {
  const e = r.d.eye, p = { jaw: 0.62, chinY: -0.70, nose: 1, noseY: -0.16, ears: 1, neck: 0.22, mouthY: -0.52, mouthW: 0.30, smile: 0.05, skew: 0, crease: 0, ink: 0x3a1512, ...o }, H = r.H, R = r.d.headR, Y = r.d.headScale[1] / 1.05;
  const l = m.layer('face', 'skin', skin, { res: o.res ?? 0.0044, tris: o.tris ?? 2200, w: W.neck(r), group: 'head', sees: ['body'], ao: 0.1, r: 0.9, l1: 0.4, l2: 0.14, ...o.layer });
  const A = (s, k, c, cs) => l.add(H(s), k * R, c, cs);
  A(ell([0, 0.12 * Y, -0.04], [0.90, 0.88 * Y, 0.90]), 0); A(ell([0, p.chinY * Y + 0.30, 0.10], [p.jaw, 0.42, 0.66]), 0.42);
  if (p.nose) { const n = p.nose; A(tube([[0, p.noseY + 0.16, 0.86, 0.07 * n], [0, p.noseY, 1.02, 0.105 * n], [0, p.noseY - 0.03, 1.00, 0.10 * n]], 4), 0.05); }
  if (p.ears) A(mir(ell([0.90, e.y - 0.16, -0.06], [0.10, 0.19 * p.ears, 0.14 * p.ears])), 0.03);
  if (p.neck) { const y0 = r.at.head[1]; l.add(cap([0, y0 + R * 0.5, -0.01], [0, y0 - 0.09, -0.01], p.neck * R, p.neck * R * 1.05), 0.02); }
  const mw = p.mouthW, my = p.mouthY, at = (u) => [u * mw, my + p.smile * u * u + p.skew * u, 0.014 + 0.014 * (1 - u * u)];
  if (mw) drawn(m, r, l, [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map(at), { name: 'mouth', c: p.ink });
  if (p.crease) for (const s of [1, -1]) drawn(m, r, l, [0, 0.5, 1].map((u) => [s * (mw + 0.05 + 0.04 * sin(u * PI)), my + p.smile + s * p.skew + (0.5 - u) * p.crease, 0.014]), { name: 'crease', c: p.ink, tris: 120 });
  return l;
}
/** Big round cartoon eyes with a dot for a pupil, and lids that give them an expression and blink. */
export function eyes(m, r, o = {}) {
  const e = r.d.eye, R = r.d.headR, er = e.r * R, q = { white: 0xffffff, pupil: 0x060608, pup: 0.22, lid: 0xe0b89a, open: 0.9, slant: 0, look: [0, 0], cross: 0.05, only: null, ...o };
  for (const s of q.only || [1, -1]) {
    const c = [s * e.x * R, r.HC[1] + e.y * R, r.HC[2] + e.z * R], pos = [], nor = [], col = [], mat = [], idx = [], P = q.pup, A = [0, P * 0.7, P, P * 1.001 + 0.004, 0.5, 0.85, 1.2, 1.57, 2.0, 2.5, PI], SEG = 26, st = SEG + 1, yaw = -s * q.cross + q.look[0], pit = -q.look[1], w = C(q.white), k = C(q.pupil);
    A.forEach((a, i) => { for (let j = 0; j <= SEG; j++) { const t = (j / SEG) * PI * 2; let n = [sin(a) * cos(t), sin(a) * sin(t), cos(a)]; n = [n[0], n[1] * cos(pit) - n[2] * sin(pit), n[2] * cos(pit) + n[1] * sin(pit)]; n = [n[0] * cos(yaw) + n[2] * sin(yaw), n[1], n[2] * cos(yaw) - n[0] * sin(yaw)]; pos.push(c[0] + n[0] * er, c[1] + n[1] * er, c[2] + n[2] * er); nor.push(...n); col.push(...(i < 3 ? k : w), 1); mat.push(0, 0, 0, 0.5); } });
    for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j < SEG; j++) { const a = i * st + j, b = a + st; if (i) idx.push(a, b, a + 1); if (i + 2 < A.length) idx.push(b, b + 1, a + 1); }
    m.addRaw({ pos, nor, col, mat, idx, w: 'eyes' });
  }
  if (q.lid != null) { // upper lids: `open` is how far they are pulled up, `slant` tilts them (positive = cross, negative = worried)
    const l = m.layer('lids', 'skin', q.lid, { res: er * 0.07, tris: 520, w: 'lids', group: 'head', ao: 0.04, l2: 0.2, d: D.none, r: 0.9 }), c = [e.x * R, r.HC[1] + e.y * R, r.HC[2] + e.z * R], a = q.open, n = [q.slant * 0.7, -cos(a), sin(a)], only = (s) => (q.only ? (q.only[0] > 0 ? s : flipX(s)) : mir(s));
    l.add(only(sph(c, er * 1.07)), 0); l.cut(only(half(c, n.map((v) => -v))), 0.003);
  }
}
/** One brush stroke over each eye. */
export function brows(m, r, col, o = {}) {
  const e = r.d.eye, R = r.d.headR, l = m.layer('brows', 'hair', col, { res: 0.0042, tris: 260, w: 'head', group: 'head', ao: 0.05, l2: 0.3, d: D.none, r: 0.95 }), t = o.t ?? 1, a = o.tilt ?? 0, up = o.up ?? 0, z0 = o.z ?? 0.93;
  const at = (u, w) => [lerp(e.x - e.r * (o.in ?? 0.78), e.x + e.r * 0.95, u), e.y + e.r * 1.12 + up + sin(u * PI) * 0.05 * (o.arch ?? 1) - a * (0.5 - u) * 0.36, lerp(z0, z0 - 0.20, u * u), w * t, 0.045 * t];
  l.add(r.H(mir(strip([at(0, 0.055), at(0.35, 0.070), at(0.7, 0.055), at(1, 0.022)], [0, 0.15, 1], 5))), 0); return l;
}
/** Hair as a few fat shapes. puffs: [x, y, z, radius] in head units; smoothing k keeps the creases between them. */
export function puffs(m, r, col, list, o = {}) {
  const l = m.layer(o.name || 'hair', 'hair', col, { res: o.res ?? 0.0062, tris: o.tris ?? 1800, w: o.w || 'head', group: 'head', ao: 0.08, d: D.none, r: 0.95, crease: o.crease ?? 0.45, ...o.layer });
  for (const [x, y, z, q] of list) l.add(r.H(x ? mir(sph([x, y, z], q)) : sph([0, y, z], q)), (o.k ?? 0.05) * r.d.headR); return l;
}
/** Deterministic random numbers for scattering details. */
export const rnd = (seed) => { let s = seed >>> 0; return (a = 0, b = 1) => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; let t = Math.imul(s ^ (s >>> 13), 3266489917); t ^= t >>> 16; return a + ((t >>> 0) / 4294967296) * (b - a); }; };
