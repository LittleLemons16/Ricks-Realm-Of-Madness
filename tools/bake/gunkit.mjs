// =============================================================================
// gunkit.mjs — hard-surface parts for weapons and machines: barrels, rails,
// grips, trigger groups, vents, screws, cables, glass energy cells.
// Weapons point along +Z, up is +Y, the hand holds the grip near the origin.
// =============================================================================
import { Model, L, C, D, mix, clamp, lerp, sstep, noise, S, sph, ell, cap, box, cbox, cyl, rod, prism, tor, half, tube, strip, uni, sub, inter, off, shell, mir, move, scl, turn, plate, extr, barrel, lathe, ring, rep, band } from './kit.mjs';
const { sin, cos, PI, abs, max, min, hypot } = Math;
export const Z = { dir: [0, 0, 1] }, Xd = { dir: [1, 0, 0] };
export class Gun extends Model {
  constructor(id, o = {}) { super(id, o); this.lay = {}; this.res = o.res ?? 0.0024; }
  /** One layer per finish; colours can vary per part. */
  k(name, mat, col, o = {}) { return (this.lay[name] ||= this.layer(name, mat, col, { res: this.res, tris: 2600, ao: 0.05, curv: 0.0035, cvk: 0.9, nw: 0.9, l1: 0.34, l2: 0.1, ...o })); }
  get body() { return this.lay.body; } get dark() { return this.lay.dark; } get steel() { return this.lay.steel; }
  finish(o = {}) { return this; }
  /** Ergonomic pistol grip with finger grooves and rubber panels. */
  grip(o = {}) {
    const q = { z: 0.018, y: -0.002, len: 0.125, rake: 0.20, w: 0.0195, d: 0.030, col: 0x1b1d20, ...o }, l = this.k('grip', 'rubber', q.col, { tris: 1100 }), dir = [0, -cos(q.rake), -sin(q.rake)], p = (t, f = 0) => [0, q.y + dir[1] * t + f * dir[2] * -1, q.z + dir[2] * t + f * -dir[1] * -1 * -1]; void p;
    const at = (t, f) => [0, q.y - cos(q.rake) * t - sin(q.rake) * f, q.z - sin(q.rake) * t + cos(q.rake) * f];
    const s = box(at(q.len / 2, 0), [q.w, q.len / 2, q.d], 0.014, [q.rake, 0, 0]); l.add(s, 0).add(ell(at(q.len * 0.2, -q.d * 0.9), [q.w * 0.85, 0.034, 0.014], [q.rake, 0, 0]), 0.014); for (let i = 0; i < 4; i++) l.cut(rod([-0.03, at(0.022 + i * 0.026, q.d * 1.14)[1], at(0.022 + i * 0.026, q.d * 1.14)[2]], [0.03, at(0.022 + i * 0.026, q.d * 1.14)[1], at(0.022 + i * 0.026, q.d * 1.14)[2]], 0.0115, 0.002), 0.006);
    const e = at(q.len + 0.004, -0.001); this.dark.add(box(e, [q.w * 1.12, 0.0065, q.d * 1.12], 0.004, [q.rake, 0, 0]), 0); this.steel.add(rod([-q.w * 1.05, ...at(q.len * 0.62, -q.d * 0.35).slice(1)], [q.w * 1.05, ...at(q.len * 0.62, -q.d * 0.35).slice(1)], 0.0055, 0.0015), 0); return at;
  }
  /** Trigger, guard. */
  trigger(o = {}) { const q = { z: 0.072, y: 0.004, ...o }; this.dark.add(tube([[0, q.y - 0.002, q.z + 0.050, 0.0052], [0, q.y - 0.036, q.z + 0.045, 0.0050], [0, q.y - 0.052, q.z + 0.012, 0.0050], [0, q.y - 0.050, q.z - 0.024, 0.0050], [0, q.y - 0.034, q.z - 0.036, 0.0055]], 5), 0.003); this.steel.add(tube([[0, q.y, q.z + 0.006, 0.0050], [0, q.y - 0.020, q.z + 0.003, 0.0045], [0, q.y - 0.037, q.z + 0.012, 0.0032]], 4), 0); return this; }
  /** Toothed accessory rail along the top. */
  rail(z0, z1, y, w = 0.0125, l = this.dark) { l.add(box([0, y, (z0 + z1) / 2], [w * 0.72, 0.0045, (z1 - z0) / 2], 0.001), 0); const n = Math.round((z1 - z0) / 0.0125); for (let i = 0; i <= n; i++) l.add(cbox([0, y + 0.0052, lerp(z0 + 0.004, z1 - 0.004, i / n)], [w, 0.0036, 0.0036], 0.0014), 0); return this; }
  /** Hex screws on both flanks. */
  screws(list, r = 0.0052, l = this.steel) { for (const [x, y, z] of list) for (const s of [1, -1]) { l.add(rod([s * (x - 0.004), y, z], [s * (x + 0.0022), y, z], r, 0.0012), 0); l.cut(prism([s * (x + 0.0026), y, z], r * 0.52, 0.0022, 6, 0.0002, Xd), 0.0002, C(0x08090a)); } return this; }
  /** Row of slanted cooling slots cut into a layer on both flanks. */
  vents(l, x, y, z0, z1, n, h = 0.016, w = 0.0032, slant = 0.4) { for (let i = 0; i < n; i++) { const z = lerp(z0, z1, n > 1 ? i / (n - 1) : 0.5); for (const s of [1, -1]) l.cut(box([s * x, y, z], [0.008, h, w], 0.0026, [slant, 0, 0]), 0.0012, C(0x050506)); } return this; }
  cable(pts, r = 0.0055, col = 0x141517) { const l = this.k('cables', 'rubber', col, { tris: 700, d: D.none, r: 0.55 }); l.add(tube(pts.map((p) => [...p.slice(0, 3), p[3] ?? r]), 6), 0); return this; }
  /** Glowing part. fn(p, n) can shape the brightness. */
  glow(shape, col, k = 1.6, tris = 260, name = 'glow', fn) { const c = C(col), l = (this.lay[name] ||= this.layer(name, 'gloss', col, { glow: true, res: this.res, tris, l1: 0.4, l2: 0.15, paint: (p, n) => { const t = (fn ? fn(p, n) : 0.72 + 0.4 * max(0, n[1])) * k; return c.map((v) => v * t + t * 0.05); } })); for (const s of [].concat(shape)) l.add(s, 0); return this; }
  /** Rear aperture and front post. */
  sights(zr, zf, y, col = 0x9dff6a) { const l = this.dark; l.add(cbox([0, y + 0.004, zr], [0.013, 0.006, 0.007], 0.002), 0); for (const s of [1, -1]) l.add(cbox([s * 0.0105, y + 0.014, zr], [0.0035, 0.009, 0.006], 0.0015), 0.001); l.add(cbox([0, y + 0.006, zf], [0.004, 0.012, 0.007], 0.0015), 0); this.glow([sph([0, y + 0.0155, zf - 0.0062], 0.0022), sph([0.0105, y + 0.018, zr - 0.0052], 0.0019), sph([-0.0105, y + 0.018, zr - 0.0052], 0.0019)], col, 2); return this; }
}
/** Standard start: painted body, dark frame, bright steel. */
export function gun(id, o = {}) { const g = new Gun(id, o); g.k('body', o.bodyMat || 'paint', o.body ?? 0x8a9096, o.bodyO); g.k('dark', 'gun', o.dark ?? 0x24272b, o.darkO); g.k('steel', 'metal', o.steel ?? 0x9aa0a6, { tris: 1300, ...o.steelO }); return g; }
