// Usage: node bake.mjs            bake every model (in parallel) and write ../../models/models.bin
//        node bake.mjs prop_crate ...   re-bake only these, reuse the rest from out/
//        node bake.mjs --pack     only rebuild the package from out/
import { fork } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
const here = new URL('.', import.meta.url), OUT = new URL('out/', here), args = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const { REGISTRY } = await import('./models/index.mjs');
if (args[0] === '--one') { // child: bakes the single layers it is sent
  let id = null, m = null;
  process.on('message', (j) => { if (!j) process.exit(0); if (j.id !== id) { id = j.id; m = REGISTRY[id](); m.prepare(); } try { process.send({ ...j, R: m.bakeLayer(j.i, process.env.VERBOSE ? console.log : undefined) }); } catch (e) { process.send({ ...j, err: e.stack }); } });
  process.send({ ready: 1 });
} else {
  const { encode } = await import('./kit.mjs'), ids = args[0] === '--pack' ? [] : args.length ? args : Object.keys(REGISTRY), q = [], jobs = {}; let bad = 0;
  for (const i of ids) { if (!REGISTRY[i]) { console.error('unknown model', i); process.exit(1); } const m = REGISTRY[i](); m.prepare(); jobs[i] = { m, left: m.layers.length, L: [], t: 0 }; m.layers.forEach((_, k) => q.push({ id: i, i: k })); }
  const done = (j) => { const w = jobs[j.id]; w.t ||= Date.now(); if (j.err) { bad++; console.error('FAILED', j.id, w.m.layers[j.i].name, j.err); } w.L[j.i] = j.R; if (--w.left) return; const a = w.m.assemble(w.L), { head, bin } = encode(a); writeFileSync(new URL(j.id + '.json', OUT), JSON.stringify(head)); writeFileSync(new URL(j.id + '.bin', OUT), bin); console.log(`${j.id}: ${a.solid?.lods.map((x) => x.length / 3).join('/') || '-'} tris, ${a.solid?.n ?? 0} verts, glow ${a.glow ? a.glow.lods[0].length / 3 : 0}, ${(gzipSync(bin).length / 1024) | 0} KB`); jobs[j.id] = null; };
  await Promise.all(Array.from({ length: Math.min(+process.env.JOBS || 4, q.length) }, () => new Promise((res) => { const p = fork(fileURLToPath(import.meta.url), ['--one'], { serialization: 'advanced' }); p.on('message', (m) => { if (m.id) done(m); p.send(q.shift() || 0); }); p.on('exit', res); })));
  const heads = [], bins = []; let off = 0; for (const id of Object.keys(REGISTRY)) { const j = new URL(id + '.json', OUT); if (!existsSync(j)) { console.warn('missing', id); continue; } const h = JSON.parse(readFileSync(j)), b = readFileSync(new URL(id + '.bin', OUT)); h.off = off; off += b.length; heads.push(h); bins.push(b); }
  const H = Buffer.from(JSON.stringify(heads)), L = Buffer.alloc(8); L.write('RRM1'); L.writeUInt32LE(H.length, 4); const gz = gzipSync(Buffer.concat([L, H, ...bins]), { level: 9 });
  const D = new URL('../../models/', here); mkdirSync(D, { recursive: true }); writeFileSync(new URL('models.bin', D), gz); console.log(`packed ${heads.length} models, ${(off / 1048576).toFixed(1)} MB -> ${(gz.length / 1048576).toFixed(2)} MB`); process.exit(bad ? 1 : 0);
}
