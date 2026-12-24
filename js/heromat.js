// =============================================================================
// heromat.js — the cartoon look of every sculpted model (heroes, enemies,
// bosses, weapons, armour, gadgets, props): flat colour, one crisp shadow tone,
// a sharp highlight on shiny things, ink outlines, and the burn-away effect.
// =============================================================================
import * as THREE from 'three';
import { ATMOS } from './gfx.js';

const VERT_PARS = /* glsl */`
attribute vec4 aCol; attribute vec4 aMat;
varying vec4 vCol; varying vec2 vMat; varying vec3 vOP;`;
const VERT = /* glsl */`
  vCol = vec4(aCol.rgb * aCol.rgb, aCol.a); vMat = aMat.xy; vOP = position;`;
const FRAG_PARS = /* glsl */`
varying vec4 vCol; varying vec2 vMat; varying vec3 vOP;
uniform float dissolve; uniform vec3 dissolveColor; uniform vec4 dye; uniform vec3 dyeSkin;`;
const FRAG_COLOR = /* glsl */`
  { vec3 c = vCol.rgb; float l = dot(c, vec3(0.3, 0.55, 0.15)); 
    if (dye.w > 0.0 && vMat.x > 0.01) { // a dyed outfit: turn the hue, leave skin, eyes and greys alone
      float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)), sat = (hi - lo) / max(hi, 0.001); float keep = smoothstep(0.10, 0.20, distance(normalize(c + 0.002), normalize(dyeSkin + 0.002))) * smoothstep(0.18, 0.40, sat) * step(vOP.y, dye.z);
      vec3 ax = vec3(0.57735), t = dye.x < 0.0 ? mix(vec3(0.95, 0.52, 0.06), vec3(1.0, 0.80, 0.30), hi) * (0.35 + hi * 0.8) : c * cos(dye.x) + cross(ax, c) * sin(dye.x) + ax * dot(ax, c) * (1.0 - cos(dye.x));
      c = mix(c, max(t, vec3(0.004)) * dye.y, keep); l = dot(c, vec3(0.3, 0.55, 0.15));
    }
    diffuseColor.rgb *= max(vec3(0.0), mix(vec3(l), c, 1.12)); }`;
/** Two flat tones with a crisp edge: lit or in shadow, nothing in between. */
const RAMP = /* glsl */`
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float d = dot( normal, lightDirection ), w = fwidth( d ) * 0.75 + 0.012;
	return vec3( mix( 0.10, 1.0, smoothstep( 0.02 - w, 0.02 + w, d ) ) );
}`;
const FRAG_LIGHT = /* glsl */`
#include <lights_fragment_end>
{
  // light from the sky is the same all over, so shapes stay flat like a drawing
  #if NUM_HEMI_LIGHTS > 0
    reflectedLight.indirectDiffuse = (ambientLightColor + hemisphereLights[0].skyColor * 0.72 + hemisphereLights[0].groundColor * 0.28) * BRDF_Lambert(material.diffuseColor);
  #endif
  reflectedLight.indirectDiffuse *= mix(0.80, 1.0, smoothstep(0.30, 0.42, vCol.a));
  // eyes (marked with zero roughness) are never shaded, so a face always reads
  #if NUM_DIR_LIGHTS > 0
    if (vMat.x < 0.01) reflectedLight.directDiffuse = max(reflectedLight.directDiffuse, directionalLights[0].color * 0.72 * BRDF_Lambert(material.diffuseColor));
  #endif
  // shiny things get one hard-edged highlight, metal also a dark band below it
  #if NUM_DIR_LIGHTS > 0
    vec3 vD = normalize(vViewPosition), hv = normalize(directionalLights[0].direction + vD * 1.4); float gl = vMat.x < 0.01 ? 0.0 : 1.0 - vMat.x, metal = vMat.y, nh = dot(normal, hv);
    float edge = mix(0.955, 0.985, smoothstep(0.55, 0.95, gl)), on = smoothstep(edge - fwidth(nh), edge + fwidth(nh), nh) * smoothstep(0.50, 0.62, max(gl, metal * 0.7));
    reflectedLight.directDiffuse += directionalLights[0].color * (material.diffuseColor * 0.9 + 0.10) * on * 0.42;
  #endif
}`;
const FRAG_OUT = /* glsl */`
  if (dissolve > 0.0) { // burns away along a cheap 3D cell pattern with a hot HDR edge
    vec3 q = vOP * 7.0; float nz = 0.5 + 0.25 * (sin(q.x + 1.7 * sin(q.y * 1.3)) * cos(q.z * 1.1 + q.y) + sin(q.y * 2.1 + 2.0 * sin(q.x * 0.9 + q.z)));
    float e = nz - dissolve * 1.15 + 0.08; if (e < 0.0) discard; outgoingLight = mix(outgoingLight, dissolveColor * 5.0, smoothstep(0.14, 0.0, e) * step(0.001, dissolve));
  }
  #include <opaque_fragment>`;

/** One material per character (so it can flash, tint and burn on its own); they all share a single compiled program. */
export function heroMaterial(opts = {}) {
  const m = new THREE.MeshToonMaterial({ emissiveIntensity: 0.42, ...opts });
  const dz = { value: 0 }, dc = { value: new THREE.Color(0x6cff4c) }, dye = { value: new THREE.Vector4(0, 1, 0, 0) }, dyeSkin = { value: new THREE.Vector3(1, 0.8, 0.6) };
  m.userData.dissolve = dz; m.userData.dissolveColor = dc; m.userData.dye = dye; m.userData.dyeSkin = dyeSkin; m.userData.hero = true; m.defines = { ...m.defines, HERO: '' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { dissolve: dz, dissolveColor: dc, dye, dyeSkin });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n' + VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <gradientmap_pars_fragment>', RAMP)
      .replace('#include <color_fragment>', FRAG_COLOR).replace('#include <lights_fragment_end>', FRAG_LIGHT).replace('#include <opaque_fragment>', FRAG_OUT);
  };
  m.customProgramCacheKey = () => 'hero-ink';
  return m;
}

/** The ink line: the same mesh drawn inside out and slightly fatter. Follows the bones of a posed model. */
export const INK = new THREE.ShaderMaterial({
  name: 'outline', side: THREE.BackSide, fog: true, toneMapped: false,
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { thickness: { value: 0.0030 }, atmos: { value: ATMOS } }]),
  vertexShader: /* glsl */`
    uniform float thickness; attribute vec4 aCol; varying vec3 vInk;
    #include <common>
    #include <fog_pars_vertex>
    #include <skinning_pars_vertex>
    void main() {
      vInk = aCol.rgb * aCol.rgb * 0.010 + vec3(0.002, 0.002, 0.004);
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      float dist = clamp(-mvPosition.z, 1.2, 12.0); // the same width on screen up close, thinner far away
      mvPosition.xyz += normalize(normalMatrix * objectNormal) * thickness * dist;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */`
    varying vec3 vInk;
    #include <common>
    #include <fog_pars_fragment>
    void main() {
      gl_FragColor = vec4(vInk, 1.0);
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
});
/** Give a mesh its ink line. */
export function inked(mesh, geos) {
  const o = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, INK) : new THREE.Mesh(mesh.geometry, INK);
  if (mesh.isSkinnedMesh) { o.bind(mesh.skeleton, mesh.bindMatrix); o.frustumCulled = mesh.frustumCulled; }
  o.castShadow = o.receiveShadow = false; o.userData.outline = true; o.userData.geos = geos; o.raycast = () => {}; mesh.add(o); mesh.userData.ink = o; return o;
}
