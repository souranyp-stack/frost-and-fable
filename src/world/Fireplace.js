// Fireplace plaza: a flagstone circle with a stone fire pit, stacked logs, animated
// shader flames, a glowing ember bed, rising sparks, flickering firelight, benches,
// lanterns and a few cosy touches (firewood, a sled of presents).
import * as THREE from 'three';
import { FIRE_PLAZA } from './layout.js';
import { RNG } from '../utils/random.js';
import { flagstones, radialGlow } from '../utils/textures.js';
import { m4, mergeParts, roundedBox, box, batchByMaterial } from '../utils/geometry.js';
import { addPresentPile } from './Props.js';

const P = Math.PI;

export const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform float uIntensity;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0; float a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; }
    return s;
  }
  void main() {
    vec2 uv = vUv;
    float t = uTime * 1.6 + uSeed * 10.0;
    // rising turbulence, sheared sideways a little
    vec2 q = vec2(uv.x * 2.6 + sin(uv.y * 3.0 + t * 0.7) * 0.18, uv.y * 2.0 - t);
    float n = fbm(q + uSeed * 3.1);
    float n2 = fbm(q * 1.9 + vec2(4.0, -t * 0.4));
    float x = (uv.x - 0.5) * 2.0;
    // teardrop envelope narrowing toward the top
    float width = mix(0.95, 0.05, pow(uv.y, 0.85));
    float shape = 1.0 - smoothstep(width * 0.55, width, abs(x + (n2 - 0.5) * 0.35 * uv.y));
    float base = smoothstep(0.0, 0.08, uv.y);
    float f = shape * base * (n * 1.35 + 0.25 - uv.y * 0.85);
    f = clamp(f * 1.7, 0.0, 1.0);
    vec3 col = mix(vec3(0.6, 0.05, 0.0), vec3(1.0, 0.35, 0.02), smoothstep(0.05, 0.35, f));
    col = mix(col, vec3(1.0, 0.75, 0.25), smoothstep(0.35, 0.7, f));
    col = mix(col, vec3(1.0, 0.97, 0.85), smoothstep(0.72, 1.0, f));
    float alpha = smoothstep(0.02, 0.25, f);
    gl_FragColor = vec4(col * uIntensity * alpha, alpha);
  }
`;

const EMBER_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    float n = noise(vUv * 14.0 + vec2(uTime * 0.3, -uTime * 0.2)) * 0.6 + noise(vUv * 40.0 - uTime * 0.5) * 0.4;
    float cracks = smoothstep(0.45, 0.75, n);
    float pulse = 0.75 + 0.25 * sin(uTime * 3.0 + n * 12.0);
    float heat = (1.0 - smoothstep(0.2, 1.0, r)) * pulse;
    vec3 ash = vec3(0.05, 0.035, 0.03);
    vec3 glow = mix(vec3(1.6, 0.25, 0.02), vec3(4.0, 1.4, 0.2), cracks);
    vec3 col = mix(ash, glow, cracks * heat + heat * 0.25);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class Fireplace {
  constructor(ctx) {
    this.ctx = ctx;
    const M = ctx.materials;
    const { x, z, radius } = FIRE_PLAZA;
    this.center = new THREE.Vector3(x, 0, z);
    this.group = new THREE.Group();
    this.group.name = 'Fireplace';
    this.group.position.copy(this.center);
    this.rng = new RNG(66);
    this.flames = [];
    this.uTime = { value: 0 };

    const statics = new THREE.Group();
    this.createPlaza(statics, M, radius);
    this.createPit(statics, M);
    this.createLogs(statics, M);
    this.createSeating(M, radius);
    this.createDetails(statics, M, radius);
    statics.updateMatrixWorld(true);
    this.group.add(batchByMaterial(statics));
    this.createFire();

    ctx.scene.add(this.group);

    // firelight: a strong warm key that flickers, plus a soft fill for the plaza
    this.light = ctx.lighting.addPoint({ color: '#ff8a3a', intensity: 95, distance: 34, position: new THREE.Vector3(x, 1.6, z), flicker: 0.22 });
    ctx.lighting.addPoint({ color: '#ff6a24', intensity: 18, distance: 14, position: new THREE.Vector3(x, 0.5, z), flicker: 0.35 });
    ctx.pools.add(x, z, 11, '#ff7a2c', 0.65);
    ctx.pools.add(x, z, 5, '#ffb070', 0.6);
    ctx.particles.addEmbers(new THREE.Vector3(x, 0.55, z), { count: 140, radius: 0.55 });
    ctx.particles.addSmoke(new THREE.Vector3(x, 2.4, z), { count: 18, size: 1.4, rate: 0.2 });
  }

  createPlaza(g, M, radius) {
    const fs = flagstones();
    const mat = new THREE.MeshStandardMaterial({ map: fs.map, normalMap: fs.normalMap, roughness: 0.8, color: '#d4d8e2' });
    fs.map.repeat.set(5, 5);
    fs.normalMap.repeat.set(5, 5);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 64).rotateX(-P / 2), mat);
    disc.position.y = 0.03;
    disc.receiveShadow = true;
    disc.userData.noShadow = true;
    g.add(disc);
    // low snow rim around the plaza
    const rim = new THREE.TorusGeometry(radius + 0.15, 0.32, 8, 72).rotateX(P / 2);
    rim.scale(1, 0.45, 1);
    g.add(new THREE.Mesh(rim, M.snow));
  }

  createPit(g, M) {
    const rocks = [];
    const ring = (r, n, y, s) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * P * 2 + this.rng.float(-0.05, 0.05);
        const geo = new THREE.IcosahedronGeometry(s * this.rng.float(0.85, 1.15), 1);
        const p = geo.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const v = new THREE.Vector3().fromBufferAttribute(p, k);
          v.multiplyScalar(1 + this.rng.float(-0.12, 0.12));
          p.setXYZ(k, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        rocks.push({ geometry: geo, matrix: m4(Math.cos(a) * r, y, Math.sin(a) * r, this.rng.float(0, 3), this.rng.float(0, 3), 0, 1.15, 0.75, 1) });
      }
    };
    ring(1.35, 18, 0.18, 0.26);
    ring(1.3, 15, 0.42, 0.22);
    g.add(new THREE.Mesh(mergeParts(rocks), M.rock));
    // snow on the outer rocks
    const caps = [];
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * P * 2 + 0.1;
      caps.push({ geometry: new THREE.SphereGeometry(0.15, 8, 5), matrix: m4(Math.cos(a) * 1.42, 0.55, Math.sin(a) * 1.42, 0, 0, 0, 1, 0.35, 1) });
    }
    g.add(new THREE.Mesh(mergeParts(caps), M.snow));
    // ember bed
    this.emberMat = new THREE.ShaderMaterial({ uniforms: { uTime: this.uTime }, vertexShader: FLAME_VERT, fragmentShader: EMBER_FRAG });
    const bed = new THREE.Mesh(new THREE.CircleGeometry(1.15, 40).rotateX(-P / 2), this.emberMat);
    bed.position.y = 0.2;
    bed.userData.noBatch = true;
    bed.userData.noShadow = true;
    g.add(bed);
  }

  createLogs(g, M) {
    const logs = [];
    const charred = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * P * 2;
      const len = this.rng.float(1.2, 1.5);
      const tilt = 0.62;
      const geo = new THREE.CylinderGeometry(0.09, 0.12, len, 8);
      // teepee: lean inwards
      const cx = Math.cos(a) * 0.36;
      const cz = Math.sin(a) * 0.36;
      const mtx = new THREE.Matrix4().makeTranslation(cx, 0.2 + (Math.cos(tilt) * len) / 2, cz);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), tilt);
      mtx.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
      logs.push({ geometry: geo, matrix: mtx });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * P * 2 + 0.5;
      charred.push({ geometry: new THREE.CylinderGeometry(0.11, 0.11, 1.4, 8), matrix: m4(Math.cos(a) * 0.45, 0.28, Math.sin(a) * 0.45, P / 2, 0, a + P / 2) });
    }
    g.add(new THREE.Mesh(mergeParts(logs), M.bark));
    g.add(new THREE.Mesh(mergeParts(charred), M.charcoal));
  }

  createFire() {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const configs = [
      { s: [1.5, 2.3], off: [0, 0], seed: 0.1, i: 1.5 },
      { s: [1.1, 1.8], off: [0.25, 0.1], seed: 0.47, i: 1.35 },
      { s: [1.0, 1.6], off: [-0.25, -0.05], seed: 0.83, i: 1.35 },
      { s: [0.8, 2.6], off: [0.05, -0.2], seed: 0.31, i: 1.2 },
      { s: [0.7, 1.2], off: [0, 0.22], seed: 0.66, i: 2.0 },
    ];
    for (const c of configs) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: this.uTime, uSeed: { value: c.seed }, uIntensity: { value: c.i } },
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(c.s[0], c.s[1], 1);
      m.position.set(c.off[0], 0.25, c.off[1]);
      m.renderOrder = 6;
      this.group.add(m);
      this.flames.push(m);
    }
    // soft halo to fake light scattering in the smoky air
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialGlow('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: new THREE.Color(0.9, 0.35, 0.08), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 })
    );
    glow.scale.set(5.5, 5.5, 1);
    glow.position.y = 1.1;
    this.group.add(glow);
  }

  createSeating(M, radius) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * P * 2 + P / n;
      const r = 3.6;
      const x = this.center.x + Math.cos(a) * r;
      const z = this.center.z + Math.sin(a) * r;
      // bench faces the fire
      this.ctx.props.benches.add(m4(x, 0.03, z, 0, Math.atan2(-Math.cos(a), -Math.sin(a)), 0));
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * P * 2;
      const x = this.center.x + Math.cos(a) * (radius - 0.5);
      const z = this.center.z + Math.sin(a) * (radius - 0.5);
      this.ctx.props.lanterns.add(m4(x, 1.1, z, 0, a, 0, 1.1));
      this.ctx.pools.add(x, z, 2.2, '#ffb36b', 0.4);
      this.posts = this.posts || [];
      this.posts.push({ geometry: box(0.14, 1.1, 0.14, 1), matrix: m4(Math.cos(a) * (radius - 0.5), 0.55, Math.sin(a) * (radius - 0.5)) });
    }
  }

  createDetails(g, M, radius) {
    g.add(new THREE.Mesh(mergeParts(this.posts), M.woodDark));
    // stacked firewood with snow on top
    const logs = [];
    const wx = -radius + 0.3;
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 6 - row; i++) {
        logs.push({ geometry: new THREE.CylinderGeometry(0.13, 0.13, 1.2, 8), matrix: m4(wx, 0.16 + row * 0.24, -2.2 + i * 0.27 + row * 0.13, 0, 0, P / 2) });
      }
    }
    const pile = new THREE.Mesh(mergeParts(logs), M.bark);
    pile.rotation.y = 0.0;
    g.add(pile);
    const snowTop = new THREE.Mesh(roundedBox(1.3, 0.15, 1.2, 0.06), M.snow);
    snowTop.position.set(wx, 1.06, -1.53);
    g.add(snowTop);
    // wooden sled with presents
    const sled = new THREE.Group();
    sled.add(new THREE.Mesh(box(1.5, 0.08, 0.7, 1), M.woodRed));
    sled.children[0].position.y = 0.35;
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push(new THREE.Vector3(-0.85 + t * 1.7, 0.05, s * 0.3));
      }
      pts.push(new THREE.Vector3(0.95, 0.2, s * 0.3), new THREE.Vector3(0.9, 0.42, s * 0.3));
      const runner = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.03, 6), M.brass);
      sled.add(runner);
      for (const x of [-0.5, 0.4]) {
        const leg = new THREE.Mesh(box(0.06, 0.3, 0.06, 1), M.iron);
        leg.position.set(x, 0.2, s * 0.3);
        sled.add(leg);
      }
    }
    sled.position.set(radius - 1.4, 0.03, 2.0);
    sled.rotation.y = -0.7;
    g.add(sled);
    const sp = new THREE.Vector3(radius - 1.4, 0, 2.0).add(this.center);
    addPresentPile(this.ctx.props, this.rng, sp.x, 0.43, sp.z, { count: 3, spread: 0.25, scale: 0.6 });
    // small decorated trees at the plaza edge
    for (const [a, h] of [[P * 0.95, 3.2], [P * 1.55, 2.6]]) {
      const p = new THREE.Vector3(Math.cos(a) * (radius + 1.8), 0, Math.sin(a) * (radius + 1.8)).add(this.center);
      this.ctx.decor.addSmallTree(p.x, p.z, h, { colors: ['warm', 'red', 'gold'] });
    }
  }

  update(dt, t, camera) {
    this.uTime.value = t;
    // cylindrical billboards: flames always turn toward the camera
    const dx = camera.position.x - this.center.x;
    const dz = camera.position.z - this.center.z;
    const ang = Math.atan2(dx, dz);
    this.flames.forEach((f, i) => {
      f.rotation.y = ang + (i - 2) * 0.35;
      const s = 1 + Math.sin(t * 7 + i) * 0.04 + Math.sin(t * 13 + i * 2) * 0.03;
      f.scale.y = f.userData.baseY ? f.userData.baseY * s : (f.userData.baseY = f.scale.y);
    });
  }
}
