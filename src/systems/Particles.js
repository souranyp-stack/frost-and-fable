// GPU-animated particles: chimney smoke and fire embers. Each particle's motion is a
// pure function of time, so the CPU only updates one uniform per frame.
import * as THREE from 'three';
import { softDot } from '../utils/textures.js';

const COMMON_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWind;
  uniform float uScale;
  attribute vec3 origin;
  attribute vec4 seed; // x: phase, y: speed, z: size, w: spread
  varying float vAlpha;
  varying float vLife;
`;

export class Particles {
  constructor(ctx) {
    this.ctx = ctx;
    this.smoke = [];
    this.embers = [];
    this.uniforms = {
      uTime: { value: 0 },
      uWind: { value: new THREE.Vector2(0.6, 0.15) },
      uScale: { value: 600 },
      uMap: { value: softDot(64) },
    };
  }

  addSmoke(position, { count = 26, rate = 0.12, size = 1.6, color = '#8e9bb8' } = {}) {
    this.smoke.push({ position: position.clone(), count, rate, size, color });
  }

  addEmbers(position, { count = 90, radius = 0.7 } = {}) {
    this.embers.push({ position: position.clone(), count, radius });
  }

  build() {
    if (this.smoke.length) this.ctx.scene.add(this.buildSmoke());
    if (this.embers.length) this.ctx.scene.add(this.buildEmbers());
  }

  buildSmoke() {
    const origins = [];
    const seeds = [];
    for (const s of this.smoke) {
      for (let i = 0; i < s.count; i++) {
        origins.push(s.position.x, s.position.y, s.position.z);
        seeds.push(i / s.count + Math.random() * 0.02, s.rate * (0.8 + Math.random() * 0.4), s.size * (0.7 + Math.random() * 0.6), Math.random());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3));
    g.setAttribute('origin', new THREE.Float32BufferAttribute(origins, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...this.uniforms, uColor: { value: new THREE.Color('#7d8aa8') } },
      vertexShader: COMMON_VERT + /* glsl */ `
        void main() {
          float life = fract(uTime * seed.y + seed.x);
          vec3 p = origin;
          p.y += life * 7.0;
          p.xz += uWind * life * life * 6.0;
          p.x += sin(life * 6.0 + seed.w * 20.0) * 0.4 * life;
          p.z += cos(life * 5.0 + seed.w * 13.0) * 0.4 * life;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = seed.z * (0.6 + life * 2.4) * uScale / -mv.z;
          // a puff right by the lens (from a rooftop camera) would fill the view as a big hard
          // disc: fade puffs out over the last few metres before the camera
          vAlpha = smoothstep(0.0, 0.12, life) * (1.0 - life) * smoothstep(3.0, 9.0, -mv.z);
          vLife = life;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        varying float vLife;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).r;
          // a soft blob rather than a disc with a rim, so the puffs blend into one column instead
          // of reading as a stack of circles where they're large on screen
          float r = length(gl_PointCoord - 0.5) * 2.0;
          a *= 1.0 - smoothstep(0.0, 1.0, r);
          vec3 c = mix(uColor * 1.3, uColor * 0.7, vLife);
          gl_FragColor = vec4(c, a * vAlpha * 0.5);
        }
      `,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.name = 'ChimneySmoke';
    pts.renderOrder = 5;
    return pts;
  }

  buildEmbers() {
    const origins = [];
    const seeds = [];
    for (const e of this.embers) {
      for (let i = 0; i < e.count; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * e.radius;
        origins.push(e.position.x + Math.cos(a) * r, e.position.y, e.position.z + Math.sin(a) * r);
        seeds.push(Math.random(), 0.35 + Math.random() * 0.45, 0.5 + Math.random() * 0.9, Math.random());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(origins, 3));
    g.setAttribute('origin', new THREE.Float32BufferAttribute(origins, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: COMMON_VERT + /* glsl */ `
        void main() {
          float life = fract(uTime * seed.y + seed.x);
          vec3 p = origin;
          p.y += life * (2.5 + seed.w * 3.5);
          p.x += sin(uTime * 2.0 + seed.w * 30.0) * 0.35 * life + uWind.x * life * 1.2;
          p.z += cos(uTime * 1.7 + seed.x * 30.0) * 0.35 * life + uWind.y * life * 1.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = seed.z * 0.09 * uScale / -mv.z;
          vAlpha = (1.0 - life) * (0.6 + 0.4 * sin(uTime * 20.0 + seed.w * 50.0));
          vLife = life;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying float vAlpha;
        varying float vLife;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).r;
          vec3 c = mix(vec3(6.0, 3.2, 0.9), vec3(3.0, 0.6, 0.1), vLife);
          gl_FragColor = vec4(c * a * vAlpha, a * vAlpha);
        }
      `,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.name = 'Embers';
    return pts;
  }

  update(dt, t, wind) {
    this.uniforms.uTime.value = t;
    if (wind) this.uniforms.uWind.value.copy(wind).multiplyScalar(0.5);
  }

  setViewportHeight(h) {
    this.uniforms.uScale.value = h * 0.6;
  }
}
