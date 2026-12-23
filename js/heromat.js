// =============================================================================
// heromat.js — the surface shader for every sculpted model (heroes, enemies,
// bosses, weapons, armour, gadgets). Physically based metal / skin / cloth /
// leather / hair with fine surface texture, reflections of the current world,
// soft skin light, rim light, and the burn-away effect.
// =============================================================================
import * as THREE from 'three';
import { gfx, noiseTexture } from './gfx.js';

/* ----------------------------------------------------------------------------
 * Fine surface textures: one tiling 256px layer per kind of material, derived
 * from the shared noise texture so start-up stays quick.
 *   RG = slope, B = tone, A = roughness change
 * ------------------------------------------------------------------------- */
const N = 256, LAYERS = 15;
//                 none skin weave denim leath brush cast  grip  hair  hide  flesh stone feath carbon fur
const REPEAT =    [1,   9,   16,   13,   7,    8,    13,    20,   9,    5,    4,    2.2,  10,   14,  9];
const BUMP =      [0,   0.22, 0.50, 0.75, 0.55, 0.12, 0.05, 0.95, 0.40, 0.95, 0.55, 0.85, 0.42, 0.30, 0.62];
const TONE =      [0,   0.07, 0.16, 0.34, 0.24, 0.12, 0.10, 0.20, 0.26, 0.30, 0.26, 0.34, 0.22, 0.24, 0.30];
const ROUGH =     [0,   0.16, 0.08, 0.06, 0.24, 0.30, 0.20, 0.06, 0.14, 0.22, 0.30, 0.10, 0.10, 0.20, 0.08];
let _detail = null;
export function detailTexture() {
  if (_detail) return _detail;
  const src = noiseTexture().image.data, out = new Uint8Array(N * N * 4 * LAYERS), H = new Float32Array(N * N), R = new Float32Array(N * N), T = Math.PI * 2 / N;
  const n = (x, y, c) => src[(((y & 255) << 8) | (x & 255)) * 4 + c] / 255, frac = (v) => v - Math.floor(v), tri = (v) => Math.abs(frac(v) * 2 - 1);
  const fn = [
    () => 0.5,
    (x, y) => 0.55 * n(x * 2, y * 2, 3) + 0.3 * n(x * 3, y * 3, 1) + 0.15 * n(x, y, 0), // pores
    (x, y) => { const u = x / 8, v = y / 8, o = (Math.floor(u) + Math.floor(v)) & 1; return (o ? 1 - tri(u + 0.5) ** 2 : 1 - tri(v + 0.5) ** 2) * 0.8 + n(x, y, 1) * 0.2; }, // plain weave
    (x, y) => { const d = tri((x + y) / 8), e = tri((x - y * 0.5) / 16); return (1 - d * d) * 0.6 + e * 0.12 + n(x, y, 1) * 0.28; }, // twill
    (x, y) => Math.min(1, n(x, y, 3) * 1.1) * 0.62 + Math.min(1, n(x * 2 + 40, y * 2, 3) * 1.2) * 0.25 + n(x, y, 1) * 0.13, // grain
    (x, y) => 0.5 * n(x * 9, y >> 3, 1) + 0.3 * n(x * 5 + 60, y >> 2, 1) + 0.2 * n(x, y, 0), // brushed
    (x, y) => 0.6 * n(x, y, 1) + 0.4 * n(x * 3, y * 3, 1), // cast / sprayed
    (x, y) => { const u = frac(x / 16) - 0.5, v = frac(y / 16) - 0.5; return Math.max(0, 1 - (Math.abs(u) + Math.abs(v)) * 2.1); }, // diamond grip
    (x, y) => 0.55 * n(x * 7, y >> 3, 1) + 0.45 * n(x * 3 + 90, y >> 4, 1), // strands
    (x, y) => { const h = Math.min(1, n(x, y, 3) * 1.7); return h * 0.75 + n(x * 2, y * 2, 1) * 0.25; }, // hide scales
    (x, y) => n(x, y, 2) * 0.6 + n(x, y, 0) * 0.4, // flesh
    (x, y) => 0.5 * n(x, y, 1) + 0.25 * Math.min(1, n(x, y, 3) * 3) + 0.25 * n(x, y, 0), // stone
    (x, y) => { const r = Math.floor(y / 32), u = (x + (r & 1) * 16) / 32, v = frac(y / 32), a = Math.abs(frac(u) - 0.5) * 2; return Math.max(0, 1 - Math.hypot(a, v) * 0.8) * 0.75 + 0.25 * tri((x + Math.abs(frac(u) - 0.5) * 30 + v * 12) / 5); }, // plumage
    (x, y) => (((x >> 3) + (y >> 3)) & 1 ? tri(x / 8) : tri(y / 8)) * 0.7 + 0.3 * (((x >> 3) + (y >> 3)) & 1), // carbon
    (x, y) => { const j = n(x >> 2, y >> 5, 0) * 40, k = n(x, y, 0) * 10; return 0.55 * n((x + k) * 4, (y + j) >> 2, 1) + 0.45 * n((x + k) * 2 + 50, (y + j) >> 3, 1); }, // short fur
  ];
  void T;
  for (let l = 0; l < LAYERS; l++) {
    const f = fn[l]; for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { H[i] = f(x, y); R[i] = n(x + 31, y + 77, 0); }
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const dx = H[(y << 8) | ((x + 1) & 255)] - H[(y << 8) | ((x + 255) & 255)], dy = H[(((y + 1) & 255) << 8) | x] - H[(((y + 255) & 255) << 8) | x], o = (l * N * N + i) * 4;
      out[o] = Math.max(0, Math.min(255, 127.5 - dx * 210)); out[o + 1] = Math.max(0, Math.min(255, 127.5 - dy * 210)); out[o + 2] = H[i] * 255; out[o + 3] = (R[i] * 0.6 + H[i] * 0.4) * 255;
    }
  }
  const t = new THREE.DataArrayTexture(out, N, N, LAYERS); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (_detail = t);
}
const arr = (name, a) => `const float ${name}[${LAYERS}] = float[${LAYERS}](${a.map((v) => v.toFixed(3)).join(', ')});`;

const VERT_PARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aMat;
varying vec4 vCol; varying vec3 vMat; flat varying int vKind; varying vec3 vOP; varying vec3 vON; varying vec3 vRX; varying vec3 vRY; varying vec3 vRZ;`;
const VERT = /* glsl */`
  vCol = vec4(aCol.rgb * aCol.rgb, aCol.a); vMat = aMat.xyw; vKind = int(aMat.z * 255.0 + 0.5); vOP = position; vON = normal;
  { mat3 rv = normalMatrix;
  #ifdef USE_SKINNING
    rv = normalMatrix * mat3(bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix);
  #endif
  vRX = rv[0]; vRY = rv[1]; vRZ = rv[2]; }`;
const FRAG_PARS = /* glsl */`
varying vec4 vCol; varying vec3 vMat; flat varying int vKind; varying vec3 vOP; varying vec3 vON; varying vec3 vRX; varying vec3 vRY; varying vec3 vRZ;
uniform float dissolve; uniform vec3 dissolveColor; uniform float sheenK; uniform sampler2D tNoiseH;
float hAO, hSkin, hHair, hCloth, hAux; float hTn, hRn; vec3 hD;
#ifdef HERO_DETAIL
  precision highp sampler2DArray; uniform sampler2DArray tDetail;
  ${arr('hRep', REPEAT)} ${arr('hBump', BUMP)} ${arr('hTone', TONE)} ${arr('hRough', ROUGH)}
#endif`;
const FRAG_COLOR = /* glsl */`
  hAO = vCol.a; hAux = vMat.z; hSkin = vKind == 1 ? 1.0 : vKind == 10 ? 0.6 : 0.0; hHair = vKind == 8 ? 1.0 : 0.0; hCloth = (vKind == 2 || vKind == 3) ? 1.0 : (vKind == 12 ? 0.6 : vKind == 14 ? 0.9 : 0.0);
  diffuseColor.rgb *= vCol.rgb; hD = vec3(0.0); hTn = 0.0; hRn = 0.0;
  #ifdef HERO_DETAIL
  if (vKind > 0) {
    float rp = hRep[vKind], ly = float(vKind); vec3 aw = abs(vON); aw = aw * aw; aw *= aw; aw /= aw.x + aw.y + aw.z;
    if (vKind == 8) { // hair: strands run along each lock, using the baked position across it
      vec2 huv = vec2(hAux * 0.55 + vOP.x * 0.9, vOP.y * 1.3 + vOP.z * 0.7); vec4 s = texture(tDetail, vec3(huv * vec2(2.0, 0.6), ly)); hD = cross(normalize(vON), vec3(0.0, 1.0, 0.1)) * (s.r * 2.0 - 1.0); hTn = s.b - 0.5; hRn = s.a - 0.5;
    } else {
      vec4 sx = texture(tDetail, vec3(vOP.zy * rp, ly)), sy = texture(tDetail, vec3(vOP.xz * rp, ly)), sz = texture(tDetail, vec3(vOP.xy * rp, ly));
      hD = vec3(0.0, sx.g * 2.0 - 1.0, sx.r * 2.0 - 1.0) * aw.x + vec3(sy.r * 2.0 - 1.0, 0.0, sy.g * 2.0 - 1.0) * aw.y + vec3(sz.r * 2.0 - 1.0, sz.g * 2.0 - 1.0, 0.0) * aw.z;
      hTn = sx.b * aw.x + sy.b * aw.y + sz.b * aw.z - 0.5; hRn = sx.a * aw.x + sy.a * aw.y + sz.a * aw.z - 0.5;
    }
    hD *= hBump[vKind]; hTn *= hTone[vKind]; hRn *= hRough[vKind];
  }
  #endif
  diffuseColor.rgb *= 1.0 + hTn * 1.6;`;
const FRAG_NORMAL = /* glsl */`
  #ifdef HERO_DETAIL
  { vec3 d = hD - normalize(vON) * dot(hD, normalize(vON)); normal = normalize(normal + (vRX * d.x + vRY * d.y + vRZ * d.z) * faceDirection); }
  #endif`;
const LIGHT_PARS = THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', /* glsl */`
	{ // soft, art-directed falloff: a gentle terminator, light bleeding warm through skin, fuzz on cloth
		float ndl = dot( geometryNormal, directLight.direction ), w = 0.16 + 0.26 * hSkin + 0.14 * hCloth + 0.2 * hHair;
		float dw = saturate( ( ndl + w ) / ( 1.0 + w ) ); dw = mix( dw, smoothstep( 0.0, 0.92, dw ), 0.55 );
		vec3 dif = mix( vec3( dw ), vec3( pow( dw, 0.72 ), dw * 0.97, dw * 0.90 ), hSkin );
		dif += hSkin * vec3( 0.20, 0.045, 0.025 ) * smoothstep( 0.0, 0.32, dw ) * ( 1.0 - smoothstep( 0.32, 0.75, dw ) );
		float back = pow( saturate( dot( geometryViewDir, -directLight.direction ) ), 3.0 ) * hSkin * hAux; dif += vec3( 0.55, 0.14, 0.08 ) * back;
		reflectedLight.directDiffuse += dif * directLight.color * mix( 1.0, hAO, 0.55 ) * BRDF_Lambert( material.diffuseColor );
		if ( hHair > 0.5 ) { // two shifted highlights running across the strands
			vec3 T = normalize( cross( geometryNormal, cross( vec3( 0.0, 1.0, 0.0 ), geometryNormal ) + 0.001 ) ); vec3 Hh = normalize( directLight.direction + geometryViewDir );
			float s1 = dot( normalize( T + geometryNormal * ( 0.10 + hTn * 0.9 ) ), Hh ), s2 = dot( normalize( T - geometryNormal * ( 0.16 - hTn * 0.9 ) ), Hh );
			reflectedLight.directSpecular += directLight.color * saturate( ndl + 0.3 ) * hAO * ( pow( sqrt( max( 0.0, 1.0 - s1 * s1 ) ), 90.0 ) * 0.16 + material.diffuseColor * pow( sqrt( max( 0.0, 1.0 - s2 * s2 ) ), 26.0 ) * 0.42 );
		}
	}`);
const FRAG_ENV = /* glsl */`
#include <lights_fragment_end>
{ // reflections of the world around: sky, horizon, ground and two soft studio lights that keep every silhouette readable
  vec3 vD = normalize(vViewPosition), rV = reflect(-vD, normal); float rgh = material.roughness;
  vec3 upV = vec3(0.0, 1.0, 0.0), skyC = vec3(0.6), gndC = vec3(0.25);
  #if NUM_HEMI_LIGHTS > 0
    upV = hemisphereLights[0].direction; skyC = hemisphereLights[0].skyColor; gndC = hemisphereLights[0].groundColor;
  #endif
  float y = dot(rV, upV), sw = 0.10 + rgh * 0.9; float brk = texture2D(tNoiseH, rV.xz * 0.21 + rV.y * 0.13).r - 0.5; y += brk * (1.0 - rgh) * 0.55;
  vec3 env = mix(gndC * 0.55, skyC, smoothstep(-sw, sw, y)); env += skyC * 0.75 * exp(-abs(y - 0.06) * mix(9.0, 2.0, rgh)) * mix(1.0, 0.35, rgh);
  float e1 = smoothstep(0.30 - rgh * 0.5, 0.34 + rgh * 0.55, rV.y) * smoothstep(0.02 - rgh * 0.4, 0.06 + rgh * 0.4, -rV.x) * (1.0 - smoothstep(0.62 - rgh * 0.2, 0.68 + rgh * 0.6, -rV.x));
  float e2 = smoothstep(0.55 - rgh * 0.4, 0.60 + rgh * 0.4, rV.x) * smoothstep(-0.35 - rgh * 0.4, -0.25 + rgh * 0.3, rV.y);
  vec3 key = vec3(0.8);
  #if NUM_DIR_LIGHTS > 0
    key = directionalLights[0].color * 0.55 + 0.12;
  #endif
  env += key * e1 * mix(2.0, 0.55, rgh) + skyC * e2 * mix(0.9, 0.3, rgh);
  float so = saturate(pow(saturate(dot(normal, vD)) + hAO, exp2(-10.0 * rgh - 1.0)) - 1.0 + hAO);
  reflectedLight.indirectSpecular += env * EnvironmentBRDF(normal, vD, material.specularColor, material.specularF90, rgh) * so * (1.0 - hCloth * 0.6 - hHair * 0.72);
  reflectedLight.indirectDiffuse *= mix(vec3(hAO), pow(vec3(max(hAO, 0.001)), vec3(0.75, 1.0, 1.05)), hSkin);
  reflectedLight.directSpecular *= mix(0.25, 1.0, hAO);
  { // hero fill: a soft light from beside the camera, strongest where the sun does not reach, so faces and shapes read when backlit
    float nv = saturate(dot(normal, normalize(vD + vec3(-0.35, 0.45, 0.0)))), lum = dot(reflectedLight.directDiffuse, vec3(0.33)) / (dot(material.diffuseColor, vec3(0.33)) + 0.02);
    reflectedLight.indirectDiffuse += material.diffuseColor * (skyC * 0.75 + key * 0.45 + 0.10) * nv * mix(0.62, 0.10, saturate(lum * 1.4)) * hAO;
  }
  float fz = pow(1.0 - saturate(dot(normal, vD)), 3.0); reflectedLight.indirectDiffuse += (skyC * 0.5 + key * 0.15) * (material.diffuseColor + 0.03) * fz * hCloth * hAO * 0.9;
}`;
const FRAG_OUT = /* glsl */`
  #if NUM_DIR_LIGHTS > 0
  { vec3 vdR = normalize(vViewPosition); float fr = 1.0 - saturate(dot(normal, vdR)), back = saturate(dot(directionalLights[0].direction, -vdR) * 0.6 + 0.45), up = saturate(dot(normal, directionalLights[0].direction) * 0.6 + 0.5);
    outgoingLight += directionalLights[0].color * (diffuseColor.rgb * 0.8 + 0.10) * smoothstep(0.55, 0.95, fr) * back * up * hAO * 0.65 * sheenK; }
  #endif
  if (dissolve > 0.0) { // burns away along a cheap 3D cell pattern with a hot HDR edge
    vec3 q = vOP * 7.0; float nz = 0.5 + 0.25 * (sin(q.x + 1.7 * sin(q.y * 1.3)) * cos(q.z * 1.1 + q.y) + sin(q.y * 2.1 + 2.0 * sin(q.x * 0.9 + q.z)));
    float e = nz - dissolve * 1.15 + 0.08; if (e < 0.0) discard; outgoingLight = mix(outgoingLight, dissolveColor * 5.0, smoothstep(0.14, 0.0, e) * step(0.001, dissolve));
  }
  #include <opaque_fragment>`;

/** One material per character (so it can flash, tint and burn on its own); they all share a single compiled program per quality level. */
export function heroMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissiveIntensity: 0.42, ...opts });
  const dz = { value: 0 }, dc = { value: new THREE.Color(0x6cff4c) }, detail = gfx.tier !== 'low';
  m.userData.dissolve = dz; m.userData.dissolveColor = dc; m.userData.hero = true; m.defines = { STANDARD: '', HERO: '' }; if (detail) m.defines.HERO_DETAIL = '';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { dissolve: dz, dissolveColor: dc, sheenK: { value: 1 }, tNoiseH: { value: noiseTexture() } }); if (detail) sh.uniforms.tDetail = { value: detailTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n' + VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <lights_physical_pars_fragment>', LIGHT_PARS)
      .replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(roughness * vMat.x + hRn * 0.9, 0.045, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vMat.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_NORMAL)
      .replace('#include <lights_fragment_end>', FRAG_ENV).replace('#include <opaque_fragment>', FRAG_OUT);
  };
  m.customProgramCacheKey = () => 'hero' + (detail ? 1 : 0);
  return m;
}
