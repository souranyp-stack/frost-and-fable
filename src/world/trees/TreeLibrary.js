// The conifer library: every species built once (SpruceBuilder), one shared material, and the
// impostors for the far forest, photographed from the real trees at load time.
//
// Impostors: each species is rendered from 8 directions around it, level and from 40 degrees
// above, into two atlases: colour (with alpha) and the trees' own normals. A distant tree is then
// a single quad turned to the camera that shows the photograph taken from the nearest direction,
// lit by the scene's real lights through the stored normals, so it shades like the trees in
// front of it as the camera moves around.
import * as THREE from 'three';
import { needleAtlas } from './NeedleAtlas.js';
import { buildSpecies, SPECIES } from './SpruceBuilder.js';

export const VIEWS = 8; // directions around a tree
const CELL_W = 192;
const CELL_H = 384;
const HIGH = THREE.MathUtils.degToRad(40);

/** The material shared by every real tree: needles, bark and snow in one atlas. */
export function treeMaterial() {
  const { texture } = needleAtlas();
  const m = new THREE.MeshStandardMaterial({ map: texture, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
  m.name = 'ConiferMaterial';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float foliage;')
      // per-tree colour variation tints the needles only, never the snow or the bark
      .replace('vColor.xyz *= instanceColor.xyz;', 'vColor.xyz *= mix( vec3( 1.0 ), instanceColor.xyz, foliage );');
    // both faces of a card take the crown's outward-leaning normal (no flip for back faces)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')
    );
  };
  m.customProgramCacheKey = () => 'conifer-v1';
  return m;
}

// --- impostor baking ------------------------------------------------------------------------------------
const NORMAL_BAKE = new THREE.ShaderMaterial({
  uniforms: { map: { value: null } },
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec2 vUv;
    void main() { vN = normal; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D map; varying vec3 vN; varying vec2 vUv;
    void main() {
      if (texture2D(map, vUv).a < 0.5) discard;
      gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, 1.0);
    }`,
  side: THREE.DoubleSide,
});

/** Frame a tree for an orthographic view at elevation `el`: extents on the view plane, padded to the cell's 1:2. */
function frame(box, el) {
  // the camera looks at the middle of the tree (half the parallax of anchoring at the base)
  const c = (box.min.y + box.max.y) / 2;
  const up = new THREE.Vector3(0, Math.cos(el), -Math.sin(el)); // the camera's up at azimuth 0, elevation el
  const R = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)) * 1.04;
  let vmin = Infinity;
  let vmax = -Infinity;
  // a cylinder of radius R from box.min.y to box.max.y, projected on the up axis
  for (const y of [box.min.y - c, box.max.y - c]) {
    for (const z of [-R, R]) {
      const v = y * up.y + z * up.z;
      vmin = Math.min(vmin, v);
      vmax = Math.max(vmax, v);
    }
  }
  let W = 2 * R;
  let H = vmax - vmin;
  // pad to the cell aspect (W:H = 1:2), keeping the tree centred across and its base in place
  if (W / H > CELL_W / CELL_H) {
    const H2 = W * (CELL_H / CELL_W);
    vmax += H2 - H;
    H = H2;
  } else W = H * (CELL_W / CELL_H);
  return { W, H, vmin, vmax, up, c };
}

function bake(renderer, species, material) {
  const rows = species.length * 2;
  const opts = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
  const color = new THREE.WebGLRenderTarget(VIEWS * CELL_W, rows * CELL_H, opts);
  color.texture.colorSpace = THREE.SRGBColorSpace;
  const normal = new THREE.WebGLRenderTarget(VIEWS * CELL_W, rows * CELL_H, opts);
  const scene = new THREE.Scene();
  const albedo = new THREE.MeshBasicMaterial({ map: material.map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  NORMAL_BAKE.uniforms.map.value = material.map;
  const mesh = new THREE.Mesh(species[0].lod[0], albedo);
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const prev = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), tone: renderer.toneMapping };
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  for (const rt of [color, normal]) {
    renderer.setRenderTarget(rt);
    renderer.clear();
  }
  species.forEach((sp, si) => {
    mesh.geometry = sp.lod[0];
    sp.frames = [];
    [0, HIGH].forEach((el, ei) => {
      const f = frame(sp.box, el);
      sp.frames.push(f);
      cam.left = -f.W / 2;
      cam.right = f.W / 2;
      cam.bottom = f.vmin;
      cam.top = f.vmax;
      cam.updateProjectionMatrix();
      const row = si * 2 + ei;
      for (let k = 0; k < VIEWS; k++) {
        const az = (k / VIEWS) * Math.PI * 2;
        // the camera at azimuth az (measured from +z toward +x), elevation el, looking at the axis
        const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
        cam.position.copy(d).multiplyScalar(100);
        cam.up.set(0, 1, 0);
        cam.position.y += f.c;
        cam.lookAt(0, f.c, 0);
        cam.updateMatrixWorld();
        for (const [rt, mat] of [[color, albedo], [normal, NORMAL_BAKE]]) {
          mesh.material = mat;
          rt.viewport.set(k * CELL_W, row * CELL_H, CELL_W, CELL_H);
          rt.scissor.set(k * CELL_W, row * CELL_H, CELL_W, CELL_H);
          rt.scissorTest = true;
          renderer.setRenderTarget(rt);
          renderer.render(scene, cam);
        }
      }
    });
  });
  for (const rt of [color, normal]) {
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
  }
  renderer.setRenderTarget(prev.target);
  renderer.setClearColor(prev.color, prev.alpha);
  renderer.toneMapping = prev.tone;
  albedo.dispose();
  return { color, normal, rows };
}

/** The impostor material for one species (frames differ per species). */
function impostorMaterial(atlas, sp, si) {
  const m = new THREE.MeshStandardMaterial({ map: atlas.color.texture, alphaTest: 0.22, roughness: 0.92, metalness: 0 });
  m.name = `ConiferImpostor-${sp.name}`;
  const f0 = sp.frames[0];
  const f1 = sp.frames[1];
  m.userData.uniforms = {
    uNormals: { value: atlas.normal.texture },
    uFrame0: { value: new THREE.Vector4(f0.W, f0.H, -f0.vmin, f0.c) },
    uFrame1: { value: new THREE.Vector4(f1.W, f1.H, -f1.vmin, f1.c) },
    uRows: { value: new THREE.Vector3(si * 2, si * 2 + 1, atlas.rows) },
    uNear: { value: 70 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uFrame0; uniform vec4 uFrame1; uniform vec3 uRows; uniform float uNear;
        varying float vYaw;`
      )
      .replace(
        '#include <project_vertex>',
        `
        vec3 origin = instanceMatrix[3].xyz;
        float sx = length(instanceMatrix[0].xyz);
        float sy = length(instanceMatrix[1].xyz);
        float yaw = atan(-instanceMatrix[0].z, instanceMatrix[0].x);
        vYaw = yaw;
        vec3 toCam = cameraPosition - origin; // (the same distance the CPU uses to pick real trees)
        float dist = length(toCam);
        bool high = toCam.y / max(dist, 1e-3) > 0.36;
        vec4 F = high ? uFrame1 : uFrame0;
        vec3 anchor = origin + vec3(0.0, F.w * sy, 0.0);
        vec3 t = normalize(cameraPosition - anchor);
        // which photograph: the direction to the camera in the tree's own frame
        float c = cos(yaw), s = sin(yaw);
        vec3 lt = vec3(c * t.x - s * t.z, t.y, s * t.x + c * t.z);
        float k = mod(floor(atan(lt.x, lt.z) / ${(Math.PI * 2) / VIEWS} + 0.5), ${VIEWS}.0);
        vec3 right = normalize(vec3(t.z, 0.0, -t.x));
        vec3 upv = high ? normalize(cross(t, right)) : vec3(0.0, 1.0, 0.0);
        vec3 wp = anchor + right * (position.x * F.x * sx) + upv * ((position.y * F.y - F.z) * sy);
        vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        if (dist < uNear) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // close: the real tree is drawn instead
        float row = high ? uRows.y : uRows.x;
        vMapUv = vec2((k + position.x + 0.5) / ${VIEWS}.0, (row + position.y) / uRows.z);
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uNormals;\nvarying float vYaw;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 on = texture2D(uNormals, vMapUv).xyz * 2.0 - 1.0;
          float c = cos(vYaw), s = sin(vYaw);
          vec3 wn = vec3(c * on.x + s * on.z, on.y, -s * on.x + c * on.z);
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        }`
      );
  };
  m.customProgramCacheKey = () => `conifer-impostor-${si}`;
  return m;
}

let library = null;

/** Build every species, the shared material and the impostors (once). */
export function treeLibrary(renderer) {
  if (library) return library;
  const material = treeMaterial();
  const names = Object.keys(SPECIES);
  const species = names.map((n) => buildSpecies(n));
  const atlas = bake(renderer, species, material);
  species.forEach((sp, i) => (sp.impostorMaterial = impostorMaterial(atlas, sp, i)));
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  library = { material, species, byName: Object.fromEntries(species.map((s) => [s.name, s])), atlas, quad };
  return library;
}
