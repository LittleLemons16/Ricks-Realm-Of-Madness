// =============================================================================
// postfx.js — HDR post pipeline: scene -> (ambient occlusion, light shafts) ->
// bloom mip chain -> one composite pass that does distortion, depth of field,
// filmic tone curve, per-dimension colour grade, vignette, sharpening, grain.
// Written by hand (no EffectComposer) so phones pay for as few passes as possible.
// =============================================================================
import * as THREE from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const mat = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
const U = (v) => ({ value: v });

const PREFILTER = /* glsl */`
uniform sampler2D tSrc; uniform vec2 px; uniform float threshold; uniform float knee; varying vec2 vUv;
vec3 s(vec2 o){ vec3 c = min(texture2D(tSrc, vUv + o * px).rgb, vec3(24.0)); return c / (1.0 + max(c.r, max(c.g, c.b))); } // Karis weight kills fireflies
void main(){
  vec3 c = (s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.25;
  c = c / max(1.0 - max(c.r, max(c.g, c.b)), 0.02);
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(threshold, threshold + knee, l);
  gl_FragColor = vec4(c * (0.02 + k * 0.8), 1.0);
}`;
const DOWN = /* glsl */`
uniform sampler2D tSrc; uniform vec2 px; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 0.5;
  c += (texture2D(tSrc, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(1.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(tSrc, vUv + px).rgb) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = /* glsl */`
uniform sampler2D tSrc; uniform vec2 px; uniform float k; varying vec2 vUv;
void main(){
  vec3 c = (texture2D(tSrc, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(1.0,-1.0)).rgb + texture2D(tSrc, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(tSrc, vUv + px).rgb) * 0.166;
  c += (texture2D(tSrc, vUv + px * vec2(-2.0,0.0)).rgb + texture2D(tSrc, vUv + px * vec2(2.0,0.0)).rgb + texture2D(tSrc, vUv + px * vec2(0.0,-2.0)).rgb + texture2D(tSrc, vUv + px * vec2(0.0,2.0)).rgb) * 0.084;
  gl_FragColor = vec4(c * k, 1.0);
}`;
const DEPTH_FN = /* glsl */`
uniform sampler2D tDepth; uniform vec2 nf; uniform vec4 proj;
float viewZ(vec2 uv){ float d = texture2D(tDepth, uv).x; return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
vec3 viewPos(vec2 uv){ float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * proj.xy * z, -z); }`;
const AO = /* glsl */`
${DEPTH_FN}
uniform vec2 px; uniform float radius; varying vec2 vUv;
void main(){
  vec3 p = viewPos(vUv);
  if (-p.z > 95.0) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
  // pick the smaller depth step on each axis: keeps normals crisp at silhouettes
  vec3 r = viewPos(vUv + vec2(px.x, 0.0)) - p, l = p - viewPos(vUv - vec2(px.x, 0.0));
  vec3 u = viewPos(vUv + vec2(0.0, px.y)) - p, d = p - viewPos(vUv - vec2(0.0, px.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float rs = clamp(radius / -p.z / proj.y * 0.5, px.y * 2.0, 0.09);
  float occ = 0.0;
  for (int i = 0; i < AO_N; i++) {
    float t = (float(i) + ign) / float(AO_N);
    float a = float(i) * 2.39996 + ign * 6.2831;
    vec2 o = vec2(cos(a), sin(a)) * t * rs; o.x *= px.x / px.y;
    vec3 v = viewPos(vUv + o) - p;
    float dd = dot(v, v), vn = dot(v, n) - 0.012 * -p.z * 0.35;
    occ += max(vn, 0.0) / (sqrt(dd) + 0.05) * smoothstep(radius * radius * 1.6, 0.0, dd);
  }
  float ao = clamp(1.0 - occ * 2.1 / float(AO_N), 0.0, 1.0);
  ao = mix(ao, 1.0, smoothstep(55.0, 95.0, -p.z));
  gl_FragColor = vec4(ao, clamp(-p.z / 100.0, 0.0, 1.0), 0.0, 1.0);
}`;
const AO_BLUR = /* glsl */`
uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tSrc, vUv); float s = c.r, w = 1.0;
  for (int i = 1; i <= 3; i++) for (int j = -1; j <= 1; j += 2) {
    vec4 q = texture2D(tSrc, vUv + dir * float(i * j));
    float k = max(0.0, 1.0 - abs(q.g - c.g) * 90.0) * (1.0 - float(i) * 0.2);
    s += q.r * k; w += k;
  }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}`;
const SHAFTS = /* glsl */`
uniform sampler2D tSrc; uniform sampler2D tDepth; uniform vec2 sun; uniform float amount; uniform float aspect; varying vec2 vUv;
void main(){
  vec2 d = (sun - vUv) / 22.0 * 0.9;
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 uv = vUv + d * ign; float w = 1.0; vec3 s = vec3(0.0);
  for (int i = 0; i < 22; i++) {
    float sky = step(0.99999, texture2D(tDepth, uv).x);
    vec2 q = (uv - sun) * vec2(aspect, 1.0);
    s += min(texture2D(tSrc, uv).rgb, vec3(3.0)) * sky * w * smoothstep(0.75, 0.0, length(q));
    w *= 0.955; uv += d;
  }
  gl_FragColor = vec4(s / 22.0 * amount, 1.0);
}`;
const COMPOSITE = /* glsl */`
uniform sampler2D tSrc; uniform sampler2D tBloom; uniform sampler2D tShafts; uniform sampler2D tAO;
uniform vec2 px; uniform float aspect; uniform float time;
uniform float bloomK; uniform float shaftK; uniform float aoK; uniform float exposure;
uniform vec3 lift; uniform vec3 gain; uniform vec3 shadowTint; uniform vec3 lightTint; uniform float contrast; uniform float saturation;
uniform float vignette; uniform float grain; uniform float sharpen; uniform float aberration; uniform float danger; uniform float fade; uniform vec3 fadeColor; uniform float flash;
uniform vec4 wave[2]; // xy centre, z radius, w strength
uniform float blurK;
varying vec2 vUv;
#ifdef DOF
${DEPTH_FN}
uniform vec2 focus; // focus distance, range
#endif
vec3 src(vec2 uv) {
  #ifdef ABERRATION
    vec2 o = (uv - 0.5) * dot(uv - 0.5, uv - 0.5) * aberration;
    return vec3(texture2D(tSrc, uv + o).r, texture2D(tSrc, uv).g, texture2D(tSrc, uv - o).b);
  #else
    return texture2D(tSrc, uv).rgb;
  #endif
}
// Hue-preserving filmic shoulder: colours below ~0.7 stay exactly as authored (important for cel shading), highlights roll off softly to white.
vec3 tone(vec3 c) {
  const float start = 0.68, desat = 0.18;
  float p = max(c.r, max(c.g, c.b));
  if (p < start) return c;
  float d = 1.0 - start, np = 1.0 - d * d / (p + d - start);
  c *= np / p;
  float g = 1.0 - 1.0 / (desat * (p - np) + 1.0);
  return mix(c, vec3(np), g);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 uv = vUv;
  for (int i = 0; i < 2; i++) {
    if (wave[i].w == 0.0) continue;
    vec2 d = (uv - wave[i].xy) * vec2(aspect, 1.0); float l = length(d);
    float r = (l - wave[i].z) / (0.035 + wave[i].z * 0.22);
    uv -= d / max(l, 0.001) * exp(-r * r) * wave[i].w * vec2(1.0 / aspect, 1.0);
  }
  vec3 c = src(uv);
  #ifdef SHARPEN
    vec3 n = texture2D(tSrc, uv + vec2(0.0, px.y)).rgb + texture2D(tSrc, uv - vec2(0.0, px.y)).rgb + texture2D(tSrc, uv + vec2(px.x, 0.0)).rgb + texture2D(tSrc, uv - vec2(px.x, 0.0)).rgb;
    c = max(c + clamp(c - n * 0.25, vec3(-0.12), vec3(0.12)) * sharpen, vec3(0.0));
  #endif
  #ifdef DOF
  if (blurK > 0.001) {
    float z = viewZ(uv);
    float coc = clamp(abs(z - focus.x) / focus.y - 0.6, 0.0, 1.0) * step(focus.x * 0.4, z) * blurK;
    if (coc > 0.02) {
      vec3 s = c; float w = 1.0; float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831;
      for (int i = 1; i < 18; i++) {
        float a = float(i) * 2.39996 + ign, rr = sqrt(float(i) / 18.0) * coc * 0.012;
        vec2 q = uv + vec2(cos(a) / aspect, sin(a)) * rr;
        float k = step(z * 0.8, viewZ(q)) + 0.02; s += min(texture2D(tSrc, q).rgb, vec3(4.0)) * k; w += k;
      }
      c = s / w;
    }
  }
  #endif
  #ifdef USE_AO
    c *= mix(1.0, texture2D(tAO, uv).r, aoK);
  #endif
  // edge blur: aiming and heavy hits soften the frame border using the bloom chain's wide mips
  vec2 cv = vUv - 0.5; float edge = dot(cv * vec2(1.0, 1.0 / aspect * 1.4), cv * vec2(1.0, 1.0 / aspect * 1.4));
  c += texture2D(tBloom, uv).rgb * bloomK;
  #ifdef USE_SHAFTS
    c += texture2D(tShafts, uv).rgb * shaftK;
  #endif
  c *= exposure;
  c += flash * fadeColor;
  c = tone(c);
  c = toSRGB(c);
  // grade in display space: lift/gain, split toning, contrast around mid grey, saturation
  c = c * gain + lift * (1.0 - c);
  float l = dot(c, vec3(0.2627, 0.678, 0.0593));
  c += shadowTint * (1.0 - smoothstep(0.0, 0.55, l)) + lightTint * smoothstep(0.45, 1.0, l);
  c = mix(vec3(l), c, saturation * (1.0 - danger * 0.55));
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
  float v = smoothstep(0.12, 0.62, dot(cv, cv) * 1.55);
  c *= 1.0 - v * vignette;
  c = mix(c, vec3(0.42, 0.0, 0.03) * (0.4 + l), v * danger * (0.75 + 0.25 * sin(time * 5.5)));
  c = mix(c, fadeColor, fade);
  float g = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += g * (grain * (1.0 - l * 0.6) + 1.0 / 255.0);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Neutral grade; dimensions override any subset (see environment.js LOOKS). */
export const NEUTRAL_GRADE = { exposure: 1, contrast: 0.22, saturation: 1.08, lift: [0, 0, 0], gain: [1, 1, 1], shadowTint: [0, 0, 0.012], lightTint: [0.012, 0.006, 0], vignette: 0.32, bloom: 0.5, shafts: 0.9, ao: 0.85, threshold: 0.95 };

export class PostFX {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const tri = new THREE.BufferGeometry(); // one big triangle: no diagonal seam, fewer helper invocations
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(tri); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.scene.matrixWorldAutoUpdate = false;
    this.grade = { ...NEUTRAL_GRADE }; this.target = { ...NEUTRAL_GRADE };
    this.fx = { danger: 0, aberration: 0, fade: 0, fadeColor: new THREE.Color(0), flash: 0, blur: 0, focus: 12, focusRange: 14, saturation: 1 };
    this.waves = [{ t: 1, dur: 1, pos: new THREE.Vector3(), k: 0, size: 0.4 }, { t: 1, dur: 1, pos: new THREE.Vector3(), k: 0, size: 0.4 }]; this._w = 0;
    this.scale = 1; this.enabled = true; this.black = null;
    this._v = new THREE.Vector3(); this._sz = new THREE.Vector2(); this.time = 0;
    this.pre = mat(PREFILTER, { tSrc: U(null), px: U(new THREE.Vector2()), threshold: U(1), knee: U(0.9) });
    this.down = mat(DOWN, { tSrc: U(null), px: U(new THREE.Vector2()) });
    this.up = mat(UP, { tSrc: U(null), px: U(new THREE.Vector2()), k: U(1) });
    this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
  }
  /** Rebuild for a quality tier (object from gfx.QUALITY). */
  configure(q) {
    this.q = q; this.enabled = q.post && this.supported();
    this.dispose();
    if (!this.enabled) return;
    if (!this.black) { this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true; }
    const defines = { SHARPEN: 1, ABERRATION: 1 };
    if (q.ao) { defines.USE_AO = 1; defines.DOF = 1; }
    if (q.shafts) defines.USE_SHAFTS = 1;
    const g = new THREE.Vector2();
    this.comp = mat(COMPOSITE, {
      tSrc: U(null), tBloom: U(this.black), tShafts: U(this.black), tAO: U(this.black), tDepth: U(null), nf: U(new THREE.Vector2()), proj: U(new THREE.Vector4()),
      px: U(g.clone()), aspect: U(1), time: U(0), bloomK: U(0), shaftK: U(0), aoK: U(0), exposure: U(1), lift: U(new THREE.Vector3()), gain: U(new THREE.Vector3(1, 1, 1)),
      shadowTint: U(new THREE.Vector3()), lightTint: U(new THREE.Vector3()), contrast: U(0), saturation: U(1), vignette: U(0), grain: U(0.022), sharpen: U(0.35), aberration: U(0), danger: U(0), fade: U(0),
      fadeColor: U(new THREE.Color(0)), flash: U(0), wave: U([new THREE.Vector4(), new THREE.Vector4()]), blurK: U(0), focus: U(new THREE.Vector2(12, 14)),
    }, defines);
    if (q.ao) {
      this.ao = mat(AO, { tDepth: U(null), nf: U(new THREE.Vector2()), proj: U(new THREE.Vector4()), px: U(g.clone()), radius: U(0.9) }, { AO_N: q.shadow >= 4096 ? 14 : 9 });
      this.aoBlur = mat(AO_BLUR, { tSrc: U(null), dir: U(g.clone()) });
    }
    if (q.shafts) this.shafts = mat(SHAFTS, { tSrc: U(null), tDepth: U(null), sun: U(g.clone()), amount: U(1), aspect: U(1) });
    this.w = 0;
    this.resize();
  }
  supported() { const e = this.r.extensions; return !!(e.has('EXT_color_buffer_float') || e.has('EXT_color_buffer_half_float')); }
  dispose() {
    for (const t of [this.rt, this.aoA, this.aoB, this.shaftRT, ...(this.mips || [])]) if (t) { t.depthTexture?.dispose(); t.dispose(); }
    for (const m of [this.comp, this.ao, this.aoBlur, this.shafts]) m?.dispose();
    this.rt = this.aoA = this.aoB = this.shaftRT = null; this.mips = []; this.comp = this.ao = this.aoBlur = this.shafts = null;
  }
  /** (Re)allocate buffers for the current canvas size x dynamic-resolution scale. */
  resize() {
    if (!this.enabled) return;
    const s = this.r.getDrawingBufferSize(this._sz);
    const w = Math.max(2, Math.round(s.x * this.scale)), h = Math.max(2, Math.round(s.y * this.scale));
    if (w === this.w && h === this.h && this.rt) return;
    this.w = w; this.h = h;
    const q = this.q, needDepth = q.ao || q.shafts;
    if (this.rt) { this.rt.depthTexture?.dispose(); this.rt.dispose(); }
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.msaa, depthBuffer: true, generateMipmaps: false });
    if (needDepth) { this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.rt.depthTexture.minFilter = this.rt.depthTexture.magFilter = THREE.NearestFilter; }
    const mk = (ww, hh, type = THREE.HalfFloatType) => new THREE.WebGLRenderTarget(Math.max(1, ww | 0), Math.max(1, hh | 0), { type, depthBuffer: false, generateMipmaps: false });
    for (const m of this.mips) m.dispose();
    this.mips = [];
    for (let i = 0, mw = w / 2, mh = h / 2; i < q.bloomMips && mh > 6; i++, mw /= 2, mh /= 2) this.mips.push(mk(mw, mh));
    this.aoA?.dispose(); this.aoB?.dispose(); this.shaftRT?.dispose();
    if (q.ao) { this.aoA = mk(w / 2, h / 2, THREE.UnsignedByteType); this.aoB = mk(w / 2, h / 2, THREE.UnsignedByteType); }
    if (q.shafts) this.shaftRT = mk(w / 4, h / 4);
  }
  setScale(s) { s = Math.max(0.5, Math.min(1, s)); if (Math.abs(s - this.scale) < 0.01) return; this.scale = s; this.resize(); }
  /** Blend toward a new colour grade (instant = snap, used behind the loading screen). */
  setGrade(g = {}, instant = false) { this.target = { ...NEUTRAL_GRADE, ...g }; if (instant) this.grade = { ...this.target, lift: [...this.target.lift], gain: [...this.target.gain], shadowTint: [...this.target.shadowTint], lightTint: [...this.target.lightTint] }; }
  /** World-space ripple distortion (explosions, slams, portals). */
  shockwave(pos, strength = 0.03, dur = 0.5, size = 0.5) { const w = this.waves[this._w = 1 - this._w]; w.pos.copy(pos); w.k = strength; w.dur = dur; w.t = 0; w.size = size; }
  update(dt) {
    this.time += dt;
    const k = 1 - Math.exp(-2.5 * dt);
    for (const key in this.target) {
      const a = this.grade[key], b = this.target[key];
      if (Array.isArray(b)) { if (!Array.isArray(a)) this.grade[key] = [...b]; else for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * k; } else this.grade[key] = a + (b - a) * k;
    }
    for (const w of this.waves) if (w.t < w.dur) w.t += dt;
    const f = this.fx; f.aberration *= Math.exp(-6 * dt); f.flash *= Math.exp(-9 * dt);
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  /** Full frame. `opts.sunDir`/`opts.sunK` drive the light shafts. */
  render(scene, camera, opts = {}) {
    const r = this.r;
    if (!this.enabled) { r.setRenderTarget(null); r.render(scene, camera); return; }
    const g = this.grade, f = this.fx, u = this.comp.uniforms;
    r.setRenderTarget(this.rt); r.render(scene, camera);
    this.info = { triangles: r.info.render.triangles, calls: r.info.render.calls };
    const auto = r.autoClear, sh = r.shadowMap.autoUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false;
    const depth = this.rt.depthTexture, th = Math.tan(camera.fov * Math.PI / 360);
    if (this.ao) {
      const a = this.ao.uniforms; a.tDepth.value = depth; a.nf.value.set(camera.near, camera.far); a.proj.value.set(th * camera.aspect, th, 0, 0); a.px.value.set(1 / this.aoA.width, 1 / this.aoA.height);
      this.pass(this.ao, this.aoA);
      const b = this.aoBlur.uniforms; b.tSrc.value = this.aoA.texture; b.dir.value.set(1 / this.aoA.width, 0); this.pass(this.aoBlur, this.aoB);
      b.tSrc.value = this.aoB.texture; b.dir.value.set(0, 1 / this.aoA.height); this.pass(this.aoBlur, this.aoA);
      u.tAO.value = this.aoA.texture; u.tDepth.value = depth; u.nf.value.set(camera.near, camera.far); u.proj.value.set(th * camera.aspect, th, 0, 0);
    }
    let shaftK = 0;
    if (this.shafts && opts.sunDir && opts.sunK > 0) {
      const v = this._v.copy(opts.sunDir).multiplyScalar(500).add(camera.position).project(camera);
      const facing = v.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(v.x), Math.abs(v.y)) / 1.9) : 0;
      if (facing > 0.01) {
        const s = this.shafts.uniforms; s.tSrc.value = this.rt.texture; s.tDepth.value = depth; s.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); s.aspect.value = camera.aspect; s.amount.value = Math.min(1, facing * 1.6);
        this.pass(this.shafts, this.shaftRT); shaftK = g.shafts * opts.sunK;
      }
      u.tShafts.value = this.shaftRT.texture;
    }
    const M = this.mips;
    if (M.length) {
      const p = this.pre.uniforms; p.tSrc.value = this.rt.texture; p.px.value.set(1 / this.w, 1 / this.h); p.threshold.value = g.threshold; this.pass(this.pre, M[0]);
      for (let i = 1; i < M.length; i++) { const d = this.down.uniforms; d.tSrc.value = M[i - 1].texture; d.px.value.set(1 / M[i - 1].width, 1 / M[i - 1].height); this.pass(this.down, M[i]); }
      for (let i = M.length - 1; i > 0; i--) { const d = this.up.uniforms; d.tSrc.value = M[i].texture; d.px.value.set(1 / M[i].width, 1 / M[i].height); d.k.value = 0.86; this.pass(this.up, M[i - 1]); }
      u.tBloom.value = M[0].texture;
    }
    u.tSrc.value = this.rt.texture; u.px.value.set(1 / this.w, 1 / this.h); u.aspect.value = camera.aspect; u.time.value = this.time % 100;
    u.bloomK.value = M.length ? g.bloom * (opts.bloomK ?? 1) : 0; u.shaftK.value = shaftK; u.aoK.value = g.ao; u.exposure.value = g.exposure;
    u.lift.value.fromArray(g.lift); u.gain.value.fromArray(g.gain); u.shadowTint.value.fromArray(g.shadowTint); u.lightTint.value.fromArray(g.lightTint);
    u.contrast.value = g.contrast; u.saturation.value = g.saturation * f.saturation; u.vignette.value = g.vignette;
    u.sharpen.value = 0.3 + (1 - this.scale) * 0.9; u.aberration.value = 0.0022 + f.aberration * 0.05; u.danger.value = f.danger;
    u.fade.value = f.fade; u.fadeColor.value.copy(f.fadeColor); u.flash.value = f.flash; u.blurK.value = f.blur; u.focus.value.set(f.focus, f.focusRange);
    this.waves.forEach((w, i) => {
      const o = u.wave.value[i]; if (w.t >= w.dur) { o.w = 0; return; }
      const v = this._v.copy(w.pos).project(camera); if (v.z > 1) { o.w = 0; return; }
      const t = w.t / w.dur, dist = Math.max(4, w.pos.distanceTo(camera.position));
      o.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, (1 - (1 - t) * (1 - t)) * w.size * 9 / dist, w.k * (1 - t) * (1 - t) * Math.min(1, 14 / dist));
    });
    this.pass(this.comp, null);
    r.autoClear = auto; r.shadowMap.autoUpdate = sh;
  }
}
