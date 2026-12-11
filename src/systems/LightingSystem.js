// Night lighting: moonlight with shadows, cool sky fill, environment reflections,
// fog, the night sky (src/world/sky/NightSky.js), and a small budget of warm point lights.
import * as THREE from 'three';
import { installHeightFog } from './HeightFog.js';
import { createNightSky } from '../world/sky/NightSky.js';

export const PALETTE = {
  horizon: new THREE.Color('#2b3f6e'),
  fog: new THREE.Color('#22355f'),
  zenith: new THREE.Color('#050a1d'),
  moon: new THREE.Color('#b9d2ff'),
  warm: new THREE.Color('#ffb25e'),
  cyan: new THREE.Color('#3fd8ff'),
};

export class LightingSystem {
  constructor(ctx) {
    this.ctx = ctx;
    const { scene, renderer } = ctx;
    this.group = new THREE.Group();
    this.group.name = 'LightingSystem';
    scene.add(this.group);

    installHeightFog(); // fog thins above 20 m: peaks stand clear of misty valleys
    scene.fog = new THREE.FogExp2(PALETTE.fog.clone(), 0.0042);

    // Cool sky fill from above, deep blue bounce from the snow below.
    // sky fill with a faint hint of the aurora; a little more bounce from the snow below
    this.hemi = new THREE.HemisphereLight('#7399d4', '#212e56', 0.82);
    this.group.add(this.hemi);

    // Moon: high and behind the village so shadows fall toward the opening camera.
    this.moonDir = new THREE.Vector3(-0.42, 0.78, -0.47).normalize();
    this.moon = new THREE.DirectionalLight(PALETTE.moon, 1.2);
    this.moon.position.copy(this.moonDir).multiplyScalar(120);
    this.moon.target.position.set(0, 0, 0);
    this.moon.castShadow = true;
    const sc = this.moon.shadow.camera;
    sc.left = -78;
    sc.right = 78;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 20;
    sc.far = 260;
    this.moon.shadow.mapSize.set(4096, 4096);
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.04;
    this.moon.shadow.radius = 3;
    this.group.add(this.moon, this.moon.target);

    this.points = [];
    this.flickers = [];

    this.sky = createNightSky({ horizon: PALETTE.horizon, zenith: PALETTE.zenith, moonDir: this.moonDir });
    scene.add(this.sky);
    this.createEnvironment(renderer, scene);
  }

  // Warm and cyan accent lights. Kept to a small budget for forward rendering.
  addPoint({ color, intensity, distance = 0, decay = 2, position, flicker = 0 }) {
    const l = new THREE.PointLight(color, intensity, distance, decay);
    l.position.copy(position);
    this.group.add(l);
    this.points.push(l);
    if (flicker > 0) this.flickers.push({ light: l, base: intensity, amount: flicker, seed: Math.random() * 100 });
    return l;
  }

  // A soft environment for metals, glass and snow sheen: night gradient plus warm village glow.
  createEnvironment(renderer, scene) {
    const envScene = new THREE.Scene();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(50, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: { uH: { value: PALETTE.horizon }, uZ: { value: PALETTE.zenith } },
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uH; uniform vec3 uZ; varying vec3 vD;
          void main(){ float h = vD.y; vec3 c = mix(uH*1.4, uZ, clamp(h,0.0,1.0));
          c = mix(c, vec3(0.06,0.08,0.14), smoothstep(0.0,-0.4,h));
          gl_FragColor = vec4(c,1.0);} `,
      })
    );
    envScene.add(sphere);
    // warm windows and lights around the horizon so metals pick up gold glints
    const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.2, 0.9) });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const q = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), warm);
      q.position.set(Math.cos(a) * 40, 3 + (i % 3), Math.sin(a) * 40);
      q.lookAt(0, 3, 0);
      envScene.add(q);
    }
    const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.4, 4) }));
    moon.position.copy(this.moonDir).multiplyScalar(45);
    envScene.add(moon);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = pmrem.fromScene(envScene, 0.03);
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
  }

  update(dt, t) {
    this.sky.material.uniforms.uTime.value = t;
    for (const f of this.flickers) {
      const n =
        Math.sin(t * 9.1 + f.seed) * 0.5 +
        Math.sin(t * 13.7 + f.seed * 2.1) * 0.3 +
        Math.sin(t * 23.3 + f.seed * 0.7) * 0.2;
      f.light.intensity = f.base * (1 + n * f.amount);
    }
  }
}
