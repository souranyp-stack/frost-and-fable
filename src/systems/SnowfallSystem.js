// Continuous snowfall animated entirely on the GPU. Flakes are anchored in world space
// and wrap inside a volume that follows the camera target, so snow never "runs out".
// Two layers: a wide village layer and a dense close layer around the camera.
import * as THREE from 'three';
import { softDot } from '../utils/textures.js';

export class SnowfallSystem {
  constructor(ctx, { count = 16000, nearCount = 1400 } = {}) {
    this.ctx = ctx;
    this.wind = new THREE.Vector2(0.8, 0.2);
    this.windOffset = new THREE.Vector2();
    this.group = new THREE.Group();
    this.group.name = 'SnowfallSystem';
    this.uniforms = {
      // a box (world -> box-local matrix, half size) the snow never falls inside: a shop's room
      uClip: { value: new THREE.Matrix4() },
      uClipHalf: { value: new THREE.Vector3() },
      uClipOn: { value: 0 },
      uTime: { value: 0 },
      uWindOffset: { value: this.windOffset },
      uMap: { value: softDot(64) },
      uScale: { value: 600 },
      uFogColor: { value: ctx.scene.fog.color },
      uFogDensity: { value: ctx.scene.fog.density },
    };
    this.far = this.createLayer(count, new THREE.Vector3(150, 55, 150), 0.07, 0.11);
    this.near = this.createLayer(nearCount, new THREE.Vector3(26, 16, 26), 0.025, 0.045);
    this.group.add(this.far.points, this.near.points);
    ctx.scene.add(this.group);
  }

  createLayer(count, box, minSize, maxSize) {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = Math.random();
      pos[i * 3 + 1] = Math.random();
      pos[i * 3 + 2] = Math.random();
      const size = minSize + Math.pow(Math.random(), 2.5) * (maxSize - minSize);
      seed[i * 4] = size;
      seed[i * 4 + 1] = 0.55 + Math.random() * 0.9 + size * 4; // fall speed m/s (bigger flakes fall faster)
      seed[i * 4 + 2] = Math.random() * Math.PI * 2; // sway phase
      seed[i * 4 + 3] = 0.3 + Math.random() * 0.9; // sway amount
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const uniforms = {
      ...this.uniforms,
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: box },
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec2 uWindOffset;
        uniform vec3 uCenter;
        uniform vec3 uBox;
        uniform float uScale;
        uniform float uFogDensity;
        uniform mat4 uClip;
        uniform vec3 uClipHalf;
        uniform float uClipOn;
        attribute vec4 seed;
        varying float vAlpha;
        varying float vFog;
        void main() {
          vec3 p = position * uBox;
          p.y -= uTime * seed.y;
          float sway = sin(uTime * (0.6 + seed.w) + seed.z) * seed.w;
          p.x += uWindOffset.x * (0.7 + seed.w * 0.5) + sway;
          p.z += uWindOffset.y * (0.7 + seed.w * 0.5) + cos(uTime * 0.7 + seed.z * 1.3) * seed.w * 0.6;
          vec3 lo = uCenter - uBox * 0.5;
          vec3 world = lo + mod(p - lo, uBox);
          vec4 mv = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp(seed.x * uScale / d, 0.0, 14.0);
          if (uClipOn > 0.5) {
            vec3 lp = (uClip * vec4(world, 1.0)).xyz;
            if (all(lessThan(abs(lp), uClipHalf))) gl_PointSize = 0.0;
          }
          // fade near the volume edges so wrapping is invisible
          vec3 q = abs((world - uCenter) / (uBox * 0.5));
          float edge = 1.0 - smoothstep(0.82, 1.0, max(q.x, max(q.y, q.z)));
          vAlpha = edge * smoothstep(0.4, 2.5, d);
          float f = uFogDensity * d;
          vFog = 1.0 - exp(-f * f);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uFogColor;
        varying float vAlpha;
        varying float vFog;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).r;
          vec3 c = mix(vec3(0.92, 0.96, 1.08), uFogColor * 1.6, vFog);
          gl_FragColor = vec4(c, a * vAlpha * 0.85);
        }
      `,
    });
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    points.renderOrder = 10;
    return { points, uniforms };
  }

  setViewportHeight(h) {
    this.uniforms.uScale.value = h * 1.2;
    this.far.uniforms.uScale.value = h * 1.2;
    this.near.uniforms.uScale.value = h * 1.2;
  }

  update(dt, t, camera, target) {
    // gusty wind: slow layered sine "noise"
    this.wind.set(
      0.7 + Math.sin(t * 0.13) * 0.5 + Math.sin(t * 0.37 + 1.3) * 0.35,
      0.15 + Math.sin(t * 0.09 + 2.0) * 0.45 + Math.sin(t * 0.29) * 0.2
    );
    this.windOffset.addScaledVector(this.wind, dt);
    for (const layer of [this.far, this.near]) {
      layer.uniforms.uTime.value = t;
    }
    // the village layer centres between camera and target; the near layer on the camera
    this.far.uniforms.uCenter.value.lerpVectors(target, camera.position, 0.35);
    this.far.uniforms.uCenter.value.y = Math.max(18, this.far.uniforms.uCenter.value.y * 0.6);
    this.near.uniforms.uCenter.value.copy(camera.position);
  }
}

