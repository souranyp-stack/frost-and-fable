// Small golden sparkle bursts for moments worth marking: finding a surprise, opening a present,
// picking up the hot chocolate, an ornament lifting off the tree, a wish. One pooled, additive
// Points draw; each burst is a puff of glints that drift up and twinkle out in about a second.
import * as THREE from 'three';
import { skateEvents } from './SkateEvents.js';

const N = 360;

export class Sparkles {
  constructor(ctx) {
    this.ctx = ctx;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.life = new Float32Array(N);
    this.max = new Float32Array(N);
    this.alpha = new Float32Array(N);
    this.size = new Float32Array(N);
    this.col = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uScale: { value: 600 } },
        vertexShader: /* glsl */ `
          attribute float aAlpha; attribute float aSize; attribute vec3 aColor;
          uniform float uScale; varying float vA; varying vec3 vC;
          void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = aSize * uScale / -mv.z; vA = aAlpha; vC = aColor; }`,
        fragmentShader: /* glsl */ `
          varying float vA; varying vec3 vC;
          void main() { vec2 q = gl_PointCoord - 0.5; float d = length(q);
            // a soft dot with a faint four-point glint
            float star = max(0.0, 1.0 - abs(q.x) * 9.0) * max(0.0, 1.0 - abs(q.y) * 2.2) + max(0.0, 1.0 - abs(q.y) * 9.0) * max(0.0, 1.0 - abs(q.x) * 2.2);
            float a = ((1.0 - smoothstep(0.0, 0.32, d)) + star * 0.6) * vA;
            if (a < 0.01) discard;
            gl_FragColor = vec4(vC * a, a); }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    this.points.layers.set(1);
    this.points.name = 'Sparkles';
    ctx.scene.add(this.points);
    this.next = 0;
    const at = (d, dy = 1.0) => (d.position ? d.position.clone() : d.skater?.position?.clone().add(new THREE.Vector3(0, dy, 0)));
    skateEvents.on('collect', (e) => this.burst(e.detail.skater.position.clone().add(new THREE.Vector3(0, 1.1, 0)), { count: 34, spread: 0.35, delay: 0.55 }));
    skateEvents.on('gift', (e) => e.detail.open && this.burst(at(e.detail), { count: 46, spread: 0.18, up: 1.1, delay: 0.3 }));
    skateEvents.on('cocoa', (e) => e.detail.phase === 'up' && this.burst(at(e.detail).add(new THREE.Vector3(0, 0.15, 0)), { count: 16, spread: 0.08, up: 0.5, warm: true }));
    skateEvents.on('ornament', (e) => this.burst(at(e.detail), { count: 22, spread: 0.12, up: 0.35 }));
    skateEvents.on('wish', (e) => this.burst(at(e.detail, 1.2), { count: 40, spread: 0.3, up: 1.6 }));
    this.queue = [];
  }

  /** A puff of glints at `p`. */
  burst(p, { count = 30, spread = 0.25, up = 0.8, warm = false, delay = 0 } = {}) {
    if (!p) return;
    if (delay > 0) {
      this.queue.push({ t: delay, args: [p, { count, spread, up, warm }] });
      return;
    }
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % N;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      this.pos.set([p.x + Math.cos(a) * r, p.y + (Math.random() - 0.3) * spread, p.z + Math.sin(a) * r], i * 3);
      this.vel.set([Math.cos(a) * (0.2 + Math.random() * 0.5), up * (0.4 + Math.random() * 0.8), Math.sin(a) * (0.2 + Math.random() * 0.5)], i * 3);
      this.life[i] = this.max[i] = 0.8 + Math.random() * 0.7;
      this.size[i] = 0.04 + Math.random() * 0.05;
      const c = warm ? [3.0, 1.9, 1.0] : Math.random() < 0.75 ? [3.2, 2.3, 0.8] : [2.6, 2.6, 3.0];
      this.col.set(c, i * 3);
    }
  }

  update(dt, camera, renderer) {
    for (let q = this.queue.length - 1; q >= 0; q--) {
      this.queue[q].t -= dt;
      if (this.queue[q].t <= 0) {
        this.burst(...this.queue[q].args);
        this.queue.splice(q, 1);
      }
    }
    const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.points.material.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    let any = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      any = true;
      this.life[i] -= dt;
      const j = i * 3;
      const drag = Math.exp(-2.4 * dt);
      this.vel[j] *= drag;
      this.vel[j + 1] = this.vel[j + 1] * drag - 0.15 * dt;
      this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const k = 1 - this.life[i] / this.max[i];
      this.alpha[i] = Math.sin(Math.PI * Math.min(1, k * 1.2)) * (0.65 + 0.35 * Math.sin(k * 40 + i));
    }
    if (any || this._wasAny) {
      const g = this.points.geometry;
      g.attributes.position.needsUpdate = true;
      g.attributes.aAlpha.needsUpdate = true;
      g.attributes.aSize.needsUpdate = true;
      g.attributes.aColor.needsUpdate = true;
    }
    this._wasAny = any;
  }
}
