// =============================================================================
// assets.js — loads the sculpted models (models/models.bin, made by tools/bake)
// and turns them into ready-to-use rigs and static meshes with three detail
// levels each.
// =============================================================================
import * as THREE from 'three';
import { heroMaterial, inked } from './heromat.js';
import { gfx } from './gfx.js';

const models = new Map(); let blob = null;
/* ---- file format: byte planes of deltas, see tools/bake/kit.mjs ---- */
function u16planes(o, n, w) { const r = new Uint16Array(n * w); let q = o; for (let k = 0; k < w; k++) { let prev = 0; for (let i = 0; i < n; i++) { const z = blob[q + i] | (blob[q + n + i] << 8); prev = (prev + ((z >>> 1) ^ -(z & 1))) & 65535; r[i * w + k] = prev; } q += n * 2; } return r; }
function u8planes(o, n, w) { const r = new Uint8Array(n * w); for (let k = 0; k < w; k++) { let prev = 0; for (let i = 0; i < n; i++) { prev = (prev + blob[o + k * n + i]) & 255; r[i * w + k] = prev; } } return r; }
function indices(o, n, big) { const r = big ? new Uint32Array(n) : new Uint16Array(n); let prev = 0; for (let i = 0; i < n; i++) { const z = blob[o + i] | (blob[o + n + i] << 8) | (blob[o + n * 2 + i] << 16); prev += z & 1 ? -((z + 1) >> 1) : z >> 1; r[i] = prev; } return r; }
function decode(g, base, rigged, glow) {
  if (!g) return null; const n = g.n, P = u16planes(base + g.pos, n, 3), O = u16planes(base + g.nor, n, 2), C = u8planes(base + g.col, n, 4), pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), A = {};
  for (let i = 0; i < P.length; i++) pos[i] = g.lo[i % 3] + (((P[i] + 32768) & 65535) / 65535) * g.e;
  for (let i = 0; i < n; i++) { let x = ((O[i * 2] << 16) >> 16) / 2047, y = ((O[i * 2 + 1] << 16) >> 16) / 2047; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } const l = 32767 / Math.hypot(x, y, z); nor[i * 4] = x * l; nor[i * 4 + 1] = y * l; nor[i * 4 + 2] = z * l; }
  A.position = new THREE.BufferAttribute(pos, 3); A.normal = new THREE.BufferAttribute(nor, 4, true);
  if (glow) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = (C[i * 4 + k] / 255) ** 2 * g.hdr; A.color = new THREE.BufferAttribute(c, 3); } else { A.aCol = new THREE.BufferAttribute(C, 4, true); A.aMat = new THREE.BufferAttribute(u8planes(base + g.mat, n, 4), 4, true); }
  if (rigged) { A.skinIndex = new THREE.BufferAttribute(u8planes(base + g.si, n, 4), 4); A.skinWeight = new THREE.BufferAttribute(u8planes(base + g.sw, n, 4), 4, true); }
  const geos = g.lods.map(([o, c]) => { const q = new THREE.BufferGeometry(); for (const k in A) q.setAttribute(k, A[k]); q.setIndex(new THREE.BufferAttribute(indices(base + o, c, n > 65535), 1)); return q; });
  geos[0].computeBoundingSphere(); geos[0].computeBoundingBox(); for (const q of geos) { q.boundingSphere = geos[0].boundingSphere; q.boundingBox = geos[0].boundingBox; } return geos;
}
export async function loadModels(onProgress = () => {}, url = 'models/models.bin?v=2') {
  if (blob) return; let res = null, err = null;
  for (let t = 0; t < 3 && !res; t++) { try { const r = await fetch(url, t ? { cache: 'reload' } : undefined); if (!r.ok) throw new Error('HTTP ' + r.status); const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress(total ? Math.min(1, got / total) : 0.5); } res = new Blob(parts); } catch (e) { err = e; await new Promise((k) => setTimeout(k, 400 * (t + 1))); } }
  if (!res) throw new Error('Could not load the game models. ' + (err?.message || ''));
  blob = new Uint8Array(await new Response(res.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(blob.buffer), hl = dv.getUint32(4, true), heads = JSON.parse(new TextDecoder().decode(blob.subarray(8, 8 + hl)));
  for (const h of heads) models.set(h.id, { ...h, base: 8 + hl + h.off });
}
export const hasModel = (id) => models.has(id);
export const modelIds = () => [...models.keys()];
/** Geometry is decoded the first time a model is needed, then shared by every copy. */
function get(id) { const m = models.get(id); if (!m) throw new Error('No model named ' + id); if (!m.ready) { m.ready = true; m.solidG = decode(m.solid, m.base, !!m.bones, false); m.glowG = decode(m.glow, m.base, !!m.bones, true); } return m; }

const glowMat = () => new THREE.MeshBasicMaterial({ vertexColors: true });
let staticMat = null, staticGlow = null;
const sharedMat = () => (staticMat ||= heroMaterial());
/** Swap a mesh and its ink line to another detail level. */
const swap = (k, g) => { k.geometry = g; if (k.userData.ink) k.userData.ink.geometry = g; };
/** Detail level by distance; the quality level shifts the whole scale. */
export function lodFor(dist, big = 1) { const k = gfx.tier === 'low' ? 2.6 : gfx.tier === 'medium' ? 1.55 : gfx.tier === 'high' ? 1 : 0.7, d = (dist * k) / big; return d < 11 ? 0 : d < 27 ? 1 : 2; }

const _inv = new THREE.Matrix4();
/** A posable copy: { root, bones, material, glowMaterial, dims, setLod(k), dispose() } */
export function makeRig(id, { root = new THREE.Group() } = {}) {
  const m = get(id), bones = {}, list = [], inv = [], material = heroMaterial(), glowMaterial = glowMat();
  for (const [name, b] of Object.entries(m.bones)) { const g = new THREE.Bone(); g.name = name; g.position.set(...b.pos); if (b.rot) g.rotation.set(...b.rot); g.userData.rest = { pos: g.position.clone(), rot: g.rotation.clone() }; if (b.sim) g.userData.sim = b.sim; bones[name] = g; (b.parent ? bones[b.parent] : root).add(g); list.push(g); }
  root.updateMatrixWorld(true); const ri = _inv.copy(root.matrixWorld).invert(); for (const g of list) inv.push(new THREE.Matrix4().multiplyMatrices(ri, g.matrixWorld).invert());
  const skeleton = new THREE.Skeleton(list, inv), id4 = new THREE.Matrix4(), meshes = [];
  for (const [G, mat] of [[m.solidG, material], [m.glowG, glowMaterial]]) { if (!G) continue; const k = new THREE.SkinnedMesh(G[0], mat); k.bind(skeleton, id4); k.castShadow = mat === material; k.receiveShadow = mat === material; k.frustumCulled = false; k.userData.geos = G; if (mat === material) inked(k, G); root.add(k); meshes.push(k); }
  const rig = { id, root, bones, material, glowMaterial, dims: m.dims, meshes, lod: 0, setLod(k) { if (k === rig.lod) return; rig.lod = k; for (const q of meshes) if (q.userData.geos[k].index.count) { swap(q, q.userData.geos[k]); q.visible = true; if (q.userData.ink) q.userData.ink.visible = k < 2; } else q.visible = false; }, dispose() { skeleton.dispose(); } };
  return rig;
}
/** A fixed copy (weapons, armour pieces, gadgets). Shares its materials unless `own` is set. */
export function makeStatic(id, { own = false } = {}) {
  const m = get(id), g = new THREE.Group(), mat = own ? heroMaterial() : sharedMat(), gm = own ? glowMat() : (staticGlow ||= glowMat());
  if (m.solidG) { const k = new THREE.Mesh(m.solidG[0], mat); k.castShadow = k.receiveShadow = true; k.userData.geos = m.solidG; inked(k, m.solidG); g.add(k); g.userData.solid = k; }
  if (m.glowG) { const k = new THREE.Mesh(m.glowG[0], gm); k.userData.geos = m.glowG; g.add(k); g.userData.glow = k; }
  g.userData.dims = m.dims; g.userData.setLod = (l) => { for (const k of g.children) if (k.userData.geos?.[l].index.count) { swap(k, k.userData.geos[l]); if (k.userData.ink) k.userData.ink.visible = l < 2; } };
  return g;
}
