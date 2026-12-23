// =============================================================================
// thumbs.js — little rendered pictures of characters and weapons for the menus
// and HUD, made with the game's own renderer the first time each is needed.
// =============================================================================
import * as THREE from 'three';
import { buildCharacter, buildWeapon } from './models.js';

const cache = new Map();
let scene, cam, rt, lut;
function setup() {
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0x46506a, 2.1));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.6); key.position.set(2.5, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x7dff62, 2.2); rim.position.set(-4, 2, -4); scene.add(rim);
  cam = new THREE.PerspectiveCamera(24, 1, 0.05, 50);
  lut = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) lut[i] = Math.pow(i / 255, 1 / 2.2) * 255;
}
function shoot(renderer, obj, w, h, place) {
  if (!scene) setup();
  const S = 2; if (!rt || rt.width !== w * S || rt.height !== h * S) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(w * S, h * S, { samples: 4 }); }
  scene.add(obj); cam.aspect = w / h; place(cam); cam.updateProjectionMatrix();
  const old = renderer.getRenderTarget(), col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha(), sh = renderer.shadowMap.enabled;
  renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam);
  const W = w * S, H = h * S, px = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  renderer.setRenderTarget(old); renderer.setClearColor(col, al); renderer.shadowMap.enabled = sh; scene.remove(obj);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H);
  for (let r = 0; r < H; r++) for (let i = 0; i < W; i++) { const a = ((H - 1 - r) * W + i) * 4, b = (r * W + i) * 4; im.data[b] = lut[px[a]]; im.data[b + 1] = lut[px[a + 1]]; im.data[b + 2] = lut[px[a + 2]]; im.data[b + 3] = px[a + 3]; }
  x.putImageData(im, 0, 0); return c.toDataURL();
}
const safe = (key, fn) => { if (!cache.has(key)) { let u = ''; try { u = fn(); } catch (e) { console.warn('thumbnail failed', key, e); } cache.set(key, u); } return cache.get(key); };

export const portrait = (renderer, id) => safe('c:' + id, () => {
  const rig = buildCharacter(id); rig.root.rotation.y = 0.42; rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig.bones.head), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), r = Math.max(s.x, s.y, s.z) * 0.56;
  return shoot(renderer, rig.root, 72, 72, (cam) => { const d = r / Math.tan(cam.fov * Math.PI / 360) + r * 0.4; cam.position.set(c.x, c.y + r * 0.12, c.z + d); cam.lookAt(c); });
});
export const weaponThumb = (renderer, id) => safe('w:' + id, () => {
  const g = new THREE.Group(), m = buildWeapon(id); g.add(m); m.rotation.set(0, Math.PI / 2, 0); g.rotation.set(0.18, 0.30, 0.10); g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  return shoot(renderer, g, 104, 52, (cam) => { const hh = Math.max(s.y, s.x / 2) * 0.56, d = hh / Math.tan(cam.fov * Math.PI / 360) + s.z / 2; cam.position.set(c.x, c.y, c.z + d); cam.lookAt(c); });
});
