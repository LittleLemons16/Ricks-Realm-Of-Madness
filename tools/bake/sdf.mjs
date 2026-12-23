// =============================================================================
// sdf.mjs — the sculpting kernel. Shapes are signed distance functions with a
// bounding box; layers of blended shapes are turned into meshes with surface
// nets, then shaded (occlusion, curvature), simplified into three detail levels.
// Development tool only: the game loads the finished meshes.
// =============================================================================
const { sqrt, abs, min, max, sin, cos, PI, hypot, floor, ceil, exp } = Math;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const INF = 1e9;
const box6 = (x0, y0, z0, x1, y1, z1) => [x0, y0, z0, x1, y1, z1];
export const S = (f, b, extra) => ({ f, b, ...extra });
const around = (c, r) => box6(c[0] - r, c[1] - r, c[2] - r, c[0] + r, c[1] + r, c[2] + r);
export const uniBox = (a, b) => box6(min(a[0], b[0]), min(a[1], b[1]), min(a[2], b[2]), max(a[3], b[3]), max(a[4], b[4]), max(a[5], b[5]));
export const growBox = (b, k) => box6(b[0] - k, b[1] - k, b[2] - k, b[3] + k, b[4] + k, b[5] + k);

/* ---- value noise ---- */
const hash = (x, y, z) => { let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x1b873593); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967295; };
export function noise(x, y, z) {
  const xi = floor(x), yi = floor(y), zi = floor(z); let u = x - xi, v = y - yi, w = z - zi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v), l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w) * 2 - 1;
}
export const fbm = (x, y, z, o = 3) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += noise(x, y, z) * a; n += a; a *= 0.5; x = x * 2.03 + 7; y = y * 2.03 + 3; z = z * 2.03 + 5; } return s / n; };
export const ridge = (x, y, z) => 1 - abs(noise(x, y, z));

/* ---- rotation helpers: euler XYZ in radians, or a direction the local +Y axis should point to ---- */
function mat(rot) {
  if (!rot) return null;
  if (rot.dir) { // orthonormal frame with Y = dir
    let [x, y, z] = rot.dir; const l = hypot(x, y, z); x /= l; y /= l; z /= l; let ax = abs(y) > 0.95 ? [1, 0, 0] : [0, 1, 0]; if (rot.up) ax = rot.up;
    let X = [ax[1] * z - ax[2] * y, ax[2] * x - ax[0] * z, ax[0] * y - ax[1] * x]; const m = hypot(...X); X = X.map((v) => v / m); const Z = [X[1] * z - X[2] * y, X[2] * x - X[0] * z, X[0] * y - X[1] * x];
    return [X[0], X[1], X[2], x, y, z, Z[0], Z[1], Z[2]]; // rows = local axes in world
  }
  const [a, b, c] = rot, ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), cc = cos(c), sc = sin(c);
  // R = Rx*Ry*Rz (three.js XYZ order); rows of R^T are the local axes
  const m = [cb * cc, -cb * sc, sb, ca * sc + cc * sa * sb, ca * cc - sa * sb * sc, -cb * sa, sa * sc - ca * cc * sb, cc * sa + ca * sb * sc, ca * cb];
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}
/** Place a local-space function at c with rotation; h = local half extents (for the box). */
function place(fn, c, rot, h) {
  const M = mat(rot), [cx, cy, cz] = c;
  if (!M) return S((x, y, z) => fn(x - cx, y - cy, z - cz), box6(cx - h[0], cy - h[1], cz - h[2], cx + h[0], cy + h[1], cz + h[2]));
  const [a, b, d, e, f, g, i, j, k] = M; const ex = abs(a) * h[0] + abs(e) * h[1] + abs(i) * h[2], ey = abs(b) * h[0] + abs(f) * h[1] + abs(j) * h[2], ez = abs(d) * h[0] + abs(g) * h[1] + abs(k) * h[2];
  return S((x, y, z) => { x -= cx; y -= cy; z -= cz; return fn(a * x + b * y + d * z, e * x + f * y + g * z, i * x + j * y + k * z); }, box6(cx - ex, cy - ey, cz - ez, cx + ex, cy + ey, cz + ez));
}

/* ---- primitives ---- */
export const sph = (c, r) => S((x, y, z) => hypot3(x - c[0], y - c[1], z - c[2]) - r, around(c, r));
const hypot3 = (x, y, z) => sqrt(x * x + y * y + z * z);
export const ell = (c, r, rot) => { const [a, b, d] = r, m = min(a, b, d); return place((x, y, z) => { const k0 = hypot3(x / a, y / b, z / d), k1 = hypot3(x / (a * a), y / (b * b), z / (d * d)); return k1 < 1e-9 ? -m : k0 * (k0 - 1) / k1; }, c, rot, r); };
/** Tapered capsule from a (radius ra) to b (radius rb). */
export const cap = (a, b, ra, rb = ra) => {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  return S((x, y, z) => {
    x -= a[0]; y -= a[1]; z -= a[2]; const yy = x * bx + y * by + z * bz, zz = yy - l2; const px = x * l2 - bx * yy, py = y * l2 - by * yy, pz = z * l2 - bz * yy, x2 = px * px + py * py + pz * pz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb; if (Math.sign(yy) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra; return (sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
  }, uniBox(around(a, ra), around(b, rb)));
};
/** Rounded box: h = half sizes (including the rounding r). */
export const box = (c, h, r = 0.01, rot) => { r = min(r, h[0], h[1], h[2]); const a = h[0] - r, b = h[1] - r, d = h[2] - r; return place((x, y, z) => { const qx = abs(x) - a, qy = abs(y) - b, qz = abs(z) - d; return hypot3(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r; }, c, rot, h); };
/** Box with 45 degree chamfers of size ch. */
export const cbox = (c, h, ch = 0.01, rot) => { const [a, b, d] = h, q = Math.SQRT1_2; return place((x, y, z) => { x = abs(x); y = abs(y); z = abs(z); const m = max(x - a, y - b, z - d), e = max((x + y - a - b + ch) * q, (y + z - b - d + ch) * q, (x + z - a - d + ch) * q); return max(m, e); }, c, rot, h); };
/** Cylinder along local Y, half height h, edge rounding r. */
export const cyl = (c, R, h, r = 0.003, rot) => { r = min(r, R, h); return place((x, y, z) => { const dx = sqrt(x * x + z * z) - R + r, dy = abs(y) - h + r; return min(max(dx, dy), 0) + sqrt(max(dx, 0) ** 2 + max(dy, 0) ** 2) - r; }, c, rot, [R, h, R]); };
/** Cylinder between two points. */
export const rod = (a, b, R, r = 0.003) => cyl([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], R, hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2, r, { dir: [b[0] - a[0], b[1] - a[1], b[2] - a[2]] });
/** n-sided prism along local Y (bolts, crystals). */
export const prism = (c, R, h, n, r = 0.002, rot) => { const an = PI / n; return place((x, y, z) => { let a = Math.atan2(x, z); const l = sqrt(x * x + z * z); a = ((a % (2 * an)) + 2 * an) % (2 * an) - an; const d = l * cos(a) - R + r, dy = abs(y) - h + r; return min(max(d, dy), 0) + sqrt(max(d, 0) ** 2 + max(dy, 0) ** 2) - r; }, c, rot, [R * 1.2, h, R * 1.2]); };
export const tor = (c, R, r, rot, sq = [1, 1]) => place((x, y, z) => { const q = sqrt((x / sq[0]) ** 2 + (z / sq[1]) ** 2) - R; return sqrt(q * q + y * y) - r; }, c, rot, [(R + r) * sq[0] + r, r, (R + r) * sq[1] + r]);
/** Half space: keeps the side the normal points AWAY from (d<0 inside). */
export const half = (p, n) => { const l = hypot(...n), a = n[0] / l, b = n[1] / l, c = n[2] / l, k = p[0] * a + p[1] * b + p[2] * c; return S((x, y, z) => x * a + y * b + z * c - k, box6(-INF, -INF, -INF, INF, INF, INF)); };
const spline = (P, n) => { const o = [], N = P.length - 1; const g = (i) => P[clamp(i, 0, N)]; for (let s = 0; s < N; s++) for (let j = 0; j < n; j++) { const t = j / n, a = g(s - 1), b = g(s), c = g(s + 1), d = g(s + 2); o.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); } o.push(P[N].slice()); return o; };
export { spline };
/** Smooth tube through points [x,y,z,r]. `flat` squashes the section along an axis for straps and hair locks. */
export function tube(P, n = 5, k = 0) {
  const pts = spline(P.map((p) => (p.length > 3 ? p : [...p, 0.01])), n), segs = []; for (let i = 0; i + 1 < pts.length; i++) segs.push(cap(pts[i], pts[i + 1], max(0.0004, pts[i][3]), max(0.0003, pts[i + 1][3])));
  let b = segs[0].b; for (const s of segs) b = uniBox(b, s.b);
  return S((x, y, z) => { let d = INF; for (let i = 0; i < segs.length; i++) { const s = segs[i], q = s.b; const e = max(q[0] - x, x - q[3], q[1] - y, y - q[4], q[2] - z, z - q[5]); if (e > d) continue; const v = s.f(x, y, z); if (v < d) d = v; } return d; }, b);
}
/** Flattened strip (strap, belt, lock of hair): elliptical section w x t, following points; `up` gives the thin direction. pts: [x,y,z,w,t] */
export function strip(P, up, n = 6, sharp = 0, ridges = 0) {
  const pts = spline(P, n), F = [];
  for (let i = 0; i < pts.length; i++) { const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)]; let T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = hypot(...T) || 1; T = T.map((v) => v / l); let u = typeof up === 'function' ? up(pts[i], T) : up; const d = u[0] * T[0] + u[1] * T[1] + u[2] * T[2]; u = u.map((v, k) => v - T[k] * d); const m = hypot(...u) || 1; u = u.map((v) => v / m); F.push({ p: pts[i], T, u, s: [T[1] * u[2] - T[2] * u[1], T[2] * u[0] - T[0] * u[2], T[0] * u[1] - T[1] * u[0]] }); }
  let bb = null; const R = max(...pts.map((p) => max(p[3], p[4]))); for (const p of pts) { const q = around(p, max(p[3], p[4]) + 0.002); bb = bb ? uniBox(bb, q) : q; }
  const segB = F.slice(1).map((f, i) => uniBox(around(F[i].p, max(F[i].p[3], F[i].p[4])), around(f.p, max(f.p[3], f.p[4]))));
  const fn = (x, y, z, want) => {
    let best = INF, bu = 0, bt = 0;
    for (let i = 0; i + 1 < F.length; i++) {
      const q = segB[i], e = max(q[0] - x, x - q[3], q[1] - y, y - q[4], q[2] - z, z - q[5]); if (e > best) continue;
      const A = F[i], B = F[i + 1], ax = B.p[0] - A.p[0], ay = B.p[1] - A.p[1], az = B.p[2] - A.p[2], l2 = ax * ax + ay * ay + az * az; const t = clamp(((x - A.p[0]) * ax + (y - A.p[1]) * ay + (z - A.p[2]) * az) / l2, 0, 1);
      const dx = x - lerp(A.p[0], B.p[0], t), dy = y - lerp(A.p[1], B.p[1], t), dz = z - lerp(A.p[2], B.p[2], t), w = lerp(A.p[3], B.p[3], t), h = lerp(A.p[4], B.p[4], t);
      const s = dx * lerp(A.s[0], B.s[0], t) + dy * lerp(A.s[1], B.s[1], t) + dz * lerp(A.s[2], B.s[2], t), u = dx * lerp(A.u[0], B.u[0], t) + dy * lerp(A.u[1], B.u[1], t) + dz * lerp(A.u[2], B.u[2], t), r = dx * lerp(A.T[0], B.T[0], t) + dy * lerp(A.T[1], B.T[1], t) + dz * lerp(A.T[2], B.T[2], t);
      let d; if (sharp) { const qx = abs(s) - w + h * 0.5, qy = abs(u) - h + h * 0.5, qz = abs(r); d = hypot3(max(qx, 0), max(qy, 0), qz) + min(max(qx, qy), 0) - h * 0.5; } else { const k0 = hypot3(s / w, u / h, r / w), k1 = hypot3(s / (w * w), u / (h * h), r / (w * w)); d = k1 < 1e-9 ? -h : k0 * (k0 - 1) / k1; if (ridges && abs(s) < w) d += ridges * h * cos((s / w) * 8.2) * (1 - (s / w) ** 2); }
      if (d < best) { best = d; bu = s / w; bt = (i + t) / (F.length - 1); }
    }
    if (want) { want[0] = bu; want[1] = bt; } return best;
  };
  return S((x, y, z) => fn(x, y, z), bb, { uv: fn });
}
function polyDist(V, px, py) { let d = INF, s = 1; for (let i = 0, j = V.length - 1; i < V.length; j = i++) { const a = V[i], b = V[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = px - a[0], wy = py - a[1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = min(d, bx * bx + by * by); const c0 = py >= a[1], c1 = py < b[1], c2 = ex * wy > ey * wx; if ((c0 && c1 && c2) || (!c0 && !c1 && !c2)) s = -s; } return s * sqrt(d); }
/** Extruded side profile: poly in (z, y), thickness half-width w along x, edges rounded/chamfered by r. */
export const extr = (poly, w, r = 0.004, c = [0, 0, 0], ch = false) => { const zs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); return S((x, y, z) => { const a = polyDist(poly, z - c[2], y - c[1]) + r, b = abs(x - c[0]) - w + r; return ch ? max(a - r, b - r, (a + b - r) * Math.SQRT1_2) : min(max(a, b), 0) + sqrt(max(a, 0) ** 2 + max(b, 0) ** 2) - r; }, box6(c[0] - w, c[1] + min(...ys), c[2] + min(...zs), c[0] + w, c[1] + max(...ys), c[2] + max(...zs))); };
/** Generic extrusion of a polygon in a local (x,y) plane along local z by half depth. */
export const plate = (poly, h, r, c, rot) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); const ex = max(...xs.map(abs)), ey = max(...ys.map(abs)); return place((x, y, z) => { const a = polyDist(poly, x, y) + r, b = abs(z) - h + r; return min(max(a, b), 0) + sqrt(max(a, 0) ** 2 + max(b, 0) ** 2) - r; }, c, rot, [ex, ey, h]); };
/** Solid of revolution: profile [radius, y] polygon (closed against the axis) around local Y. */
export const lathe = (prof, c = [0, 0, 0], rot, r = 0) => { const P = [[-0.5, prof[0][1]], ...prof, [-0.5, prof[prof.length - 1][1]]], R = max(...prof.map((p) => p[0])), ys = prof.map((p) => p[1]), y0 = min(...ys), y1 = max(...ys), H = max(abs(y0), abs(y1)); return place((x, y, z) => polyDist(P, sqrt(x * x + z * z), y) - r, c, rot, [R + r, H + r, R + r]); };
/** Lathe whose axis is +Z (barrels): profile [radius, z]. */
export const barrel = (prof, c = [0, 0, 0], r = 0) => lathe(prof, c, { dir: [0, 0, 1] }, r);

/* ---- operators ---- */
export const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const uni = (k, ...s) => { s = s.flat(); let b = s[0].b; for (const q of s) b = uniBox(b, q.b); return S((x, y, z) => { let d = INF; for (const q of s) { const e = boxd(q.b, x, y, z); if (e > d + k) continue; d = smin(d, q.f(x, y, z), k); } return d; }, b); };
const boxd = (q, x, y, z) => max(q[0] - x, x - q[3], q[1] - y, y - q[4], q[2] - z, z - q[5]);
export const sub = (a, b, k = 0) => S((x, y, z) => { const d = a.f(x, y, z); if (boxd(b.b, x, y, z) > k + abs(d) * 0 + 0.0001 && boxd(b.b, x, y, z) > -d + k) return d; return smax(d, -b.f(x, y, z), k); }, a.b);
export const inter = (a, b, k = 0) => S((x, y, z) => smax(a.f(x, y, z), b.f(x, y, z), k), box6(max(a.b[0], b.b[0]), max(a.b[1], b.b[1]), max(a.b[2], b.b[2]), min(a.b[3], b.b[3]), min(a.b[4], b.b[4]), min(a.b[5], b.b[5])));
export const off = (a, r) => S((x, y, z) => a.f(x, y, z) - r, growBox(a.b, r));
export const shell = (a, t) => S((x, y, z) => abs(a.f(x, y, z)) - t, growBox(a.b, t));
export const disp = (a, fn, m = 0.01) => S((x, y, z) => { const d = a.f(x, y, z); return abs(d) > m * 5 ? d : d + fn(x, y, z); }, growBox(a.b, m));
/** A belt or strap that hugs a body: the slab around a plane, grown t outward. */
export const band = (body, p, n, w, t, r = 0.002) => { const l = hypot(...n), a = n[0] / l, b = n[1] / l, c = n[2] / l, k = p[0] * a + p[1] * b + p[2] * c; return S((x, y, z) => { const u = body.f(x, y, z) - t + r, v = abs(x * a + y * b + z * c - k) - w + r; return min(max(u, v), 0) + sqrt(max(u, 0) ** 2 + max(v, 0) ** 2) - r; }, growBox(body.b, t)); };
/** Mirror across x = 0 (shape authored on the +x side). */
export const mir = (a) => S((x, y, z) => a.f(abs(x), y, z), box6(-a.b[3], a.b[1], a.b[2], a.b[3], a.b[4], a.b[5]));
export const flipX = (a) => S((x, y, z) => a.f(-x, y, z), box6(-a.b[3], a.b[1], a.b[2], -a.b[0], a.b[4], a.b[5]));
export const move = (a, t) => S((x, y, z) => a.f(x - t[0], y - t[1], z - t[2]), box6(a.b[0] + t[0], a.b[1] + t[1], a.b[2] + t[2], a.b[3] + t[0], a.b[4] + t[1], a.b[5] + t[2]));
export const scl = (a, s, c = [0, 0, 0]) => S((x, y, z) => a.f((x - c[0]) / s, (y - c[1]) / s, (z - c[2]) / s) * s, a.b.map((v, i) => v * s + c[i % 3]));
export const turn = (a, rot, c = [0, 0, 0]) => { const h = [max(abs(a.b[0]), abs(a.b[3])), max(abs(a.b[1]), abs(a.b[4])), max(abs(a.b[2]), abs(a.b[5]))]; return place(a.f, c, rot, h); };
/** Repeat a shape: list of offsets. */
export const rep = (a, offs) => uni(0, offs.map((o) => move(a, o)));
/** n copies around the local axis through c ('x' | 'y' | 'z'). */
export const ring = (a, n, axis = 'y', phase = 0, c = [0, 0, 0]) => { const st = (2 * PI) / n, i = axis === 'x' ? [1, 2] : axis === 'y' ? (abs(a.b[0] + a.b[3]) > abs(a.b[2] + a.b[5]) ? [0, 2] : [2, 0]) : [0, 1]; const R = hypot(max(abs(a.b[0]), abs(a.b[3])), max(abs(a.b[1]), abs(a.b[4])), max(abs(a.b[2]), abs(a.b[5]))); return S((x, y, z) => { const p = [x - c[0], y - c[1], z - c[2]]; let u = p[i[0]], v = p[i[1]]; const l = sqrt(u * u + v * v); let t = Math.atan2(v, u) - phase; t = t - st * Math.round(t / st); p[i[0]] = l * cos(t); p[i[1]] = l * sin(t); return a.f(p[0], p[1], p[2]); }, box6(c[0] - R, c[1] - R, c[2] - R, c[0] + R, c[1] + R, c[2] + R)); };

/* ----------------------------------------------------------------------------
 * Layer: an ordered list of shapes blended together, each with an optional
 * colour, that becomes one continuous surface of one material.
 * ------------------------------------------------------------------------- */
export class Layer {
  /** o: { c: colour, r: roughness, m: metalness, d: detail id, res, tris, bone | weights, group, paint, glow, aux } */
  constructor(name, o) { this.name = name; this.o = o; this.ops = []; }
  add(s, k = this.o.k ?? 0.01, c = null, cs = null) { for (const q of Array.isArray(s) ? s : [s]) this.ops.push({ t: 0, s: q, k, c, cs }); return this; }
  cut(s, k = 0.004, c = null, cs = null) { for (const q of Array.isArray(s) ? s : [s]) this.ops.push({ t: 1, s: q, k, c, cs }); return this; }
  keep(s, k = 0.004) { for (const q of Array.isArray(s) ? s : [s]) this.ops.push({ t: 2, s: q, k }); return this; }
  /** Engrave a thin groove where the shape's surface meets this layer (panel seams, stitching channels). */
  seam(s, w = 0.0015, depth = 0.002, k = 0.001) { for (const q of Array.isArray(s) ? s : [s]) this.ops.push({ t: 3, s: q, k, w, depth }); return this; }
  warp(fn, m = 0.01) { this.ops.push({ t: 4, fn, m }); return this; }
  finish() {
    let b = null; for (const o of this.ops) { if (o.t === 0) b = b ? uniBox(b, growBox(o.s.b, o.k * 0.25)) : growBox(o.s.b, o.k * 0.25); if (o.t === 4 && b) b = growBox(b, o.m); if (o.t === 2 && b) b = b.map((v, i) => (i < 3 ? max(v, o.s.b[i]) : min(v, o.s.b[i]))); }
    this.b = growBox(b, 0.004); const ops = this.ops;
    this.f = (x, y, z) => {
      let d = INF;
      for (let i = 0; i < ops.length; i++) {
        const o = ops[i];
        if (o.t === 0) { const e = boxd(o.s.b, x, y, z); if (e > d + o.k) continue; d = smin(d, o.s.f(x, y, z), o.k); if (d === INF) d = e; }
        else if (o.t === 1) { const e = boxd(o.s.b, x, y, z); if (e > o.k && e > -d + o.k) continue; d = smax(d, -o.s.f(x, y, z), o.k); }
        else if (o.t === 2) d = smax(d, o.s.f(x, y, z), o.k);
        else if (o.t === 3) { if (abs(d) < o.depth * 6) { const e = boxd(o.s.b, x, y, z); if (e < o.w * 2) d = smax(d, -max(abs(o.s.f(x, y, z)) - o.w, -(d + o.depth)), o.k); } }
        else if (abs(d) < o.m * 5) d += o.fn(x, y, z, d);
      }
      return d;
    };
    return this;
  }
  /** Colour of the surface at a point: shapes that own the surface there win, with a soft edge. */
  colour(x, y, z, out) {
    let r = this.o.c0[0], g = this.o.c0[1], b = this.o.c0[2];
    for (const o of this.ops) { if (!o.c) continue; const e = boxd(o.s.b, x, y, z), w = o.cs ?? 0.003; if (e > w * 2) continue; const d = o.s.f(x, y, z), k = o.t === 1 ? sstep(w, -w, abs(d) - w) : sstep(w, -w * 0.4, d - w * 0.4); if (k <= 0) continue; r = lerp(r, o.c[0], k); g = lerp(g, o.c[1], k); b = lerp(b, o.c[2], k); }
    out[0] = r; out[1] = g; out[2] = b; return out;
  }
}
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** 0xrrggbb (sRGB) -> linear rgb */
export const rgb = (h) => (Array.isArray(h) ? h : [s2l(((h >> 16) & 255) / 255), s2l(((h >> 8) & 255) / 255), s2l((h & 255) / 255)]);
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/* ----------------------------------------------------------------------------
 * Surface nets with block culling and projection onto the exact surface.
 * ------------------------------------------------------------------------- */
export function mesh(shape, res) {
  const b = shape.b, B = 8, f = shape.f; const nx = ceil((b[3] - b[0]) / res / B) * B, ny = ceil((b[4] - b[1]) / res / B) * B, nz = ceil((b[5] - b[2]) / res / B) * B;
  const X = nx + 1, Y = ny + 1, Z = nz + 1; if (X * Y * Z > 9e7) throw new Error(`grid too big for ${shape.name}: ${X}x${Y}x${Z}`);
  const G = new Float32Array(X * Y * Z).fill(NaN), ox = b[0], oy = b[1], oz = b[2], id = (i, j, k) => (k * Y + j) * X + i, act = [];
  const diag = B * res * 0.8661;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) { const d = f(ox + (i + B / 2) * res, oy + (j + B / 2) * res, oz + (k + B / 2) * res); if (abs(d) < diag * 1.6 + 0.006) act.push(i, j, k); }
  for (let a = 0; a < act.length; a += 3) for (let k = act[a + 2]; k <= act[a + 2] + B; k++) for (let j = act[a + 1]; j <= act[a + 1] + B; j++) for (let i = act[a]; i <= act[a] + B; i++) { const q = id(i, j, k); if (G[q] !== G[q]) G[q] = f(ox + i * res, oy + j * res, oz + k * res); }
  const vid = new Int32Array(X * Y * Z).fill(-1), P = [], E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], c = new Float32Array(8);
  for (let a = 0; a < act.length; a += 3) for (let k = act[a + 2]; k < act[a + 2] + B; k++) for (let j = act[a + 1]; j < act[a + 1] + B; j++) for (let i = act[a]; i < act[a] + B; i++) {
    let m = 0; for (let q = 0; q < 8; q++) { c[q] = G[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; } if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0; for (const [u, v] of E) { if ((c[u] < 0) === (c[v] < 0)) continue; const t = c[u] / (c[u] - c[v]); x += (u & 1) + t * ((v & 1) - (u & 1)); y += ((u >> 1) & 1) + t * (((v >> 1) & 1) - ((u >> 1) & 1)); z += (u >> 2) + t * ((v >> 2) - (u >> 2)); n++; }
    vid[id(i, j, k)] = P.length / 3; P.push(ox + (i + x / n) * res, oy + (j + y / n) * res, oz + (k + z / n) * res);
  }
  const I = [], quad = (a, b2, c2, d, fl) => { if (a < 0 || b2 < 0 || c2 < 0 || d < 0) return; if (fl) I.push(a, b2, c2, a, c2, d); else I.push(a, c2, b2, a, d, c2); };
  for (let a = 0; a < act.length; a += 3) for (let k = act[a + 2]; k < act[a + 2] + B; k++) for (let j = act[a + 1]; j < act[a + 1] + B; j++) for (let i = act[a]; i < act[a] + B; i++) {
    const s = G[id(i, j, k)] < 0; if (i < nx && j > 0 && k > 0) { const t = G[id(i + 1, j, k)] < 0; if (s !== t) quad(vid[id(i, j, k)], vid[id(i, j - 1, k)], vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], s); }
    if (i > 0 && j < ny && k > 0) { const t = G[id(i, j + 1, k)] < 0; if (s !== t) quad(vid[id(i, j, k)], vid[id(i, j, k - 1)], vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], s); }
    if (i > 0 && j > 0 && k < nz) { const t = G[id(i, j, k + 1)] < 0; if (s !== t) quad(vid[id(i, j, k)], vid[id(i - 1, j, k)], vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], s); }
  }
  const pos = Float32Array.from(P), nor = new Float32Array(P.length), e = res * 0.45;
  for (let v = 0; v < pos.length; v += 3) {
    let x = pos[v], y = pos[v + 1], z = pos[v + 2], gx, gy, gz; const x0 = x, y0 = y, z0 = z;
    for (let it = 0; it < 3; it++) { const d = f(x, y, z); gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e); const l = hypot3(gx, gy, gz) || 1, g = l / (2 * e); gx /= l; gy /= l; gz /= l; if (it === 2) break; const st = clamp(d / max(g, 0.4), -res * 0.6, res * 0.6); x -= gx * st; y -= gy * st; z -= gz * st; }
    if (hypot3(x - x0, y - y0, z - z0) > res * 1.2) { x = x0; y = y0; z = z0; }
    pos[v] = x; pos[v + 1] = y; pos[v + 2] = z; nor[v] = gx; nor[v + 1] = gy; nor[v + 2] = gz;
  }
  return { pos, nor, idx: Uint32Array.from(I) };
}
