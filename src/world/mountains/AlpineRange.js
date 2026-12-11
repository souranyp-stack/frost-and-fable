// The alpine mountains around the valley, sculpted on the GPU when the village loads.
//
// The land is a heightfield in polar form: 4096 steps around the valley and 512 steps outward,
// spaced geometrically from 330 m to 1700 m (fine where the mountains are close, coarse far off).
// It is built in four passes, each a full-screen shader drawn once into a texture:
//   1. form:    three ranges at increasing distance (a front range, the main massif, a far
//               skyline), taller behind the village, with valleys between them. Their shapes are
//               domain-warped eroded fractal noise (smooth valleys, detail on the ridges) and
//               ridged noise for sharp crests, so no peak is a cone.
//   2. erosion: gullies carved down the slopes: stripes of noise turned to follow the
//               steepest descent at each point, deeper where the slope is steep.
//   3. light:   moon shadows (a soft ray march toward the moon over the heightfield) and ambient
//               occlusion, both baked once since the moon doesn't move.
//   4. a small copy of the heights read back to the CPU, for planting trees on the foothills.
// The visible mesh is a ring of 1024 x 128 vertices lifted by the height texture in its vertex
// shader; the fragment shader works out the normal from the texture, picks snow or rock by slope
// and height, paints forest below the tree line, lights it like the rest of the scene (moon and
// sky) and adds atmospheric perspective and valley mist so the ranges separate into layers.
import * as THREE from 'three';

export const R0 = 330;
export const R1 = 1700;
const K = Math.log(R1 / R0);
const TEX_W = 4096;
const TEX_H = 512;
const READ_W = 1024;
const READ_H = 256;

// --- shared GLSL ---------------------------------------------------------------------------------------
const NOISE = /* glsl */ `
  uvec2 pcg2(uvec2 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * 1664525u; v.y += v.x * 1664525u;
    v ^= v >> 16u;
    v.x += v.y * 1664525u; v.y += v.x * 1664525u;
    v ^= v >> 16u;
    return v;
  }
  vec2 hash2(vec2 p) {
    uvec2 h = pcg2(uvec2(ivec2(floor(p)) + ivec2(65536)));
    return vec2(h) * (2.0 / 4294967295.0) - 1.0;
  }
  // gradient noise with its derivatives: (value, d/dx, d/dy)
  vec3 noised(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    vec2 ga = hash2(i), gb = hash2(i + vec2(1, 0)), gc = hash2(i + vec2(0, 1)), gd = hash2(i + vec2(1, 1));
    float va = dot(ga, f), vb = dot(gb, f - vec2(1, 0)), vc = dot(gc, f - vec2(0, 1)), vd = dot(gd, f - vec2(1, 1));
    return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd),
                ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va));
  }
  float fbm3(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { s += a * noised(p).x; p = mat2(1.6, -1.2, 1.2, 1.6) * p; a *= 0.5; }
    return s;
  }
`;

const POLAR = /* glsl */ `
  uniform float uR0;
  uniform float uK;
  const float TAU = 6.28318530718;
  vec2 polarToWorld(vec2 uv) { float a = uv.x * TAU; float r = uR0 * exp(uv.y * uK); return vec2(cos(a), sin(a)) * r; }
  vec2 worldToPolar(vec2 xz) { float a = atan(xz.y, xz.x); return vec2(fract(a / TAU), log(max(length(xz), 1.0) / uR0) / uK); }
`;

const QUAD_VERT = /* glsl */ `
  out vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// pass 1: the large forms
const FORM_FRAG = /* glsl */ `
  precision highp float;
  ${NOISE}
  ${POLAR}
  in vec2 vUv;
  out vec4 outColor;
  float form(vec2 xz) {
    float r = length(xz);
    vec2 p = xz / 520.0;
    // twist the ridges
    vec2 w = vec2(fbm3(p * 0.45 + vec2(1.7, 9.2)), fbm3(p * 0.45 + vec2(8.3, 2.8)));
    p += w * 0.6;
    // eroded fbm: each octave fades where the land is already steep, so valleys stay smooth
    float h = 0.0; vec2 ds = vec2(0.0); float a = 0.5; vec2 q = p;
    for (int i = 0; i < 6; i++) {
      vec3 n = noised(q);
      ds += n.yz;
      h += a * n.x / (1.0 + dot(ds, ds));
      a *= 0.5;
      q = mat2(1.6, -1.2, 1.2, 1.6) * q;
    }
    // sharp crests: ridged noise on the large scales, each octave weighted by the one before
    float rg = 0.0; a = 0.5; q = p * 0.55 + vec2(3.3, -1.1); float prev = 1.0;
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(noised(q).x * 1.75);
      n *= n;
      rg += n * a * prev;
      prev = clamp(n * 1.3, 0.0, 1.0);
      a *= 0.5;
      q = mat2(1.6, -1.2, 1.2, 1.6) * q;
    }
    float shape = clamp(0.62 * rg + 0.85 * (h + 0.12), 0.0, 1.35);
    // finer crests and arêtes that carve the big summits
    float rg2 = 0.0; a = 0.5; q = p * 2.2 + vec2(-7.1, 4.4); prev = 1.0;
    for (int i = 0; i < 3; i++) {
      float n = 1.0 - abs(noised(q).x * 1.8);
      n *= n;
      rg2 += n * a * prev;
      prev = clamp(n * 1.3, 0.0, 1.0);
      a *= 0.5;
      q = mat2(1.6, -1.2, 1.2, 1.6) * q;
    }
    // the ranges
    float north = smoothstep(0.3, -0.9, xz.y / r); // behind the village (toward -z) is taller
    float ang = atan(xz.y, xz.x);
    float gap = smoothstep(-0.35, 0.4, fbm3(vec2(cos(ang), sin(ang)) * 2.1 + 7.0));
    float foot = smoothstep(330.0, 450.0, r);
    float front = exp(-pow((r - 580.0) / 150.0, 2.0));
    float mainR = exp(-pow((r - 1120.0) / 280.0, 2.0));
    float farR = smoothstep(1250.0, 1650.0, r);
    // the main range rises and falls along its length
    float swell = smoothstep(-0.45, 0.45, fbm3(vec2(cos(ang), sin(ang)) * 1.6 + 21.0));
    // and a few great summits stand out of it: (direction, distance, height, spread)
    float peaks = 0.0;
    const int NP = 7;
    vec4 P[NP] = vec4[NP](
      vec4(-1.62, 1180.0, 330.0, 260.0), vec4(-2.18, 1000.0, 240.0, 200.0), vec4(-0.98, 1300.0, 290.0, 280.0),
      vec4(3.02, 930.0, 190.0, 190.0), vec4(0.12, 1040.0, 210.0, 210.0), vec4(1.75, 1350.0, 170.0, 240.0),
      vec4(2.45, 1080.0, 180.0, 210.0));
    for (int i = 0; i < NP; i++) {
      vec2 c = vec2(cos(P[i].x), sin(P[i].x)) * P[i].y;
      // warped distance, so no summit is a cone
      float d = length(xz + w * 140.0 - c) / P[i].w;
      peaks += P[i].z * pow(max(0.0, 1.0 - d), 1.35) * (0.3 + 0.5 * shape + 0.55 * rg2);
    }
    float H = foot * (42.0 + 34.0 * shape)
      + front * (35.0 + 150.0 * shape) * (0.2 + 0.8 * gap)
      + mainR * (90.0 + 330.0 * shape) * (0.62 + 0.38 * north) * (0.55 + 0.6 * swell)
      + peaks
      + farR * (190.0 + 400.0 * shape) * (0.78 + 0.42 * north);
    // start under the snow plain at the inner edge
    H -= (1.0 - foot) * 22.0;
    return H;
  }
  void main() {
    vec2 xz = polarToWorld(vUv);
    outColor = vec4(form(xz), 0.0, 0.0, 1.0);
  }
`;

// pass 2: gullies down the slopes, and fine rock detail
const EROSION_FRAG = /* glsl */ `
  precision highp float;
  ${NOISE}
  ${POLAR}
  uniform sampler2D uForm;
  in vec2 vUv;
  out vec4 outColor;
  float formAt(vec2 xz) { return texture(uForm, worldToPolar(xz)).r; }
  // stripes of noise lined up with dir, blended between jittered cells (gullies)
  vec3 gullies(vec2 p, vec2 dir) {
    vec2 ip = floor(p); vec2 fp = fract(p);
    vec3 va = vec3(0.0); float wt = 0.0;
    for (int i = -2; i <= 1; i++) for (int j = -2; j <= 1; j++) {
      vec2 o = vec2(i, j);
      vec2 jit = (hash2(ip - o) * 0.5 + 0.5) * 0.5;
      vec2 pp = fp + o - jit;
      float w = exp(-dot(pp, pp) * 2.0);
      float m = dot(pp, dir) * TAU;
      va += vec3(cos(m), -sin(m) * dir) * w;
      wt += w;
    }
    return va / wt;
  }
  void main() {
    vec2 xz = polarToWorld(vUv);
    float h0 = formAt(xz);
    float e = 4.0;
    vec2 g = vec2(formAt(xz + vec2(e, 0.0)) - formAt(xz - vec2(e, 0.0)), formAt(xz + vec2(0.0, e)) - formAt(xz - vec2(0.0, e))) / (2.0 * e);
    float slope = length(g);
    // stripes across the contour lines: the gullies run straight down the fall line
    vec2 dir = normalize(vec2(g.y, -g.x) + 1e-5);
    float ero = 0.0; float amp = 1.0; float freq = 1.0 / 34.0;
    for (int i = 0; i < 4; i++) {
      vec3 v = gullies(xz * freq, dir);
      ero += v.x * amp;
      dir = normalize(dir + v.zy * vec2(1.0, -1.0) * 0.35 * amp);
      amp *= 0.46;
      freq *= 2.05;
    }
    float steep = smoothstep(0.12, 0.85, slope);
    // gullies come in patches, not as one even curtain
    float patchy = smoothstep(-0.3, 0.5, noised(xz / 160.0).x + noised(xz / 60.0).x * 0.5);
    ero *= 0.35 + 0.65 * patchy;
    float high = 0.35 + 0.65 * smoothstep(60.0, 260.0, h0);
    // fine rock texture on the steep faces
    float rock = (1.0 - abs(noised(xz / 11.0).x * 2.0)) * 0.5 + noised(xz / 4.5).x * 0.25;
    float h = h0 + ero * 11.0 * steep * high + rock * 2.0 * steep;
    outColor = vec4(h, ero * steep, slope, 1.0);
  }
`;

// pass 3: moon shadows and ambient occlusion
const LIGHT_FRAG = /* glsl */ `
  precision highp float;
  ${POLAR}
  uniform sampler2D uHeight;
  uniform vec3 uMoonDir;
  in vec2 vUv;
  out vec4 outColor;
  float hAt(vec2 xz) {
    vec2 uv = worldToPolar(xz);
    if (uv.y < 0.0) return -50.0;
    return texture(uHeight, vec2(uv.x, min(uv.y, 1.0))).r;
  }
  void main() {
    vec2 xz = polarToWorld(vUv);
    float h = texture(uHeight, vUv).r;
    vec3 L = normalize(uMoonDir);
    vec2 Lh = normalize(L.xz);
    float rise = L.y / length(L.xz);
    // soft shadow: march toward the moon, remember how close the terrain came to the ray
    float sh = 1.0; float t = 3.0;
    for (int i = 0; i < 48; i++) {
      vec2 p = xz + Lh * t;
      float ray = h + 1.5 + rise * t;
      float d = ray - hAt(p);
      sh = min(sh, 10.0 * d / t);
      if (sh < 0.0) break;
      t *= 1.085;
    }
    sh = clamp(sh, 0.0, 1.0);
    // occlusion: how much the land around stands above this point
    float occ = 0.0;
    for (int k = 0; k < 8; k++) {
      float a = float(k) * 0.785398;
      vec2 d = vec2(cos(a), sin(a));
      occ += max(0.0, hAt(xz + d * 22.0) - h) / 22.0;
      occ += max(0.0, hAt(xz + d * 80.0) - h) / 80.0 * 0.8;
    }
    float ao = clamp(1.0 - occ * 0.16, 0.25, 1.0);
    outColor = vec4(sh, ao, 0.0, 1.0);
  }
`;

// --- the visible mountains ---------------------------------------------------------------------------
const MOUNTAIN_VERT = /* glsl */ `
  uniform sampler2D uHeight;
  attribute vec2 polar;
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    float h = textureLod(uHeight, polar, 0.0).r;
    vec3 wp = position + vec3(0.0, h, 0.0);
    vUv = polar;
    vWorld = wp;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const MOUNTAIN_FRAG = /* glsl */ `
  ${NOISE}
  uniform float uR0;
  uniform float uK;
  uniform sampler2D uHeight;
  uniform sampler2D uLight;
  uniform vec2 uTexel;
  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform vec3 uFogColor;
  uniform vec3 uHorizon;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying vec3 vWorld;
  float vnoise(vec2 p) { return noised(p).x; }
  void main() {
    // the normal, from the heightfield (polar texels: around and outward)
    float a = vUv.x * 6.28318530718;
    float r = uR0 * exp(vUv.y * uK);
    float hL = texture(uHeight, vUv - vec2(uTexel.x, 0.0)).r;
    float hR = texture(uHeight, vUv + vec2(uTexel.x, 0.0)).r;
    float hD = texture(uHeight, vUv - vec2(0.0, uTexel.y)).r;
    float hU = texture(uHeight, vUv + vec2(0.0, uTexel.y)).r;
    vec4 H = texture(uHeight, vUv);
    float h = H.r;
    float gully = H.g;
    float da = r * 6.28318530718 * uTexel.x;
    float dr = r * uK * uTexel.y;
    vec3 er = vec3(cos(a), 0.0, sin(a));
    vec3 ea = vec3(-sin(a), 0.0, cos(a));
    float gr = (hU - hD) / (2.0 * dr);
    float ga = (hR - hL) / (2.0 * da);
    vec3 n = normalize(vec3(0.0, 1.0, 0.0) - er * gr - ea * ga);
    vec2 lit = texture(uLight, vUv).rg; // moon visibility, ambient occlusion

    // what the surface is: snow where it can lie, rock on steep faces and in scoured gullies
    vec2 xz = vWorld.xz;
    float nz = vnoise(xz / 23.0) * 0.6 + vnoise(xz / 7.0) * 0.4;
    float alt = smoothstep(80.0, 520.0, h);
    // snow holds on all but the steep faces, more readily higher up; scoured gullies show rock
    float hold = n.y + nz * 0.1 + alt * 0.12 - max(0.0, -gully) * 0.14;
    float snow = smoothstep(0.56, 0.72, hold);
    // strata in the rock
    float strata = 0.5 + 0.5 * sin(h * 0.21 + vnoise(xz / 60.0) * 4.0);
    vec3 rock = mix(vec3(0.045, 0.042, 0.046), vec3(0.11, 0.1, 0.1), strata * 0.7 + nz * 0.3);
    vec3 snowCol = vec3(0.86, 0.9, 1.0) * (0.92 + 0.08 * nz);
    vec3 albedo = mix(rock, snowCol, snow);
    // forest below the tree line: dark crowns with snow between them
    float treeline = 175.0 + vnoise(xz / 90.0) * 45.0;
    float forest = (1.0 - smoothstep(treeline - 30.0, treeline + 15.0, h)) * smoothstep(0.7, 0.86, n.y) * smoothstep(-0.2, 0.25, vnoise(xz / 140.0) + 0.25);
    float crowns = smoothstep(0.05, 0.45, vnoise(xz / 3.2) * 0.6 + vnoise(xz / 9.0) * 0.4 + 0.15);
    albedo = mix(albedo, mix(vec3(0.62, 0.68, 0.8), vec3(0.018, 0.03, 0.03), crowns), forest * 0.92);

    // light: the moon (with the baked shadows) and the sky, as the scene's own lights do
    vec3 L = normalize(uMoonDir);
    float ndl = max(0.0, dot(n, L));
    float wrap = mix(ndl, max(0.0, (dot(n, L) + 0.3) / 1.3), snow * 0.6);
    // snowfields gather light from the whole moonlit sky (and from each other), so the sky term is
    // stronger here than on the ground plane in the village
    vec3 irr = uMoonColor * 1.3 * wrap * lit.r + mix(uGround, uSky, 0.5 + 0.5 * n.y) * lit.g * (1.6 + snow * 1.2);
    vec3 col = albedo * irr / 3.14159265;
    vec3 V = normalize(cameraPosition - vWorld);
    // the moon catches the crests: a glint on lit snow, and a rim where slopes turn away against it
    col += uMoonColor * snow * pow(max(0.0, dot(reflect(-L, n), V)), 24.0) * 0.06 * lit.r;
    float rim = pow(1.0 - max(0.0, dot(n, V)), 4.0) * max(0.0, dot(-V, L) * 0.5 + 0.5);
    col += uMoonColor * rim * (0.05 + 0.08 * snow) * lit.r;

    // atmosphere: the scene's fog, thinning with height, so peaks stand clear of misty valleys
    float dist = length(vWorld - cameraPosition);
    float dens = uFogDensity * exp(-max(vWorld.y - 12.0, 0.0) / 70.0);
    float fog = 1.0 - exp(-dens * dens * dist * dist);
    fog = 1.0 - (1.0 - fog) * exp(-max(dist - 250.0, 0.0) * 0.0006);
    // mist lying in the valleys between the ranges, lit by the moon
    float mist = exp(-max(h - 25.0, 0.0) / 45.0) * smoothstep(450.0, 950.0, dist) * 0.6;
    vec3 hazeCol = mix(uFogColor, uHorizon, smoothstep(300.0, 1400.0, dist));
    col = mix(col, hazeCol, clamp(fog, 0.0, 1.0));
    col = mix(col, hazeCol * 1.25 + vec3(0.004, 0.006, 0.012), clamp(mist, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

// --- building it ---------------------------------------------------------------------------------------
function quadPass(renderer, frag, uniforms, target) {
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: QUAD_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const scene = new THREE.Scene();
  scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, cam);
  renderer.setRenderTarget(prev);
  mat.dispose();
  mesh.geometry.dispose();
}

function target(w, h, type = THREE.HalfFloatType, linear = true) {
  return new THREE.WebGLRenderTarget(w, h, {
    type,
    format: THREE.RGBAFormat,
    depthBuffer: false,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    minFilter: linear ? THREE.LinearFilter : THREE.NearestFilter,
    magFilter: linear ? THREE.LinearFilter : THREE.NearestFilter,
    generateMipmaps: false,
  });
}

export class AlpineRange {
  /** ctx: { renderer, scene, lighting } */
  constructor(ctx) {
    this.ctx = ctx;
    const r = ctx.renderer;
    const common = { uR0: { value: R0 }, uK: { value: K } };
    const t0 = performance.now();
    // 1-2: the land, at full size for drawing and small for the CPU
    const form = target(TEX_W, TEX_H, THREE.FloatType);
    quadPass(r, FORM_FRAG, { ...common }, form);
    this.height = target(TEX_W, TEX_H, THREE.FloatType);
    quadPass(r, EROSION_FRAG, { ...common, uForm: { value: form.texture } }, this.height);
    // 3: shadows and occlusion
    this.light = target(TEX_W, TEX_H, THREE.HalfFloatType);
    quadPass(r, LIGHT_FRAG, { ...common, uHeight: { value: this.height.texture }, uMoonDir: { value: ctx.lighting.moonDir.clone() } }, this.light);
    form.dispose();
    // 4: a small float copy read back for the CPU
    const small = target(READ_W, READ_H, THREE.FloatType, false);
    const smallForm = target(READ_W, READ_H, THREE.FloatType);
    quadPass(r, FORM_FRAG, { ...common }, smallForm);
    quadPass(r, EROSION_FRAG, { ...common, uForm: { value: smallForm.texture } }, small);
    this.cpu = new Float32Array(READ_W * READ_H * 4);
    r.readRenderTargetPixels(small, 0, 0, READ_W, READ_H, this.cpu);
    small.dispose();
    smallForm.dispose();
    this.buildMs = Math.round(performance.now() - t0);
    this.mesh = this.createMesh();
  }

  createMesh() {
    const segA = 1024;
    const segR = 128;
    const pos = new Float32Array((segA + 1) * (segR + 1) * 3);
    const polar = new Float32Array((segA + 1) * (segR + 1) * 2);
    let k = 0;
    for (let j = 0; j <= segR; j++) {
      const v = j / segR;
      const rr = R0 * Math.exp(v * K);
      for (let i = 0; i <= segA; i++) {
        const u = i / segA;
        const a = u * Math.PI * 2;
        pos[k * 3] = Math.cos(a) * rr;
        pos[k * 3 + 1] = 0;
        pos[k * 3 + 2] = Math.sin(a) * rr;
        polar[k * 2] = u;
        polar[k * 2 + 1] = v;
        k++;
      }
    }
    const idx = new Uint32Array(segA * segR * 6);
    let n = 0;
    for (let j = 0; j < segR; j++) {
      for (let i = 0; i < segA; i++) {
        const a = j * (segA + 1) + i;
        const b = a + segA + 1;
        // counter-clockwise seen from above (the land faces up)
        idx[n++] = a;
        idx[n++] = a + 1;
        idx[n++] = b;
        idx[n++] = a + 1;
        idx[n++] = b + 1;
        idx[n++] = b;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('polar', new THREE.BufferAttribute(polar, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), R1 + 200);
    const L = this.ctx.lighting;
    const fog = this.ctx.scene.fog;
    const hemi = L.hemi;
    const mat = new THREE.ShaderMaterial({
      vertexShader: MOUNTAIN_VERT,
      fragmentShader: MOUNTAIN_FRAG,
      uniforms: {
        uR0: { value: R0 },
        uK: { value: K },
        uHeight: { value: this.height.texture },
        uLight: { value: this.light.texture },
        uTexel: { value: new THREE.Vector2(1 / TEX_W, 1 / TEX_H) },
        uMoonDir: { value: L.moonDir },
        uMoonColor: { value: L.moon.color.clone().multiplyScalar(L.moon.intensity) },
        uSky: { value: hemi.color.clone().multiplyScalar(hemi.intensity) },
        uGround: { value: hemi.groundColor.clone().multiplyScalar(hemi.intensity) },
        uFogColor: { value: fog.color },
        uHorizon: { value: L.sky.material.uniforms.uHorizon.value },
        uFogDensity: { value: fog.density },
      },
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'Mountains';
    mesh.frustumCulled = false;
    this.material = mat;
    return mesh;
  }

  /** Height of the mountain land at (x, z) from the small CPU copy (null inside the valley). */
  heightAt(x, z) {
    const r = Math.hypot(x, z);
    if (r < R0) return null;
    const v = Math.min(1, Math.log(r / R0) / K);
    let u = Math.atan2(z, x) / (Math.PI * 2);
    u -= Math.floor(u);
    const fx = u * READ_W - 0.5;
    const fy = v * READ_H - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.max(0, Math.min(READ_H - 2, Math.floor(fy)));
    const tx = fx - x0;
    const ty = Math.max(0, Math.min(1, fy - y0));
    const at = (i, j) => this.cpu[(j * READ_W + ((i % READ_W) + READ_W) % READ_W) * 4];
    const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  }

  /** Slope (rise over run) at (x, z), from the small copy. */
  slopeAt(x, z) {
    const r = Math.hypot(x, z);
    if (r < R0) return 0;
    const v = Math.min(1, Math.log(r / R0) / K);
    let u = Math.atan2(z, x) / (Math.PI * 2);
    u -= Math.floor(u);
    const i = Math.floor(u * READ_W);
    const j = Math.max(0, Math.min(READ_H - 1, Math.floor(v * READ_H)));
    return this.cpu[(j * READ_W + i) * 4 + 2];
  }
}
