// Boot prints in the snow. Each heel strike ('footstep' event from the WalkingController)
// presses a print where that boot actually is, turned the way she faces, left and right
// mirrored. Prints fade out over about 25 s, never appear on the ice or on the paved fire plaza,
// and come from a fixed pool of instances: one draw call, no allocation while walking.
// Each step also kicks up a little snow, and a landing a small puff.
import * as THREE from 'three';
import { RINK } from '../world/layout.js';
import { skateEvents } from './SkateEvents.js';

const POOL = 240;
const LIFE = 26; // seconds

function printTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 64, 128);
  // a boot: rounded toe box and a separate heel, soft edges
  x.filter = 'blur(3px)';
  x.fillStyle = '#fff';
  x.beginPath();
  x.ellipse(32, 40, 21, 34, 0, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.ellipse(32, 100, 17, 18, 0, 0, Math.PI * 2);
  x.fill();
  x.filter = 'none';
  // tread lines
  x.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 6; i++) x.fillRect(14, 16 + i * 9, 36, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export class FootprintSystem {
  constructor(ctx, collision, fx) {
    this.ctx = ctx;
    this.collision = collision;
    this.fx = fx;
    this.time = 0;
    this.next = 0;
    this.count = 0;
    const geo = new THREE.PlaneGeometry(0.11, 0.22).rotateX(-Math.PI / 2);
    this.birth = new Float32Array(POOL).fill(-1e6);
    geo.setAttribute('aBirth', new THREE.InstancedBufferAttribute(this.birth, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { tPrint: { value: printTexture() }, uTime: { value: 0 }, uLife: { value: LIFE } },
      vertexShader: /* glsl */ `
        attribute float aBirth;
        uniform float uTime;
        uniform float uLife;
        varying vec2 vUv;
        varying float vA;
        void main() {
          vUv = uv;
          float age = uTime - aBirth;
          vA = (1.0 - smoothstep(uLife * 0.55, uLife, age)) * step(0.0, age);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tPrint;
        varying vec2 vUv;
        varying float vA;
        void main() {
          float m = texture2D(tPrint, vUv).r * vA;
          if (m < 0.01) discard;
          // pressed snow: a little darker and bluer than fresh snow
          gl_FragColor = vec4(0.36, 0.45, 0.62, m * 0.42);
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, POOL);
    this.mesh.name = 'Footprints';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.layers.set(1);
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < POOL; i++) this.mesh.setMatrixAt(i, hide);
    ctx.scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    skateEvents.on('footstep', (e) => this.step(e.detail));
    skateEvents.on('jump-land', (e) => {
      if (e.detail.surface === 'snow') this.landing(e.detail);
    });
  }

  onSnow(x, z) {
    const { a, b, n } = RINK;
    if (Math.pow(Math.abs(x) / (a + 0.4), n) + Math.pow(Math.abs(z) / (b + 0.4), n) < 1) return false; // ice and boards
    return !this.collision.onPlaza(x, z);
  }

  step({ skater, side, strength = 0.5 }) {
    if (this.enabled === false || skater.footwear !== 'boots' || skater.air > 0.02) return;
    const b = skater.blades[side === 'left' ? 'l' : 'r'];
    const p = this._p.addVectors(b.toe, b.heel).multiplyScalar(0.5);
    if (!this.onSnow(p.x, p.z)) return;
    const y = this.collision.groundHeight(p.x, p.z) + 0.012;
    // the print points the way the boot does
    const yaw = Math.atan2(b.toe.x - b.heel.x, b.toe.z - b.heel.z);
    this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    this._s.set(side === 'left' ? -1 : 1, 1, 1);
    this._m.compose(p.set(p.x, y, p.z), this._q, this._s);
    const i = this.next;
    this.next = (this.next + 1) % POOL;
    this.mesh.setMatrixAt(i, this._m);
    this.birth[i] = this.time;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.geometry.attributes.aBirth.needsUpdate = true;
    this.count++;
    // a little snow kicked up behind the boot
    const f = skater.forward(new THREE.Vector3()).multiplyScalar(-1);
    this.fx?.snowKick(p, y, f, Math.round(2 + 4 * strength));
  }

  landing({ skater }) {
    const p = skater.position;
    const y = this.collision.groundHeight(p.x, p.z);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.fx?.snowKick(p, y, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 2);
    }
    skater.blades && ['left', 'right'].forEach((side) => this.step({ skater, side, strength: 0 }));
  }

  update(dt, t) {
    this.time = t;
    this.mesh.material.uniforms.uTime.value = t;
  }
}
