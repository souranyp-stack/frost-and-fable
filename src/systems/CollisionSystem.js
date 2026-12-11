// Collision for walking, and obstruction tests for the cameras.
//
// Rather than hand-placing hundreds of colliders, the village is rendered once from above into
// two small grids (15 cm cells over the 240 m map, which takes in the whole toboggan run):
//   - solid:  is there anything between 0.3 m and 1.9 m above the ground here? Walls, tree
//             trunks and branches, lamp posts, benches, fences, stalls, snowmen... but not
//             overhead arches or light strings (above the band) or curbs (below it).
//   - height: the top of whatever stands on that cell, for camera rays.
// Walkable space is the clearing, the avenue and the forest trail, minus solid cells and the ice.
// A distance field over that grid gives smooth sliding along walls: a walker of radius r is
// pushed out along the field's gradient wherever the distance is below r.
//
// The grids double as the spatial partition: every query is an O(1) lookup, and a camera ray
// is a short march over the height grid.
import * as THREE from 'three';
import { terrainHeight } from '../world/Terrain.js';
import { RINK, CLEARING, AVENUE, FIRE_PLAZA, FOREST_TRAIL, insideClearing, distanceToPolyline } from '../world/layout.js';
import { runWalkable } from '../world/sled/SledRun.js';

const SPAN = 240; // metres, centred on the rink (the top of the toboggan run is 112 m out)
const CELL = 0.15;
const N = Math.round(SPAN / CELL); // 1600
const BAND = [0.3, 1.9];

export class CollisionSystem {
  constructor(ctx) {
    this.ctx = ctx;
    this.N = N;
    this.cell = CELL;
    this.solid = new Uint8Array(N * N);
    this.height = new Float32Array(N * N); // top of solid things (0 where nothing stands)
    this.dist = new Float32Array(N * N); // metres to the nearest blocked cell
    this.groundCache = new Map();
    this._v = new THREE.Vector3();
  }

  // --- grid <-> world ----------------------------------------------------------------------------
  col(x) {
    return Math.floor((x + SPAN / 2) / CELL);
  }
  row(z) {
    return Math.floor((z + SPAN / 2) / CELL);
  }
  index(x, z) {
    const c = this.col(x);
    const r = this.row(z);
    if (c < 0 || r < 0 || c >= N || r >= N) return -1;
    return r * N + c;
  }

  // --- build ---------------------------------------------------------------------------------------
  /** Render the scene from above into the grids. `skip(object)` hides things that aren't solid. */
  build(scene, skip) {
    const renderer = this.ctx.renderer;
    const hidden = [];
    scene.traverse((o) => {
      if (!o.visible) return;
      if (o.isPoints || o.isLine || o.isSprite || o.isSkinnedMesh || o.isLight || skip(o)) {
        o.visible = false;
        hidden.push(o);
        return;
      }
      if (o.isMesh) {
        const g = o.geometry;
        if (!g.boundingSphere) g.computeBoundingSphere();
        if (g.boundingSphere.radius > 140) {
          o.visible = false; // sky dome, mountains, ground plane
          hidden.push(o);
        }
      }
    });

    const cam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 600);
    cam.position.set(0, 300, 0);
    cam.up.set(0, 0, -1); // screen up = -z, so the bottom row of pixels is z = +90
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    cam.layers.enableAll();

    const heightTex = this.terrainTexture();
    const mat = (mode) =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { tH: { value: heightTex }, uSpan: { value: SPAN }, uBand: { value: new THREE.Vector2(...BAND) } },
        vertexShader: /* glsl */ `
          varying vec3 vW;
          void main() {
            vec4 p = vec4(position, 1.0);
            #ifdef USE_INSTANCING
              p = instanceMatrix * p;
            #endif
            vec4 w = modelMatrix * p;
            vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tH;
          uniform float uSpan;
          uniform vec2 uBand;
          varying vec3 vW;
          void main() {
            float ground = texture2D(tH, vW.xz / uSpan + 0.5).r;
            float rel = vW.y - ground;
            ${mode === 'solid' ? 'if (rel < uBand.x || rel > uBand.y) discard; gl_FragColor = vec4(1.0);' : 'if (rel < uBand.x) discard; gl_FragColor = vec4(vW.y, 0.0, 0.0, 1.0);'}
          }`,
      });

    const read = (mode) => {
      const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, depthBuffer: true });
      const prevTarget = renderer.getRenderTarget();
      const prevOverride = scene.overrideMaterial;
      const prevBg = scene.background;
      const prevFog = scene.fog;
      scene.overrideMaterial = mat(mode);
      scene.background = null;
      scene.fog = null;
      renderer.setRenderTarget(rt);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, cam);
      const px = new Float32Array(N * N * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, N, N, px);
      renderer.setRenderTarget(prevTarget);
      scene.overrideMaterial.dispose();
      scene.overrideMaterial = prevOverride;
      scene.background = prevBg;
      scene.fog = prevFog;
      rt.dispose();
      return px;
    };
    const solidPx = read('solid');
    const heightPx = read('height');
    for (const o of hidden) o.visible = true;
    heightTex.dispose();

    // pixel row r (from the bottom) is z = +90 - ... ; flip into our row = z order
    for (let r = 0; r < N; r++) {
      const zr = N - 1 - r;
      for (let c = 0; c < N; c++) {
        const p = (r * N + c) * 4;
        const i = zr * N + c;
        this.solid[i] = solidPx[p + 3] > 0.5 ? 1 : 0;
        this.height[i] = heightPx[p + 3] > 0.5 ? heightPx[p] : 0;
      }
    }
    this.buildWalkable();
    this.buildCameraBlockers();
    return this;
  }

  terrainTexture() {
    const S = 256;
    const data = new Float32Array(S * S * 4);
    for (let r = 0; r < S; r++) {
      for (let c = 0; c < S; c++) {
        const x = ((c + 0.5) / S - 0.5) * SPAN;
        const z = ((r + 0.5) / S - 0.5) * SPAN;
        data[(r * S + c) * 4] = terrainHeight(x, z);
      }
    }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.FloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }

  /** Where people may walk: the clearing, the avenue, the forest trail, the toboggan run and the
   *  hillside beside it; never on the ice. */
  allowed(x, z) {
    // the rink: boards stop people, but the ice itself is only reached through the gate on skates
    const { a, b, n } = RINK;
    if (Math.pow(Math.abs(x) / (a + 0.25), n) + Math.pow(Math.abs(z) / (b + 0.25), n) < 1) return false;
    if (insideClearing(x, z, -1.5)) return true;
    if (z > 10 && z < 74) {
      const cx = z > 60 ? -(z - 60) * 0.2 : 0;
      if (Math.abs(x - cx) < AVENUE.width / 2 + 2.6) return true;
    }
    if (runWalkable(x, z)) return true;
    return distanceToPolyline(x, z, FOREST_TRAIL) < 1.35;
  }

  buildWalkable() {
    // blocked = solid, or outside the walkable areas; then a two-pass chamfer distance transform
    const INF = 1e6;
    const d = this.dist;
    for (let r = 0; r < N; r++) {
      const z = (r + 0.5) * CELL - SPAN / 2;
      for (let c = 0; c < N; c++) {
        const x = (c + 0.5) * CELL - SPAN / 2;
        const i = r * N + c;
        d[i] = this.solid[i] || !this.allowed(x, z) ? 0 : INF;
      }
    }
    const a = CELL;
    const b = CELL * Math.SQRT2;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const i = r * N + c;
        let v = d[i];
        if (!v) continue;
        if (c > 0) v = Math.min(v, d[i - 1] + a);
        if (r > 0) {
          v = Math.min(v, d[i - N] + a);
          if (c > 0) v = Math.min(v, d[i - N - 1] + b);
          if (c < N - 1) v = Math.min(v, d[i - N + 1] + b);
        }
        d[i] = v;
      }
    }
    for (let r = N - 1; r >= 0; r--) {
      for (let c = N - 1; c >= 0; c--) {
        const i = r * N + c;
        let v = d[i];
        if (!v) continue;
        if (c < N - 1) v = Math.min(v, d[i + 1] + a);
        if (r < N - 1) {
          v = Math.min(v, d[i + N] + a);
          if (c < N - 1) v = Math.min(v, d[i + N + 1] + b);
          if (c > 0) v = Math.min(v, d[i + N - 1] + b);
        }
        d[i] = v;
      }
    }
  }

  // Camera rays ignore thin things (lamp posts, sign poles, cane stripes): erode the solid mask by
  // two cells so only bodies wider than ~0.5 m (walls, trees, stalls) stop the camera.
  buildCameraBlockers() {
    const s = this.solid;
    const out = new Float32Array(N * N);
    for (let r = 2; r < N - 2; r++) {
      for (let c = 2; c < N - 2; c++) {
        const i = r * N + c;
        if (!s[i]) continue;
        if (s[i - 2] && s[i + 2] && s[i - 2 * N] && s[i + 2 * N] && s[i - 1 - N] && s[i + 1 + N]) out[i] = this.height[i];
      }
    }
    this.camHeight = out;
  }

  // --- queries -------------------------------------------------------------------------------------
  /** Height of the snow (the terrain mesh, interpolated exactly as it is triangulated). */
  groundHeight(x, z) {
    const S = 3; // terrain mesh: 900 m in 300 segments, origin -450
    const fx = (x + 450) / S;
    const fz = (z + 450) / S;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    const h = (cx, cz) => {
      const key = cx * 100000 + cz;
      let y = this.groundCache.get(key);
      if (y === undefined) {
        y = terrainHeight(cx * S - 450, cz * S - 450);
        this.groundCache.set(key, y);
      }
      return y;
    };
    const a = h(ix, iz);
    const b = h(ix, iz + 1);
    const d = h(ix + 1, iz);
    if (u + v <= 1) return a + (d - a) * u + (b - a) * v;
    const c = h(ix + 1, iz + 1);
    return c + (b - c) * (1 - u) + (d - c) * (1 - v);
  }

  /** Is this point on the paved fire plaza (no footprints there)? */
  onPlaza(x, z) {
    return Math.hypot(x - FIRE_PLAZA.x, z - FIRE_PLAZA.z) < FIRE_PLAZA.radius;
  }

  /** Metres from (x, z) to the nearest obstacle or edge of the walkable area (bilinear). */
  distance(x, z) {
    const fc = (x + SPAN / 2) / CELL - 0.5;
    const fr = (z + SPAN / 2) / CELL - 0.5;
    const c = Math.floor(fc);
    const r = Math.floor(fr);
    if (c < 0 || r < 0 || c >= N - 1 || r >= N - 1) return 0;
    const u = fc - c;
    const v = fr - r;
    const i = r * N + c;
    const d = this.dist;
    return (d[i] * (1 - u) + d[i + 1] * u) * (1 - v) + (d[i + N] * (1 - u) + d[i + N + 1] * u) * v;
  }

  /** Push a circle of radius r out of obstacles, sliding along them. Mutates pos. */
  resolve(pos, r) {
    for (let k = 0; k < 3; k++) {
      const d = this.distance(pos.x, pos.z);
      if (d >= r) return pos;
      const e = CELL;
      let gx = this.distance(pos.x + e, pos.z) - this.distance(pos.x - e, pos.z);
      let gz = this.distance(pos.x, pos.z + e) - this.distance(pos.x, pos.z - e);
      const len = Math.hypot(gx, gz);
      if (len < 1e-6) return pos;
      gx /= len;
      gz /= len;
      pos.x += gx * (r - d + 0.005);
      pos.z += gz * (r - d + 0.005);
    }
    return pos;
  }

  /** Can a walker of radius r stand here? */
  free(x, z, r) {
    return this.distance(x, z) >= r;
  }

  /** How far from `from` along `dir` (unit) a camera can go before a wall, tree or building,
   *  up to `max`. Marches the eroded height grid in 20 cm steps. */
  clearDistance(from, dir, max) {
    const step = 0.2;
    const p = this._v;
    for (let t = 0.4; t <= max; t += step) {
      p.copy(from).addScaledVector(dir, t);
      const i = this.index(p.x, p.z);
      if (i < 0) break;
      const h = this.camHeight[i];
      if (h > 0 && p.y < h + 0.2) return Math.max(0, t - 0.35);
    }
    return max;
  }

  /** Top of whatever stands at (x, z) for camera purposes, or the ground. */
  topAt(x, z) {
    const i = this.index(x, z);
    const h = i < 0 ? 0 : this.camHeight[i];
    return Math.max(h, this.groundHeight(x, z));
  }

  stats() {
    let solid = 0;
    let walk = 0;
    for (let i = 0; i < N * N; i++) {
      solid += this.solid[i];
      if (this.dist[i] > 0.3) walk++;
    }
    return { cells: N * N, cellSize: CELL, solidArea: Math.round(solid * CELL * CELL), walkableArea: Math.round(walk * CELL * CELL) };
  }
}

export { CLEARING };
