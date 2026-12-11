// HDR post chain: multisampled render -> bloom on lights -> colour grade and vignette -> tone map.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uCine: { value: 0 }, // 0 play, 1 cinematic: a touch more contrast and vignette
    uFade: { value: 1 }, // 1 normal, 0 black (the films' dips between shots)
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uCine;
    uniform float uFade;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // controlled highlights: a soft knee above 2.0 so clusters of bulbs don't wash out
      if (l > 2.0) {
        float k = 2.0 + (l - 2.0) / (1.0 + (l - 2.0) * 0.55);
        c *= k / l;
        l = k;
      }
      // split tone: cool shadows, warm highlights
      vec3 cool = vec3(0.86, 0.95, 1.12);
      vec3 warm = vec3(1.08, 1.0, 0.9);
      c *= mix(cool, warm, smoothstep(0.05, 0.9, l));
      // gentle saturation lift
      c = mix(vec3(l), c, 1.04); // a touch of saturation, not neon
      // cinematic contrast: deeper shadows, same highlights
      c = mix(c, pow(max(c, 0.0), vec3(1.1)) * 1.04, uCine);
      // vignette
      vec2 d = vUv - 0.5;
      float v = 1.0 - dot(d, d) * (uVignette + uCine * 0.25) * 1.6;
      c *= clamp(v, 0.0, 1.0);
      // fine film grain to break up gradients in the night sky
      c += (hash(vUv * 1024.0 + uTime) - 0.5) * 0.012;
      gl_FragColor = vec4(max(c, 0.0) * uFade, 1.0);
    }
  `,
};

export class PostProcessing {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    // (Stage 08F: a little less bloom, and only on what is genuinely bright, so lamps glow without
    // washing out the snow, the foliage and the faces)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.44, 0.5, 1.05);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  /** Multisampling of the main render (4 high, 2 performance). */
  setSamples(n) {
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples === n) continue;
      rt.samples = n;
      rt.dispose(); // recreated with the new sample count on the next render
    }
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  /** Cinematic look on or off; eased over about a second. */
  setCinematic(on) {
    this.cineTarget = on ? 1 : 0;
  }

  /** Darken the picture toward black (the films' dips between shots). */
  setFade(k) {
    this.grade.uniforms.uFade.value = k;
  }

  render(t) {
    this.grade.uniforms.uTime.value = t % 100;
    const u = this.grade.uniforms.uCine;
    u.value += ((this.cineTarget ?? 0) - u.value) * 0.04;
    // a little less bloom in the films keeps lights jewel-like rather than hazy
    this.bloom.strength = 0.44 - u.value * 0.08;
    this.composer.render();
  }
}
