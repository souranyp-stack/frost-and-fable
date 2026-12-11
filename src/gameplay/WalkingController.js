// On foot: the main skater walking around the village in her winter boots.
//
// Movement is camera-relative (W goes away from the camera, A to its left), with eased
// acceleration and deceleration. She turns smoothly toward where she is going (or, in first
// person, always faces where you look). Collision slides her along walls, fences, trees and
// benches using the CollisionSystem's distance field, in small sub-steps so she can't tunnel.
// Her feet follow the snow's height. The walk and brisk-walk clips play at the rate that keeps
// the planted boot still on the ground, and each heel strike is reported for footprints.
import * as THREE from 'three';
import { skateEvents } from '../systems/SkateEvents.js';

const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const WALKING = {
  walkSpeed: 1.45, // m/s
  fastSpeed: 2.7, // with Shift
  accel: 5.5,
  decel: 7.5,
  turnRate: 10, // how quickly she faces her direction of travel (1/s)
  radius: 0.28, // body radius for collisions
  jumpSpeed: 2.6,
  gravity: 9.8,
  takeoffDelay: 0.22,
  // natural speed of each clip at time scale 1: stance length / stance time
  clipSpeed: { walk: 0.89, walkFast: 1.6 },
};

export class WalkingController {
  constructor(skater, collision, input) {
    this.skater = skater;
    this.collision = collision;
    this.input = input; // the shared SkaterInput (WASD, Shift, Space)
    this.p = { ...WALKING };
    this.vel = new THREE.Vector3();
    this.enabled = false;
    this.firstPerson = false;
    this.lookYaw = 0; // camera yaw (radians, 0 = looking toward +z)
    this.mode = 'ground'; // ground | takeoff | air | land
    this.timer = 0;
    this.vy = 0;
    this.state = null;
    this.lastPhase = 0;
    this.autopilot = null; // { to: Vector3, speed, onArrive } for scripted steps (rink gate, shop doors)
    this.idleState = 'idle'; // what she does standing still (e.g. 'holdMug' with a hot chocolate)
    this._dir = new THREE.Vector3();
    this._step = new THREE.Vector3();
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  /** Begin walking from wherever she stands, carrying over `velocity` (e.g. from skating). */
  start(velocity = null) {
    this.enabled = true;
    this.vel.set(0, 0, 0);
    if (velocity) this.vel.set(velocity.x, 0, velocity.z);
    this.mode = 'ground';
    this.state = null;
  }

  stop() {
    this.enabled = false;
    this.autopilot = null;
  }

  /** Walk by herself to a point (used for stepping on and off the ice). */
  walkTo(to, { speed = 1.2, onArrive = null, faceAtEnd = null } = {}) {
    this.autopilot = { to: to.clone(), speed, onArrive, faceAtEnd };
  }

  update(dt, camera) {
    if (!this.enabled || dt <= 0) return;
    const p = this.p;
    const sk = this.skater;
    const inp = this.input;

    // --- what she wants to do ------------------------------------------------------------------------
    const want = this._dir.set(0, 0, 0);
    let top = inp.boost ? p.fastSpeed : p.walkSpeed;
    if (this.autopilot) {
      const ap = this.autopilot;
      want.subVectors(ap.to, sk.position).setY(0);
      const d = want.length();
      top = ap.speed;
      if (d < 0.06) {
        this.autopilot = null;
        this.vel.multiplyScalar(0.3);
        if (ap.faceAtEnd !== null) this.faceTarget = ap.faceAtEnd;
        ap.onArrive?.();
        if (!this.enabled) return; // handed over (e.g. back to skating): don't touch her again
        want.set(0, 0, 0);
      } else {
        want.divideScalar(d);
        top = Math.min(ap.speed, Math.max(0.5, d * 3));
      }
    } else if (this.mode !== 'air' && this.mode !== 'takeoff') {
      const f = inp.forward;
      const t = inp.turn;
      if (f || t) {
        // camera-relative: forward is where the camera looks, flattened
        const fx = Math.sin(this.lookYaw);
        const fz = Math.cos(this.lookYaw);
        // camera right = forward x up = (-fz, 0, fx); A (turn = +1) goes left
        want.set(fx * f + fz * t, 0, fz * f - fx * t).normalize();
      }
      if (inp.take('Space') && this.mode === 'ground') {
        this.mode = 'takeoff';
        this.timer = p.takeoffDelay;
      }
    }

    // --- velocity: ease toward the wanted velocity -------------------------------------------------------
    const target = want.multiplyScalar(this.mode === 'land' ? top * 0.5 : top);
    if (this.mode !== 'air') {
      const dv = this._step.subVectors(target, this.vel).setY(0);
      const rate = (target.lengthSq() > this.vel.lengthSq() ? p.accel : p.decel) * dt;
      const len = dv.length();
      if (len > rate) dv.multiplyScalar(rate / len);
      this.vel.add(dv);
    }

    // --- jumps ---------------------------------------------------------------------------------------------
    this.timer -= dt;
    if (this.mode === 'takeoff' && this.timer <= 0) {
      this.mode = 'air';
      this.vy = p.jumpSpeed;
      skateEvents.emit('jump-takeoff', { skater: sk, position: sk.position.clone(), strength: 0.4, surface: 'snow' });
    } else if (this.mode === 'air') {
      this.vy -= p.gravity * dt;
      sk.air += this.vy * dt;
      if (sk.air <= 0) {
        const fall = -this.vy;
        sk.air = 0;
        this.vy = 0;
        this.mode = 'land';
        this.timer = 0.35;
        skateEvents.emit('jump-land', { skater: sk, position: sk.position.clone(), fall, strength: Math.min(1, fall / 4), surface: 'snow' });
      }
    } else if (this.mode === 'land' && this.timer <= 0) {
      this.mode = 'ground';
    }

    // --- move in small steps, sliding along anything solid ------------------------------------------------
    const move = this._step.copy(this.vel).multiplyScalar(dt);
    const steps = Math.max(1, Math.ceil(move.length() / 0.08));
    move.divideScalar(steps);
    for (let i = 0; i < steps; i++) {
      sk.position.add(move);
      if (!this.autopilot) this.collision.resolve(sk.position, p.radius);
    }
    // whatever pushed her (a wall) also takes that speed away
    if (!this.autopilot && this._last) {
      const real = sk.position.x - this._last.x;
      const realZ = sk.position.z - this._last.z;
      if (Math.hypot(real, realZ) < this.speed * dt * 0.5 && this.speed > 0.3) this.vel.multiplyScalar(0.85);
    }
    (this._last ??= new THREE.Vector3()).copy(sk.position);

    // --- facing --------------------------------------------------------------------------------------------
    if (this.firstPerson && !this.autopilot) {
      sk.heading = this.lookYaw;
    } else {
      const sp = this.speed;
      if (sp > 0.15) {
        const wantH = Math.atan2(this.vel.x, this.vel.z);
        sk.heading += wrap(wantH - sk.heading) * damp(p.turnRate * Math.min(1, sp / 0.8), dt);
        this.faceTarget = null;
      } else if (this.faceTarget != null) {
        sk.heading += wrap(this.faceTarget - sk.heading) * damp(6, dt);
      }
    }

    // --- ground ----------------------------------------------------------------------------------------------
    const g = this.collision.groundHeight(sk.position.x, sk.position.z);
    sk.groundY = this.groundOverride ?? g;
    sk.position.y = sk.groundY;

    this.animate(dt);
  }

  animate() {
    const sk = this.skater;
    const anim = sk.animator;
    const sp = this.speed;
    let state;
    if (this.mode === 'takeoff' || this.mode === 'air') state = 'jump';
    else if (this.mode === 'land') state = 'land';
    else if (sp < 0.12) state = this.idleState;
    else if (sp > (this.p.walkSpeed + this.p.fastSpeed) / 2) state = 'walkFast';
    else state = 'walk';
    if (state !== this.state) {
      const fade = state === 'jump' ? 0.12 : state === 'land' ? 0.1 : state === 'idle' ? 0.3 : 0.22;
      anim.play(state, { fade, restart: state === 'jump' || state === 'land' });
      this.state = state;
      this.lastPhase = anim.progress();
    }
    if (state === 'walk' || state === 'walkFast') {
      // play the stride at the rate that keeps the planted boot still
      anim.setTimeScale(THREE.MathUtils.clamp(sp / this.p.clipSpeed[state], 0.45, 1.9));
      // heel strikes: left at 0, right at 0.5 of the cycle
      const ph = anim.progress();
      const crossed = (e) => (this.lastPhase < e && ph >= e) || (e === 0 && ph < this.lastPhase);
      if (crossed(0)) skateEvents.emit('footstep', { skater: sk, side: 'left', position: sk.position.clone(), strength: Math.min(1, sp / this.p.fastSpeed) });
      if (crossed(0.5)) skateEvents.emit('footstep', { skater: sk, side: 'right', position: sk.position.clone(), strength: Math.min(1, sp / this.p.fastSpeed) });
      this.lastPhase = ph;
    } else if (state === this.idleState) anim.setTimeScale(1);
  }
}
