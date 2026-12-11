// Ice spray, ice dust and blade trails for every skater.
//
// Sprays come from the physics of the blade rather than from scripted triggers. Each frame we
// measure how fast every blade moves sideways across its own length (its skid). A gliding
// blade hardly skids. A pushing blade skids a little, so it throws small sprays. The outside
// blade in a sharp turn skids more, and a hockey stop skids at nearly full speed, so it throws
// a big fan of ice and a cloud of dust. The push-off and landing events add short bursts on
// top.
//
// Trails are thin quads laid behind each blade while it rides the ice. They are stronger when
// the blade is loaded (turning, braking) and fade out after a few seconds, from a fixed ring
// buffer.
//
// One Points draw call for every particle and one mesh for every trail. Both live on layer 1,
// which the ice reflection doesn't render, so they cost nothing there.
import * as THREE from 'three';
import { RINK } from '../world/layout.js';
import { skateEvents } from './SkateEvents.js';

const MAX_PARTICLES = 1200;
const MAX_SEGMENTS = 2600;
const TRAIL_LIFE = 6.5; // seconds
const FX_LAYER = 1;

const rand = (a, b) => a + Math.random() * (b - a);

export class IceFX {
  constructor(ctx, skaters) {
    this.ctx = ctx;
    this.skaters = skaters;
    this.ice = RINK.iceY;
    this.time = 0;
    this.stats = { spray: 0, dust: 0, segments: 0, live: 0 };
    this.blades = new Map(); // per skater: { l: {...}, r: {...}, heading }
    this.createParticles();
    this.createTrails();
    skateEvents.on('jump-land', (e) => e.detail.surface !== 'snow' && this.landingBurst(e.detail));
    skateEvents.on('push-off', (e) => this.pushBurst(e.detail));
    // a hockey stop throws a fan of ice ahead of the blades, then keeps spraying while it scrapes
    this.scraping = new Map(); // skater -> seconds of scrape left
    skateEvents.on('ice-scrape', (e) => {
      const { skater, phase, strength = 0.6 } = e.detail;
      if (phase === 'start') {
        this.scraping.set(skater, 1.0);
        this.brakeBurst(skater, strength);
      } else this.scraping.delete(skater);
    });
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._sv = new THREE.Vector3();
    this._sp = new THREE.Vector3();
  }

  // --- particles --------------------------------------------------------------------------------
  createParticles() {
    const g = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pAlpha = new Float32Array(MAX_PARTICLES);
    this.pSize = new Float32Array(MAX_PARTICLES);
    g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.pVel = new Float32Array(MAX_PARTICLES * 3);
    // motion blur: a particle can be drawn as a short streak along its motion relative to the
    // camera, `pStretch` seconds long (0, the default, is the old round sprite)
    this.pStretch = new Float32Array(MAX_PARTICLES);
    g.setAttribute('aVel', new THREE.BufferAttribute(this.pVel, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aStretch', new THREE.BufferAttribute(this.pStretch, 1).setUsage(THREE.DynamicDrawUsage));
    this.pLife = new Float32Array(MAX_PARTICLES); // seconds left; <= 0 is free
    this.pMax = new Float32Array(MAX_PARTICLES);
    this.pBase = new Float32Array(MAX_PARTICLES); // size at birth
    this.pPeak = new Float32Array(MAX_PARTICLES); // alpha at birth
    this.pKind = new Uint8Array(MAX_PARTICLES); // 0 spray, 1 dust
    this.pFloor = new Float32Array(MAX_PARTICLES); // the surface it lands on (ice or snow)
    this.next = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 500 },
        uColor: { value: new THREE.Color(0.88, 0.95, 1.0) },
        uRes: { value: new THREE.Vector2(1920, 1080) },
        uCamVel: { value: new THREE.Vector3() },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aSize;
        attribute vec3 aVel;
        attribute float aStretch;
        uniform float uScale;
        uniform vec2 uRes;
        uniform vec3 uCamVel;
        varying float vA;
        varying vec2 vDir;
        varying float vRatio;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float base = max(1.0, aSize * uScale / -mv.z);
          // a streak: where it was aStretch seconds ago, as the camera saw it, in pixels
          float len = 0.0;
          vDir = vec2(1.0, 0.0);
          if (aStretch > 0.0) {
            vec4 back = projectionMatrix * (modelViewMatrix * vec4(position - (aVel - uCamVel) * aStretch, 1.0));
            if (back.w > 0.05) {
              vec2 px = (gl_Position.xy / gl_Position.w - back.xy / back.w) * 0.5 * uRes;
              len = min(length(px), base * 7.0);
              if (len > 0.5) vDir = px / length(px);
              else len = 0.0;
            }
          }
          gl_PointSize = base + len;
          vRatio = base / (base + len);
          // nothing right in front of the lens (it would be a big blurred disc): fade in from 0.9 m
          vA = aAlpha * smoothstep(0.9, 2.2, -mv.z) * mix(1.0, vRatio, 0.45);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vA;
        varying vec2 vDir;
        varying float vRatio;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          c.y = -c.y;
          // round when vRatio is 1; otherwise a capsule along vDir, as wide as the round sprite
          float d = length(vec2(dot(c, vDir), dot(c, vec2(-vDir.y, vDir.x)) / vRatio));
          float a = (1.0 - smoothstep(0.1, 0.5, d)) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor, a);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.name = 'IceSpray';
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.layers.set(FX_LAYER);
    this.ctx.scene.add(this.points);
  }

  spawn(kind, pos, vel, life, size, alpha, floor = this.ice, stretch = 0) {
    // ring allocation: the oldest particle is recycled when the pool is full
    const i = this.next;
    this.next = (this.next + 1) % MAX_PARTICLES;
    this.pPos.set([pos.x, pos.y, pos.z], i * 3);
    this.pVel.set([vel.x, vel.y, vel.z], i * 3);
    this.pLife[i] = this.pMax[i] = life;
    this.pBase[i] = size;
    this.pPeak[i] = alpha;
    this.pKind[i] = kind;
    this.pFloor[i] = floor;
    this.pStretch[i] = stretch;
    if (kind === 0) this.stats.spray++;
    else this.stats.dust++;
  }

  /** Ice thrown off a skidding blade: along `dir` (the skid), fanning up and out. */
  spray(at, dir, speed, count, spread = 0.5, scale = 1) {
    const v = this._sv;
    for (let i = 0; i < count; i++) {
      const s = speed * rand(0.35, 0.9);
      v.set(dir.x * s + rand(-spread, spread), rand(0.5, 1.5) * Math.min(1.4, 0.45 + speed * 0.25), dir.z * s + rand(-spread, spread));
      this._sp.set(at.x + rand(-0.06, 0.06), this.ice + 0.02, at.z + rand(-0.06, 0.06));
      this.spawn(0, this._sp, v, rand(0.35, 0.8), rand(0.03, 0.07) * scale, rand(0.6, 0.95));
    }
  }

  /** Fine ice dust: a soft cloud that drifts and fades. */
  dust(at, dir, count) {
    const v = this._sv;
    for (let i = 0; i < count; i++) {
      v.set(dir.x * rand(0.2, 0.7) + rand(-0.15, 0.15), rand(0.12, 0.35), dir.z * rand(0.2, 0.7) + rand(-0.15, 0.15));
      this._sp.set(at.x + rand(-0.12, 0.12), this.ice + rand(0.03, 0.12), at.z + rand(-0.12, 0.12));
      this.spawn(1, this._sp, v, rand(1.1, 1.9), rand(0.22, 0.4), rand(0.12, 0.2));
    }
  }

  /** Loose snow kicked up by a boot: a few flakes thrown back and up, settling on `ground`. */
  snowKick(at, ground, dir, count) {
    const v = this._sv;
    for (let i = 0; i < count; i++) {
      v.set(dir.x * rand(0.3, 0.9) + rand(-0.25, 0.25), rand(0.5, 1.2), dir.z * rand(0.3, 0.9) + rand(-0.25, 0.25));
      this._sp.set(at.x + rand(-0.05, 0.05), ground + 0.03, at.z + rand(-0.05, 0.05));
      this.spawn(0, this._sp, v, rand(0.3, 0.6), rand(0.025, 0.05), rand(0.5, 0.85), ground);
    }
  }

  landingBurst({ skater, strength = 0.5 }) {
    const p = skater.position;
    for (let i = 0; i < 14 + 16 * strength; i++) {
      const a = rand(0, Math.PI * 2);
      this._dir.set(Math.cos(a), 0, Math.sin(a));
      this.spray(p, this._dir, 1.2 + strength * 1.5, 1, 0.2);
    }
    this._dir.set(0, 0, 0);
    this.dust(p, this._dir, 4 + Math.round(4 * strength));
  }

  brakeBurst(skater, strength) {
    const v = skater.velocity;
    const speed = Math.hypot(v.x, v.z);
    if (speed < 0.3) return;
    const dir = this._dir.set(v.x / speed, 0, v.z / speed);
    const at = this._a.copy(skater.position).addScaledVector(dir, 0.25);
    this.spray(at, dir, Math.min(5, 1.5 + speed), Math.round(18 + 30 * strength), 0.7, 1.5);
    this.dust(at, dir, Math.round(4 + 6 * strength));
  }

  pushBurst({ skater, side, strength = 0.5 }) {
    const b = skater.blades[side === 'left' ? 'l' : 'r'];
    const at = this._a.addVectors(b.toe, b.heel).multiplyScalar(0.5);
    // the pushing blade kicks ice out to the side and back
    const out = side === 'left' ? 1 : -1;
    const f = skater.forward(this._dir);
    this._v.set(f.z * -out - f.x * 0.6, 0, -f.x * -out - f.z * 0.6).normalize();
    this.spray(at, this._v, 0.8 + strength, Math.round(3 + 5 * strength), 0.25);
  }

  updateParticles(dt) {
    let live = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) {
        this.pAlpha[i] = 0;
        continue;
      }
      live++;
      this.pLife[i] -= dt;
      const k = 1 - Math.max(0, this.pLife[i]) / this.pMax[i]; // 0 -> 1 over its life
      const j = i * 3;
      if (this.pKind[i] === 0) {
        // spray: thrown, falls, slides to a stop on the ice
        this.pVel[j + 1] -= 6.5 * dt;
        const drag = Math.exp(-2.2 * dt);
        this.pVel[j] *= drag;
        this.pVel[j + 2] *= drag;
        this.pPos[j] += this.pVel[j] * dt;
        this.pPos[j + 1] += this.pVel[j + 1] * dt;
        this.pPos[j + 2] += this.pVel[j + 2] * dt;
        if (this.pPos[j + 1] < this.pFloor[i] + 0.01) {
          this.pPos[j + 1] = this.pFloor[i] + 0.01;
          this.pVel[j + 1] = 0;
          this.pVel[j] *= 0.6;
          this.pVel[j + 2] *= 0.6;
        }
        this.pSize[i] = this.pBase[i] * (1 - 0.4 * k);
        this.pAlpha[i] = this.pPeak[i] * (1 - k * k);
      } else {
        // dust: drifts up and out, swells, thins away
        const drag = Math.exp(-1.4 * dt);
        this.pVel[j] *= drag;
        this.pVel[j + 1] *= drag;
        this.pVel[j + 2] *= drag;
        this.pPos[j] += this.pVel[j] * dt;
        this.pPos[j + 1] += this.pVel[j + 1] * dt;
        this.pPos[j + 2] += this.pVel[j + 2] * dt;
        this.pSize[i] = this.pBase[i] * (1 + 1.4 * k);
        this.pAlpha[i] = this.pPeak[i] * Math.sin(Math.PI * Math.min(1, k * 1.15));
      }
    }
    this.stats.live = live;
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aVel.needsUpdate = true;
    g.attributes.aStretch.needsUpdate = true;
  }

  // --- trails -----------------------------------------------------------------------------------
  createTrails() {
    const g = new THREE.BufferGeometry();
    this.tPos = new Float32Array(MAX_SEGMENTS * 4 * 3);
    this.tBirth = new Float32Array(MAX_SEGMENTS * 4).fill(-1e6);
    this.tStrength = new Float32Array(MAX_SEGMENTS * 4);
    this.tSide = new Float32Array(MAX_SEGMENTS * 4);
    const idx = new Uint32Array(MAX_SEGMENTS * 6);
    for (let s = 0; s < MAX_SEGMENTS; s++) {
      const v = s * 4;
      idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], s * 6);
      this.tSide.set([-1, 1, -1, 1], v);
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aBirth', new THREE.BufferAttribute(this.tBirth, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aStrength', new THREE.BufferAttribute(this.tStrength, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSide', new THREE.BufferAttribute(this.tSide, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLife: { value: TRAIL_LIFE } },
      vertexShader: /* glsl */ `
        attribute float aBirth;
        attribute float aStrength;
        attribute float aSide;
        uniform float uTime;
        uniform float uLife;
        varying float vA;
        varying float vSide;
        void main() {
          float age = uTime - aBirth;
          vA = aStrength * (1.0 - smoothstep(uLife * 0.35, uLife, age)) * smoothstep(0.0, 0.08, age);
          vSide = aSide;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        varying float vSide;
        void main() {
          // a fine bright groove with soft shoulders
          float a = vA * (1.0 - smoothstep(0.2, 1.0, abs(vSide)));
          if (a < 0.004) discard;
          gl_FragColor = vec4(0.8, 0.9, 1.0, a);
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.trails = new THREE.Mesh(g, mat);
    this.trails.name = 'SkateTrails';
    this.trails.frustumCulled = false;
    this.trails.renderOrder = 2;
    this.trails.layers.set(FX_LAYER);
    this.ctx.scene.add(this.trails);
    this.seg = 0;
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
  }

  addSegment(a, b, width, strength) {
    const s = this.seg;
    this.seg = (this.seg + 1) % MAX_SEGMENTS;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * width;
    const nz = (dx / len) * width;
    const y = this.ice + 0.004;
    this.tPos.set([a.x - nx, y, a.z - nz, a.x + nx, y, a.z + nz, b.x - nx, y, b.z - nz, b.x + nx, y, b.z + nz], s * 12);
    this.tBirth.fill(this.time, s * 4, s * 4 + 4);
    this.tStrength.fill(strength, s * 4, s * 4 + 4);
    this.dirtyFrom = Math.min(this.dirtyFrom, s);
    this.dirtyTo = Math.max(this.dirtyTo, s);
    this.stats.segments++;
  }

  flushTrails() {
    if (this.dirtyTo < 0) return;
    const g = this.trails.geometry;
    const from = this.dirtyFrom;
    const count = this.dirtyTo - this.dirtyFrom + 1;
    for (const [name, size] of [['position', 12], ['aBirth', 4], ['aStrength', 4]]) {
      const attr = g.attributes[name];
      attr.clearUpdateRanges();
      attr.addUpdateRange(from * size, count * size);
      attr.needsUpdate = true;
    }
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
  }

  // --- per frame ----------------------------------------------------------------------------------
  update(dt, t, camera) {
    if (dt <= 0) return;
    this.time = t;
    this.trails.material.uniforms.uTime.value = t;
    // world size -> pixels for the point sprites
    const h = this.ctx.renderer.getDrawingBufferSize(this._a).y;
    const u = this.points.material.uniforms;
    u.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    u.uRes.value.set(this._a.x, h);
    // the camera's own motion, for the streaks (a jump cut is not motion)
    const cp = camera.getWorldPosition(this._b);
    if (this._camPrev) {
      const cv = this._camPrev.sub(cp).multiplyScalar(-1 / dt);
      u.uCamVel.value.lerp(cv.lengthSq() < 30 * 30 ? cv : cv.set(0, 0, 0), 1 - Math.exp(-12 * dt));
    }
    this._camPrev = (this._camPrev ?? new THREE.Vector3()).copy(cp);

    for (const [sk, left] of this.scraping) {
      // NPC stops send no 'end': let their scrape run out
      if (left - dt <= 0) this.scraping.delete(sk);
      else this.scraping.set(sk, left - dt);
    }
    for (const sk of this.skaters) this.updateSkater(sk, dt);
    this.updateParticles(dt);
    this.flushTrails();
  }

  updateSkater(sk, dt) {
    let st = this.blades.get(sk);
    if (!st) {
      st = { heading: sk.heading, l: { prev: null, trail: null, acc: 0, dustAcc: 0 }, r: { prev: null, trail: null, acc: 0, dustAcc: 0 } };
      this.blades.set(sk, st);
    }
    // how hard she is cornering: heading change x speed (lateral acceleration, m/s²)
    const turnRate = Math.atan2(Math.sin(sk.heading - st.heading), Math.cos(sk.heading - st.heading)) / dt;
    st.heading = sk.heading;
    const speed = Math.hypot(sk.velocity.x, sk.velocity.z);
    const load = Math.min(1, (Math.abs(turnRate) * speed) / 5);

    if (sk.footwear === 'boots') {
      st.l.trail = st.r.trail = st.l.prev = st.r.prev = null; // on foot: no blades, no trails
      return;
    }
    for (const side of ['l', 'r']) {
      const b = sk.blades[side];
      const bs = st[side];
      const mid = this._a.addVectors(b.toe, b.heel).multiplyScalar(0.5);
      const dir = this._dir.subVectors(b.toe, b.heel).setY(0);
      if (dir.lengthSq() < 1e-6) continue;
      dir.normalize();
      const onIce = Math.min(b.toe.y, b.heel.y) < this.ice + 0.025 && sk.air < 0.01;
      if (!bs.prev) bs.prev = mid.clone();
      const v = this._v.subVectors(mid, bs.prev).setY(0).divideScalar(dt);
      bs.prev.copy(mid);
      if (!onIce || v.lengthSq() > 400) {
        bs.trail = null; // lifted (or teleported): the trail breaks
        continue;
      }
      // skid: blade velocity across its own length
      const along = v.dot(dir);
      const skidX = v.x - dir.x * along;
      const skidZ = v.z - dir.z * along;
      const skid = Math.hypot(skidX, skidZ);
      const scrape = this.scraping.has(sk) ? 2.6 : 1;
      if (skid > 1.0) {
        const sdir = this._b.set(skidX / skid, 0, skidZ / skid).clone();
        bs.acc += Math.min(320, 75 * scrape * (skid - 1.0)) * dt;
        const n = Math.floor(bs.acc);
        bs.acc -= n;
        if (n) this.spray(mid, sdir, Math.min(4.5, skid), n, 0.5, scrape > 1 ? 1.4 : 1);
        if (skid > 2.2 || (scrape > 1 && skid > 1.2)) {
          bs.dustAcc += 10 * scrape * (skid - 1.2) * dt;
          const m = Math.floor(bs.dustAcc);
          bs.dustAcc -= m;
          if (m) this.dust(mid, sdir, m);
        }
      }
      // trail: lay a segment every few centimetres while the blade runs
      if (Math.abs(along) > 0.35 || skid > 0.6) {
        if (!bs.trail) bs.trail = mid.clone();
        else if (bs.trail.distanceToSquared(mid) > 0.0064) {
          const strength = Math.min(0.55, 0.14 + 0.3 * load + 0.08 * Math.min(1, skid / 2));
          this.addSegment(bs.trail, mid, 0.007 + 0.012 * load + 0.01 * Math.min(1, skid / 3), strength);
          bs.trail.copy(mid);
        }
      } else {
        bs.trail = null;
      }
    }
  }
}
