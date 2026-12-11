// The playable skater. Keyboard intent goes into a small skating model: velocity, momentum
// and low ice friction, strides that push in time with the animation, edge grip that turns
// sideways drift into forward glide, speed-dependent turning, braking into backward
// skating, jumps and spins. It also keeps her inside the boards and clear of the others.
//
// Controls (relative to her, so they work the same in every camera view):
//   W / Up      skate forward         S / Down   brake, then skate backward
//   A / Left    turn left             D / Right  turn right
//   Shift       faster                Space      small jump        R  spin
import * as THREE from 'three';
import { RINK } from '../world/layout.js';
import { skateEvents } from '../systems/SkateEvents.js';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = THREE.MathUtils.clamp;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyR', 'ShiftLeft', 'ShiftRight']);

/** Keyboard intent: held keys plus one-press actions (jump, spin). */
export class SkaterInput {
  constructor(target = window) {
    this.keys = new Set();
    this.pressed = new Set();
    this.enabled = true;
    target.addEventListener('keydown', (e) => {
      if (!this.enabled || !GAME_KEYS.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target?.closest?.('input, textarea, select')) return;
      // don't let Space press a focused button or the arrows scroll the page
      e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.keys.delete(e.code));
    target.addEventListener('blur', () => this.keys.clear());
  }
  get forward() {
    return (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
  }
  get turn() {
    return (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0);
  }
  get boost() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
  /** true once per key press */
  take(code) {
    const had = this.pressed.has(code);
    this.pressed.delete(code);
    return had;
  }
}

// Tuning, in metres and seconds.
export const SKATING = {
  maxSpeed: 4.6, // cruising top speed
  boostSpeed: 6.8, // with Shift
  strideAccel: 2.4, // average push acceleration from standing
  iceFriction: 0.16, // constant blade friction, m/s² (long glides)
  airDrag: 0.045, // speed-proportional drag, 1/s
  brakeDecel: 6.5, // hockey stop
  backSpeed: 2.4,
  backAccel: 1.5,
  edgeGrip: 6.5, // how fast sideways drift turns into the blade's direction, 1/s
  minTurnRadius: 1.5, // metres at walking pace; grows with speed
  turnRadiusPerSpeed: 0.55,
  standTurnRate: 1.1, // rad/s when nearly still (small step turns)
  jumpSpeed: 2.9, // take-off vertical speed (about 0.43 m high, 0.6 s in the air)
  gravity: 9.8,
  takeoffDelay: 0.28, // the Jump clip crouches first
  spinTime: 2.6,
  bodyRadius: 0.42,
  wallMargin: 0.55,
};

export class SkaterController {
  constructor(skater, options = {}) {
    this.skater = skater;
    this.input = new SkaterInput();
    this.locomotion = true;
    this.others = options.others ?? []; // other skaters to keep clear of
    this.p = { ...SKATING };
    this.vel = new THREE.Vector3(); // horizontal velocity
    this.speed = 0; // signed speed along her heading (negative: skating backward)
    this.turnRate = 0;
    this.mode = 'skate'; // skate | takeoff | air | land | spin
    this.timer = 0;
    this.vy = 0;
    this.braking = false;
    this.lastPhase = 0;
    this.slideClock = 0;
    this.state = 'idle';
    this._fwd = new THREE.Vector3();
    this._side = new THREE.Vector3();
    this._d = new THREE.Vector3();
  }

  /** Start position: centre ice, a little toward the entrance, facing the opening camera. */
  placeAtStart() {
    this.skater.placeAt(-1.5, 2.5, 0.55);
    this.vel.set(0, 0, 0);
    this.speed = 0;
  }

  /** Speed over the ice, m/s. */
  get groundSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  update(dt, camera) {
    if (this.locomotion && dt > 0) this.integrate(dt);
    this.animate(dt);
    this.skater.update(dt, camera);
  }

  integrate(dt) {
    const p = this.p;
    const sk = this.skater;
    const inp = this.input;
    const fwd = sk.forward(this._fwd);
    const side = this._side.set(fwd.z, 0, -fwd.x); // to her right
    let vF = this.vel.dot(fwd);
    let vS = this.vel.dot(side);
    const f = inp.forward;
    const t = inp.turn;

    // --- one-press actions ------------------------------------------------------------------
    const onIce = this.mode === 'skate' || this.mode === 'land';
    if (inp.take('Space') && onIce) {
      this.mode = 'takeoff';
      this.timer = p.takeoffDelay;
    }
    if (inp.take('KeyR') && onIce) {
      this.mode = 'spin';
      this.timer = p.spinTime;
      skateEvents.emit('spin-start', { skater: sk, position: sk.position.clone(), strength: 0.6 });
    }

    // --- modes ----------------------------------------------------------------------------------
    this.timer -= dt;
    let steer = 1;
    let drive = true;
    if (this.mode === 'takeoff') {
      drive = false;
      if (this.timer <= 0) {
        this.mode = 'air';
        this.vy = p.jumpSpeed;
        skateEvents.emit('jump-takeoff', { skater: sk, position: sk.position.clone(), strength: 0.5 });
      }
    } else if (this.mode === 'air') {
      drive = false;
      steer = 0.15;
      this.vy -= p.gravity * dt;
      sk.air += this.vy * dt;
      if (sk.air <= 0) {
        const fall = -this.vy;
        sk.air = 0;
        this.vy = 0;
        this.mode = 'land';
        this.timer = 0.45;
        vF *= 0.92; // a little speed lost to the landing
        skateEvents.emit('jump-land', { skater: sk, position: sk.position.clone(), fall, strength: clamp(fall / 4, 0.2, 1) });
      }
    } else if (this.mode === 'land') {
      drive = false;
      steer = 0.5;
      if (this.timer <= 0) this.mode = 'skate';
    } else if (this.mode === 'spin') {
      drive = false;
      steer = 0;
      // momentum bleeds off into the spin; W or S after a moment ends it early
      vF -= Math.sign(vF) * Math.min(Math.abs(vF), 2.2 * dt);
      if (this.timer <= 0 || (this.timer < p.spinTime - 0.9 && f !== 0)) this.mode = 'skate';
    }

    // --- along the blade ---------------------------------------------------------------------------
    const top = inp.boost ? p.boostSpeed : p.maxSpeed;
    const wasBraking = this.braking;
    this.braking = false;
    if (drive && f > 0) {
      if (vF < -0.3) {
        vF = Math.min(0, vF + p.brakeDecel * 0.7 * dt); // stop going backward first
      } else {
        // strides push in time with the Skate clip: strongest mid-push, coasting between
        const push = this.state === 'skate' ? pushCurve(this.skater.animator.progress()) : 0.6;
        const room = clamp(1 - vF / top, 0, 1);
        vF += p.strideAccel * (inp.boost ? 1.35 : 1) * push * (0.35 + 0.65 * room) * dt;
      }
    } else if (drive && f < 0) {
      if (vF > 0.5) {
        this.braking = true;
        vF = Math.max(0, vF - p.brakeDecel * dt);
      } else if (vF > -p.backSpeed) {
        vF -= p.backAccel * dt; // then skate backward
      }
    }
    // glide: blade friction plus a little drag, so she coasts a long way
    if (!(drive && f !== 0) || Math.abs(vF) > top) {
      const loss = (p.iceFriction + p.airDrag * Math.abs(vF) + (Math.abs(vF) > top ? 1.2 : 0)) * dt;
      vF -= Math.sign(vF) * Math.min(Math.abs(vF), loss);
    }
    if (this.braking && !wasBraking) skateEvents.emit('ice-scrape', { skater: sk, phase: 'start', position: sk.position.clone(), strength: clamp(vF / p.maxSpeed, 0.3, 1) });
    if (!this.braking && wasBraking) skateEvents.emit('ice-scrape', { skater: sk, phase: 'end', position: sk.position.clone(), strength: 0 });

    // --- turning: tighter when slow, wider when fast, eased in and out ------------------------
    const speed = Math.abs(vF);
    const radius = p.minTurnRadius + p.turnRadiusPerSpeed * speed;
    const rate = Math.max(speed / radius, p.standTurnRate * clamp(1 - speed / 2, 0, 1));
    this.turnRate += (t * rate * steer - this.turnRate) * damp(this.mode === 'air' ? 1 : 5, dt);
    sk.heading += this.turnRate * dt;

    // --- edge grip: sideways drift decays into the new heading ----------------------------------
    vS *= Math.exp(-(this.mode === 'air' ? 0.3 : p.edgeGrip) * dt);
    const nf = sk.forward(this._fwd);
    const ns = this._side.set(nf.z, 0, -nf.x);
    this.vel.copy(nf).multiplyScalar(vF).addScaledVector(ns, vS);
    this.speed = vF;

    // --- move, then keep her on the ice and off the others ------------------------------------------
    sk.position.addScaledVector(this.vel, dt);
    this.collideWithBoards();
    this.collideWithSkaters();

    // a steady glide reports itself for the sound of the blades
    this.slideClock -= dt;
    if (this.slideClock <= 0 && sk.air === 0 && this.groundSpeed > 0.6) {
      this.slideClock = 0.25;
      skateEvents.emit('blade-slide', { skater: sk, position: sk.position.clone(), speed: this.groundSpeed, strength: clamp(this.groundSpeed / p.boostSpeed, 0, 1) });
    }
  }

  // The rink is a superellipse; push her back inside along its normal and take away the speed
  // going into the boards (a soft bump, not a bounce).
  collideWithBoards() {
    const pos = this.skater.position;
    const { a, b, n } = RINK;
    const m = this.p.wallMargin;
    const A = a - m;
    const B = b - m;
    const k = Math.pow(Math.abs(pos.x) / A, n) + Math.pow(Math.abs(pos.z) / B, n);
    if (k <= 1) return;
    const s = Math.pow(1 / k, 1 / n);
    pos.x *= s;
    pos.z *= s;
    const nrm = this._d
      .set((n / A) * Math.pow(Math.abs(pos.x) / A, n - 1) * Math.sign(pos.x), 0, (n / B) * Math.pow(Math.abs(pos.z) / B, n - 1) * Math.sign(pos.z))
      .normalize();
    const into = this.vel.dot(nrm);
    if (into > 0) {
      this.vel.addScaledVector(nrm, -into * 1.25);
      this.vel.multiplyScalar(0.92);
    }
  }

  collideWithSkaters() {
    const me = this.skater.position;
    for (const other of this.others) {
      if (other === this.skater) continue;
      const d = this._d.subVectors(me, other.position).setY(0);
      const dist = d.length();
      const min = this.p.bodyRadius * 2;
      if (dist >= min || dist < 1e-4) continue;
      d.divideScalar(dist);
      me.addScaledVector(d, min - dist);
      const into = -this.vel.dot(d);
      if (into > 0) this.vel.addScaledVector(d, into);
    }
  }

  // Which clip plays, and how fast, from what she is actually doing.
  animate() {
    const sk = this.skater;
    const anim = sk.animator;
    const inp = this.input;
    const v = this.speed;
    let state;
    if (this.mode === 'spin') state = 'spin';
    else if (this.mode === 'takeoff' || this.mode === 'air') state = 'jump';
    else if (this.mode === 'land') state = 'land';
    else if (this.braking) state = 'brake';
    else if (v < -0.25) state = 'backward';
    else if (inp.forward > 0 && v >= -0.3) state = 'skate';
    else if (Math.abs(v) < 0.25 && Math.abs(this.turnRate) < 0.3) state = 'idle';
    else if (Math.abs(this.turnRate) > 0.42 && Math.abs(v) > 0.8) state = this.turnRate > 0 ? 'turnLeft' : 'turnRight';
    else if (Math.abs(v) < 0.25) state = this.turnRate > 0 ? 'turnLeft' : 'turnRight'; // turning on the spot
    else state = 'glide';

    if (state !== this.state) {
      const fade = state === 'jump' ? 0.12 : state === 'land' ? 0.08 : state === 'brake' ? 0.18 : state === 'skate' && this.state === 'idle' ? 0.25 : 0.4;
      anim.play(state, { fade, restart: state === 'jump' || state === 'land' || state === 'brake' });
      if (state === 'skate') this.lastPhase = 0;
      this.state = state;
    }
    // stride rate follows speed
    if (state === 'skate') anim.setTimeScale(clamp(0.8 + Math.abs(v) / 5.5, 0.8, 1.55));
    else if (state === 'backward') anim.setTimeScale(clamp(0.6 + Math.abs(v) / 3, 0.6, 1.4));
    else if (state === 'spin') anim.setTimeScale(clamp(0.75 + this.timer / this.p.spinTime, 0.75, 1.6)); // winds down
    else if (state !== 'jump' && state !== 'land' && state !== 'brake') anim.setTimeScale(1);

    // a push starts at 0 (left) and 0.5 (right) of the Skate cycle
    if (state === 'skate') {
      const ph = anim.progress();
      const crossed = (edge) => (this.lastPhase < edge && ph >= edge) || (edge === 0 && ph < this.lastPhase);
      if (crossed(0)) skateEvents.emit('push-off', { skater: sk, side: 'left', position: sk.position.clone(), strength: clamp(Math.abs(v) / this.p.maxSpeed + 0.3, 0.3, 1) });
      if (crossed(0.5)) skateEvents.emit('push-off', { skater: sk, side: 'right', position: sk.position.clone(), strength: clamp(Math.abs(v) / this.p.maxSpeed + 0.3, 0.3, 1) });
      this.lastPhase = ph;
    }
  }
}

/** Push strength through the Skate clip: left push 0-0.3, right push 0.5-0.8. Averages ~1. */
export function pushCurve(u) {
  const bump = (a, b) => (u >= a && u < b ? Math.sin((Math.PI * (u - a)) / (b - a)) : 0);
  return (0.35 + 1.35 * (bump(0, 0.3) + bump(0.5, 0.8))) / 0.86;
}
