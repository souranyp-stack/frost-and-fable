// Every fairy-light bulb in the village is one instance of a single InstancedMesh,
// so thousands of twinkling bulbs cost one draw call. Wires are merged line segments.
import * as THREE from 'three';
import { sagCurve } from '../utils/geometry.js';

export const BULB_COLORS = {
  warm: new THREE.Color(1.0, 0.62, 0.26),
  white: new THREE.Color(1.0, 0.86, 0.66),
  red: new THREE.Color(1.0, 0.12, 0.08),
  green: new THREE.Color(0.2, 1.0, 0.35),
  blue: new THREE.Color(0.2, 0.45, 1.0),
  gold: new THREE.Color(1.0, 0.72, 0.18),
  cyan: new THREE.Color(0.25, 0.9, 1.0),
};

export const MULTI = ['red', 'gold', 'green', 'blue', 'warm'];

export class FairyLights {
  constructor(ctx) {
    this.ctx = ctx;
    this.bulbs = []; // { p, color(Color), size }
    this.wires = [];
    this.uTime = { value: 0 };
  }

  addBulb(p, color = 'warm', size = 1, intensity = 6) {
    const c = (typeof color === 'string' ? BULB_COLORS[color] : color).clone().multiplyScalar(intensity);
    this.bulbs.push({ p: p.clone(), c, size });
  }

  // A string of bulbs following a polyline (already sagged if wanted).
  addStrand(points, { spacing = 0.45, colors = ['warm'], size = 1, intensity = 6, wire = true } = {}) {
    let acc = spacing * 0.5;
    let idx = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const len = a.distanceTo(b);
      if (wire) this.wires.push(a.clone(), b.clone());
      while (acc < len) {
        const p = new THREE.Vector3().lerpVectors(a, b, acc / len);
        p.y -= 0.04;
        this.addBulb(p, colors[idx++ % colors.length], size, intensity);
        acc += spacing;
      }
      acc -= len;
    }
  }

  // Hanging strand between two points with a gentle sag.
  addSwag(a, b, sag = 0.35, opts = {}) {
    const segs = Math.max(6, Math.round(a.distanceTo(b) / 0.5));
    this.addStrand(sagCurve(a, b, sag, segs), opts);
  }

  build() {
    const group = new THREE.Group();
    group.name = 'FairyLights';
    if (this.bulbs.length) {
      const geo = new THREE.SphereGeometry(0.052, 8, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.uTime;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vTw;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             float hId = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
             float tw = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * (0.8 + 2.2 * hId) + hId * 60.0));
             vTw = mix(1.0, tw, step(0.55, hId));`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vTw;')
          .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vTw;');
      };
      const im = new THREE.InstancedMesh(geo, mat, this.bulbs.length);
      const m = new THREE.Matrix4();
      this.bulbs.forEach((b, i) => {
        m.makeScale(b.size, b.size, b.size).setPosition(b.p);
        im.setMatrixAt(i, m);
        im.setColorAt(i, b.c);
      });
      im.instanceMatrix.needsUpdate = true;
      im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.frustumCulled = false;
      group.add(im);
      this.mesh = im;
    }
    if (this.wires.length) {
      const g = new THREE.BufferGeometry().setFromPoints(this.wires);
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1a1410', transparent: true, opacity: 0.7 }));
      group.add(lines);
    }
    this.ctx.scene.add(group);
    return group;
  }

  update(dt, t) {
    this.uTime.value = t;
  }
}

// Soft additive pools of light painted onto the snow under lamps, windows and the fire.
export class LightPools {
  constructor(ctx) {
    this.ctx = ctx;
    this.items = [];
  }
  add(x, z, radius, color = '#ffae5a', strength = 1, y = null) {
    this.items.push({ x, z, radius, color: new THREE.Color(color).multiplyScalar(strength), y });
  }
  build(texture) {
    if (!this.items.length) return;
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      toneMapped: true,
    });
    const im = new THREE.InstancedMesh(geo, mat, this.items.length);
    const m = new THREE.Matrix4();
    this.items.forEach((it, i) => {
      const y = it.y ?? this.ctx.heightAt(it.x, it.z) + 0.05;
      m.makeScale(it.radius, 1, it.radius).setPosition(it.x, y, it.z);
      im.setMatrixAt(i, m);
      im.setColorAt(i, it.color);
    });
    im.renderOrder = 2;
    im.frustumCulled = false;
    im.name = 'LightPools';
    this.ctx.scene.add(im);
  }
}
