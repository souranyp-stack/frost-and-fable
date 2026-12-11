// The Sledding Hill: everything you see of the toboggan run (its shape is in SledRun).
//
//   - the run's own snow surface, finer than the valley's, in the very same snow material
//   - a groomed bed down the middle with the tracks of earlier sleds
//   - split-rail fences down both sides with snow on the rails, warm fairy lights along them and
//     lamps on posts, each pooling its light on the slope
//   - at the top, a covered timber start pavilion under a heavy snowy roof: fairy lights on the
//     eaves, a wreath in the gable, the "Start" board, lanterns; the sled waits under it
//   - at the bottom of the slope a "Finish" arch over the outrun, and where the path from the
//     village arrives the "Sledding Hill" arch with a garland and red bows
//   - parked sleds, benches, decorated firs
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight } from '../Terrain.js';
import { snowGroundMaterial } from '../snow/SnowField.js';
import { GROUND_SPAN } from '../layout.js';
import { RUN, runToWorld, runTangent, runRight, runCoords } from './SledRun.js';
import { buildSled, SLED } from './SledModel.js';
import { fbm2, RNG } from '../../utils/random.js';
import { m4, sagCurve } from '../../utils/geometry.js';
import { makeCanvas, canvasTexture, radialGlow } from '../../utils/textures.js';

const P = Math.PI;
const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));

// --- boards: dark wood, a gold border, cream lettering, and the target's little icons -------------
function drawIcon(c, kind, x, y, s) {
  c.save();
  c.translate(x, y);
  c.strokeStyle = c.fillStyle = '#fff4dc';
  c.lineCap = 'round';
  if (kind === 'flake') {
    c.lineWidth = s * 0.1;
    for (let i = 0; i < 6; i++) {
      c.save();
      c.rotate((i * P) / 3);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -s);
      for (const k of [0.45, 0.72]) {
        c.moveTo(0, -s * k);
        c.lineTo(s * 0.22, -s * (k + 0.2));
        c.moveTo(0, -s * k);
        c.lineTo(-s * 0.22, -s * (k + 0.2));
      }
      c.stroke();
      c.restore();
    }
  } else if (kind === 'flag') {
    // a chequered flag on a pole
    c.lineWidth = s * 0.08;
    c.beginPath();
    c.moveTo(-s * 0.55, s * 0.9);
    c.lineTo(-s * 0.55, -s * 0.9);
    c.stroke();
    const n = 4;
    const w = (s * 1.3) / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 3; j++) {
        c.fillStyle = (i + j) % 2 ? '#1c1410' : '#fff4dc';
        const wave = Math.sin(i * 1.3) * s * 0.06;
        c.fillRect(-s * 0.52 + i * w, -s * 0.85 + j * w + wave, w + 0.5, w + 0.5);
      }
  } else if (kind === 'sled') {
    c.lineWidth = s * 0.09;
    c.beginPath();
    // runner with a front curl, seat above on two legs
    c.moveTo(-s, s * 0.35);
    c.lineTo(s * 0.55, s * 0.35);
    c.arc(s * 0.55, s * 0.05, s * 0.3, P / 2, -P / 2, true);
    c.stroke();
    c.fillRect(-s * 0.85, -s * 0.2, s * 1.2, s * 0.16);
    for (const lx of [-s * 0.6, s * 0.15]) c.fillRect(lx, -s * 0.06, s * 0.08, s * 0.42);
  }
  c.restore();
}

function boardTexture(text, { icons = null, top = null, w = 1024, h = 300, size = 150 } = {}) {
  const cv = makeCanvas(w, h);
  const c = cv.getContext('2d');
  const rng = new RNG(text.length * 13 + 5);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#4a2e1b');
  g.addColorStop(1, '#2e1c11');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // planks and grain
  for (let i = 0; i < 90; i++) {
    c.strokeStyle = `rgba(${rng.chance(0.5) ? '255,220,170' : '20,10,4'},${rng.float(0.04, 0.12)})`;
    c.lineWidth = rng.float(1, 3);
    const y = rng.float(0, h);
    c.beginPath();
    c.moveTo(0, y);
    c.bezierCurveTo(w * 0.3, y + rng.float(-6, 6), w * 0.7, y + rng.float(-6, 6), w, y + rng.float(-4, 4));
    c.stroke();
  }
  c.fillStyle = 'rgba(0,0,0,0.25)';
  for (const y of [h / 3, (2 * h) / 3]) c.fillRect(0, y, w, 3);
  // border
  c.strokeStyle = '#c99a4a';
  c.lineWidth = 7;
  c.strokeRect(18, 18, w - 36, h - 36);
  c.strokeStyle = 'rgba(0,0,0,0.35)';
  c.lineWidth = 3;
  c.strokeRect(26, 26, w - 52, h - 52);
  // lettering, shrunk if need be to keep a tenth of the board clear either side (icons included)
  c.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  const iconW = icons ? 2 * size * 1.05 : 0;
  const fit = (w * 0.8) / (c.measureText(text).width + iconW);
  if (fit < 1) {
    size *= fit;
    c.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const ty = top ? h * 0.6 : h * 0.53;
  c.fillStyle = 'rgba(0,0,0,0.45)';
  c.fillText(text, w / 2 + 4, ty + 5);
  c.fillStyle = '#fff1d6';
  c.fillText(text, w / 2, ty);
  const tw = c.measureText(text).width;
  if (icons) for (const s of [-1, 1]) drawIcon(c, icons, w / 2 + s * (tw / 2 + size * 0.62), ty, size * 0.44);
  if (top) drawIcon(c, top, w / 2, h * 0.23, size * 0.3);
  const t = canvasTexture(cv, { anisotropy: 8 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** A tangent-space normal map from a height canvas (white high). */
function normalFromHeight(hc, strength = 3) {
  const w = hc.width;
  const h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const H = (i, j) => src[(((j + h) % h) * w + ((i + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const du = (H(i + 1, j) - H(i - 1, j)) * 0.5 * strength;
      const dv = -(H(i, j + 1) - H(i, j - 1)) * 0.5 * strength;
      const l = Math.hypot(du, dv, 1);
      const k = (j * w + i) * 4;
      img.data[k] = (-du / l) * 127.5 + 127.5;
      img.data[k + 1] = (-dv / l) * 127.5 + 127.5;
      img.data[k + 2] = (1 / l) * 127.5 + 127.5;
      img.data[k + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export class SleddingHill {
  constructor(ctx) {
    this.ctx = ctx;
    this.M = ctx.materials;
    this.group = new THREE.Group();
    this.group.name = 'SleddingHill';
    this.parts = new Map(); // material -> [geometry]
    this.flat = new Map(); // the same, for parts that cast no shadow (see `this.noShadow`)
    this.noShadow = false;
    this.rng = new RNG(1902);
    this.buildSurface();
    this.buildBed();
    this.buildGlitter();
    this.buildFences();
    this.buildLamps();
    this.buildStartPavilion();
    this.buildFinishArch();
    this.buildEntranceArch();
    this.buildSleds();
    this.buildDressing();
    this.flush();
    ctx.scene.add(this.group);
  }

  // --- helpers ------------------------------------------------------------------------------------------
  /** Surface point and a frame there: origin on the ground at (s, d), +z down the hill, +x the
   *  rider's left, as a matrix (with an optional local offset and yaw). */
  frame(s, d, { x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx, ground = true } = {}) {
    const p = runToWorld(s, d);
    const t = runTangent(s);
    const yaw = Math.atan2(t.x, t.y);
    const g = ground ? terrainHeight(p.x, p.z) : 0;
    const base = new THREE.Matrix4().compose(new THREE.Vector3(p.x, g, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    return base.multiply(m4(x, y, z, rx, ry, rz, sx, sy, sz));
  }

  ground(s, d) {
    const p = runToWorld(s, d);
    return terrainHeight(p.x, p.z);
  }

  put(geo, mat, matrix) {
    const parts = this.noShadow ? this.flat : this.parts;
    if (!parts.has(mat)) parts.set(mat, []);
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    parts.get(mat).push(g);
  }

  /** A beam between two world points (a box w x h across, its length along a -> b). */
  beam(a, b, w, h, mat, r = 0.012) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const g = rbox(w, len, h, r);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    this.put(g, mat, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  }

  flush() {
    for (const [parts, cast] of [[this.parts, true], [this.flat, false]]) {
      for (const [mat, list] of parts) {
        const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        mesh.name = 'SledHillParts';
        this.group.add(mesh);
      }
      parts.clear();
    }
  }

  // --- the run's snow ----------------------------------------------------------------------------------
  buildSurface() {
    const ctx = this.ctx;
    const ss = [];
    for (let s = -12; s <= RUN.length + 12; s += 0.4) ss.push(s);
    const ds = [];
    for (let d = -16.5; d <= 16.51; ) {
      ds.push(d);
      const a = Math.abs(d);
      d += a < 5.5 ? 0.25 : a < 10 ? 0.5 : 1.0;
    }
    const nS = ss.length;
    const nD = ds.length;
    const pos = new Float32Array(nS * nD * 3);
    const uv = new Float32Array(nS * nD * 2);
    const uv1 = new Float32Array(nS * nD * 2);
    const col = new Float32Array(nS * nD * 3);
    const c = new THREE.Color();
    const tint = new THREE.Color('#b9c8ea');
    const span = GROUND_SPAN;
    const p = new THREE.Vector3();
    let k = 0;
    for (const s of ss)
      for (const d of ds) {
        runToWorld(s, d, p);
        const y = terrainHeight(p.x, p.z);
        pos.set([p.x, y, p.z], k * 3);
        uv.set([(p.x + span / 2) / span, 1 - (p.z + span / 2) / span], k * 2);
        uv1.set([p.x / 3, p.z / 3], k * 2);
        const n = fbm2(p.x * 0.02, p.z * 0.02, 3);
        c.setRGB(1, 1, 1).lerp(tint, Math.max(0, n) * 0.6);
        col.set([c.r, c.g, c.b], k * 3);
        k++;
      }
    const idx = [];
    for (let i = 0; i < nS - 1; i++)
      for (let j = 0; j < nD - 1; j++) {
        const a = i * nD + j;
        const b = a + nD;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // the valley's own snow material, drawn just in front of the coarse ground where both meet
    const mat = snowGroundMaterial(ctx, { map: ctx.groundMap, normalMap: ctx.groundNormal });
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -2;
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.name = 'Ground'; // ground, not an obstacle (the collision map and the reflection skip it)
    this.surface = mesh;
    this.group.add(mesh);
  }

  /**
   * Glints in the snow: thousands of tiny points on the run and beside it, each catching the light
   * for a moment now and then. Their twinkle follows the camera's position as well as the time, so
   * moving past the snow sets them sparkling. Small, near ones only (they fade out by 25 m, and
   * below a pixel or so), additive, on the layer the ice reflection skips.
   */
  buildGlitter() {
    const N = 14000;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N * 2);
    const p = new THREE.Vector3();
    const rng = new RNG(4711); // its own sequence, so the rest of the hill's scatter is unchanged
    for (let i = 0; i < N; i++) {
      const s = rng.float(-10, RUN.length + 8);
      const d = rng.float(-12, 12);
      runToWorld(s, d, p);
      pos.set([p.x, terrainHeight(p.x, p.z) + 0.025, p.z], i * 3);
      seed.set([rng.float(0, 1), rng.float(0.6, 1.4)], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 1000 }, uCam: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */ `
        attribute vec2 aSeed;
        uniform float uTime;
        uniform float uScale;
        uniform vec3 uCam;
        varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = -mv.z;
          float px = 0.028 * aSeed.y * uScale / dist;
          gl_PointSize = clamp(px, 1.0, 14.0);
          // a glint lasts a moment: a sharp peak in a slow wave whose phase also moves with the eye
          float ph = aSeed.x * 6.2832 * 7.0 + uTime * 0.9 * aSeed.y + dot(uCam, vec3(1.7, 0.9, 1.3)) * 1.1;
          float glint = pow(max(0.0, sin(ph)), 16.0);
          vA = glint * smoothstep(0.8, 2.0, px) * (1.0 - smoothstep(10.0, 25.0, dist));
          if (vA < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          // a bright core with a faint four-point star
          float core = 1.0 - smoothstep(0.0, 0.16, length(q));
          float star = max(0.0, 1.0 - abs(q.x) * 10.0) * max(0.0, 1.0 - abs(q.y) * 2.4) + max(0.0, 1.0 - abs(q.y) * 10.0) * max(0.0, 1.0 - abs(q.x) * 2.4);
          float a = (core + star * 0.45) * vA;
          if (a < 0.01) discard;
          // brighter than the snow it sits on (the scene is HDR): the bloom gives it a little halo
          gl_FragColor = vec4(vec3(0.9, 0.95, 1.0) * 5.0, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, mat);
    pts.name = 'SnowGlitter';
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    pts.layers.set(1);
    const size = new THREE.Vector2();
    pts.onBeforeRender = (renderer, scene, camera) => {
      const u = mat.uniforms;
      u.uTime.value = performance.now() / 1000;
      u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      u.uScale.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov ?? 50) / 2));
    };
    this.glitter = pts;
    this.group.add(pts);
  }

  /** The groomed bed: packed snow a shade glossier, and the tracks of earlier sleds. */
  buildBed() {
    const W = 256;
    const H = 1024;
    const half = RUN.bed + 0.25;
    const pxPerM = W / (2 * half);
    const cv = makeCanvas(W, H);
    const c = cv.getContext('2d');
    const hc = makeCanvas(W, H);
    const hg = hc.getContext('2d');
    hg.fillStyle = '#808080';
    hg.fillRect(0, 0, W, H);
    // packed snow, fading out toward the banks
    const g = c.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(206,218,242,0)');
    g.addColorStop(0.14, 'rgba(206,218,242,0.34)');
    g.addColorStop(0.86, 'rgba(206,218,242,0.34)');
    g.addColorStop(1, 'rgba(206,218,242,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // tracks: pairs of runner grooves 0.4 m apart, wandering gently; the texture repeats every 12 m
    const rng = new RNG(77);
    for (let t = 0; t < 4; t++) {
      const cx = [-0.9, -0.25, 0.3, 1.0][t] + rng.float(-0.12, 0.12);
      const amp = rng.float(0.03, 0.09);
      const f = 1;
      const ph = rng.float(0, P * 2);
      const strength = rng.float(0.35, 0.7);
      for (const side of [-0.2, 0.2]) {
        for (const [ctx2, col, lw] of [
          [c, `rgba(150,170,212,${0.42 * strength})`, 2.6],
          [hg, '#383838', 2.4],
        ]) {
          ctx2.strokeStyle = col;
          ctx2.lineWidth = lw;
          ctx2.beginPath();
          for (let y = 0; y <= H; y += 8) {
            const x = (cx + side + amp * Math.sin((y / H) * P * 2 * f + ph)) * pxPerM + W / 2;
            if (y === 0) ctx2.moveTo(x, y);
            else ctx2.lineTo(x, y);
          }
          ctx2.stroke();
        }
      }
    }
    const map = canvasTexture(cv, { anisotropy: 8 });
    const normalMap = normalFromHeight(hc, 4);
    map.wrapS = normalMap.wrapS = THREE.ClampToEdgeWrapping;
    const mat = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      transparent: true,
      depthWrite: false,
      roughness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -4,
    });
    const ss = [];
    for (let s = -1; s <= RUN.length + 2; s += 0.5) ss.push(s);
    const ds = [];
    for (let d = -half; d <= half + 1e-6; d += half / 9) ds.push(d);
    const pos = [];
    const uv = [];
    const p = new THREE.Vector3();
    for (const s of ss)
      for (const d of ds) {
        runToWorld(s, d, p);
        pos.push(p.x, terrainHeight(p.x, p.z) + 0.012, p.z);
        uv.push((d + half) / (2 * half), s / 12);
      }
    const idx = [];
    const nD = ds.length;
    for (let i = 0; i < ss.length - 1; i++)
      for (let j = 0; j < nD - 1; j++) {
        const a = i * nD + j;
        idx.push(a, a + 1, a + nD, a + 1, a + nD + 1, a + nD);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    mesh.name = 'Ground';
    this.group.add(mesh);
  }

  // --- fences -------------------------------------------------------------------------------------------
  buildFences() {
    const M = this.M;
    const wood = M.woodHoney;
    const post = rbox(0.13, 1.08, 0.13, 0.02);
    const cap = rbox(0.18, 0.08, 0.18, 0.035);
    const off = RUN.bed + RUN.bank + 0.35;
    this.fencePosts = { '-1': [], 1: [] };
    for (const side of [-1, 1]) {
      // the east side (left looking down) opens at the top for the footpath onto the platform
      const from = side < 0 ? -1.2 : -7.5;
      const to = RUN.slopeEnd + 7.5;
      const posts = [];
      for (let s = from; s <= to + 1e-6; s += 2.5) posts.push(s);
      if (side < 0) {
        // the short stretch round the back of the platform on that side
        for (const s of [-7.5, -5.0]) posts.unshift(s);
      }
      let prev = null;
      for (const s of posts) {
        const d = side * off;
        const y = this.ground(s, d);
        const at = runToWorld(s, d);
        at.y = y;
        this.put(post, wood, m4(at.x, y + 0.5, at.z, 0, Math.atan2(runTangent(s).x, runTangent(s).y), 0));
        this.put(cap, M.snowRoof, m4(at.x, y + 1.06, at.z, 0, this.rng.float(0, 1), 0));
        this.fencePosts[side].push({ s, d, p: at.clone() });
        // rails to the previous post (except across the footpath's gap)
        if (prev && !(side < 0 && prev.s < -2 && s > -2)) {
          for (const h of [0.46, 0.9]) this.beam(prev.p.clone().setY(prev.p.y + h), at.clone().setY(y + h), 0.06, 0.1, wood, 0.012);
          // snow along the top rail, and fairy lights hung just under it
          this.beam(prev.p.clone().setY(prev.p.y + 0.97), at.clone().setY(y + 0.97), 0.085, 0.07, M.snowRoof, 0.03);
          const a = prev.p.clone().setY(prev.p.y + 0.87);
          const b = at.clone().setY(y + 0.87);
          this.ctx.fairy.addStrand(sagCurve(a, b, 0.14, 7), { spacing: 0.3, colors: ['warm'], size: 0.8, intensity: 6.5, wire: true });
        }
        prev = { s, p: at.clone() };
      }
    }
  }

  // --- lamps and their light on the snow -----------------------------------------------------------
  buildLamps() {
    const off = RUN.bed + RUN.bank + 1.15;
    this.lampSpots = [];
    let side = 1;
    const spots = [];
    for (let s = 1.5; s <= RUN.length + 1; s += 7) {
      spots.push([s, side * off, side]);
      side = -side;
    }
    // one out on the open snow beside the top, by the parked sleds, and one up behind the top,
    // by the snowman
    spots.push([1.8, -7.6, -1], [-9.8, -1.8, -1]);
    for (const [s, d, sd] of spots) {
      const p = runToWorld(s, d);
      const y = this.ground(s, d);
      const r = runRight(s);
      // the lamp's arm reaches over the fence toward the run
      const yaw = Math.atan2(-r.x * sd, -r.y * sd) - P / 2;
      this.ctx.props.lamps.add(m4(p.x, y, p.z, 0, yaw, 0));
      this.lampSpots.push({ s, d: d - sd * 1.4 });
    }
    // light pools laid on the slope (a flat disc would float or sink on a hill)
    const tex = radialGlow('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 256);
    const geos = [];
    const color = new THREE.Color('#ffb36b').multiplyScalar(0.95);
    for (const { s, d } of this.lampSpots) {
      // fine enough (20 cm) to follow the curve of the banks, and close to the snow: seen low across
      // a bank's crest, a pool held well above it shows as a warm band floating over the snow
      // behind. Where the ground is hollow (the crease at the foot of each bank) the snow's own
      // coarser triangles stand above the true surface, so there the pool is lifted to stay over them
      const R = 4.8;
      const n = 48;
      const pos = [];
      const uv = [];
      const col = [];
      const c = runToWorld(s, d);
      const rc = { s: 0, d: 0 };
      const H = new Float32Array((n + 1) * (n + 1));
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) H[j * (n + 1) + i] = terrainHeight(c.x + (i / n - 0.5) * 2 * R, c.z + (j / n - 0.5) * 2 * R);
      const h = (i, j) => H[Math.min(n, Math.max(0, j)) * (n + 1) + Math.min(n, Math.max(0, i))];
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const x = c.x + (i / n - 0.5) * 2 * R;
          const z = c.z + (j / n - 0.5) * 2 * R;
          const y = h(i, j);
          const hollow = Math.max(0, (h(i + 1, j) + h(i - 1, j) + h(i, j + 1) + h(i, j - 1)) / 4 - y);
          pos.push(x, y + 0.02 + Math.min(0.06, hollow * 1.6), z);
          uv.push(i / n, j / n);
          // dimmer on the back of a bank, past its crest: seen low from the run, that snow is a thin
          // sliver in the fence's shade, and a full pool on it read as a tan stripe along the fence
          let k = 1;
          if (runCoords(x, z, rc)) {
            const back = THREE.MathUtils.smoothstep(Math.abs(rc.d), RUN.bed + 0.9, RUN.bed + RUN.bank - 0.3);
            const banks = THREE.MathUtils.smoothstep(rc.s, RUN.platform - 2.5, RUN.platform + 3);
            k = 1 - 0.65 * back * banks;
          }
          col.push(color.r * k, color.g * k, color.b * k);
        }
      const idx = [];
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      geos.push(g);
    }
    const pools = new THREE.Mesh(
      mergeGeometries(geos, false),
      new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    );
    pools.renderOrder = 2;
    pools.name = 'SledHillPools';
    this.group.add(pools);
  }

  // --- the start pavilion --------------------------------------------------------------------------
  buildStartPavilion() {
    const M = this.M;
    const s0 = 2.4;
    const half = 1.15; // along the run
    const hw = 2.2; // across
    const H = 2.5;
    const wood = M.woodHoney;
    const dark = M.woodWarm;
    this.startS = s0;
    const corner = (ds, dd, h) => {
      const p = runToWorld(s0 + ds, dd);
      return new THREE.Vector3(p.x, this.ground(s0, 0) + h, p.z);
    };
    const floorY = this.ground(s0, 0);
    // four posts with knee braces
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const base = corner(a * half, b * hw, 0);
        const p = runToWorld(s0 + a * half, b * hw);
        const gy = this.ground(s0 + a * half, b * hw);
        this.beam(new THREE.Vector3(p.x, gy - 0.1, p.z), new THREE.Vector3(p.x, floorY + H, p.z), 0.2, 0.2, wood, 0.025);
        this.put(rbox(0.26, 0.08, 0.26, 0.03), M.snowRoof, m4(p.x, gy + 0.02, p.z));
        // knee braces toward the beams
        this.beam(corner(a * half, b * hw, H - 0.62), corner(a * (half - 0.55), b * hw, H - 0.08), 0.1, 0.1, wood);
        this.beam(corner(a * half, b * hw, H - 0.62), corner(a * half, b * (hw - 0.55), H - 0.08), 0.1, 0.1, wood);
        void base;
      }
    // beams round the top
    for (const a of [-1, 1]) this.beam(corner(a * half, -hw - 0.25, H + 0.1), corner(a * half, hw + 0.25, H + 0.1), 0.18, 0.24, wood);
    for (const b of [-1, 1]) this.beam(corner(-half - 0.3, b * hw, H + 0.1), corner(half + 0.3, b * hw, H + 0.1), 0.2, 0.22, wood);
    // the gable roof: ridge along the run, slopes to either side, heavy snow on top
    const rise = 0.95;
    const eave = hw + 0.5;
    const ridgeY = H + 0.22 + rise;
    const L = 2 * half + 1.1;
    for (const b of [-1, 1]) {
      const a0 = corner(0, 0, ridgeY);
      const a1 = corner(0, b * eave, H + 0.22 - 0.12);
      const len = a0.distanceTo(a1);
      const mid = a0.clone().add(a1).multiplyScalar(0.5);
      const t = runTangent(s0);
      const yaw = Math.atan2(t.x, t.y);
      const pitch = Math.atan2(rise + 0.12, eave);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, b * pitch, 'YXZ'));
      this.put(new THREE.BoxGeometry(len, 0.1, L), dark, new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
      // the snow: a thick rounded blanket overhanging the eaves, lumpy along its edge
      const snow = rbox(len + 0.18, 0.34, L + 0.22, 0.15);
      const sp = snow.attributes.position;
      for (let i = 0; i < sp.count; i++) {
        const z = sp.getZ(i);
        const x = sp.getX(i);
        if (sp.getY(i) > 0) sp.setY(i, sp.getY(i) + 0.05 * Math.sin(z * 3.1 + x) * Math.sin(x * 2.3));
      }
      snow.computeVertexNormals();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q).multiplyScalar(0.21);
      this.put(snow, M.snowRoof, new THREE.Matrix4().compose(mid.clone().add(up), q, new THREE.Vector3(1, 1, 1)));
      // fairy lights along the eave
      const e0 = corner(-L / 2, b * (eave - 0.05), H + 0.05);
      const e1 = corner(L / 2, b * (eave - 0.05), H + 0.05);
      this.ctx.fairy.addStrand(sagCurve(e0, e1, 0.18, 14), { spacing: 0.2, colors: ['warm'], size: 0.55, intensity: 5.5 });
    }
    // gable ends (planked triangles), a wreath in the downhill one, lights up its edges
    for (const a of [-1, 1]) {
      const sA = a * (half + 0.3);
      const tri = new THREE.Shape([new THREE.Vector2(-hw - 0.2, 0), new THREE.Vector2(hw + 0.2, 0), new THREE.Vector2(0, rise + 0.1)]);
      const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: false });
      const p = runToWorld(s0 + sA, 0);
      const t = runTangent(s0);
      this.put(tg, dark, m4(p.x, floorY + H + 0.22, p.z, 0, Math.atan2(t.x, t.y) + P, 0).multiply(m4(0, 0, -0.03)));
      if (a > 0) {
        const w = corner(half + 0.36, 0, H + 0.62);
        this.ctx.props.wreaths.add(m4(w.x, w.y, w.z, 0, Math.atan2(t.x, t.y), 0, 0.62));
        const out = new THREE.Vector3(t.x, 0, t.y);
        const side = new THREE.Vector3(t.y, 0, -t.x);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * P * 2;
          const r = 0.25 + (i % 2) * 0.05;
          this.ctx.fairy.addBulb(w.clone().addScaledVector(side, Math.cos(a) * r).add(new THREE.Vector3(0, Math.sin(a) * r, 0)).addScaledVector(out, 0.09), 'warm', 0.55, 6);
        }
        for (const b of [-1, 1]) this.ctx.fairy.addStrand(sagCurve(corner(half + 0.4, b * (eave - 0.2), H + 0.2), corner(half + 0.4, 0, ridgeY + 0.08), 0.05, 10), { spacing: 0.2, colors: ['warm'], size: 0.55, intensity: 5.5 });
      }
    }
    // the Start board under the downhill beam, and lights along that beam
    const sign = boardTexture('Start', { icons: 'flake', size: 160 });
    const boardMat = new THREE.MeshStandardMaterial({ map: sign, roughness: 0.75, emissive: '#ffffff', emissiveMap: sign, emissiveIntensity: 0.42 });
    const place = this.frame(s0 + half + 0.08, 0, { ground: false }).multiply(m4(0, floorY + H - 0.3, 0));
    this.put(rbox(1.9, 0.56, 0.07, 0.02), M.woodWarm, place);
    for (const back of [false, true]) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(1.87, 0.53).translate(0, 0, 0.0355).rotateY(back ? P : 0), boardMat);
      board.applyMatrix4(place);
      this.group.add(board);
    }
    // chains from the beam
    for (const x of [-0.75, 0.75]) {
      const c0 = new THREE.Vector3(x, 0.28, 0).applyMatrix4(place);
      this.beam(c0, c0.clone().setY(floorY + H), 0.014, 0.014, M.iron, 0.004);
    }
    this.put(rbox(2.2, 0.08, 0.16, 0.035), M.snowRoof, this.frame(s0 + half + 0.08, 0, { ground: false }).multiply(m4(0, floorY + H + 0.0, 0)));
    this.ctx.fairy.addStrand(sagCurve(corner(half + 0.12, -hw, H - 0.02), corner(half + 0.12, hw, H - 0.02), 0.32, 18), { spacing: 0.2, colors: ['warm'], size: 0.55, intensity: 5.5 });
    // lanterns on iron brackets at the downhill posts
    for (const b of [-1, 1]) {
      const p = corner(half + 0.2, b * (hw + 0.32), H - 0.75);
      this.ctx.props.lanterns.add(m4(p.x, p.y, p.z, 0, 0, 0, 0.95));
      this.beam(corner(half, b * hw, H - 0.38), corner(half + 0.2, b * (hw + 0.32), H - 0.38), 0.035, 0.035, M.iron, 0.008);
    }
    // a ridge beam, and a lantern hanging from it on a chain: the warm light under the roof
    this.beam(corner(-half - 0.3, 0, ridgeY - 0.2), corner(half + 0.3, 0, ridgeY - 0.2), 0.16, 0.2, wood);
    const lp = corner(0.2, 0, H - 0.3);
    this.beam(lp.clone().setY(lp.y + 0.3), lp.clone().setY(floorY + ridgeY - 0.3), 0.016, 0.016, M.iron, 0.004);
    this.ctx.lighting.addPoint({ color: '#ffb066', intensity: 16, distance: 14, decay: 1.6, position: lp });
    this.ctx.props.lanterns.add(m4(lp.x, lp.y + 0.12, lp.z, 0, 0, 0, 1.1));
  }

  // --- arches -----------------------------------------------------------------------------------------
  arch(s, { text, icons = null, top = null, hw = 3.6, H = 3.2, garland = false, facing = 1, boardW = 2.6, boardH = 0.78, arched = false }) {
    const M = this.M;
    const wood = M.woodHoney;
    const y0 = this.ground(s, 0);
    for (const b of [-1, 1]) {
      const p = runToWorld(s, b * hw);
      const gy = this.ground(s, b * hw);
      this.beam(new THREE.Vector3(p.x, gy - 0.1, p.z), new THREE.Vector3(p.x, y0 + H + 0.15, p.z), 0.22, 0.22, wood, 0.03);
      this.put(rbox(0.3, 0.1, 0.3, 0.04), M.snowRoof, m4(p.x, y0 + H + 0.2, p.z));
      this.put(rbox(0.3, 0.08, 0.3, 0.035), M.snowRoof, m4(p.x, gy + 0.02, p.z));
      // a lantern on each post, facing out along the run
      const lp = runToWorld(s + 0.22 * facing, b * hw);
      this.ctx.props.lanterns.add(m4(lp.x, y0 + 2.05, lp.z, 0, 0, 0, 0.95));
    }
    const a = runToWorld(s, -hw - 0.35);
    const c = runToWorld(s, hw + 0.35);
    // everything up on the beam casts no shadow: under the low moon the beam, the board and the
    // garland threw long hard bars across the run that read as trenches (the posts still do)
    this.noShadow = true;
    this.beam(new THREE.Vector3(a.x, y0 + H, a.z), new THREE.Vector3(c.x, y0 + H, c.z), 0.22, 0.26, wood);
    this.beam(new THREE.Vector3(a.x, y0 + H + 0.16, a.z), new THREE.Vector3(c.x, y0 + H + 0.16, c.z), 0.12, 0.3, M.snowRoof, 0.05);
    // the board, standing on the beam (or hanging under it)
    const tex = boardTexture(text, { icons, top, size: arched ? 150 : 160, h: arched ? 380 : 300 });
    // lit from within a little, so the cream lettering stays warm and readable at night
    const boardMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, emissive: '#ffe2b8', emissiveMap: tex, emissiveIntensity: 0.8 });
    const yaw = facing > 0 ? 0 : P;
    const place = this.frame(s, 0, { ground: false, ry: yaw }).multiply(m4(0, y0 + H + 0.12, 0));
    let slab;
    let face;
    if (arched) {
      // a board with a rounded top: a slab of wood with real thickness, the painted face on its front
      const w = boardW / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-w, 0);
      shape.lineTo(w, 0);
      shape.lineTo(w, boardH * 0.62);
      shape.quadraticCurveTo(w * 0.55, boardH * 1.05, 0, boardH * 1.08);
      shape.quadraticCurveTo(-w * 0.55, boardH * 1.05, -w, boardH * 0.62);
      shape.closePath();
      slab = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }).translate(0, 0, -0.045);
      face = new THREE.ShapeGeometry(shape, 24);
      const pos = face.attributes.position;
      const uv = face.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / boardW + 0.5, pos.getY(i) / (boardH * 1.08));
      face.translate(0, 0, 0.0615);
    } else {
      slab = rbox(boardW, boardH, 0.08, 0.02).translate(0, boardH / 2, 0);
      face = new THREE.PlaneGeometry(boardW - 0.03, boardH - 0.03).translate(0, boardH / 2, 0.0405);
    }
    this.put(slab, M.woodWarm, place);
    // the painted face on both sides, reading the right way round from either
    for (const back of [false, true]) {
      const g = face.clone();
      if (back) g.applyMatrix4(new THREE.Matrix4().makeRotationY(P));
      const board = new THREE.Mesh(g, boardMat);
      board.applyMatrix4(place);
      this.group.add(board);
    }
    // iron brackets holding the post lanterns
    for (const b of [-1, 1]) {
      const p0 = runToWorld(s, b * hw);
      const p1 = runToWorld(s + 0.22 * facing, b * hw);
      this.beam(new THREE.Vector3(p0.x, y0 + 2.42, p0.z), new THREE.Vector3(p1.x, y0 + 2.42, p1.z), 0.035, 0.035, M.iron, 0.008);
    }
    // snow on the board's top
    if (arched) {
      // a roll of snow lying along the rounded top, from shoulder to shoulder
      const w = boardW / 2;
      const top = new THREE.CurvePath();
      top.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-w, boardH * 0.62, 0), new THREE.Vector3(-w * 0.55, boardH * 1.05, 0), new THREE.Vector3(0, boardH * 1.08, 0)));
      top.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, boardH * 1.08, 0), new THREE.Vector3(w * 0.55, boardH * 1.05, 0), new THREE.Vector3(w, boardH * 0.62, 0)));
      const roll = new THREE.TubeGeometry(top, 48, 0.06, 10, false).scale(1, 1, 1.35).translate(0, 0.045, 0);
      this.put(roll, M.snowRoof, place);
      for (const sg of [-1, 1]) this.put(new THREE.SphereGeometry(0.06, 10, 8).scale(1, 1, 1.35), M.snowRoof, place.clone().multiply(m4(sg * w, boardH * 0.62 + 0.045, 0)));
    }
    else this.put(rbox(boardW + 0.1, 0.09, 0.16, 0.04), M.snowRoof, this.frame(s, 0, { ground: false }).multiply(m4(0, y0 + H + 0.12 + boardH + 0.03, 0)));
    // fairy lights along the beam
    this.ctx.fairy.addStrand(
      sagCurve(new THREE.Vector3(a.x, y0 + H - 0.14, a.z), new THREE.Vector3(c.x, y0 + H - 0.14, c.z), 0.3, 18),
      { spacing: 0.2, colors: ['warm'], size: 0.55, intensity: 5.5 }
    );
    if (garland) {
      // a fir garland swagged along the beam, with red bows at the posts and the middle
      const g0 = new THREE.Vector3(a.x, y0 + H - 0.05, a.z);
      const g1 = new THREE.Vector3(c.x, y0 + H - 0.05, c.z);
      const curve = new THREE.CatmullRomCurve3(sagCurve(g0, g1, 0.45, 16));
      this.put(new THREE.TubeGeometry(curve, 64, 0.1, 8), M.needles, new THREE.Matrix4());
      // fullness: clumps of fir all along it, every few centimetres, turned every which way
      const clump = new THREE.IcosahedronGeometry(0.13, 0).scale(1.25, 0.8, 0.9);
      const n = Math.round(curve.getLength() / 0.09);
      for (let i = 0; i <= n; i++) {
        const p = curve.getPointAt(i / n);
        const r = this.rng;
        p.add(new THREE.Vector3(r.float(-0.05, 0.05), r.float(-0.06, 0.04), r.float(-0.05, 0.05)));
        this.put(clump, M.needles, m4(p.x, p.y, p.z, r.float(0, P), r.float(0, P), r.float(0, P), r.float(0.75, 1.15)));
      }
      // warm bulbs wound through it
      const lit = [];
      for (let i = 0; i <= 60; i++) {
        const p = curve.getPointAt(i / 60);
        lit.push(p.add(new THREE.Vector3(0, 0.1 * Math.sin(i * 1.7), 0)).addScaledVector(this.frameNormal(s, facing), 0.13 + 0.03 * Math.cos(i * 1.7)));
      }
      this.ctx.fairy.addStrand(lit, { spacing: 0.17, colors: ['warm'], size: 0.6, intensity: 6, wire: false });
      for (const k of [0, 0.5, 1]) this.bow(curve.getPointAt(k), s, facing, k === 0.5 ? 1.25 : 1);
    }
    this.noShadow = false;
  }

  /** Which way an arch at s faces (its front: up the run for facing -1, down it for +1). */
  frameNormal(s, facing) {
    const t = runTangent(s);
    return new THREE.Vector3(t.x * facing, 0, t.y * facing);
  }

  /** A red ribbon bow: two loops, a knot and two tails with notched ends, facing out from an
   *  arch at s, about 45 cm wide (times `size`). */
  bow(at, s, facing, size = 1) {
    const M = this.M;
    const t = runTangent(s);
    const yaw = Math.atan2(t.x, t.y) + (facing > 0 ? 0 : P);
    const base = new THREE.Matrix4().compose(at.clone().add(this.frameNormal(s, facing).multiplyScalar(0.16)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(size, size, size));
    const loop = new THREE.TorusGeometry(0.1, 0.034, 8, 20).scale(1.15, 0.72, 0.55);
    for (const sg of [-1, 1]) this.put(loop, M.ribbon, base.clone().multiply(m4(sg * 0.115, 0.03, 0, 0, 0, sg * 0.35)));
    this.put(new THREE.SphereGeometry(0.05, 12, 8).scale(1, 1.1, 0.8), M.ribbon, base.clone().multiply(m4(0, 0.02, 0.01)));
    for (const sg of [-1, 1]) {
      const tail = new THREE.Shape([new THREE.Vector2(-0.032, 0), new THREE.Vector2(0.032, 0), new THREE.Vector2(0.042, -0.3), new THREE.Vector2(0, -0.26), new THREE.Vector2(-0.04, -0.31)]);
      const g = new THREE.ExtrudeGeometry(tail, { depth: 0.012, bevelEnabled: false });
      this.put(g, M.ribbon, base.clone().multiply(m4(sg * 0.03, 0.0, -0.01, 0.15, 0, sg * 0.32)));
    }
  }

  buildFinishArch() {
    this.finishS = RUN.slopeEnd - 1.0;
    this.arch(this.finishS, { text: 'Finish', icons: 'flag', hw: 3.6, H: 3.0, facing: -1, boardW: 2.9, boardH: 0.86, garland: true });
  }

  buildEntranceArch() {
    this.entranceS = RUN.length + 3.2;
    this.arch(this.entranceS, { text: 'Sledding Hill', top: 'sled', hw: 3.9, H: 3.0, garland: true, facing: 1, boardW: 3.6, boardH: 1.15, arched: true });
  }

  // --- sleds ------------------------------------------------------------------------------------------------
  buildSleds() {
    // the one she rides, waiting under the pavilion, pointing down the hill
    this.sled = buildSled('red');
    this.sled.name = 'RideSled';
    this.group.add(this.sled);
    this.parkSled(this.sled, this.startS, 0, 0);
    this.sledHome = { s: this.startS, d: 0 };
    // more sleds, parked: two out on the snow beside the top, two by the bottom arch. At 27 cm they sit under the
    // collision map's band (0.3-1.9 m), so each carries an unseen block reaching up into it, on a
    // layer only the map's camera draws: she walks round them rather than through them
    const proxyGeo = new THREE.BoxGeometry(0.5, 0.4, 1.05).translate(0, 0.35, -0.03);
    const proxyMat = new THREE.MeshBasicMaterial();
    for (const [s, d, yaw, paint] of [
      // (the top two sit out on the footpath's side, not behind her as she waits on the sled)
      [-0.4, -7.3, 0.7, 'green'],
      [3.4, -6.4, -0.3, 'blue'], // on the flat beside the platform (behind it the hill rises at 20°)
      [RUN.length + 1.6, -4.9, 1.2, 'green'],
      [RUN.length + 0.4, 5.0, -1.4, 'red'],
    ]) {
      const sl = buildSled(paint);
      const proxy = new THREE.Mesh(proxyGeo, proxyMat);
      proxy.name = 'SledCollision';
      proxy.layers.set(31);
      sl.add(proxy);
      this.group.add(sl);
      this.parkSled(sl, s, d, yaw);
    }
  }

  /** Stand a sled on the snow at (s, d), turned `yaw` from straight down the hill, settled on the
   *  slope (its pitch and roll follow the ground under its runners). */
  parkSled(sled, s, d, yaw) {
    const p = runToWorld(s, d);
    const t = runTangent(s);
    const heading = Math.atan2(t.x, t.y) + yaw;
    const f = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const l = new THREE.Vector3(f.z, 0, -f.x);
    const h = (dx, dz) => terrainHeight(p.x + dx, p.z + dz);
    const front = h(f.x * 0.45, f.z * 0.45);
    const back = h(-f.x * 0.45, -f.z * 0.45);
    const left = h(l.x * 0.2, l.z * 0.2);
    const right = h(-l.x * 0.2, -l.z * 0.2);
    sled.position.set(p.x, (front + back + left + right) / 4 - 0.005, p.z);
    sled.rotation.set(-Math.atan2(front - back, 0.9), heading, Math.atan2(left - right, 0.4), 'YXZ');
    sled.updateMatrixWorld(true);
  }

  // --- dressing ----------------------------------------------------------------------------------------
  buildDressing() {
    const props = this.ctx.props;
    const decor = this.ctx.decor;
    // benches: one at the top beside the platform, two at the bottom facing the run
    for (const [s, d, turn] of [
      [-4.2, -4.0, P / 2],
      [RUN.length - 3, -6.4, P / 2],
      [RUN.length - 7, 6.6, -P / 2],
    ]) {
      const p = runToWorld(s, d);
      const t = runTangent(s);
      props.benches.add(m4(p.x, terrainHeight(p.x, p.z), p.z, 0, Math.atan2(t.x, t.y) + turn, 0));
    }
    // decorated firs at the top and by the arches
    for (const [s, d, h] of [
      [-6.5, -6.0, 3.4],
      [-6.0, 6.2, 3.0],
      [3.5, 7.4, 2.8],
      [6.5, -7.6, 3.2],
      [9.0, 8.2, 3.6],
      [21, -8.0, 3.0],
      [33, 8.0, 3.2],
      [44, -7.8, 2.8],
      [this.finishS + 0.5, 6.6, 2.6],
      [RUN.length + 4.5, -6.8, 3.2],
      [RUN.length + 5.5, 6.9, 2.8],
      // out on the open snow beside the top
      [-7.5, -10.2, 3.2],
      [4.8, -10.8, 2.6],
    ]) {
      const p = runToWorld(s, d);
      decor?.addSmallTree(p.x, p.z, h, { colors: ['warm', 'gold', 'red'], snug: true });
    }
    // a snowman up behind the top, looking down the run
    if (decor?.snowman) {
      const sm = decor.snowman();
      const p = runToWorld(-10.6, -4.0);
      const look = runToWorld(4, -1);
      sm.position.set(p.x, terrainHeight(p.x, p.z) - 0.04, p.z);
      sm.rotation.y = Math.atan2(look.x - p.x, look.z - p.z);
      sm.scale.setScalar(0.82);
      sm.traverse((o) => {
        o.castShadow = true;
        o.receiveShadow = true;
      });
      this.group.add(sm);
    }
    // warm light at the bottom, from the arch's lanterns
    const bp = runToWorld(this.entranceS - 1.2, 0);
    this.ctx.lighting.addPoint({ color: '#ffb066', intensity: 12, distance: 13, decay: 1.6, position: new THREE.Vector3(bp.x, this.ground(this.entranceS, 0) + 2.6, bp.z) });
  }

  // --- for the ride -------------------------------------------------------------------------------------
  /** Where to stand to get on: beside the sled, on its left. */
  mountSpot() {
    const p = runToWorld(this.sledHome.s, this.sledHome.d - 0.85);
    return new THREE.Vector3(p.x, terrainHeight(p.x, p.z), p.z);
  }

  /** Back to its place under the pavilion. */
  resetSled() {
    this.parkSled(this.sled, this.sledHome.s, this.sledHome.d, 0);
    this.sled.userData.rope.visible = true;
    this.sledAtTop = true;
  }
}

export { SLED };
