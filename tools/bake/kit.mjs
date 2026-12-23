// =============================================================================
// kit.mjs — turns sculpted layers into game meshes: materials, occlusion,
// edge wear, bone weights, simplification and detail levels.
// =============================================================================
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { Layer, mesh, rgb, mix, clamp, lerp, sstep, fbm, noise } from './sdf.mjs';
export * from './sdf.mjs';
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const { abs, max, min, sqrt, sin, cos, PI, hypot, round } = Math;

/** Detail ids match the texture layers in js/heromat.js. */
export const D = { none: 0, skin: 1, weave: 2, denim: 3, leather: 4, brushed: 5, cast: 6, grip: 7, hair: 8, hide: 9, flesh: 10, stone: 11, feather: 12, carbon: 13, fur: 14 };
export const MAT = {
  skin: { r: 0.52, m: 0, d: D.skin }, cloth: { r: 0.86, m: 0, d: D.weave }, denim: { r: 0.88, m: 0, d: D.denim }, leather: { r: 0.5, m: 0, d: D.leather }, metal: { r: 0.34, m: 1, d: D.brushed }, dark: { r: 0.42, m: 0.9, d: D.brushed },
  gun: { r: 0.4, m: 0.75, d: D.cast }, paint: { r: 0.42, m: 0.12, d: D.cast }, poly: { r: 0.62, m: 0, d: D.cast }, rubber: { r: 0.8, m: 0, d: D.grip }, hair: { r: 0.46, m: 0, d: D.hair }, fur: { r: 0.78, m: 0, d: D.fur }, hide: { r: 0.6, m: 0, d: D.hide }, flesh: { r: 0.36, m: 0, d: D.flesh },
  stone: { r: 0.88, m: 0, d: D.stone }, gloss: { r: 0.08, m: 0, d: D.none }, chrome: { r: 0.12, m: 1, d: D.none }, gold: { r: 0.26, m: 1, d: D.brushed }, bone: { r: 0.5, m: 0, d: D.none }, feather: { r: 0.62, m: 0, d: D.feather }, carbon: { r: 0.36, m: 0.2, d: D.carbon }, sole: { r: 0.85, m: 0, d: D.grip }, wood: { r: 0.45, m: 0, d: D.hair },
};
/** New layer: L(name, material, colour, options). Options: res, tris, w (bone name or weight function), paint, group, glow. */
export const L = (name, m, c, o = {}) => new Layer(name, { ...MAT[m], kind: m, c0: rgb(c), res: 0.005, tris: 1500, group: 'body', ...o });
export const C = rgb;

/** Hand-painted look: dirt gathers in cavities, edges catch light, colour drifts slightly. */
function defaultPaint(l, p, n, s, c) {
  const k = l.kind, cav = clamp(-s.cv, 0, 1), edge = clamp(s.cv, 0, 1), dr = fbm(p[0] * 9, p[1] * 9, p[2] * 9, 3);
  if (k === 'metal' || k === 'dark' || k === 'gun' || k === 'paint' || k === 'chrome' || k === 'gold' || k === 'carbon') {
    const wear = clamp(edge * 1.5 - 0.25 + dr * 0.55, 0, 1) * (l.wear ?? 1);
    if (k === 'paint' || k === 'gun') { c = mix(c, k === 'paint' ? [0.42, 0.43, 0.45] : [0.36, 0.37, 0.4], wear * 0.72); s.m = lerp(s.m, 1, wear * 0.8); s.r = lerp(s.r, 0.34, wear * 0.6); } else c = mix(c, c.map((v) => min(1, v * 1.7 + 0.04)), wear * 0.6);
    const g = cav * 0.62 + clamp(dr * 0.25, 0, 0.2); c = c.map((v) => v * (1 - g)); s.r = clamp(s.r + cav * 0.3 + dr * 0.05, 0.05, 1); s.x = wear;
  } else if (k === 'hair') { const tt = s.t == null ? 1 : lerp(0.58, 1.12, sstep(0.05, 0.75, s.t)); c = c.map((v) => v * (1 - cav * 0.55) * (0.95 + dr * 0.12) * tt); }
  else if (k === 'skin') { c = [c[0] * (1 - cav * 0.26), c[1] * (1 - cav * 0.42), c[2] * (1 - cav * 0.42)]; c = c.map((v) => v * (1 + dr * 0.05)); s.x = clamp(0.35 + edge * 0.5, 0, 1); }
  else { c = c.map((v) => v * (1 - cav * 0.42) * (1 + dr * 0.10)); c = mix(c, c.map((v) => min(1, v * 1.35 + 0.02)), clamp(edge * 0.9 - 0.15, 0, 1) * (l.wear ?? 0.5)); }
  return c;
}

export class Model {
  constructor(id, o = {}) { this.id = id; this.bones = o.bones || null; this.dims = o.dims || {}; this.layers = []; this.raw = []; this.o = o; }
  layer(...a) { const l = a[0] instanceof Layer ? a[0] : L(...a); this.layers.push(l); return l; }
  /** Ready-made triangles (eyes, lenses): { pos, nor, col, mat, idx, w, glow } */
  addRaw(r) { this.raw.push(r); return r; }
  prepare() { if (this.ready) return; this.ready = true; this.layers = this.layers.filter((l) => l.ops.some((o) => o.t === 0)); for (const l of this.layers) l.finish(); this.DIRS = null; }
  /** Bake layer number `li` on its own, so layers can be spread over several processes. */
  bakeLayer(li, log = () => {}) {
    this.prepare(); const q = this.o.q ?? 1, l = this.layers[li], boneIds = this.bones ? Object.keys(this.bones) : [];
    const DIRS = []; for (let i = 0; i < 18; i++) { const y = 1 - (i + 0.5) / 18, a = i * 2.39996, r = sqrt(1 - y * y); DIRS.push([r * cos(a), y, r * sin(a)]); }
    {
      const t0 = Date.now(), M = mesh(l, l.o.res / q), n = M.pos.length / 3; if (!n) { console.warn('empty layer', this.id, l.name); return null; }
      const occ = this.layers.filter((o) => !o.o.glow && !o.o.noAO && (o.o.group === l.o.group || (l.o.sees || []).includes(o.o.group))), h = l.o.curv ?? l.o.res * 1.6, sc = l.o.ao ?? 0.16;
      // simplify first against position + normal, then shade only the vertices that survive
      const col = new Float32Array(n * 3), tmp = [0, 0, 0]; for (let i = 0; i < n; i++) { l.colour(M.pos[i * 3], M.pos[i * 3 + 1], M.pos[i * 3 + 2], tmp); col.set(tmp, i * 3); }
      const attr = new Float32Array(n * 6); for (let i = 0; i < n; i++) { attr.set(M.nor.subarray(i * 3, i * 3 + 3), i * 6); for (let k = 0; k < 3; k++) attr[i * 6 + 3 + k] = sqrt(col[i * 3 + k]); }
      const nw = l.o.nw ?? 0.5, W = [nw, nw, nw, 0.7, 0.7, 0.7], simp = (idx, tris) => (idx.length <= tris * 3 ? idx : MeshoptSimplifier.simplifyWithAttributes(idx, M.pos, 3, attr, 6, W, null, tris * 3, 1, [])[0]);
      const lods = [simp(M.idx, round(l.o.tris))]; lods.push(simp(lods[0], round(l.o.tris * (l.o.l1 ?? 0.36)))); lods.push(simp(lods[1], round(l.o.tris * (l.o.l2 ?? 0.11))));
      const map = new Int32Array(n).fill(-1), keep = []; for (const i of lods[0]) if (map[i] < 0) { map[i] = keep.length; keep.push(i); }
      const v = keep.length, R = { n: v, pos: new Float32Array(v * 3), nor: new Float32Array(v * 3), col: new Float32Array(v * 4), mat: new Float32Array(v * 4), si: new Uint8Array(v * 4), sw: new Float32Array(v * 4), lods: lods.map((x) => Uint32Array.from(x, (i) => map[i])) };
      keep.forEach((src, i) => {
        const p = [M.pos[src * 3], M.pos[src * 3 + 1], M.pos[src * 3 + 2]], N = [M.nor[src * 3], M.nor[src * 3 + 1], M.nor[src * 3 + 2]]; R.pos.set(p, i * 3); R.nor.set(N, i * 3);
        let ao = 1, cv = 0;
        if (!l.o.glow) {
          const T = abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let A = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]]; const al = hypot(...A); A = A.map((x) => x / al); const Bt = [N[1] * A[2] - N[2] * A[1], N[2] * A[0] - N[0] * A[2], N[0] * A[1] - N[1] * A[0]];
          let oc = 0, wt = 0; for (const d of DIRS) { const dx = A[0] * d[0] + N[0] * d[1] + Bt[0] * d[2], dy = A[1] * d[0] + N[1] * d[1] + Bt[1] * d[2], dz = A[2] * d[0] + N[2] * d[1] + Bt[2] * d[2]; let o = 0; for (const f of [0.08, 0.22, 0.5, 1]) { const st = f * sc, x = p[0] + dx * st + N[0] * 0.0012, y = p[1] + dy * st + N[1] * 0.0012, z = p[2] + dz * st + N[2] * 0.0012; let m = 1e9; for (const q2 of occ) { const e = max(q2.b[0] - x, x - q2.b[3], q2.b[1] - y, y - q2.b[4], q2.b[2] - z, z - q2.b[5]); if (e > min(m, st)) continue; m = min(m, q2.f(x, y, z)); } o = max(o, clamp(1 - m / (st * 0.42), 0, 1) * (1 - f * 0.45)); } oc += o * (0.35 + 0.65 * d[1]); wt += 0.35 + 0.65 * d[1]; }
          ao = clamp(1 - (oc / wt) * 1.12, l.o.kind === 'skin' ? 0.32 : 0.06, 1);
          const f0 = l.f(...p); let lap = 0; for (const [a, b, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) lap += l.f(p[0] + a * h, p[1] + b * h, p[2] + c * h) + l.f(p[0] - a * h, p[1] - b * h, p[2] - c * h) - 2 * f0; cv = clamp((lap / h) * (l.o.cvk ?? 1.1), -1, 1);
        }
        const s = { ao, cv, r: l.o.r, m: l.o.m, d: l.o.d, x: 0.5, n: N }; let c = [col[src * 3], col[src * 3 + 1], col[src * 3 + 2]];
        if (l.o.uv) { let best = 1e9, w = [0, 0], ww = [0, 0]; for (const op of l.ops) if (op.s?.uv) { const d = op.s.uv(...p, w); if (d < best) { best = d; ww = [w[0], w[1]]; } } s.u = ww[0]; s.t = ww[1]; }
        if (!l.o.glow) { const u = l.o.uv ? s.u : null; if (l.o.pre) c = l.o.pre(p, N, s, c) || c; c = defaultPaint({ kind: l.o.kind, wear: l.o.wear }, p, N, s, c); if (u != null) s.x = clamp(u * 0.5 + 0.5, 0, 1); }
        if (l.o.paint) c = l.o.paint(p, N, s, c) || c;
        R.col.set([...c.map((x) => clamp(x, 0, l.o.glow ? 4 : 1)), s.ao], i * 4); R.mat.set([clamp(s.r, 0.03, 1), clamp(s.m, 0, 1), s.d, clamp(s.x, 0, 1)], i * 4);
        if (this.bones) this.weights(l.o.w, p, boneIds, R, i);
      });
      R.glow = !!l.o.glow; log(`  ${this.id}/${l.name}: ${M.idx.length / 3} -> ${R.lods.map((x) => x.length / 3).join('/')} tris, ${v} verts, ${Date.now() - t0} ms`); return R;
    }
  }
  /** Join finished layers and the ready-made parts into the final meshes. */
  assemble(list) {
    const boneIds = this.bones ? Object.keys(this.bones) : [], out = { solid: [], glow: [] }; for (const R of list) if (R) (R.glow ? out.glow : out.solid).push(R);
    for (const r of this.raw) { const n = r.pos.length / 3; const R = { n, pos: Float32Array.from(r.pos), nor: Float32Array.from(r.nor), col: Float32Array.from(r.col), mat: Float32Array.from(r.mat || Array(n).fill([0.5, 0, 0, 0.5]).flat()), si: new Uint8Array(n * 4), sw: new Float32Array(n * 4), lods: [r.idx, r.idx, r.idx2 || r.idx].map((x) => Uint32Array.from(x)) }; if (this.bones) for (let i = 0; i < n; i++) this.weights(r.w, [r.pos[i * 3], r.pos[i * 3 + 1], r.pos[i * 3 + 2]], boneIds, R, i); (r.glow ? out.glow : out.solid).push(R); }
    const join = (list) => {
      if (!list.length) return null; const n = list.reduce((a, r) => a + r.n, 0), O = { n, pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), col: new Float32Array(n * 4), mat: new Float32Array(n * 4), si: new Uint8Array(n * 4), sw: new Float32Array(n * 4), lods: [0, 1, 2].map((k) => { const a = []; let o = 0; for (const r of list) { for (const i of r.lods[k]) a.push(i + o); o += r.n; } return Uint32Array.from(a); }) };
      let o = 0; for (const r of list) { for (const k of ['pos', 'nor']) O[k].set(r[k], o * 3); for (const k of ['col', 'mat', 'si', 'sw']) O[k].set(r[k], o * 4); o += r.n; }
      // reorder for the GPU vertex cache; LOD0 decides vertex order so the file compresses well
      for (let k = 0; k < 3; k++) O.lods[k] = O.lods[k].length ? cacheOrder(O.lods[k], n) : O.lods[k];
      const re = new Int32Array(n).fill(-1); let c = 0; for (const L2 of O.lods) for (const i of L2) if (re[i] < 0) re[i] = c++; for (const k of ['pos', 'nor', 'col', 'mat', 'si', 'sw']) { const w = O[k].length / n, a = new O[k].constructor(c * w); for (let i = 0; i < n; i++) if (re[i] >= 0) for (let j = 0; j < w; j++) a[re[i] * w + j] = O[k][i * w + j]; O[k] = a; } O.lods = O.lods.map((L2) => L2.map((i) => re[i])); O.n = c; return O;
    };
    return { id: this.id, bones: this.bones, dims: this.dims, solid: join(out.solid), glow: join(out.glow) };
  }
  weights(w, p, ids, R, i) {
    let a = typeof w === 'function' ? w(...p) : w; if (!a) throw new Error(`layer without bone in ${this.id}`); if (typeof a === 'string') a = [[a, 1]]; a = a.filter((q) => q[1] > 0.004).sort((x, y) => y[1] - x[1]).slice(0, 4); const t = a.reduce((s, q) => s + q[1], 0);
    a.forEach(([b, k], j) => { const id = ids.indexOf(b); if (id < 0) throw new Error(`no bone ${b} in ${this.id}`); R.si[i * 4 + j] = id; R.sw[i * 4 + j] = k / t; });
  }
}
/** Triangle order for the GPU's vertex cache, still in the original vertex numbering. */
function cacheOrder(idx, n) { const c = Uint32Array.from(idx), [map] = MeshoptEncoder.reorderMesh(c, true, false), inv = new Uint32Array(n); for (let i = 0; i < map.length; i++) if (map[i] !== 0xffffffff) inv[map[i]] = i; return c.map((i) => inv[i]); }

/* ---- bone weight helpers ---- */
/** Blend from bone a (above) to b (below) across y with a soft band. */
export const yBlend = (a, b, y0, w) => (x, y) => { const k = sstep(y0 + w, y0 - w, y); return [[a, 1 - k], [b, k]]; };
/** Chain of bones down the body: [[bone, topY], ...] with a soft band at each joint. */
export const yChain = (list, w = 0.045) => (x, y) => { const o = []; for (let i = 0; i < list.length; i++) { const hi = i ? sstep(list[i][1] + w, list[i][1] - w, y) : 1, lo = i + 1 < list.length ? sstep(list[i + 1][1] - w, list[i + 1][1] + w, y) : 1; o.push([list[i][0], hi * lo]); } return o; };

/* ---- packing ---- */
/** Split 16-bit deltas into byte planes: long runs of near-zero bytes that gzip well. */
const planes16 = (a, w) => { const n = a.length / w, o = Buffer.alloc(a.length * 2); let q = 0; for (let k = 0; k < w; k++) { let prev = 0; for (let i = 0; i < n; i++) { const v = a[i * w + k], d = (v - prev) << 16 >> 16; prev = v; const z = ((d << 1) ^ (d >> 15)) & 0xffff; o[q + i] = z & 255; o[q + n + i] = z >> 8; } q += n * 2; } return o; };
const planes8 = (a, w) => { const n = a.length / w, o = Buffer.alloc(a.length); for (let k = 0; k < w; k++) { let prev = 0; for (let i = 0; i < n; i++) { const v = a[i * w + k]; o[k * n + i] = (v - prev) & 255; prev = v; } } return o; };
const idxPack = (a) => { const n = a.length, o = Buffer.alloc(n * 3); let prev = 0; for (let i = 0; i < n; i++) { const d = a[i] - prev; prev = a[i]; const z = d < 0 ? -d * 2 - 1 : d * 2; o[i] = z & 255; o[n + i] = (z >> 8) & 255; o[n * 2 + i] = z >> 16; } return o; };
export function encode(m) {
  const bufs = []; let off = 0; const put = (b) => { const o = off; bufs.push(b); off += b.length; return o; };
  const geo = (g) => {
    if (!g) return null; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.pos.length; i++) { lo[i % 3] = min(lo[i % 3], g.pos[i]); hi[i % 3] = max(hi[i % 3], g.pos[i]); } const e = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
    const P = new Int16Array(g.pos.length); for (let i = 0; i < P.length; i++) P[i] = round(((g.pos[i] - lo[i % 3]) / e) * 65535) - 32768;
    const O = new Int16Array(g.n * 2); for (let i = 0; i < g.n; i++) { let [x, y, z] = g.nor.subarray(i * 3, i * 3 + 3); const s = abs(x) + abs(y) + abs(z) || 1; x /= s; y /= s; z /= s; if (z < 0) { const a = (1 - abs(y)) * (x >= 0 ? 1 : -1), b = (1 - abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } O[i * 2] = round(x * 2047); O[i * 2 + 1] = round(y * 2047); }
    const hdr = max(1, ...g.col.filter((_, i) => i % 4 < 3)); const K = new Uint8Array(g.n * 4); for (let i = 0; i < K.length; i++) K[i] = i % 4 === 3 ? round(clamp(g.col[i], 0, 1) * 255) : round(sqrt(clamp(g.col[i] / hdr, 0, 1)) * 255);
    const T = new Uint8Array(g.n * 4); for (let i = 0; i < T.length; i++) T[i] = i % 4 === 2 ? g.mat[i] : round(g.mat[i] * 255);
    const r = { n: g.n, lo: lo.map((v) => +v.toFixed(5)), e: +e.toFixed(5), hdr: +hdr.toFixed(3), pos: put(planes16(P, 3)), nor: put(planes16(O, 2)), col: put(planes8(K, 4)), mat: put(planes8(T, 4)), lods: g.lods.map((x) => [put(idxPack(x)), x.length]) };
    if (m.bones) { const Wt = new Uint8Array(g.n * 4); for (let i = 0; i < g.n; i++) { let left = 255; for (let k = 3; k > 0; k--) { Wt[i * 4 + k] = round(g.sw[i * 4 + k] * 255); left -= Wt[i * 4 + k]; } Wt[i * 4] = left; } r.si = put(planes8(g.si, 4)); r.sw = put(planes8(Wt, 4)); }
    return r;
  };
  const head = { id: m.id, bones: m.bones, dims: m.dims, solid: geo(m.solid), glow: geo(m.glow) }; return { head, bin: Buffer.concat(bufs) };
}
