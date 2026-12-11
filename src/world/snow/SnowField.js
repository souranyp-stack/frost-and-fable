// The snow on the valley floor.
//
// Snowbanks: soft, rolling drifts (0-0.9 m) with wind-shaped ridges, raised only in the open
// snow, never on the paths, the walkway round the rink, the avenue, the fire plaza, the big tree
// or near any building, and building up toward the forest edge. They are part of terrainHeight,
// so the ground mesh, the collision map, footprints and everything placed with heightAt all agree:
// nobody floats or sinks.
//
// The snow material: fine wind ripples and lumps in the normal (fading with distance), roughness
// that varies across the surface, packed and slightly glossy where the paths are trodden, a cool
// light within the snow in the shade (as if light travelled through it), and sparse glints that
// only flash where a tiny facet catches the moon or a lamp toward the camera.
import * as THREE from 'three';
import { fbm2, noise2, smoothstep } from '../../utils/random.js';
import { RINK, WALKWAY, BUILDINGS, FIRE_PLAZA, AVENUE, BIG_TREE, GROUND_SPAN, CLEARING } from '../layout.js';

const G = 360; // 0.5 m cells over the painted area
const SPAN = GROUND_SPAN;
const CELL = SPAN / G;
let banks = null;

/** Height of the snowbanks at (x, z); 0 outside the painted area or before they are built. */
export function bankAt(x, z) {
  if (!banks) return 0;
  const fx = (x + SPAN / 2) / CELL - 0.5;
  const fz = (z + SPAN / 2) / CELL - 0.5;
  if (fx < 0 || fz < 0 || fx >= G - 1 || fz >= G - 1) return 0;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  const u = fx - ix;
  const v = fz - iz;
  const a = banks[iz * G + ix];
  const b = banks[iz * G + ix + 1];
  const c = banks[(iz + 1) * G + ix];
  const d = banks[(iz + 1) * G + ix + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/**
 * Build the snowbanks. pathMask: Uint8Array (S x S) of the painted ground, 1 where a path is.
 */
export function buildSnowbanks(pathMask, S) {
  const blocked = new Uint8Array(G * G);
  const k = S / SPAN;
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const x = -SPAN / 2 + (i + 0.5) * CELL;
      const z = -SPAN / 2 + (j + 0.5) * CELL;
      let b = 0;
      // paths (a few samples in the cell)
      for (const [ox, oz] of [[0, 0], [-0.2, -0.2], [0.2, 0.2], [-0.2, 0.2], [0.2, -0.2]]) {
        const px = Math.floor((x + ox + SPAN / 2) * k);
        const pz = Math.floor((z + oz + SPAN / 2) * k);
        if (px >= 0 && pz >= 0 && px < S && pz < S && pathMask[pz * S + px]) b = 1;
      }
      // the rink and its walkway, buildings, the plaza, the big tree, the avenue
      const ra = RINK.a + WALKWAY.outer + 1.5;
      const rb = RINK.b + WALKWAY.outer + 1.5;
      if ((x / ra) ** 2 + (z / rb) ** 2 < 1) b = 1;
      for (const B of BUILDINGS) if (Math.hypot(x - B.x, z - B.z) < (B.type === 'stall' ? 6 : 10)) b = 1;
      if (Math.hypot(x - FIRE_PLAZA.x, z - FIRE_PLAZA.z) < FIRE_PLAZA.radius + 2) b = 1;
      if (Math.hypot(x - BIG_TREE.x, z - BIG_TREE.z) < BIG_TREE.radius + 3.5) b = 1;
      if (z > 8 && z < 96) {
        const cx = z > 60 ? -(z - 60) * 0.2 : 0;
        if (Math.abs(x - cx) < AVENUE.width / 2 + 3.5) b = 1;
      }
      blocked[j * G + i] = b;
    }
  }
  // distance (in cells) to the nearest blocked cell: two-pass chamfer
  const INF = 1e9;
  const dist = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) dist[i] = blocked[i] ? 0 : INF;
  const D1 = 1;
  const D2 = Math.SQRT2;
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const p = j * G + i;
      let d = dist[p];
      if (i > 0) d = Math.min(d, dist[p - 1] + D1);
      if (j > 0) {
        d = Math.min(d, dist[p - G] + D1);
        if (i > 0) d = Math.min(d, dist[p - G - 1] + D2);
        if (i < G - 1) d = Math.min(d, dist[p - G + 1] + D2);
      }
      dist[p] = d;
    }
  }
  for (let j = G - 1; j >= 0; j--) {
    for (let i = G - 1; i >= 0; i--) {
      const p = j * G + i;
      let d = dist[p];
      if (i < G - 1) d = Math.min(d, dist[p + 1] + D1);
      if (j < G - 1) {
        d = Math.min(d, dist[p + G] + D1);
        if (i < G - 1) d = Math.min(d, dist[p + G + 1] + D2);
        if (i > 0) d = Math.min(d, dist[p + G - 1] + D2);
      }
      dist[p] = d;
    }
  }
  banks = new Float32Array(G * G);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      const p = j * G + i;
      const x = -SPAN / 2 + (i + 0.5) * CELL;
      const z = -SPAN / 2 + (j + 0.5) * CELL;
      const open = smoothstep(3.5, 11, dist[p] * CELL);
      if (open <= 0) continue;
      // rolling swells, and long ridges shaped by a north-west wind
      const swell = Math.max(0, fbm2(x * 0.07 + 11, z * 0.07 - 4, 3) * 0.55 + 0.22);
      const u = 0.8 * x + 0.6 * z;
      const v = -0.6 * x + 0.8 * z;
      const ridge = Math.pow(1 - Math.abs(noise2(u * 0.045 + 3, v * 0.14 - 7)), 3);
      const ex = x / CLEARING.rx;
      const ez = z / CLEARING.rz;
      const edge = 1 + 1.1 * smoothstep(0.72, 1.0, Math.sqrt(ex * ex + ez * ez));
      banks[p] = (swell * 0.55 + ridge * 0.32) * open * edge;
    }
  }
  return { cells: G * G, max: banks.reduce((a, b) => Math.max(a, b), 0) };
}

// --- the snow material -------------------------------------------------------------------------------
const SNOW_COMMON = /* glsl */ `
  varying vec3 vWorldP;
  uniform vec3 uMoonDir;
  float sh21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 sh22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float svn(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(sh21(i), sh21(i + vec2(1, 0)), u.x), mix(sh21(i + vec2(0, 1)), sh21(i + vec2(1, 1)), u.x), u.y);
  }
  // the snow's small relief: wind ripples (long across the wind) and soft lumps
  float snowRelief(vec2 p) {
    vec2 r = mat2(0.8, 0.6, -0.6, 0.8) * p;
    // mostly soft, irregular lumps; the wind ripples are faint and broken up
    float rip = svn(r * vec2(0.9, 2.1) + svn(p * 0.5) * 1.5) * svn(p * 0.35 + 3.0);
    return svn(p * 0.8 + 7.0) * 0.55 + svn(p * 2.1 - 4.0) * 0.25 + rip * 0.22 + svn(p * 7.0) * 0.06;
  }
`;

export function snowGroundMaterial(ctx, { map, normalMap }) {
  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.4, 0.4),
    vertexColors: true,
    roughness: 0.8,
    metalness: 0,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonDir = { value: ctx.lighting.moonDir };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SNOW_COMMON}\nfloat sPacked;\nfloat sDist;`)
      // the path mask lives in the painted texture's alpha (opaque material: alpha is free)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         sPacked = 1.0 - texture2D(map, vMapUv).a;
         diffuseColor.a = 1.0;
         sDist = length(cameraPosition - vWorldP);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
         roughnessFactor = mix(0.68, 0.92, svn(vWorldP.xz * 0.6));
         roughnessFactor = mix(roughnessFactor, 0.4, sPacked); // trodden snow is compacted, a little glossy`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           // fine relief, strongest close by, smoothed on the packed paths
           float e = 0.07;
           vec2 q = vWorldP.xz * 2.2;
           float h0 = snowRelief(q);
           float hx = snowRelief(q + vec2(e, 0.0));
           float hz = snowRelief(q + vec2(0.0, e));
           float k = 0.2 * smoothstep(45.0, 4.0, sDist) * (1.0 - 0.7 * sPacked);
           vec3 dW = vec3(-(hx - h0) / e, 0.0, -(hz - h0) / e) * k;
           normal = normalize(normal + (viewMatrix * vec4(dW, 0.0)).xyz);
         }`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
         {
           // light within the snow: a cool glow in the shade, less where it is packed
           reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.035, 0.06, 0.12) * (1.0 - 0.5 * sPacked);
           // glints: a few tiny facets per square metre, each tilted at random; one flashes only when
           // it reflects the light toward the camera (so they twinkle as you move), and only where lit
           vec2 cell = floor(vWorldP.xz * 26.0);
           float pick = sh21(cell);
           if (pick > 0.982 && sDist < 34.0) {
             vec2 tilt = sh22(cell + 3.7) - 0.5;
             vec3 fn = normalize(vec3(tilt.x, 1.0, tilt.y) + vec3(tilt.x, 0.0, tilt.y) * 1.4);
             vec3 V = normalize(cameraPosition - vWorldP);
             vec3 L = normalize(uMoonDir);
             float g = pow(max(0.0, dot(reflect(-L, fn), V)), 220.0);
             vec2 f = fract(vWorldP.xz * 26.0) - 0.5;
             float spot = smoothstep(0.32, 0.0, length(f));
             float lit = clamp(dot(reflectedLight.directDiffuse, vec3(0.3, 0.59, 0.11)) * 5.0, 0.0, 1.0);
             reflectedLight.directSpecular += vec3(0.9, 0.95, 1.0) * g * spot * lit * 2.2 * smoothstep(34.0, 6.0, sDist) * (1.0 - sPacked);
           }
         }`
      );
  };
  mat.customProgramCacheKey = () => 'snow-ground-v2';
  return mat;
}
