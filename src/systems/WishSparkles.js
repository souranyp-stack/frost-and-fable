// "Make a wish" at the big Christmas tree: a ribbon of golden sparkles spirals up around the
// tree to the star, which flares, then the sparkles drift down like glitter. One pooled Points
// draw; bright enough to catch the bloom.
import * as THREE from 'three';
import { radialGlow } from '../utils/textures.js';

const COUNT = 420;

export class WishSparkles {
  constructor(ctx, tree) {
    this.ctx = ctx;
    this.tree = tree; // { x, z, height, radius }
    this.t = -1;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(COUNT * 3);
    this.alpha = new Float32Array(COUNT);
    this.seed = Float32Array.from({ length: COUNT }, () => Math.random());
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: { uScale: { value: 600 } },
        vertexShader: /* glsl */ `
          attribute float aAlpha;
          uniform float uScale;
          varying float vA;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = 0.19 * uScale / -mv.z;
            vA = aAlpha;
          }`,
        fragmentShader: /* glsl */ `
          varying float vA;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float a = (1.0 - smoothstep(0.0, 0.5, d)) * vA;
            if (a < 0.01) discard;
            gl_FragColor = vec4(vec3(3.4, 2.1, 0.55) * a, a);
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.layers.set(1);
    this.points.name = 'WishSparkles';
    ctx.scene.add(this.points);
    // a glow on the star rather than a light: adding a light would recompile every material
    this.flare = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialGlow('rgba(255,220,150,1)', 'rgba(255,200,120,0)', 128), color: new THREE.Color(3, 2.4, 1.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
    );
    this.flare.scale.setScalar(5);
    this.flare.position.set(tree.x, tree.height + 0.4, tree.z);
    this.flare.layers.set(1);
    ctx.scene.add(this.flare);
  }

  get playing() {
    return this.t >= 0;
  }

  play() {
    this.t = 0;
    this.points.visible = true;
  }

  update(dt, camera, renderer) {
    if (this.t < 0) return;
    this.t += dt;
    const T = this.t;
    const { x, z, height, radius } = this.tree;
    const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.points.material.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (let i = 0; i < COUNT; i++) {
      const s = this.seed[i];
      // rise: each spark leaves the ground a little after the last and climbs the spiral in ~2.2 s
      // sparks leave the ground over 2.4 s and each climbs for 3 s, so the ribbons stretch
      // from the snow to the star while they rise
      const k = THREE.MathUtils.clamp((T - s * 2.4) / 3.0, 0, 1);
      const e = k * k * (3 - 2 * k);
      const y = e * height;
      // three golden ribbons winding up, well clear of the tree's own lights
      const strand = i % 3;
      const r = (radius + 1.7) * (1 - y / height) + 0.5 + Math.sin(s * 90) * 0.15;
      const a = strand * 2.094 + e * 9.5 + s * 0.5;
      let px = x + Math.cos(a) * r;
      let py = y + 0.3;
      let pz = z + Math.sin(a) * r;
      // after the climb, glitter drifts down and out
      const fall = Math.max(0, T - s * 2.4 - 3.0);
      if (fall > 0) {
        px += Math.cos(s * 77) * fall * 1.4;
        pz += Math.sin(s * 77) * fall * 1.4;
        py -= fall * fall * 1.1;
      }
      this.pos.set([px, py, pz], i * 3);
      this.alpha[i] = k > 0 ? Math.min(1, k * 8) * Math.max(0, 1 - fall / 2.2) * (0.6 + 0.4 * Math.sin(T * 18 + s * 50)) : 0;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aAlpha.needsUpdate = true;
    // the star flares as the sparks arrive
    this.flare.material.opacity = Math.max(0, Math.sin(Math.PI * THREE.MathUtils.clamp((T - 3.0) / 4.0, 0, 1)));
    if (T > 8.2) {
      this.t = -1;
      this.points.visible = false;
      this.flare.material.opacity = 0;
    }
  }
}
