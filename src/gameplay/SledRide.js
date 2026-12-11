// The sled ride on the Sledding Hill.
//
// At the top, beside the red sled under the Start pavilion, E ("Ride the sled") starts it:
//   approach   she walks to the sled's left side
//   mount      steps over and sits down on it, takes the rope (the camera swings round to the front)
//   ready      a breath at the top
//   push       a few strokes with both hands in the snow until the slope takes the sled
//   ride       down the run: gravity, a little friction and air drag; A and D steer, S drags her
//              heels; the moguls rock the sled and her with it; snow sprays off the runners
//   (outrun)   the run flattens, the sled glides on and she digs her heels in to stop before the
//              bottom arch; the camera swings round in front of her
//   cheer      arms up
//   dismount   she stands up and steps off to the right; the view is hers again, on foot
// The sled waits at the bottom until she has walked away and it is out of sight, then it is back
// under the pavilion for the next ride.
//
// The ride is worked out in the run's own coordinates (s along it, d across it, see SledRun.js),
// so the sled always follows the groomed bed, and the banks either side keep it in.
import * as THREE from 'three';
import { RUN, runPoint, runTangent, runRight, runToWorld, runSurface, runSlope, runCurvature } from '../world/sled/SledRun.js';
import { terrainHeight } from '../world/Terrain.js';
import { SLED, buildReins } from '../world/sled/SledModel.js';
import { skateEvents } from '../systems/SkateEvents.js';

const G = 9.8;
const TAU = Math.PI * 2;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const rand = (a, b) => a + Math.random() * (b - a);

export const SLEDDING = {
  mu: 0.05, // runner friction
  drag: 0.035, // air (per m of speed squared)
  push: 2.6, // hands in the snow, at the peak of a stroke (m/s²)
  stroke: 0.7, // seconds per push stroke (the sledPush clip's length)
  pushUntil: RUN.platform + 3, // she pushes until the slope has the sled
  steer: 1.9, // m/s across the run, at full A or D and speed
  brake: 2.4, // S: heels in the snow (m/s²)
  stopAt: RUN.length - 2.2, // she stops before the bottom arch
  edge: RUN.bed - 0.42, // how far across the sled may run (runners inside the bed)
  hips: 0.075, // her hips bone above the seat slats
};

export class SledRide {
  constructor({ modes, hill, fx, cameras, ui }) {
    Object.assign(this, { modes, hill, fx, cameras, ui });
    this.skater = modes.skater;
    this.walking = modes.walking;
    this.input = modes.skating.input;
    this.sled = hill.sled;
    this.phase = null;
    this.r = null; // the ride's state while it runs
    this.camOwned = false;
    this.rides = 0;
    hill.sledAtTop = true;
    // the rope from the front bar to her hands while she rides
    this.reins = buildReins('red');
    for (const m of this.reins.meshes) {
      m.visible = false;
      m.name = 'SledReins';
      modes.ctx.scene.add(m);
    }
    this.seatLocal = new THREE.Vector3(0, SLED.seatY + SLEDDING.hips, SLED.seatZ);
    this.barEnds = [new THREE.Vector3(SLED.ropeX, SLED.bar.y, SLED.bar.z), new THREE.Vector3(-SLED.ropeX, SLED.bar.y, SLED.bar.z)];
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._c2 = new THREE.Vector3();
    this._sp = new THREE.Vector3();
    this._sv = new THREE.Vector3();
    this._t2 = new THREE.Vector2();
    this._r2 = new THREE.Vector2();
    this._s3 = new THREE.Vector3();
    this._frustum = new THREE.Frustum();
    this._m = new THREE.Matrix4();
    this._box = new THREE.Box3();
    // the prompt, on the sled under the pavilion
    const home = runToWorld(hill.sledHome.s, hill.sledHome.d);
    this.zone = modes.interactions.add({
      id: 'sled-ride',
      kind: 'sled',
      x: home.x,
      z: home.z,
      radius: 2.6,
      when: 'walking',
      label: 'Ride the sled',
      sub: 'Sledding Hill',
      available: () => this.hill.sledAtTop && !this.phase,
      action: () => this.start(),
    });
  }

  get riding() {
    return !!this.phase;
  }

  // --- getting on ---------------------------------------------------------------------------------------
  start() {
    const m = this.modes;
    if (m.state !== 'walking' || this.phase || !this.hill.sledAtTop) return false;
    m.state = 'sledding';
    m.interactions.enabled = false;
    m.ui?.prompt(null);
    this.phase = 'approach';
    this.t = 0;
    const spot = this.hill.mountSpot();
    const h = this.runHeading(this.hill.sledHome.s);
    this.walking.walkTo(spot, { speed: 1.3, faceAtEnd: h, onArrive: () => this.mount() });
    this.camView = m.view === 'firstPerson' ? 'firstPerson' : 'explore';
    return true;
  }

  mount() {
    const sk = this.skater;
    this.walking.stop();
    const s0 = this.hill.sledHome.s;
    const d0 = this.hill.sledHome.d;
    this.r = {
      s: s0,
      d: d0,
      v: 0,
      vd: 0,
      steer: 0,
      heading: this.runHeading(s0),
      pitch: 0,
      roll: 0,
      y: 0,
      vy: 0,
      bounce: 0,
      bounceV: 0,
      lean: 0,
      braking: 0,
      pushT: 0,
      sprayAcc: 0,
      dustAcc: 0,
      bump: 0,
      shake: 0,
      knock: 0,
    };
    this.placeSled(0);
    this.phase = 'mount';
    this.t = 0;
    this.from = sk.position.clone();
    this.fromHeading = sk.heading;
    sk.seat = { point: new THREE.Vector3(), k: 0 };
    sk.animator.play('sled', { fade: 0.75 });
    this.contactShape(true);
    this.takeCamera();
    this.ui?.hint?.(this.modes.view, 'sledding');
    skateEvents.emit('sled-mount', { position: sk.position.clone(), strength: 0.3 });
  }

  // --- per frame ----------------------------------------------------------------------------------------
  /** Every frame, riding or not: sends the sled home once she has left it at the bottom. */
  tick() {
    if (this.phase || this.hill.sledAtTop) return;
    const sk = this.skater;
    if (sk.position.distanceTo(this.sled.position) < 7) return;
    const cam = this.cameras.camera;
    cam.updateMatrixWorld();
    this._m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._m);
    this._box.setFromCenterAndSize(this.sled.position, this._v.set(1.4, 1, 1.4));
    if (this._frustum.intersectsBox(this._box) && cam.position.distanceTo(this.sled.position) < 60) return;
    this.hill.resetSled();
  }

  update(dt) {
    const sk = this.skater;
    const cam = this.cameras.camera;
    if (this.phase === 'approach') {
      this.t += dt;
      // a stuck walk (someone in the way): step the rest of the way
      if (this.t > 7) {
        sk.position.copy(this.hill.mountSpot());
        this.mount();
      } else {
        this.modes.updateWalking(dt);
        return;
      }
    }
    const r = this.r;
    this.t += dt;
    switch (this.phase) {
      case 'mount': {
        // step across onto the sled and sit, taking the rope
        const k = Math.min(1, this.t / 1.15);
        const e = k * k * (3 - 2 * k);
        this.placeSled(0);
        sk.position.lerpVectors(this.from, this.sled.position, e);
        sk.heading = this.fromHeading + wrap(r.heading - this.fromHeading) * e;
        sk.groundY = THREE.MathUtils.lerp(this.from.y, this.sled.position.y, e);
        sk.seat.k = smooth(0.12, 0.8, k);
        sk.tilt.set(r.pitch * e, r.roll * e);
        if (k > 0.45 && this.sled.userData.rope.visible) {
          this.sled.userData.rope.visible = false;
          this.showReins(true);
        }
        if (k >= 1) this.next('ready');
        break;
      }
      case 'ready':
        this.placeSled(dt);
        if (this.t > 0.55) {
          this.next('push');
          sk.animator.play('sledPush', { fade: 0.25 });
          this.ui?.toast('Hold on tight!');
        }
        break;
      case 'push':
        r.pushT += dt;
        this.physics(dt);
        if (r.s > SLEDDING.pushUntil && (r.pushT % SLEDDING.stroke) / SLEDDING.stroke > 0.92) {
          this.next('ride');
          sk.animator.play('sled', { fade: 0.35 });
        }
        break;
      case 'ride':
        this.physics(dt);
        // heels in the snow (S, or stopping at the bottom)
        sk.animator.play(r.braking > 0.25 ? 'sledBrake' : 'sled', { fade: 0.3 });
        if (r.s > RUN.slopeEnd && r.v < 0.12) {
          r.v = 0;
          this.next('stopped');
        }
        break;
      case 'stopped':
        this.physics(dt);
        if (this.t > 0.3) {
          this.next('cheer');
          this.reinsSlack = true; // she lets go: the rope drops onto the sled
          sk.animator.play('sledCheer', { fade: 0.35 });
          this.rides++;
          this.ui?.toast(this.rides === 1 ? 'What a ride!' : `Ride ${this.rides}: still fun`);
          skateEvents.emit('sled-finish', { position: sk.position.clone(), strength: 0.5 });
        }
        break;
      case 'cheer':
        this.physics(dt);
        if (this.t > 1.8) {
          this.next('dismount');
          sk.animator.play('idle', { fade: 0.9 });
          this.from = this.sled.position.clone();
          // off to her right, standing on the snow beside the sled
          const p = runToWorld(r.s - 0.1, r.d + 0.9);
          this.to = new THREE.Vector3(p.x, terrainHeight(p.x, p.z), p.z);
          this.fromHeading = sk.heading;
          this.showReins(false);
        }
        break;
      case 'dismount': {
        const k = Math.min(1, this.t / 1.05);
        const e = k * k * (3 - 2 * k);
        sk.seat.k = 1 - smooth(0.05, 0.75, k);
        sk.position.lerpVectors(this.from, this.to, smooth(0.2, 1, k));
        sk.groundY = THREE.MathUtils.lerp(this.from.y, this.to.y, e);
        sk.tilt.multiplyScalar(1 - damp(8, dt));
        sk.heading = this.fromHeading + wrap(this.fromHeading - 0.5 - this.fromHeading) * e;
        if (k >= 1) {
          this.finish();
          return;
        }
        break;
      }
    }
    if (this.phase && this.phase !== 'mount' && this.phase !== 'dismount') this.seatHer();
    if (sk.seat) sk.seat.point.copy(this.seatPoint());
    sk.update(dt, cam);
    this.updateReins(dt);
    this.updateCamera(dt);
  }

  next(phase) {
    this.phase = phase;
    this.t = 0;
  }

  // --- the sled on the run ------------------------------------------------------------------------------
  runHeading(s) {
    const t = runTangent(s, this._t2);
    return Math.atan2(t.x, t.y);
  }

  /** The run's physics, in small steps. */
  physics(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.step(h);
    this.placeSled(dt);
    this.spray(dt);
  }

  step(dt) {
    const r = this.r;
    const P = SLEDDING;
    const inp = this.input;
    const riding = this.phase === 'push' || this.phase === 'ride';
    const slope = runSlope(r.s);
    const cos = 1 / Math.hypot(1, slope);
    let a = -G * slope * cos - (r.v > 0 ? P.mu * G * cos : 0) - P.drag * r.v * r.v;
    if (this.phase === 'push') {
      // the hands are in the snow for the first 60% of each stroke
      const ph = (r.pushT % P.stroke) / P.stroke;
      if (ph < 0.6) a += P.push * 2 * Math.sin((ph / 0.6) * Math.PI) ** 2;
    }
    let braking = 0;
    if (riding && inp.forward < 0 && r.v > 0) {
      a -= P.brake;
      braking = 1;
    }
    // the outrun: let the sled run on, then heels in to stop before the arch
    if (r.s > RUN.slopeEnd - 2 && r.v > 0) {
      const need = (r.v * r.v) / (2 * Math.max(0.3, P.stopAt - r.s));
      const nat = P.mu * G + P.drag * r.v * r.v + (braking ? P.brake : 0);
      if (need > nat) {
        a -= need - nat;
        braking = Math.max(braking, Math.min(1, (need - nat) / 0.9));
      }
    }
    r.braking += (braking - r.braking) * damp(6, dt);
    r.v = Math.max(0, r.v + a * dt);
    if (!riding && this.phase !== 'stopped') r.v = 0;
    // across: A/D steering (more of it with speed), the dished bed easing her to the middle
    r.steer += ((riding ? inp.turn : 0) - r.steer) * damp(5, dt);
    const want = -r.steer * Math.min(P.steer, 0.32 * r.v);
    const dish = (-(runSurface(r.s, r.d + 0.05) - runSurface(r.s, r.d - 0.05)) / 0.1) * G * 0.6;
    // in a bend the sled swings a little wide, toward the outside bank (the dish holds it)
    const wide = r.v * r.v * runCurvature(r.s) * 0.2;
    r.vd += ((want - r.vd) * 2.6 + dish * Math.min(1, r.v / 2) + wide) * dt;
    if (r.v < 0.05) r.vd *= 1 - damp(8, dt);
    r.d += r.vd * dt;
    // the banks: running into one is a knock (a puff of snow, a little speed lost); steering on
    // against it just slides her along it
    r.knock -= dt;
    if (Math.abs(r.d) > P.edge) {
      const side = Math.sign(r.d);
      r.d = side * P.edge;
      if (r.vd * side > 0.35 && r.knock <= 0) {
        r.bump = Math.max(r.bump, Math.min(1, Math.abs(r.vd) / 1.2));
        r.vd *= -0.3;
        r.v *= 0.96;
        r.knock = 0.5;
      } else if (r.vd * side > 0) r.vd = 0;
    }
    r.s += r.v * dt;
  }

  /** Put the sled on the snow at (s, d): its height and tilt from the snow under its runners, its
   *  heading along its travel (and a touch into a turn). */
  placeSled(dt) {
    const r = this.r;
    const t = runTangent(r.s, this._t2);
    const right = runRight(r.s, this._r2);
    const vx = t.x * r.v + right.x * r.vd;
    const vz = t.y * r.v + right.y * r.vd;
    const along = Math.atan2(t.x, t.y);
    const travel = r.v > 0.3 ? Math.atan2(vx, vz) : along;
    const skid = r.steer * 0.12 * Math.min(1, r.v / 4);
    const want = travel + skid;
    r.heading = dt > 0 ? r.heading + wrap(want - r.heading) * damp(10, dt) : want;
    // heights under the runners, in run space (the sled is never more than a few degrees off the run)
    const yaw = wrap(r.heading - along);
    const fs = Math.cos(yaw) * 0.45;
    const fd = -Math.sin(yaw) * 0.45; // + heading turns toward her left, which is - d
    const front = runSurface(r.s + fs, r.d + fd);
    const back = runSurface(r.s - fs, r.d - fd);
    const left = runSurface(r.s - Math.sin(yaw) * 0.2, r.d - Math.cos(yaw) * 0.2);
    const rightH = runSurface(r.s + Math.sin(yaw) * 0.2, r.d + Math.cos(yaw) * 0.2);
    const y = (front + back + left + rightH) / 4;
    const pitch = -Math.atan2(front - back, 0.9);
    const roll = Math.atan2(left - rightH, 0.4);
    if (dt > 0) {
      // the body's bounce over the bumps: a soft spring kicked by the sled's vertical acceleration
      const vy = (y - r.y) / dt;
      const ay = THREE.MathUtils.clamp((vy - r.vy) / dt, -40, 40);
      r.vy = vy;
      r.bounceV += (-ay * 0.012 - r.bounce * 150 - r.bounceV * 15) * dt;
      r.bounce = THREE.MathUtils.clamp(r.bounce + r.bounceV * dt, -0.035, 0.035);
      r.pitch += (pitch - r.pitch) * damp(16, dt);
      r.roll += (roll - r.roll) * damp(16, dt);
      // she leans into a turn, and the sled rides up a little on its outside runner
      // (into the run's own bends too, more the faster she takes them)
      const bendLean = THREE.MathUtils.clamp(-r.v * r.v * runCurvature(r.s) * 0.06, -0.14, 0.14);
      r.lean += (-r.steer * 0.16 * Math.min(1, r.v / 3) + bendLean - r.lean) * damp(5, dt);
      r.bump *= 1 - damp(4, dt);
      r.shake = r.bump;
    } else {
      r.vy = 0;
      r.pitch = pitch;
      r.roll = roll;
    }
    r.y = y;
    const p = runToWorld(r.s, r.d, this._v);
    this.sled.position.set(p.x, y - 0.004, p.z);
    this.sled.rotation.set(r.pitch, r.heading, r.roll + r.lean * 0.35, 'YXZ');
    this.sled.updateMatrixWorld(true);
  }

  /** Her root on the sled, tilted with it (and leaning into turns). */
  seatHer() {
    const sk = this.skater;
    const r = this.r;
    sk.position.copy(this.sled.position);
    sk.groundY = this.sled.position.y;
    sk.heading = r.heading;
    sk.tilt.set(r.pitch, r.roll + r.lean);
    sk.seat.k = 1;
  }

  seatPoint(out = this._w) {
    out.copy(this.seatLocal).applyMatrix4(this.sled.matrixWorld);
    out.y += this.r?.bounce ?? 0;
    return out;
  }

  // --- snow off the runners -----------------------------------------------------------------------------
  spray(dt) {
    const fx = this.fx;
    const r = this.r;
    if (fx && this.phase === 'push') this.pushPuffs();
    if (!fx || r.v < 0.8) return;
    const sled = this.sled;
    const fwd = this._v.set(Math.sin(r.heading), 0, Math.cos(r.heading));
    const skid = Math.abs(r.steer) * Math.min(1, r.v / 4);
    // a fine plume from the back of both runners, more when steering hard or knocking a bank
    r.sprayAcc += (r.v * 90 + skid * 190 + r.bump * 240 + r.braking * 40) * dt;
    let n = Math.floor(r.sprayAcc);
    r.sprayAcc -= n;
    const at = this._sp;
    const vel = this._sv;
    while (n-- > 0) {
      const side = Math.random() < 0.5 ? -1 : 1;
      at.set(side * SLED.halfWidth, 0.03, rand(-0.5, -0.3)).applyMatrix4(sled.matrixWorld);
      const out = side * (0.18 + skid * 1.2) * rand(0.4, 1.1);
      // + x in sled space is her left: a tight fan out to each side, back and up, hugging the runner
      vel.set(fwd.z * out + rand(-0.12, 0.12), rand(0.6, 1.7) * Math.min(1.4, 0.4 + r.v * 0.15), -fwd.x * out + rand(-0.12, 0.12));
      vel.addScaledVector(fwd, r.v * rand(0.2, 0.5));
      // mostly fine powder, drawn as short streaks; now and then a clump, thrown lower and round
      if (Math.random() < 0.06) fx.spawn(0, at, vel.multiplyScalar(0.7), rand(0.3, 0.5), rand(0.04, 0.065), rand(0.75, 1), r.y);
      else fx.spawn(0, at, vel, rand(0.3, 0.7), rand(0.01, 0.028), rand(0.6, 0.95), r.y, 0.022);
    }
    // and powder hanging in the air behind her at speed
    r.puffAcc = (r.puffAcc ?? 0) + Math.max(0, r.v - 2) * (12 + skid * 10) * dt;
    let q = Math.floor(r.puffAcc);
    r.puffAcc -= q;
    while (q-- > 0) {
      const side = Math.random() < 0.5 ? -1 : 1;
      at.set(side * SLED.halfWidth, 0.03, rand(-0.85, -0.6)).applyMatrix4(sled.matrixWorld);
      // a faint, wide mist rather than puffs: big and very thin, so it reads as powder in the air.
      // Low, short-lived and soon left behind, so from the chase camera it hangs in her wake rather
      // than over her back
      vel.set(fwd.z * side * rand(0, 0.3), rand(0.1, 0.4), -fwd.x * side * rand(0, 0.3)).addScaledVector(fwd, r.v * rand(0.3, 0.5));
      fx.spawn(1, at, vel, rand(0.45, 0.8), rand(0.18, 0.34), rand(0.07, 0.12), r.y);
    }
    // heels in the snow: a spray and a cloud from her boots
    if (r.braking > 0.25 && r.v > 0.3) {
      const bones = this.skater.bones;
      r.dustAcc += r.braking * (6 + r.v * 4) * dt;
      let m = Math.floor(r.dustAcc);
      r.dustAcc -= m;
      while (m-- > 0) {
        const foot = Math.random() < 0.5 ? bones.lFoot : bones.rFoot;
        foot.getWorldPosition(at);
        at.y = r.y + 0.03;
        vel.set(rand(-0.4, 0.4), rand(0.5, 1.3), rand(-0.4, 0.4)).addScaledVector(fwd, r.v * rand(0.4, 0.9));
        fx.spawn(0, at, vel, rand(0.4, 0.9), rand(0.03, 0.07), rand(0.6, 0.95), r.y, 0.025);
        if (Math.random() < 0.35) fx.spawn(1, at, vel.multiplyScalar(0.4), rand(1.0, 1.6), rand(0.2, 0.34), rand(0.1, 0.18), r.y);
      }
    }
  }

  /**
   * Each push stroke jerks the sled forward: a small burst of snow from the back of both runners,
   * and a puff of powder. (Her gloves can't reach the snow from the seat, so it comes from the
   * runners, not her hands.)
   */
  pushPuffs() {
    const r = this.r;
    const ph = (r.pushT % SLEDDING.stroke) / SLEDDING.stroke;
    const was = r.pushPh ?? 1;
    r.pushPh = ph;
    // at the surge, a quarter of the way into the stroke
    if (!(was < 0.22 && ph >= 0.22) && !(was > ph && ph >= 0.22)) return;
    const fx = this.fx;
    const fwd = this._v.set(Math.sin(r.heading), 0, Math.cos(r.heading));
    const at = this._sp;
    const vel = this._sv;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        at.set(side * SLED.halfWidth, 0.03, rand(-0.55, -0.35)).applyMatrix4(this.sled.matrixWorld);
        const out = side * rand(0.2, 0.7);
        vel.set(fwd.z * out + rand(-0.2, 0.2), rand(0.4, 1.1), -fwd.x * out + rand(-0.2, 0.2)).addScaledVector(fwd, -rand(0.3, 1.1));
        if (Math.random() < 0.15) fx.spawn(0, at, vel, rand(0.3, 0.5), rand(0.045, 0.07), rand(0.75, 1), r.y);
        else fx.spawn(0, at, vel, rand(0.35, 0.7), rand(0.015, 0.04), rand(0.6, 0.95), r.y, 0.025);
      }
      at.set(side * SLED.halfWidth, 0.06, -0.5).applyMatrix4(this.sled.matrixWorld);
      vel.set(fwd.z * side * 0.25, rand(0.15, 0.3), -fwd.x * side * 0.25).addScaledVector(fwd, -0.3);
      fx.spawn(1, at, vel, rand(0.9, 1.3), rand(0.16, 0.24), rand(0.1, 0.15), r.y);
    }
  }

  // --- the rope -----------------------------------------------------------------------------------------
  showReins(on) {
    for (const m of this.reins.meshes) m.visible = on && this.camView !== 'firstPerson';
    this.reinsOn = on;
    if (!on) this.reinsSlack = false;
  }

  updateReins(dt = 0) {
    if (!this.reinsOn) return;
    const sk = this.skater;
    sk.root.updateMatrixWorld(true);
    const hands = [sk.bones.lHand, sk.bones.rHand];
    // seated with her heels on the bar, the rope bows out round her ankles; pushing, braking hard
    // (legs out wide) or let go, it runs straight
    const r = this.r;
    const seated = (this.phase === 'mount' || this.phase === 'ready' || this.phase === 'ride' || this.phase === 'stopped') && !this.reinsSlack;
    const bowTo = seated ? 1 - smooth(0.2, 0.5, r?.braking ?? 0) : 0;
    this.reinBow = dt > 0 ? (this.reinBow ?? bowTo) + (bowTo - (this.reinBow ?? bowTo)) * damp(7, dt) : bowTo;
    for (let i = 0; i < 2; i++) {
      const a = this._v.copy(this.barEnds[i]).applyMatrix4(this.sled.matrixWorld);
      const b = this._w;
      if (this.reinsSlack) {
        // let go: lying on the front of the seat
        b.set(i === 0 ? 0.07 : -0.07, SLED.seatY + 0.012, 0.16).applyMatrix4(this.sled.matrixWorld);
      } else {
        // in her hand, a little way into the palm from the wrist
        b.set(0, 0.06, 0.012);
        hands[i].localToWorld(b.divideScalar(hands[i].getWorldScale(this._s3).x));
      }
      // the bend: halfway along, or out beside her ankle (in sled space, just outside the curl)
      const c = this._c.lerpVectors(a, b, 0.5);
      if (this.reinBow > 0.001) {
        const sx = i === 0 ? 1 : -1;
        const out = this._c2.set(sx * 0.285, 0.5, 0.3).applyMatrix4(this.sled.matrixWorld);
        c.lerp(out, this.reinBow);
      }
      this.reins.set(i, a, c, b);
    }
  }

  /** The sled's shadow under her: longer and narrower than her own feet's. */
  contactShape(onSled) {
    const sk = this.skater;
    if (onSled) sk.contactShadow.scale.set(0.62, 1, 1.3);
    else sk.contactShadow.scale.set(0.85, 1, 0.75);
    sk.moonShadow.visible = !onSled && sk.root.visible;
  }

  // --- the camera ---------------------------------------------------------------------------------------
  // The third-person ride camera is an orbit round her in the run's own space: an angle (`theta`:
  // 0 straight ahead of her, PI behind, 3PI/2 at her left), a distance and a height above her. It
  // eases those three numbers, never its position, so every move goes round her, never through
  // her: from wherever the camera was to the front at the top, round behind her and a little to
  // the side for the run, and round in front of her again as she glides to a stop.
  takeCamera() {
    const cc = this.cameras;
    if (this.camView === 'firstPerson') cc.onFirstPerson?.(false);
    cc.setMode('cinematic');
    cc.controls.enabled = false;
    this.camOwned = true;
    const o = this.orbitOf(cc.camera.position);
    this.cam = { ...o, d: this.r.d, look: cc.target.clone(), lead: new THREE.Vector3(), settle: 0, fp: 0 };
    if (this.camView === 'firstPerson') this.showReins(this.reinsOn);
  }

  /** The view switches while she rides: on-foot views are the ride's camera; the others (village,
   *  rink) just show the ride from there. Returns true when the ride took the view. */
  takeView(view) {
    if (!this.phase || this.phase === 'approach') return false;
    if (view === 'explore' || view === 'firstPerson') {
      this.camView = view;
      if (!this.camOwned || this.cameras.mode !== 'cinematic') this.takeCamera();
      this.showReins(this.reinsOn);
      return true;
    }
    return false;
  }

  /** A world point as an orbit round her (see above). */
  orbitOf(p) {
    const r = this.r;
    const c = runPoint(r.s, this._t2);
    const ox = p.x - c.x;
    const oz = p.z - c.y;
    const t = runTangent(r.s, this._t2);
    const ds = ox * t.x + oz * t.y;
    const right = runRight(r.s, this._r2);
    const dd = (ox * right.x + oz * right.y - r.d) / 0.78;
    return { theta: Math.atan2(dd, ds), radius: Math.max(1.5, Math.hypot(ds, dd)), height: p.y - r.y };
  }

  /** The orbit as a world point: a little narrower across the run than along it, kept inside the
   *  arches' posts (and, under the start pavilion's roof, inside its posts), and never lower than
   *  the snow under it. */
  orbit(theta, radius, height, centreD, out) {
    const r = this.r;
    const ds = Math.cos(theta) * radius;
    // the pavilion's posts stand 2.2 m out, 1.15 m either side of the start: while the camera is
    // level with them it keeps to 1.75 m, easing back out to 3 m once it is past them
    const under = 1 - smooth(1.45, 2.6, Math.abs(r.s + ds - this.hill.startS));
    const lim = THREE.MathUtils.lerp(3.0, 1.75, under);
    const dd = THREE.MathUtils.clamp(centreD + Math.sin(theta) * radius * 0.78, -lim, lim);
    const p = runToWorld(r.s + ds, dd, out);
    p.y = Math.max(r.y + height, terrainHeight(p.x, p.z) + 0.6);
    return p;
  }

  updateCamera(dt) {
    const cc = this.cameras;
    if (!this.camOwned) return;
    if (cc.mode !== 'cinematic' || cc.tween || this.modes.view === 'cinematic') {
      // the viewer picked another view (the village, the rink): leave the camera to it
      this.camOwned = false;
      return;
    }
    const r = this.r;
    const sk = this.skater;
    const c = this.cam;
    const cam = cc.camera;
    const chest = this.seatPoint(new THREE.Vector3());
    chest.y += 0.32;
    if (this.camView === 'firstPerson') {
      // her eyes: just in front of her face, looking down the run with the sled
      const head = sk.bones.head.getWorldPosition(new THREE.Vector3());
      const fwd = new THREE.Vector3(Math.sin(r.heading), 0, Math.cos(r.heading));
      cam.position.copy(head).addScaledVector(fwd, 0.12).add(new THREE.Vector3(0, 0.08, 0));
      const ahead = runToWorld(r.s + 9, r.d * 0.7);
      ahead.y = runSurface(r.s + 9, r.d * 0.7) + 0.4;
      c.look.lerp(ahead, c.fp ? damp(10, dt) : 1);
      c.fp = 1;
      cam.up.set(0, 1, 0);
      cam.lookAt(c.look);
      cam.rotateZ(-(r.roll + r.lean) * 0.6);
      cc.target.copy(c.look);
      cc.setNear(0.05);
      cc.setFov(THREE.MathUtils.lerp(cam.fov, 64 + r.v * 0.9, damp(3, dt)));
      return;
    }
    c.fp = 0;
    // the shot by phase: the front at the top, behind and to her left down the run, round in front
    // as she slows at the bottom
    const swing = smooth(RUN.slopeEnd - 6, RUN.slopeEnd + 3, r.s);
    let theta;
    let radius;
    let height;
    let lift = 0; // aim above her chest (she sits lower in the frame)
    // (ahead and to her right at the top, so the lamp, the snowman and the firs out on the open
    // snow beside the start are behind her, not the bare hill above it; close and low, so she
    // fills the frame rather than the snow in front of her)
    const top = { radius: 2.85, height: 0.78, lift: 0.12 };
    if (this.phase === 'mount' || this.phase === 'ready') {
      theta = 0.62;
      radius = top.radius;
      height = top.height;
      lift = top.lift;
    } else if (this.phase === 'push') {
      const k = smooth(0.3, 1.9, r.pushT);
      theta = THREE.MathUtils.lerp(0.62, Math.PI + 0.36, k);
      radius = THREE.MathUtils.lerp(top.radius, 3.6, k);
      height = THREE.MathUtils.lerp(top.height, 1.55, k);
      lift = top.lift * (1 - k);
    } else {
      theta = THREE.MathUtils.lerp(Math.PI + 0.36 + r.steer * 0.1, TAU - 0.8, swing);
      radius = THREE.MathUtils.lerp(3.1 + r.v * 0.05, 3.6, swing);
      height = THREE.MathUtils.lerp(1.85 + r.v * 0.03, 1.15, swing);
    }
    // the first swing (from wherever the camera was) is slower than the follow
    c.settle = Math.min(1, c.settle + dt / 1.8);
    const rate = THREE.MathUtils.lerp(1.8, 4.5, c.settle);
    c.theta += wrap(theta - c.theta) * damp(rate, dt);
    c.radius += (radius - c.radius) * damp(rate, dt);
    c.height += (height - c.height) * damp(rate, dt);
    c.d += (r.d * 0.85 - c.d) * damp(3, dt);
    this.orbit(c.theta, c.radius, c.height, c.d, cam.position);
    // look past her down the run, about 10 m ahead, so she sits low in the frame and what is
    // coming (the arches, the village) shows above her head
    const lead = Math.min(8, 2 + r.v * 1.1) * (1 - swing);
    const ahead = runToWorld(r.s + 2 + lead, r.d * 0.8);
    ahead.y = runSurface(r.s + 2 + lead, r.d * 0.8) + 1.5;
    // (only once the camera is behind her: from her side, looking ahead would push her out of
    // the frame as the camera swings round at the push-off)
    const behind = smooth(0, 0.8, -Math.cos(c.theta));
    const leadWant = ahead.sub(chest).multiplyScalar(0.5 * (1 - swing) * Math.min(1, r.v / 2) * behind);
    c.lead.lerp(leadWant, damp(4, dt));
    const lookWant = chest.add(c.lead);
    lookWant.y += lift;
    c.look.lerp(lookWant, damp(THREE.MathUtils.lerp(3, 14, c.settle), dt));
    const look = this._w.copy(c.look);
    // a knock on the bank shakes the picture a little
    if (r.shake > 0.02) look.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(r.shake * 0.04));
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    cc.target.copy(look);
    cc.setNear(0.1);
    cc.setFov(THREE.MathUtils.lerp(cam.fov, 50 + Math.min(8, r.v * 1.0), damp(3, dt)));
  }

  /** Hand the camera back for walking, from where the ride's shot left it. */
  releaseCamera() {
    if (!this.camOwned) return;
    this.camOwned = false;
    const cc = this.cameras;
    const m = this.modes;
    const pos = cc.camera.position.clone();
    const look = cc.target.clone();
    cc.tween = null;
    cc.mode = 'cinematic'; // so the switch below always applies
    m.view = null;
    if (this.camView === 'firstPerson') {
      m.setView('firstPerson');
      cc.tween = null;
      cc.fp.yaw = this.skater.heading;
      cc.fp.pitch = -0.08;
      cc.setNear(0.05);
      cc.onFirstPerson?.(true);
      cc.setFov(62);
      return;
    }
    m.setView('explore');
    cc.tween = null;
    const t = cc.explorePoint();
    cc.explore.distance = THREE.MathUtils.clamp(pos.distanceTo(t), 3, 6);
    cc.explore.lastPoint.copy(t);
    cc.explore.blocked = 1000;
    cc.camera.position.copy(pos);
    cc.controls.target.copy(t);
    cc.camera.lookAt(t);
    cc.setNear(0.3);
    cc.setFov(50);
    void look;
  }

  // --- getting off --------------------------------------------------------------------------------------
  finish() {
    const sk = this.skater;
    const m = this.modes;
    sk.seat = null;
    sk.tilt.set(0, 0);
    sk.position.copy(this.to);
    sk.groundY = this.to.y;
    sk._last = null;
    this.contactShape(false);
    this.phase = null;
    this.hill.sledAtTop = false;
    this.walking.start();
    this.walking.faceTarget = null;
    m.state = 'walking';
    m.interactions.enabled = true;
    m.interactions.active = null;
    this.releaseCamera();
    m.ui?.hint(m.view, m.state);
  }

  /** Off the sled at once (quick travel, a film): she is put down by whoever called this. */
  cancel() {
    if (!this.phase) return;
    const sk = this.skater;
    this.walking.autopilot = null;
    sk.seat = null;
    sk.tilt.set(0, 0);
    this.showReins(false);
    this.contactShape(false);
    this.phase = null;
    this.camOwned = false;
    this.hill.resetSled();
    this.modes.state = 'walking';
    this.modes.interactions.enabled = true;
    this.walking.start();
  }
}
