// The village's centrepiece: a large oval rink with real planar reflections, skate-scarred
// ice, cyan LED glow along the boards, snow-banked borders, a garlanded wooden fence,
// lanterns, benches, a lit entrance arch and strings of lights crossing overhead.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RINK, WALKWAY, rinkPoint, rinkNormal, rinkThetas, entranceThetaHalf, BUILDINGS, FIRE_PLAZA, BIG_TREE } from './layout.js';
import { RNG, noise2 } from '../utils/random.js';
import { makeCanvas, canvasTexture, signTexture } from '../utils/textures.js';
import { m4, mergeParts, box, roundedBox, sagCurve, PropInstancer, scaleUV } from '../utils/geometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MULTI } from '../systems/FairyLights.js';

const P = Math.PI;

function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

// Sweep a 2D cross-section (offset from the ice edge, height) along the rink outline.
// Profiles run up the inside, across the top and down the outside so faces point outward.
function sweep(thetas, profile, { closed = false, tile = 2, jitter = null } = {}) {
  const ths = closed ? [...thetas, thetas[0] + P * 2] : thetas;
  const pos = [];
  const uv = [];
  const idx = [];
  const cols = profile.length;
  let along = 0;
  let prev = null;
  // cumulative profile lengths for v
  const vs = [0];
  for (let j = 1; j < cols; j++) vs.push(vs[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  for (let i = 0; i < ths.length; i++) {
    const th = ths[i];
    const base = rinkPoint(th);
    const n = rinkNormal(th);
    if (prev) along += base.distanceTo(prev);
    prev = base.clone();
    for (let j = 0; j < cols; j++) {
      let [o, y] = profile[j];
      if (jitter) [o, y] = jitter(th, j, o, y);
      pos.push(base.x + n.x * o, y, base.z + n.z * o);
      uv.push(along / tile, vs[j] / tile);
    }
  }
  for (let i = 0; i < ths.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function iceDetailTexture() {
  const W = 2048;
  const H = Math.round((W * RINK.b) / RINK.a);
  const cv = makeCanvas(W, H);
  const c = cv.getContext('2d');
  const rng = new RNG(808);
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  const sx = W / (RINK.a * 2);
  const sy = H / (RINK.b * 2);
  const X = (x) => (x + RINK.a) * sx;
  const Y = (y) => (y + RINK.b) * sy;
  c.globalCompositeOperation = 'lighter';
  // B: cloudy depth variation
  for (let i = 0; i < 260; i++) {
    const x = rng.float(0, W);
    const y = rng.float(0, H);
    const r = rng.float(30, 160);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,255,${rng.float(0.05, 0.22)})`);
    g.addColorStop(1, 'rgba(0,0,255,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // R: skate tracks — mostly counter-clockwise loops following the oval
  c.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const k = rng.float(0.28, 0.93);
    const cx = rng.float(-1.5, 1.5);
    const cy = rng.float(-1, 1);
    const start = rng.float(0, P * 2);
    const len = rng.float(0.4, 2.6);
    c.strokeStyle = `rgba(255,0,0,${rng.float(0.05, 0.22)})`;
    c.lineWidth = rng.float(0.8, 2.4);
    c.beginPath();
    for (let s = 0; s <= 40; s++) {
      const th = start + (len * s) / 40;
      const p = rinkPoint(th);
      const x = cx + p.x * k + Math.sin(th * 3 + i) * 0.25;
      const y = cy + p.z * k + Math.cos(th * 2 + i) * 0.2;
      if (s === 0) c.moveTo(X(x), Y(y));
      else c.lineTo(X(x), Y(y));
    }
    c.stroke();
  }
  // tight turns, figure-eights and hockey-stop scrapes
  for (let i = 0; i < 70; i++) {
    const x = rng.float(-RINK.a * 0.7, RINK.a * 0.7);
    const y = rng.float(-RINK.b * 0.6, RINK.b * 0.6);
    const r = rng.float(0.6, 2.4);
    c.strokeStyle = `rgba(255,0,0,${rng.float(0.08, 0.25)})`;
    c.lineWidth = rng.float(0.8, 1.8);
    c.beginPath();
    c.ellipse(X(x), Y(y), r * sx, r * sy * rng.float(0.5, 1), rng.float(0, P), 0, rng.float(P, P * 2));
    c.stroke();
  }
  for (let i = 0; i < 120; i++) {
    const x = rng.float(-RINK.a * 0.85, RINK.a * 0.85);
    const y = rng.float(-RINK.b * 0.8, RINK.b * 0.8);
    const a = rng.float(0, P);
    const l = rng.float(0.3, 1.4);
    c.strokeStyle = `rgba(255,0,0,${rng.float(0.15, 0.35)})`;
    c.lineWidth = rng.float(1, 4);
    c.beginPath();
    c.moveTo(X(x), Y(y));
    c.lineTo(X(x + Math.cos(a) * l), Y(y + Math.sin(a) * l));
    c.stroke();
  }
  // G: frost and snow shavings banked against the boards
  c.filter = 'blur(18px)';
  c.strokeStyle = 'rgba(0,255,0,0.7)';
  c.lineWidth = 70;
  c.beginPath();
  for (let i = 0; i <= 200; i++) {
    const p = rinkPoint((i / 200) * P * 2);
    if (i === 0) c.moveTo(X(p.x), Y(p.z));
    else c.lineTo(X(p.x), Y(p.z));
  }
  c.stroke();
  c.filter = 'none';
  for (let i = 0; i < 1400; i++) {
    const th = rng.float(0, P * 2);
    const p = rinkPoint(th, -rng.float(0, 1.3) * rng.float(0, 1));
    c.fillStyle = `rgba(0,255,0,${rng.float(0.1, 0.4)})`;
    c.beginPath();
    c.ellipse(X(p.x), Y(p.z), rng.float(2, 9), rng.float(1, 4), rng.float(0, P), 0, P * 2);
    c.fill();
  }
  const t = canvasTexture(cv, { srgb: false, anisotropy: 16 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// A tiling 256² noise tile for the ice shader, baked once so the shader samples it instead of
// computing noise per pixel. R: broad resurfacing (4 cells), G and B: finer unevenness
// (8 cells, two seeds), A: fine straight scratches in three directions.
function iceNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const hash = (x, y, s) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  // value noise that wraps every `period` cells, so the tile repeats seamlessly
  const vnoise = (x, y, period, s) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const w = (v) => ((v % period) + period) % period;
    const a = hash(w(xi), w(yi), s);
    const b = hash(w(xi + 1), w(yi), s);
    const c = hash(w(xi), w(yi + 1), s);
    const d = hash(w(xi + 1), w(yi + 1), s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (u, v, cells, s) => {
    let sum = 0;
    let amp = 0.5;
    let f = cells;
    for (let o = 0; o < 4; o++) {
      sum += amp * vnoise(u * f, v * f, f, s + o * 13);
      f *= 2;
      amp *= 0.5;
    }
    return sum;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const i = (y * size + x) * 4;
      data[i] = Math.round(fbm(u, v, 4, 1) * 255);
      data[i + 1] = Math.round(fbm(u, v, 8, 2) * 255);
      data[i + 2] = Math.round(fbm(u, v, 8, 3) * 255);
    }
  }
  // scratches: short straight hairlines, drawn wrapped so the tile stays seamless
  const cv = makeCanvas(size, size);
  const c = cv.getContext('2d');
  const rng = new RNG(77);
  c.lineCap = 'round';
  for (const [ang, count] of [
    [0.52, 26],
    [1.9, 20],
    [-0.24, 16],
  ]) {
    for (let k = 0; k < count; k++) {
      const a = ang + rng.float(-0.08, 0.08);
      const len = rng.float(0.08, 0.45) * size;
      const x0 = rng.float(0, size);
      const y0 = rng.float(0, size);
      c.strokeStyle = `rgba(255,255,255,${rng.float(0.15, 0.6)})`;
      c.lineWidth = rng.float(0.4, 0.8);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          c.beginPath();
          c.moveTo(x0 + ox, y0 + oy);
          c.lineTo(x0 + ox + Math.cos(a) * len, y0 + oy + Math.sin(a) * len);
          c.stroke();
        }
      }
    }
  }
  const lines = c.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) data[i * 4 + 3] = lines[i * 4];
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const IceShader = {
  name: 'IceShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tDetail: { value: null },
    tNoise: { value: null },
    uHalf: { value: new THREE.Vector2(RINK.a, RINK.b) },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying vec2 vLocal;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vLocal = position.xy;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tDetail;
    uniform sampler2D tNoise;
    uniform vec2 uHalf;
    uniform float uTime;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying vec2 vLocal;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    vec3 sampleRefl(vec4 uv, vec2 off) {
      vec4 u = uv;
      u.xy += off * u.w;
      return texture2DProj(tDiffuse, u).rgb;
    }

    void main() {
      vec2 suv = vec2(vLocal.x / (2.0 * uHalf.x) + 0.5, vLocal.y / (2.0 * uHalf.y) + 0.5);
      vec4 det = texture2D(tDetail, suv);
      float scratch = det.r;
      float frost = det.g;
      float cloud = det.b;
      vec2 wp = vWorld.xz;
      vec3 V = normalize(cameraPosition - vWorld);
      float cosT = clamp(V.y, 0.0, 1.0);

      // --- surface: uneven resurfacing, worn patches and fresh micro scratches ---------------------
      // baked noise tile (see iceNoiseTexture): broad, fine and scratch layers at different scales
      float lowN = texture2D(tNoise, wp / 22.0).r;
      vec4 fine = texture2D(tNoise, wp / 9.0 + 0.37);
      float midN = fine.g;
      float micro = texture2D(tNoise, wp / 3.1).a * 0.6 + texture2D(tNoise, wp.yx / 4.3 + 0.5).a * 0.35;
      micro *= 0.5 + 0.5 * smoothstep(0.35, 0.7, lowN); // busier where people skate most
      float rough = clamp(0.3 + 0.45 * midN + scratch * 0.6 + micro * 0.3 + frost * 0.4, 0.0, 1.0);

      // --- reflection: a soft, slightly wavy mirror; rougher ice blurs it more --------------------
      vec2 wob = (fine.gb - 0.5) * 0.014 + vec2(cloud - 0.15, scratch - 0.1) * 0.004;
      float radius = 0.003 + rough * 0.011;
      float ang = hash(gl_FragCoord.xy) * 6.2832;
      vec3 refl = sampleRefl(vUv, wob) * 0.2;
      for (int i = 0; i < 8; i++) {
        float a = ang + float(i) * 0.7854;
        float r = radius * (0.55 + 0.45 * float(i - (i / 2) * 2));
        refl += sampleRefl(vUv, wob + vec2(cos(a), sin(a) * 1.4) * r) * 0.1;
      }
      // tame bright points (fairy lights, lamps) so they glint instead of glaring
      float lum = dot(refl, vec3(0.3, 0.55, 0.15));
      refl *= 1.0 / (1.0 + lum * 1.1);

      float fres = 0.12 + 0.88 * pow(1.0 - cosT, 4.0);
      float reflAmt = mix(0.4, 0.82, fres) * (1.0 - rough * 0.35);

      // --- ice body: deep blue, cyan glow from the LED boards, cloudy depth with a little parallax --
      float r = length(vLocal / uHalf);
      vec3 deep = vec3(0.014, 0.06, 0.135);
      vec3 mid = vec3(0.035, 0.175, 0.3);
      vec3 cyan = vec3(0.07, 0.55, 0.85);
      vec3 body = mix(mid, deep, smoothstep(0.0, 0.85, r));
      body += cyan * pow(smoothstep(0.55, 1.0, r), 2.0) * 0.3;
      body *= 0.85 + cloud * 0.6;
      // blue <-> cyan drift across the rink
      body = mix(body, body * vec3(0.78, 1.08, 1.14), smoothstep(0.3, 0.75, lowN));
      // trapped air and cracks a few centimetres down: they shift against the surface as you move
      vec2 deepUv = wp + V.xz / max(V.y, 0.25) * 0.06;
      float inner = smoothstep(0.62, 0.9, texture2D(tNoise, deepUv / 4.7 + 0.71).b);
      body += vec3(0.05, 0.11, 0.16) * inner;

      vec3 col = body + refl * reflAmt * vec3(0.82, 0.93, 1.05);
      // scratches catch the light, more at grazing angles; frost and rough patches go milky
      vec3 scratchCol = vec3(0.42, 0.6, 0.78);
      col += scratchCol * (scratch * 0.62 + micro * 0.22) * (0.3 + 0.7 * (1.0 - cosT));
      col = mix(col, vec3(0.5, 0.64, 0.82), clamp(frost * 0.55 + (rough - 0.55) * 0.18, 0.0, 0.6));
      // faint drifting sheen
      float sheen = sin(vLocal.x * 0.35 + uTime * 0.15) * sin(vLocal.y * 0.5 - uTime * 0.11);
      col += vec3(0.02, 0.05, 0.08) * sheen;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class IceRink {
  constructor(ctx) {
    this.ctx = ctx;
    const M = ctx.materials;
    this.group = new THREE.Group();
    this.group.name = 'IceRink';
    this.rng = new RNG(31);

    this.createIce();
    this.createBorders(M);
    this.createFence(M);
    this.createEntrance(M);
    this.createOverheadLights(M);
    this.createRinkside(M);

    ctx.lighting.addPoint({ color: '#5fd7ff', intensity: 40, distance: 26, position: new THREE.Vector3(-8, 4.5, 0) });
    ctx.lighting.addPoint({ color: '#5fd7ff', intensity: 40, distance: 26, position: new THREE.Vector3(8, 4.5, 0) });
    ctx.scene.add(this.group);
  }

  createIce() {
    const shape = new THREE.Shape();
    const N = 256;
    for (let i = 0; i < N; i++) {
      const p = rinkPoint((i / N) * P * 2, 0.08);
      if (i === 0) shape.moveTo(p.x, -p.z);
      else shape.lineTo(p.x, -p.z);
    }
    const geo = new THREE.ShapeGeometry(shape, 1);
    // The reflection is blurred in the shader anyway, so it renders at half resolution with no
    // multisampling: about a third of the old cost, with no visible loss.
    const dpr = Math.min(window.devicePixelRatio, 1.5);
    this.reflector = new Reflector(geo, {
      shader: IceShader,
      clipBias: 0.002,
      textureWidth: Math.min(1280, Math.round(window.innerWidth * dpr * 0.5)),
      textureHeight: Math.min(1280, Math.round(window.innerHeight * dpr * 0.5)),
      color: 0xffffff,
      multisample: 0,
    });
    this.reflector.material.uniforms.tDetail.value = iceDetailTexture();
    this.reflector.material.uniforms.tNoise.value = iceNoiseTexture();
    this.reflector.rotation.x = -P / 2;
    this.reflector.position.y = RINK.iceY;
    this.reflector.name = 'Ice';
    this.group.add(this.reflector);
    this.setupReflectionPass();
    // dark base under the ice edge so no ground shows through at grazing angles
    const base = new THREE.Mesh(new THREE.ShapeGeometry(shape, 1), new THREE.MeshBasicMaterial({ color: '#06121f' }));
    base.rotation.x = -P / 2;
    base.position.y = RINK.iceY - 0.06;
    this.group.add(base);
  }

  gapThetas(count, offset = 0) {
    const half = entranceThetaHalf(offset);
    const from = RINK.entranceAngle + half;
    const to = RINK.entranceAngle - half + P * 2;
    return rinkThetas(count, from, to).thetas;
  }

  createBorders(M) {
    const ths = this.gapThetas(560);
    const add = (geo, mat, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    // wooden dasher boards
    add(sweep(ths, [[0, 0.02], [0, 0.62], [0, 0.62], [0.16, 0.62], [0.16, 0.62], [0.16, 0]], { tile: 2 }), M.woodWarm);
    // cap rail
    add(sweep(ths, [[-0.06, 0.6], [-0.08, 0.66], [-0.03, 0.71], [0.18, 0.71], [0.23, 0.66], [0.21, 0.6]], { tile: 1.5 }), M.woodDark);
    // lumpy snow along the cap
    add(
      sweep(ths, [[-0.05, 0.69], [-0.02, 0.76], [0.07, 0.8], [0.16, 0.77], [0.22, 0.69]], {
        tile: 1,
        jitter: (th, j, o, y) => [o, y + (j > 0 && j < 4 ? Math.max(0, noise2(th * 22, 1.3)) * 0.12 : 0)],
      }),
      M.snow
    );
    // cyan LED strip just above the ice
    add(sweep(ths, [[-0.02, 0.15], [-0.02, 0.23], [0.0, 0.23]], { tile: 1 }), M.cyanLED, false);
    // snow bank outside the boards
    add(
      sweep(
        ths,
        [[0.16, 0.58], [0.45, 0.72], [0.95, 0.66], [1.5, 0.45], [2.1, 0.2], [2.7, 0.03], [3.0, -0.05]],
        {
          tile: 3,
          jitter: (th, j, o, y) => {
            const n = noise2(th * 9, j * 0.3) * 0.5 + noise2(th * 31, 4) * 0.15;
            return [o + (j > 2 ? n * 0.4 : 0), y + (j > 0 && j < 6 ? n * 0.25 : 0)];
          },
        }
      ),
      M.snow
    );
    // entrance ends of the boards are capped with posts
    for (const sgn of [-1, 1]) {
      const th = RINK.entranceAngle + sgn * entranceThetaHalf();
      const p = rinkPoint(th, 0.08);
      const n = rinkNormal(th);
      const post = new THREE.Mesh(box(0.32, 0.9, 0.32, 1), M.woodDark);
      post.position.set(p.x, 0.45, p.z);
      post.rotation.y = Math.atan2(n.x, n.z);
      post.castShadow = true;
      this.group.add(post);
    }
  }

  createFence(M) {
    const { thetas: all, length } = rinkThetas(Math.round(rinkThetas(10).length / 2.4));
    const half = entranceThetaHalf() + 0.02;
    const near = (th) => {
      let d = Math.abs(((th - RINK.entranceAngle + P * 3) % (P * 2)) - P);
      return d < half;
    };
    const posts = all.filter((th) => !near(th));
    // sort posts so the gap sits at the ends of the run
    posts.sort((a, b) => ((a - RINK.entranceAngle + P * 2) % (P * 2)) - ((b - RINK.entranceAngle + P * 2) % (P * 2)));
    this.postThetas = posts;
    const postGeo = mergeParts([
      { geometry: box(0.13, 0.62, 0.13, 1), matrix: m4(0, 0.31, 0) },
      { geometry: new THREE.ConeGeometry(0.1, 0.1, 4), matrix: m4(0, 0.67, 0, 0, P / 4) },
    ]);
    const capGeo = new THREE.SphereGeometry(0.11, 8, 5).scale(1, 0.55, 1).translate(0, 0.7, 0);
    const inst = new PropInstancer('FencePosts', [
      { geometry: postGeo, material: M.woodDark },
      { geometry: capGeo, material: M.snow },
    ]);
    const tops = [];
    posts.forEach((th, i) => {
      const p = rinkPoint(th, 0.08);
      const n = rinkNormal(th);
      inst.add(m4(p.x, 0.7, p.z, 0, Math.atan2(n.x, n.z), 0));
      tops.push(new THREE.Vector3(p.x, 1.36, p.z));
      if (i % 4 === 2) this.ctx.props.lanterns.add(m4(p.x, 1.42, p.z, 0, Math.atan2(n.x, n.z), 0, 0.85));
    });
    this.group.add(inst.build());
    // two rails
    const railThs = this.gapThetas(560, 0.08);
    for (const y of [1.0, 1.27]) {
      const g = sweep(railThs, [[0.03, y - 0.04], [0.03, y + 0.04], [0.03, y + 0.04], [0.13, y + 0.04], [0.13, y + 0.04], [0.13, y - 0.04]], { tile: 1.5 });
      const m = new THREE.Mesh(g, M.woodHoney);
      m.castShadow = true;
      this.group.add(m);
    }
    // garland swags with bows and lights
    const garlandGeos = [];
    const bowGeos = [];
    for (let i = 0; i < tops.length - 1; i++) {
      const a = tops[i];
      const b = tops[i + 1];
      if (a.distanceTo(b) > 4) continue; // skip across the entrance
      const n = rinkNormal(posts[i]);
      const off = n.clone().multiplyScalar(-0.06);
      const pts = sagCurve(a.clone().add(off), b.clone().add(off), 0.28, 10);
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.085, 6, false);
      scaleUV(tube, 5, 1);
      garlandGeos.push(tube);
      this.ctx.fairy.addStrand(pts.map((p) => p.clone().setY(p.y + 0.05)), { spacing: 0.34, colors: i % 2 ? ['warm', 'white'] : MULTI, wire: false, intensity: 6 });
      const bow = mergeParts([
        { geometry: new THREE.TorusGeometry(0.09, 0.03, 5, 10), matrix: m4(-0.08, 0, 0, 0, 0, 0.4, 1, 0.7, 1) },
        { geometry: new THREE.TorusGeometry(0.09, 0.03, 5, 10), matrix: m4(0.08, 0, 0, 0, 0, -0.4, 1, 0.7, 1) },
        { geometry: new THREE.BoxGeometry(0.05, 0.22, 0.02), matrix: m4(-0.04, -0.12, 0, 0, 0, -0.2) },
        { geometry: new THREE.BoxGeometry(0.05, 0.22, 0.02), matrix: m4(0.04, -0.12, 0, 0, 0, 0.2) },
      ]);
      bow.applyMatrix4(m4(a.x - n.x * 0.12, a.y - 0.05, a.z - n.z * 0.12, 0, Math.atan2(-n.x, -n.z), 0));
      bowGeos.push(bow);
    }
    const g = new THREE.Mesh(mergeGeometries(garlandGeos.map((x) => x.toNonIndexed())), M.needles);
    g.castShadow = true;
    this.group.add(g);
    this.group.add(new THREE.Mesh(mergeGeometries(bowGeos), M.ribbon));
  }

  createEntrance(M) {
    const half = entranceThetaHalf(0.08);
    const pl = rinkPoint(RINK.entranceAngle + half + 0.02, 0.6);
    const pr = rinkPoint(RINK.entranceAngle - half - 0.02, 0.6);
    const g = new THREE.Group();
    const H = 4.4;
    for (const p of [pl, pr]) {
      g.add(mesh(box(0.75, 0.6, 0.75, 1), M.stone, p.x, 0.3, p.z));
      g.add(mesh(box(0.42, H, 0.42, 1), M.woodDark, p.x, H / 2, p.z));
      g.add(mesh(roundedBox(0.8, 0.14, 0.8, 0.05), M.snow, p.x, 0.65, p.z));
      // spiral garland around the posts
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const a = (i / 60) * P * 2 * 3.5;
        pts.push(new THREE.Vector3(p.x + Math.cos(a) * 0.26, 0.7 + (i / 60) * (H - 0.8), p.z + Math.sin(a) * 0.26));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.07, 6, false);
      scaleUV(tube, 10, 1);
      g.add(new THREE.Mesh(tube, M.needles));
      this.ctx.fairy.addStrand(pts.map((q) => q.clone().multiplyScalar(1).setX(p.x + (q.x - p.x) * 1.35).setZ(p.z + (q.z - p.z) * 1.35)), { spacing: 0.22, colors: ['warm', 'red', 'white'], wire: false });
    }
    // arch
    const mid = new THREE.Vector3().addVectors(pl, pr).multiplyScalar(0.5);
    const archPts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const p = new THREE.Vector3().lerpVectors(pl, pr, t);
      p.y = H + Math.sin(t * P) * 1.2;
      archPts.push(p);
    }
    const arch = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 60, 0.17, 10, false);
    g.add(new THREE.Mesh(arch, M.woodDark));
    const archSnow = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts.map((p) => p.clone().setY(p.y + 0.14))), 60, 0.13, 8, false);
    const snowMesh = new THREE.Mesh(archSnow, M.snow);
    snowMesh.scale.set(1, 1, 1);
    g.add(snowMesh);
    const led = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts.map((p) => p.clone().setY(p.y - 0.42))), 60, 0.035, 6, false);
    g.add(new THREE.Mesh(led, M.cyanLED));
    this.ctx.fairy.addStrand(archPts.map((p) => p.clone().setY(p.y - 0.2)), { spacing: 0.2, colors: ['white', 'warm'], wire: false, intensity: 8 });
    // sign
    const tex = signTexture('Frost & Fable', { sub: 'ice rink · christmas village', icon: 'flake', bg: '#13263f', fg: '#e8f6ff', border: '#7fd8ff' });
    const sw = 3.6;
    const sh = 0.9;
    const facing = Math.atan2(0 - mid.x, 30 - mid.z);
    const sign = new THREE.Group();
    sign.add(new THREE.Mesh(box(sw + 0.18, sh + 0.18, 0.1, 1), M.woodDark));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.1, roughness: 0.5 }));
    face.position.z = 0.056;
    const back = face.clone();
    back.rotation.y = P;
    back.position.z = -0.056;
    sign.add(face, back);
    sign.add(mesh(roundedBox(sw + 0.2, 0.1, 0.16, 0.04), M.snow, 0, sh / 2 + 0.14, 0));
    sign.position.set(mid.x, H + 0.05, mid.z);
    sign.rotation.y = facing;
    for (const s of [-1, 1]) {
      const chain = new THREE.Mesh(box(0.025, 0.7, 0.025, 1), M.iron);
      chain.position.set(s * (sw / 2 - 0.3), sh / 2 + 0.45, 0);
      sign.add(chain);
    }
    g.add(sign);
    g.traverse((o) => {
      if (o.isMesh && o.material !== M.cyanLED) o.castShadow = true;
    });
    this.group.add(g);
    this.ctx.pools.add(mid.x, mid.z + 1, 4.5, '#ffd2a0', 0.4);
  }

  createOverheadLights(M) {
    const thetas = [0.0, P / 3, (2 * P) / 3, P, (4 * P) / 3, (5 * P) / 3].map((t) => t + 0.16);
    const tops = [];
    const poleGeo = mergeParts([
      { geometry: new THREE.CylinderGeometry(0.12, 0.17, 7.6, 10), matrix: m4(0, 3.8, 0) },
      { geometry: new THREE.CylinderGeometry(0.28, 0.32, 0.5, 8), matrix: m4(0, 0.25, 0) },
      { geometry: new THREE.ConeGeometry(0.22, 0.4, 8), matrix: m4(0, 7.8, 0) },
    ]);
    const inst = new PropInstancer('LightPoles', [
      { geometry: poleGeo, material: M.woodDark },
      { geometry: new THREE.SphereGeometry(0.3, 10, 6).scale(1, 0.45, 1).translate(0, 0.52, 0), material: M.snow },
    ]);
    for (const th of thetas) {
      const p = rinkPoint(th, 2.6);
      p.y = this.ctx.heightAt(p.x, p.z);
      inst.add(m4(p.x, p.y, p.z));
      tops.push(new THREE.Vector3(p.x, 7.35, p.z));
      // a decorative star on every pole
      this.ctx.decor.addStar(new THREE.Vector3(p.x, 8.45, p.z), 0.42, Math.atan2(-p.x, -p.z));
    }
    this.group.add(inst.build());
    for (let i = 0; i < tops.length; i++) {
      const a = tops[i];
      const b = tops[(i + 1) % tops.length];
      this.ctx.fairy.addSwag(a, b, 1.1, { spacing: 0.55, colors: ['warm', 'white', 'gold'], intensity: 7 });
    }
    for (let i = 0; i < 3; i++) {
      this.ctx.fairy.addSwag(tops[i], tops[i + 3], 2.2, { spacing: 0.6, colors: ['white', 'warm'], intensity: 7 });
    }
  }

  // street lamps and benches along the outer edge of the walkway
  createRinkside(M) {
    const avoid = [
      ...BUILDINGS.filter((b) => b.type !== 'house').map((b) => Math.atan2(b.z, b.x)),
      Math.atan2(FIRE_PLAZA.z, FIRE_PLAZA.x),
      Math.atan2(BIG_TREE.z, BIG_TREE.x),
      P / 2,
    ];
    const slots = rinkThetas(26).thetas;
    let k = 0;
    for (const th of slots) {
      const p = rinkPoint(th, WALKWAY.outer + 0.5);
      const ang = Math.atan2(p.z, p.x);
      const clash = avoid.some((a) => Math.abs(((ang - a + P * 3) % (P * 2)) - P) < 0.13);
      if (clash) continue;
      const n = rinkNormal(th);
      const facing = Math.atan2(-n.x, -n.z);
      if (k % 3 === 0) {
        this.ctx.props.lamps.add(m4(p.x, 0, p.z, 0, facing, 0));
        this.ctx.pools.add(p.x, p.z, 4.2, '#ffb36b', 0.55);
      } else {
        this.ctx.props.benches.add(m4(p.x, 0, p.z, 0, facing, 0));
      }
      k++;
    }
  }

  update(dt, t) {
    this.reflector.material.uniforms.uTime.value = t;
  }

  /**
   * The reflection is a second render of the scene, the most expensive thing in the frame wherever
   * the rink is in view. Two savings (Stage 09):
   *   - what can't show in it is left out of that render: reflectionSkip() returns those objects
   *     (the ground, which lies below the ice plane and is clipped anyway; the near forest's needle
   *     cards; smoke and embers; the shop interiors)
   *   - reflectEvery: render it every Nth frame (the quality presets), keeping the last image and its
   *     projection in between; a camera cut (a jump of more than 1.5 m) renders it at once
   */
  setupReflectionPass() {
    const R = this.reflector;
    const render = R.onBeforeRender;
    this.reflectEvery = 1;
    this.reflectionSkip = null;
    let frame = 0;
    let fresh = false;
    const last = new THREE.Vector3(1e9, 0, 0);
    const here = new THREE.Vector3();
    R.onBeforeRender = (renderer, scene, camera, ...rest) => {
      camera.getWorldPosition(here);
      const jumped = here.distanceToSquared(last) > 1.5 * 1.5;
      if (fresh && !jumped && frame++ % this.reflectEvery !== 0) return;
      frame = 1;
      last.copy(here);
      const hide = this.reflectionSkip?.() ?? [];
      const was = hide.map((o) => o.visible);
      for (const o of hide) o.visible = false;
      render.call(R, renderer, scene, camera, ...rest);
      hide.forEach((o, i) => (o.visible = was[i]));
      fresh = true;
    };
  }

  /** Reflection resolution as a share of the screen's (0.5: half, the default). */
  setReflectionScale(scale, width, height) {
    this.reflectionScale = scale;
    const rt = this.reflector.getRenderTarget();
    rt.setSize(Math.max(64, Math.min(1280, Math.round(width * scale))), Math.max(64, Math.min(1280, Math.round(height * scale))));
  }
}
