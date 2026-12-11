// Material refinement for the skaters. Each skater is one skinned mesh with one texture atlas, so
// there is a single material for everything from the helmet to the blades. This patch tells the
// parts apart per pixel, from the colour of the texture and the height on the bind pose (which
// doesn't move with the animation), and gives each its own finish:
//   - helmet and eyes: kept glossy (the toy-like shine that suits them)
//   - skin: soft and matte, a gentler highlight, a little warmth in the shade
//   - clothing: matte fabric; the model's own knit normal map at about a third of its strength,
//     which was what made the suit shimmer in close-ups
//   - gloves (found by their skin weights on the hand bones): soft winter fabric, very matte, a
//     faint fuzz at the edges, the knit barely there
//   - boots: satin leather; blades: polished metal
// The generated texture has small flaws on the face: pale hatching along the jaw where the
// helmet strap's colour bled into the skin, specks round the smile and the eyes. They are cleaned
// as the texture is read: on the head, a pale speck sitting in skin is replaced by the skin round
// it, and the skin itself is smoothed with an edge-preserving filter that leaves the darker
// features (mouth, brows, lashes, the eyes) alone.
// Light bounced up off the ice, the snow or a shop floor lifts what faces down or inward (under the
// chin and arms, between the legs), which the moon and the lamps above never reach; a little more
// of it reaches between the thighs, which would otherwise read as a black slot. Its colour is
// shared by every skater and follows where the camera is (cool outside, warm in a shop).
import * as THREE from 'three';
import { INDOOR } from '../interiors/InteriorLighting.js';

export const BOUNCE = { value: new THREE.Color(0.2, 0.22, 0.28) };
export const BOUNCE_OUTSIDE = new THREE.Color(0.2, 0.22, 0.28);
export const BOUNCE_INSIDE = new THREE.Color(0.3, 0.2, 0.13);

const COMMON = /* glsl */ `
  varying vec3 vBindM;
  uniform vec2 uHeightRange; // bind-pose model-space y of the feet and the top of the head
  vec3 rgb2hsv(vec3 c) {
    vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
    vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    float e = 1.0e-10;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
  }
`;

const CLEAN = /* glsl */ `
  float skinLike(vec3 hsv) {
    float h = hsv.x * 360.0;
    return step(8.0, h) * step(h, 42.0) * smoothstep(0.15, 0.3, hsv.y) * step(hsv.y, 0.72) * smoothstep(0.42, 0.55, hsv.z);
  }
  // Face clean-up, as the texture is read (8 taps 2.5 texels out). A pale speck or line in the
  // skin (most neighbours skin, the centre not skin and no darker than it) takes the skin round
  // it. Skin is smoothed with the skin neighbours that resemble it (edge-preserving), so the
  // mouth, brows and lashes, darker and not skin-like, are never blurred into the face.
  #ifdef USE_MAP
  vec3 cleanFace(vec3 c, vec2 uv) {
    vec2 px = 2.5 / vec2(textureSize(map, 0));
    vec3 sum = vec3(0.0);
    float n = 0.0;
    vec3 sumW = c;
    float w = 1.0;
    vec3 hc = rgb2hsv(clamp(c, 0.0, 1.0));
    float centreSkin = skinLike(hc);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982;
      vec3 s = texture2D(map, uv + vec2(cos(a), sin(a)) * px).rgb;
      float k = skinLike(rgb2hsv(clamp(s, 0.0, 1.0)));
      sum += s * k;
      n += k;
      vec3 d = s - c;
      float wk = k * exp(-dot(d, d) / 0.004);
      sumW += s * wk;
      w += wk;
    }
    // a wider ring (7 texels): for the larger shadowy patches the generator left beside the strap
    vec3 sumF = vec3(0.0);
    float nF = 0.0;
    float strap = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982 + 0.3926991;
      vec3 s = texture2D(map, uv + vec2(cos(a), sin(a)) * px * 2.8).rgb;
      vec3 hs = rgb2hsv(clamp(s, 0.0, 1.0));
      float k = skinLike(hs);
      sumF += s * k;
      nF += k;
      strap = max(strap, step(0.55, hs.x) * step(hs.x, 0.72) * step(0.5, hs.y));
    }
    if (n < 0.5 && nF < 0.5) return c;
    vec3 skin = n > 0.5 ? sum / n : sumF / nF;
    float lc = dot(c, vec3(0.299, 0.587, 0.114));
    float ls = dot(skin, vec3(0.299, 0.587, 0.114));
    // a pale fleck (strap bleed, hatching) on skin: not skin, not darker than the skin, ringed by it
    if (centreSkin < 0.5 && n >= 5.0 && lc > ls * 0.82) return skin;
    // a grey smudge (the shadowy patches along the jaw): washed out, a little darker than the
    // skin, almost surrounded by it (the mouth and lashes are far darker; the eye whites lighter)
    if (centreSkin < 0.5 && n >= 6.0 && hc.y < 0.32 && lc > ls * 0.38 && lc < ls * 0.97) return skin;
    // beside the strap: a dull, darker patch with skin on most of the wider ring
    if (centreSkin < 0.5 && strap > 0.5 && nF >= 4.0 && hc.y < 0.55 && lc > ls * 0.25 && lc < ls * 0.97) return sumF / nF;
    if (centreSkin > 0.5) return sumW / w;
    return c;
  }
  #endif
`;

/**
 * Patch a skater material. bindToModel: the skinned mesh's matrix inside the model (bind pose to
 * model space); heightRange: [feetY, headTopY] in that space; hands: the skeleton indices of the
 * two hand bones (for the gloves).
 */
export function applyCharacterLook(material, { bindToModel, heightRange, hands = [-1, -1] }) {
  if (!material.isMeshStandardMaterial) return;
  if (material.normalMap) material.normalMap.anisotropy = 8;
  // the generated mesh still has a few hairline cracks along its UV seams (tools/blender/
  // fix_skater_pelvis.py closed most): drawn from both sides, one shows the suit's own colour
  // through it rather than the background (MainSkater hides her whenever the camera is inside or
  // right beside her head, where the inside of the mesh would show)
  material.side = THREE.DoubleSide;
  material.userData.look = {
    uBindToModel: { value: bindToModel.clone() },
    uHeightRange: { value: new THREE.Vector2(...heightRange) },
    uHands: { value: new THREE.Vector2(...hands) },
    uBounce: BOUNCE,
    ...INDOOR,
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, material.userData.look);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBindM;\nvarying float vGlove;\nuniform mat4 uBindToModel;\nuniform vec2 uHands;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBindM = (uBindToModel * vec4(position, 1.0)).xyz;
        #ifdef USE_SKINNING
          vGlove = dot(skinWeight, vec4(equal(skinIndex, vec4(uHands.x))) + vec4(equal(skinIndex, vec4(uHands.y))));
        #else
          vGlove = 0.0;
        #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nvarying float vGlove;\nuniform vec3 uBounce;\nuniform vec3 uIndoorSky;\nuniform vec3 uIndoorGround;\nuniform float uIndoorK;\nfloat cSkin; float cFabric; float cGlove; float cGloss; float cBlade; float cBoot; float cNormalK;`)
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${CLEAN}`)
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          float hgtM = clamp((vBindM.y - uHeightRange.x) / (uHeightRange.y - uHeightRange.x), 0.0, 1.0);
          if (hgtM > 0.6) sampledDiffuseColor.rgb = cleanFace(sampledDiffuseColor.rgb, vMapUv);
          diffuseColor *= sampledDiffuseColor;
        #endif`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        {
          float hgt = clamp((vBindM.y - uHeightRange.x) / (uHeightRange.y - uHeightRange.x), 0.0, 1.0);
          vec3 hsv = rgb2hsv(clamp(diffuseColor.rgb, 0.0, 1.0));
          // skin: warm, moderately saturated, light, on the head
          cSkin = skinLike(hsv) * step(0.6, hgt);
          // the head, above the collar: skin, or else glossy (eyes, helmet, hair)
          float head = step(0.74, hgt);
          cGloss = head * (1.0 - cSkin);
          // the feet, below the boot tops: polished blades (light grey at the very bottom) or leather
          float feet = step(hgt, 0.2);
          cBlade = feet * step(hgt, 0.045) * step(hsv.y, 0.25) * step(0.3, hsv.z);
          cBoot = feet * (1.0 - cBlade);
          // the gloves, then everything else between: the suit and trousers
          cGlove = (1.0 - head) * (1.0 - feet) * smoothstep(0.35, 0.65, vGlove);
          cFabric = (1.0 - head) * (1.0 - feet) * (1.0 - cSkin) * (1.0 - cGlove);
          // finishes
          float fabricRough = 0.84 + 0.08 * fract(sin(dot(floor(vBindM.xz * 400.0), vec2(12.9898, 78.233))) * 43758.5);
          roughnessFactor = mix(roughnessFactor, fabricRough, cFabric);
          roughnessFactor = mix(roughnessFactor, 0.96, cGlove);
          roughnessFactor = mix(roughnessFactor, 0.6, cSkin);
          roughnessFactor = mix(roughnessFactor, 0.45, cBoot);
          roughnessFactor = mix(roughnessFactor, 0.22, cBlade);
          metalnessFactor = mix(metalnessFactor, 0.0, clamp(cFabric + cGlove + cSkin + cBoot, 0.0, 1.0));
          metalnessFactor = mix(metalnessFactor, 0.92, cBlade);
          // how much of the model's knit / surface normal map each part keeps
          cNormalK = cFabric * 0.32 + cGlove * 0.18 + cSkin * 0.1 + cGloss * 0.8 + cBoot * 0.7 + cBlade * 0.5;
        }`
      )
      // indoors she takes the room's warm fill instead of the sky's cool one, as the room does
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace(
          'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );',
          'irradiance += mix( getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ), mix( uIndoorGround, uIndoorSky, 0.5 * dot( geometryNormal, hemisphereLights[ i ].direction ) + 0.5 ), uIndoorK );'
        )
      )
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * cNormalK;'))
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // fabric scatters its highlight, the gloves most of all; skin keeps a soft one and warms in
        // the shade
        reflectedLight.directSpecular *= 1.0 - 0.55 * cFabric - 0.8 * cGlove - 0.45 * cSkin;
        reflectedLight.indirectSpecular *= 1.0 - 0.6 * cFabric - 0.85 * cGlove - 0.5 * cSkin;
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.06, 0.025, 0.015) * cSkin;
        {
          // the gloves' fuzz: a soft lift where the surface turns away from the eye
          float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * rim * 0.35 * cGlove;
        }
        {
          // bounce from below, and a little more between the thighs
          vec3 wN = inverseTransformDirection(normal, viewMatrix);
          float down = saturate(-wN.y * 0.6 + 0.4);
          down *= down;
          float hgtB = clamp((vBindM.y - uHeightRange.x) / (uHeightRange.y - uHeightRange.x), 0.0, 1.0);
          float crotch = (1.0 - smoothstep(0.03, 0.065, abs(vBindM.x))) * smoothstep(0.3, 0.36, hgtB) * (1.0 - smoothstep(0.405, 0.45, hgtB));
          reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * (down * 0.6 + crotch * 0.9) * (1.0 - cBlade);
        }`
      );
  };
  material.customProgramCacheKey = () => 'skater-look-v4';
  material.needsUpdate = true;
}
