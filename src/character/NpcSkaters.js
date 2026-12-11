// The three secondary skaters and their placeholder behaviour until the skating-physics
// stage: each follows its own closed, curving route at its own pace and direction, pushes
// for a few strides, glides and leans through the bends, and now and then stops for a rest
// (a hockey stop, its own idle, sometimes a spin) before pushing off again.
//
// The routes never cross each other and keep clear of the main skater's start spot. On top,
// predictive avoidance looks up to 2.5 s ahead using everyone's velocity: if someone (most
// often the player, who goes anywhere) will pass too close, the NPC eases off and swings
// wide on the side they are not heading for, and never gets closer than a body width.
import * as THREE from 'three';
import { MainSkater } from './MainSkater.js';
import { VARIANTS } from './variants.js';
import { RINK } from '../world/layout.js';
import { skateEvents } from '../systems/SkateEvents.js';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A closed curve on the ice: an ellipse with a gentle wobble, so the bends vary in tightness.
 *  dir +1 runs clockwise seen from above, -1 anticlockwise. */
export class SkateRoute {
  constructor({ cx, cz, rx, rz, rot = 0, wobble = 0.08, lobes = 2, phase = 0, dir = 1 }) {
    Object.assign(this, { cx, cz, rx, rz, rot, wobble, lobes, phase, dir });
    this._a = new THREE.Vector3();
    this._b = new THREE.Vector3();
  }

  point(t, out = new THREE.Vector3()) {
    const f = 1 + this.wobble * Math.sin(this.lobes * t + this.phase);
    const x = this.rx * Math.cos(t) * f;
    const z = this.rz * Math.sin(t) * f;
    const c = Math.cos(this.rot);
    const s = Math.sin(this.rot);
    return out.set(this.cx + x * c - z * s, 0, this.cz + x * s + z * c);
  }

  /** unit direction of travel at t */
  tangent(t, out = new THREE.Vector3()) {
    this.point(t + 1e-3 * this.dir, this._a);
    this.point(t, this._b);
    return out.subVectors(this._a, this._b).normalize();
  }

  /** metres of route per radian at t */
  stretch(t) {
    return this.point(t + 1e-3, this._a).distanceTo(this.point(t - 1e-3, this._b)) / 2e-3;
  }
}

// Where each secondary skater goes. Rink: 34 x 21 m oval; the main skater starts at (-1.5, 2.5).
export const NPC_PLANS = {
  'winter-girl': {
    route: { cx: 10.2, cz: -0.8, rx: 4.6, rz: 6.0, rot: 0.15, wobble: 0.08, lobes: 2, phase: 0.6, dir: 1 },
    start: 2.3, // route parameter she starts at
    speed: 2.3, // cruising speed, m/s
    strides: [2, 3], // pushes before each glide
    rest: [16, 26], // seconds between rests
    firstRest: 1.2, // stands still this long before pushing off
    spinChance: 0.45, // after a rest
  },
  'christmas-boy': {
    route: { cx: -9.8, cz: -1.2, rx: 4.2, rz: 5.4, rot: -0.2, wobble: 0.1, lobes: 3, phase: 1.9, dir: -1 },
    start: 5.1,
    speed: 2.8,
    strides: [3, 4],
    rest: [22, 34],
    firstRest: 2.6,
    spinChance: 0.2,
  },
  'pink-skater': {
    route: { cx: 0.2, cz: -4.5, rx: 3.5, rz: 2.7, rot: 0.3, wobble: 0.06, lobes: 2, phase: 3.1, dir: -1 },
    start: 0.4,
    speed: 1.7,
    strides: [1, 2],
    rest: [13, 20],
    firstRest: 0.4,
    spinChance: 0.75,
  },
};

// tiny deterministic random per skater, so every load behaves the same
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export class NpcSkater {
  constructor(skater, plan, seed) {
    this.skater = skater;
    this.plan = plan;
    this.route = new SkateRoute(plan.route);
    this.seed = seed;
    this.reset(false);
  }

  /**
   * Back to the start of her routine, with the same random sequence: the Showcase calls this so
   * every take shows the skaters doing the same thing. skating: already moving (no first rest).
   */
  reset(skating = false) {
    const plan = this.plan;
    this.rand = rng(this.seed);
    this.t = plan.start;
    this.offset = 0; // metres sideways off the route (avoidance)
    this.speed = 0;
    this.turnRate = 0;
    this.phase = 'idle';
    this.timer = plan.firstRest;
    this.untilRest = this.range(plan.rest);
    this.spunLast = false;
    this._p = new THREE.Vector3();
    this._tan = new THREE.Vector3();
    this._nrm = new THREE.Vector3();
    this._to = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._vel = new THREE.Vector3();
    this._rv = new THREE.Vector3();
    this._at = new THREE.Vector3();
    this._from = new THREE.Vector3();
    this.lastPhase = 0;
    this.clock = 0; // her own time, so the speed's gentle swell is the same on every take
    this.place();
    this.skater.animator.play('idle', { fade: 0, at: this.rand() });
    if (skating) {
      this.speed = plan.speed;
      this.untilRest = 40;
      this.setPhase('skate');
    }
  }

  range([a, b]) {
    return a + (b - a) * this.rand();
  }

  get position() {
    return this.skater.position;
  }

  /** position on the route (plus the avoidance offset) and facing along it */
  place() {
    const r = this.route;
    r.point(this.t, this._p);
    r.tangent(this.t, this._tan);
    this._nrm.set(this._tan.z, 0, -this._tan.x);
    this._p.addScaledVector(this._nrm, this.offset);
    this.skater.placeAt(this._p.x, this._p.z, Math.atan2(this._tan.x, this._tan.z));
  }

  setPhase(phase) {
    this.phase = phase;
    const anim = this.skater.animator;
    const p = this.plan;
    if (phase === 'skate') {
      this.timer = Math.round(this.range(p.strides)) * 1.3;
      anim.play('skate', { at: this.rand() * 0.5 });
    } else if (phase === 'glide') {
      this.timer = this.range([1.6, 3]);
    } else if (phase === 'stop') {
      anim.play('brake', { fade: 0.2, restart: true });
      skateEvents.emit('ice-scrape', { skater: this.skater, phase: 'start', position: this.position.clone(), strength: Math.min(1, this.speed / 3) });
    } else if (phase === 'idle') {
      this.timer = this.range([2.5, 4.5]);
      anim.play('idle', { fade: 0.5, at: this.rand() });
    } else if (phase === 'spin') {
      this.timer = 0.8 * Math.round(this.range([3, 5]));
      anim.play('spin', { fade: 0.4 });
      skateEvents.emit('spin-start', { skater: this.skater, position: this.position.clone(), strength: 0.4 });
    }
  }

  update(dt, everyone) {
    const p = this.plan;
    this.timer -= dt;
    this.untilRest -= dt;
    this.clock += dt;

    // --- phase schedule ------------------------------------------------------------------
    if (this.phase === 'skate' && this.timer <= 0) this.setPhase('glide');
    else if (this.phase === 'glide' && this.timer <= 0) {
      if (this.untilRest <= 0) {
        this.untilRest = this.range(p.rest);
        this.setPhase('stop');
      } else this.setPhase('skate');
    } else if (this.phase === 'stop' && this.speed < 0.05) this.setPhase('idle');
    else if (this.phase === 'idle' && this.timer <= 0) {
      if (!this.spunLast && this.rand() < p.spinChance) {
        this.spunLast = true;
        this.setPhase('spin');
      } else {
        this.spunLast = false;
        this.setPhase('skate');
      }
    } else if (this.phase === 'spin' && this.timer <= 0) this.setPhase('skate'); // straight off again after a spin

    // --- speed -----------------------------------------------------------------------------
    const cruise = p.speed * (1 + 0.12 * Math.sin(this.clock * 0.21 + p.start * 3));
    let target = this.speed;
    let rate = 0;
    if (this.phase === 'skate') [target, rate] = [cruise, 0.8];
    else if (this.phase === 'glide') [target, rate] = [cruise * 0.6, 0.12];
    else if (this.phase === 'stop') [target, rate] = [0, 2.6];
    else [target, rate] = [0, 3];

    // --- predictive avoidance -----------------------------------------------------------------
    // For everyone nearby, find when we would be closest if both kept going (up to 2.5 s) and how
    // close that is. Too close: ease off in proportion, and swing wide to the side they won't be.
    const me = this.position;
    const fwd = this.skater.forward(this._fwd);
    const myVel = this._vel.copy(fwd).multiplyScalar(this.speed);
    let cap = Infinity;
    let push = 0;
    for (const other of everyone) {
      if (other === this.skater) continue;
      const rel = this._to.subVectors(other.position, me).setY(0);
      const dist = rel.length();
      if (dist > 7 || dist < 1e-4) continue;
      const relV = this._rv.subVectors(other.velocity, myVel).setY(0);
      const vv = relV.lengthSq();
      const tca = vv > 1e-4 ? THREE.MathUtils.clamp(-rel.dot(relV) / vv, 0, 2.5) : 0;
      const at = this._at.copy(rel).addScaledVector(relV, tca); // where they'll be, relative to us
      const closest = at.length();
      const ahead = fwd.dot(rel) / dist;
      if (closest < 2.1) {
        const urgency = (1 - closest / 2.1) * (1 - tca / 2.5);
        if (ahead > -0.2) cap = Math.min(cap, cruise * (1 - urgency));
        push += -Math.sign(this._nrm.dot(at) || 1) * urgency * 3.2;
      }
      // and never run up someone's back
      if (dist < 2.2 && ahead > 0.3) cap = Math.min(cap, cruise * THREE.MathUtils.clamp((dist - 1.0) / 1.2, 0, 1));
    }
    if (cap < Infinity && target > cap) [target, rate] = [cap, 3.2];
    if (this.speed < target) this.speed = Math.min(target, this.speed + rate * dt);
    else this.speed = Math.max(target, this.speed - rate * dt);
    this.offset += (THREE.MathUtils.clamp(push, -2.2, 2.2) - this.offset) * damp(push ? 2.4 : 0.8, dt);

    // --- move along the route ---------------------------------------------------------------
    const before = this.skater.heading;
    const from = this._from.copy(this.position);
    this.t += (this.route.dir * this.speed * dt) / Math.max(0.1, this.route.stretch(this.t));
    this.place();
    // face where she is actually going (the route plus any swerve), turning smoothly
    const moved = this._to.subVectors(this.position, from).setY(0);
    const want = moved.lengthSq() > 1e-6 ? Math.atan2(moved.x, moved.z) : this.skater.heading;
    this.skater.heading = before + wrapAngle(want - before) * damp(10, dt);
    this.keepApart(everyone);
    this.keepOnIce();
    const turn = wrapAngle(this.skater.heading - before) / Math.max(dt, 1e-4);
    this.turnRate += (turn - this.turnRate) * damp(4, dt);

    // --- animation -------------------------------------------------------------------------
    const anim = this.skater.animator;
    if (this.phase === 'glide') {
      const lean = Math.abs(this.turnRate) > 0.42 ? (this.turnRate > 0 ? 'turnLeft' : 'turnRight') : 'glide';
      if (anim.state !== lean) anim.play(lean, { fade: 0.6 });
    }
    if (this.phase === 'skate') {
      anim.setTimeScale(THREE.MathUtils.clamp(0.8 + this.speed / 5.5, 0.8, 1.4));
      const ph = anim.progress();
      for (const [edge, side] of [[0, 'left'], [0.5, 'right']]) {
        if ((this.lastPhase < edge && ph >= edge) || (edge === 0 && ph < this.lastPhase)) {
          skateEvents.emit('push-off', { skater: this.skater, side, position: this.position.clone(), strength: 0.4 });
        }
      }
      this.lastPhase = ph;
    }
    this.skater.update(dt);
  }

  // never closer than a body width to anyone, whatever the steering did
  keepApart(everyone) {
    const me = this.position;
    for (const other of everyone) {
      if (other === this.skater) continue;
      const d = this._to.subVectors(me, other.position).setY(0);
      const dist = d.length();
      const min = 1.0;
      if (dist < min && dist > 1e-4) me.addScaledVector(d, (min - dist) / dist);
    }
  }

  keepOnIce() {
    const me = this.position;
    const { a, b, n } = RINK;
    const k = Math.pow(Math.abs(me.x) / (a - 1.0), n) + Math.pow(Math.abs(me.z) / (b - 1.0), n);
    if (k > 1) {
      const f = Math.pow(1 / k, 1 / n);
      me.x *= f;
      me.z *= f;
    }
  }
}

/** Load the three secondary skaters (clones of the main one) and put them on their routes. */
export async function createNpcSkaters(ctx) {
  const skaters = await Promise.all(VARIANTS.map((variant) => new MainSkater(ctx, { variant }).load()));
  return skaters.map((s, i) => new NpcSkater(s, NPC_PLANS[s.variant.id], 101 + i * 37));
}
