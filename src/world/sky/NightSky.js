// The night sky: gradient and horizon glow, stars and the Milky Way, the moon, thin moonlit
// clouds, and the northern lights.
//
// The aurora is ray-marched through a layer of "sky" above the valley: curtains of light hang
// in that layer along wavy east-west lines, mostly to the north and overhead, each a thin sheet
// with a sharp lower edge that fades upward, combed into vertical rays. They drift and fold
// slowly; colour runs from green at the base through turquoise to violet at the top. Because the
// layer is seen in perspective, curtains far to the north sit low behind the peaks and the near
// ones arch overhead, so they stay visible from any camera angle, and they are added as light
// (translucent: the stars show through).
//
// The dome is drawn after the opaque scene at the far plane, so only sky pixels that are actually
// visible are shaded (the mountains, forest and houses hide the rest for free).
import * as THREE from 'three';

function noiseTexture() {
  // 256 x 256 random values, filtered: a cheap, tileable value noise for the shader
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  let s = 1234567;
  for (let i = 0; i < data.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    data[i] = s >>> 24;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uMoonDir;
  uniform sampler2D uNoise;
  uniform float uAurora;
  varying vec3 vDir;

  float n2(vec2 p) { return texture2D(uNoise, (p + 0.5) / 256.0).r; }
  float n2b(vec2 p) { return texture2D(uNoise, (p + 0.5) / 256.0).g; }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * n2(p); p = mat2(1.6, -1.2, 1.2, 1.6) * p + 17.1; a *= 0.5; }
    return s;
  }
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }

  // one layer of stars on a grid of cells over the sphere
  vec3 stars(vec3 d, float scale, float density, float bright, float sharp) {
    vec3 sp = d * scale;
    vec3 cell = floor(sp);
    float s = hash(cell);
    if (s < 1.0 - density) return vec3(0.0);
    vec3 jit = vec3(hash(cell + 7.1), hash(cell + 3.7), hash(cell + 9.3)) - 0.5;
    vec3 f = fract(sp) - 0.5 - jit * 0.6;
    float r = length(f);
    float mag = pow(hash(cell + 1.3), 6.0); // most stars faint, a few bright
    float core = exp(-r * r * sharp);
    float tw = 0.82 + 0.18 * sin(uTime * (1.3 + s * 3.0) + s * 91.0);
    // colour temperature: blue-white to warm
    float tc = hash(cell + 5.5);
    vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.68), smoothstep(0.55, 1.0, tc));
    return tint * core * (0.25 + mag * 3.0) * bright * tw;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float hp = max(h, 0.0);

    // --- the sky's own light: deep zenith, a paler band low down, a cool glow under the moon ---
    vec3 col = mix(uHorizon, uZenith, pow(hp, 0.5));
    vec3 M = normalize(uMoonDir);
    float md = max(dot(d, M), 0.0);
    vec2 mAz = normalize(M.xz);
    float towardMoon = max(0.0, dot(normalize(d.xz + 1e-5), mAz));
    col += vec3(0.05, 0.07, 0.12) * exp(-hp * 7.0) * (0.4 + 0.6 * towardMoon);
    // the village's warm glow on the low sky
    col += vec3(0.06, 0.03, 0.012) * exp(-hp * 16.0);
    col += vec3(0.1, 0.13, 0.22) * pow(md, 10.0) * 0.35;

    // --- stars and the Milky Way ---
    vec3 mwN = normalize(vec3(0.42, 0.38, 0.82));
    float mwd = dot(d, mwN);
    float band = exp(-mwd * mwd / 0.035);
    float lanes = smoothstep(0.35, 0.75, fbm(vec2(atan(d.z, d.x) * 9.0, mwd * 30.0)));
    float lift = smoothstep(0.02, 0.22, h); // extinction low down
    vec3 st = stars(d, 170.0, 0.035, 1.0, 55.0) + stars(d, 520.0, 0.11 + band * 0.25, 0.32, 70.0) * (0.6 + band * 1.6 * (1.0 - lanes * 0.6));
    col += vec3(0.055, 0.06, 0.08) * band * (0.55 + 0.45 * fbm(d.xz * 18.0)) * (1.0 - 0.55 * lanes) * lift;

    // --- thin clouds, lit by the moon, drifting ---
    vec2 cq = d.xz / (hp + 0.12) * 0.9 + vec2(uTime * 0.0035, uTime * 0.0012);
    float cn = fbm(cq * vec2(2.2, 5.5)) * 0.65 + fbm(cq * 9.0) * 0.35;
    float cloud = smoothstep(0.52, 0.8, cn) * smoothstep(0.03, 0.2, h) * (1.0 - smoothstep(0.55, 0.95, h)) * 0.55;
    vec3 cloudCol = vec3(0.045, 0.055, 0.085) + vec3(0.16, 0.19, 0.27) * pow(md, 5.0) + vec3(0.03, 0.035, 0.05) * hp;
    col += st * lift * (1.0 - cloud * 0.9);
    col = mix(col, cloudCol, cloud);

    // --- the moon: disc with dark seas, a soft halo ---
    float disc = smoothstep(0.99975, 0.99985, md);
    if (disc > 0.0) {
      vec3 up = normalize(cross(M, vec3(0.0, 1.0, 0.0)));
      vec3 vv = cross(up, M);
      vec2 mp = vec2(dot(d - M, up), dot(d - M, vv)) * 44.0; // the disc's edge at |mp| = 1
      float maria = smoothstep(0.45, 0.7, fbm(mp * 3.0 + 4.0));
      float limb = sqrt(max(0.0, 1.0 - dot(mp, mp)));
      col = mix(col, vec3(2.4, 2.55, 2.8) * (0.8 + 0.2 * limb) * (1.0 - maria * 0.28), disc);
    }
    col += vec3(0.32, 0.38, 0.55) * pow(md, 900.0) * 0.9 + vec3(0.12, 0.15, 0.24) * pow(md, 120.0) * 0.5;

    // --- the northern lights ---
    if (uAurora > 0.0 && h > 0.005) {
      const float Y0 = 1.0, Y1 = 2.6;
      float t0 = Y0 / h, t1 = min(Y1 / h, 34.0);
      vec3 acc = vec3(0.0);
      if (t0 < 34.0) {
        const int N = 18;
        float dt = (t1 - t0) / float(N);
        // dither the start so the steps don't show as bands
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        for (int i = 0; i < N; i++) {
          float t = t0 + (float(i) + jitter) * dt;
          vec3 p = d * t;
          float hy = (p.y - Y0) / (Y1 - Y0);
          vec2 xz = p.xz;
          // mostly to the north (toward -z) and overhead
          float region = smoothstep(3.0, -1.5, xz.y) * smoothstep(-26.0, -14.0, xz.y);
          if (region < 0.01) continue;
          float T = uTime;
          float warp = (fbm(xz * 0.2 + vec2(T * 0.006, -T * 0.004)) - 0.5) * 1.3;
          // east-west curtains about 5 units apart with gentle, slowly travelling folds
          // (strong folds turn them edge-on, and then they read as pillars, not ribbons)
          float v = xz.y + warp + sin(xz.x * 0.24 + T * 0.04) * 0.45 + sin(xz.x * 0.085 - T * 0.02) * 0.9;
          // (lines at z = -2.5, -7.5, ...: the nearest hangs above the peaks as seen from the village)
          float c = abs(fract((v + 2.5) * 0.2 + 0.5) - 0.5) / 0.2;
          float sheet = exp(-c * c * 7.0);
          // fine vertical rays combed along each curtain, shimmering
          // (each curtain has its own pattern, so rays of curtains behind each other never line up)
          float which = floor((v + 2.5) * 0.2 + 0.5);
          float rays = 0.6 + 0.7 * pow(n2b(vec2(xz.x * 11.0 + warp * 4.0 + which * 37.3, T * 0.3 + which * 5.1)), 1.6);
          // a bright, sharp lower edge (the ribbon's hem), fading up; the brightest rays reach higher
          float prof = smoothstep(0.0, 0.04, hy) * (mix(exp(-hy * 3.0), exp(-hy * 1.3), smoothstep(0.85, 1.3, rays) * 0.5) + 0.9 * exp(-hy * hy * 90.0));
          vec3 c1 = vec3(0.16, 0.85, 0.48);
          vec3 c2 = vec3(0.1, 0.62, 0.72);
          vec3 c3 = vec3(0.42, 0.26, 0.82);
          vec3 ac = mix(mix(c1, c2, smoothstep(0.08, 0.45, hy)), c3, smoothstep(0.45, 0.95, hy));
          float pulse = 0.7 + 0.3 * sin(T * 0.13 + xz.x * 0.21 + v * 0.3);
          acc += ac * sheet * rays * prof * region * pulse * dt;
        }
      }
      // fade where the path is very long (near the horizon) and below the haze
      col += acc * uAurora * 0.5 * smoothstep(0.005, 0.07, h);
    }

    // below the horizon: the haze colour
    col = mix(col, uHorizon, smoothstep(0.0, -0.08, d.y));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww; // on the far plane
  }
`;

export function createNightSky({ horizon, zenith, moonDir }) {
  const geo = new THREE.SphereGeometry(1400, 64, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uHorizon: { value: horizon },
      uZenith: { value: zenith },
      uMoonDir: { value: moonDir },
      uNoise: { value: noiseTexture() },
      uAurora: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;
  // drawn after everything opaque: only the sky that shows is shaded
  mesh.renderOrder = 1000;
  return mesh;
}
