// The cinematic tour: one continuous camera move through the village, for showing it off and
// for recording. Eight shots, no cuts:
//   01 above the pines, the whole village below        05 a slow orbit around the rink
//   02 descending toward the lit entrance               06 toward the giant Christmas tree
//   03 through the glowing arches at walking height     07 along the market storefronts to the fire
//   04 the rink revealed, all four skaters moving       08 down behind her, handing over control
//
// Position and aim each follow a centripetal Catmull-Rom spline through the keyframes, walked by
// arc length. The distance along each spline over time is a monotone cubic through the keyframe
// times, so the camera speeds up and slows down smoothly, never stops dead mid-tour and starts and
// ends at rest. The camera always looks with world up, so it never rolls. Any key, click or
// scroll ends the tour and hands control back from wherever the camera is.
import * as THREE from 'three';

// [time s, camera position, look-at point, field of view]
const KEYS = [
  [0, [26, 44, 128], [0, 3, -6], 40], // 01
  [6, [15, 27, 101], [0, 3, 38], 42],
  [11, [4.5, 9, 77], [0, 3.2, 54], 46], // 02
  [15.5, [0.4, 2.1, 61], [0, 2.0, 49], 52], // 03
  [20.5, [0, 1.8, 41], [0, 1.75, 31], 54],
  [25, [0, 2.1, 24], [0, 1.2, 12], 52],
  [29, [0.6, 6.4, 19], [0, 0.6, 0.5], 46], // 04
  [33.5, [18.5, 9.6, 17], [0, 0.6, -0.5], 44], // 05: high enough to clear the light poles
  [38, [27, 9.5, -3.5], [0, 0.7, -1], 44],
  [42.5, [16, 10, -19.5], [0, 0.9, -2], 44],
  [47, [6.5, 6, -14.5], [0, 7, -25], 48], // 06
  [52, [12, 5, -16.5], [20, 2.6, -27], 50], // 07
  [57, [27.8, 6, -12.5], [37, 2.4, -4], 50],
  [62, [29, 4.6, 4.5], [28, 1.4, 17], 50],
  [66.5, [21, 6.5, 12.5], [26, 1, 19], 48],
]; // 08 is appended live: behind the player

/** Fritsch-Carlson monotone cubic through (xs, ys), zero slope at both ends. */
function monotone(xs, ys) {
  const n = xs.length;
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else {
      // Fritsch-Butland weights: w1 = 2h(i) + h(i-1), w2 = h(i) + 2h(i-1)
      const h0 = xs[i] - xs[i - 1];
      const h1 = xs[i + 1] - xs[i];
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Arc length along `curve` at each of its control points (uniform parameter i / (n - 1)). */
function controlLengths(curve, count) {
  const N = 4000;
  const lengths = curve.getLengths(N);
  return Array.from({ length: count }, (_, i) => lengths[Math.round((i / (count - 1)) * N)]);
}

/**
 * Plays camera programs. A program is { keys, events?, onFrame?, interruptible?, loop?, end? }:
 *   keys:   [time, position, look-at, fov] keyframes (as above)
 *   events: [{ t, fn }] fired once as playback passes them (character cues, doors, titles)
 *   onFrame(t, dt): called every frame while playing (e.g. to drive a skating character)
 *   interruptible: 'any' (any key, click or scroll ends it) or a list of key codes
 *   loop: start again at the end (Showcase)
 *   end(interrupted): called when it stops
 *   clock(): optional, the program's own time (e.g. the music's), followed instead of frame time
 *            so picture and score stay together; null while it has none
 *   dips: times of a dip to black (a quarter second down, a third of a second up)
 * A key may end with 'cut': the camera jumps there, and a new spline starts from that key.
 * The built-in 'tour' program is the 72 s village tour above.
 * In portrait (9:16) framing the camera keeps its aim but steps back and widens its lens,
 * within the space around it, so the subject still fits the narrow frame.
 */
export class CinematicDirector {
  constructor(cameraController, { finale, onEnd, collisionAt = null }) {
    this.cc = cameraController;
    this.camera = cameraController.camera;
    this.finale = finale;
    this.onEnd = onEnd;
    this.collisionAt = collisionAt; // (position) -> collision for portrait clearance
    this.playing = false;
    this.paused = false;
    this.portrait = false;
    this.program = null;
    this.dip = 0; // 0..1, a dip to black between shots
    const stop = (e) => {
      // (the click that started a program shouldn't also end it; keys always count)
      if (!this.playing || (this.t < 0.4 && e.type !== 'keydown')) return;
      const rule = this.program?.interruptible ?? 'any';
      if (e.type === 'keydown') {
        if (e.code === 'KeyH' || e.code === 'KeyP' || e.code === 'KeyM' || e.repeat) return; // interface, pause, music
        if (rule !== 'any' && !rule.includes(e.code)) return;
      } else if (rule !== 'any') return;
      this.stop(true);
    };
    for (const type of ['keydown', 'mousedown', 'wheel', 'touchstart']) window.addEventListener(type, stop, { passive: true });
  }

  get duration() {
    return this.keys ? this.keys[this.keys.length - 1][0] : 0;
  }

  /** Play the tour (default) or a program object. */
  play(program = 'tour') {
    if (program === 'tour') {
      const end = this.finale();
      const last = KEYS[KEYS.length - 1][0];
      program = { name: 'tour', keys: [...KEYS, [last + 5.5, end.position.toArray(), end.target.toArray(), end.fov ?? 46]], interruptible: 'any', end: (i) => this.onEnd?.(i) };
    }
    this.program = program;
    program.start?.();
    this.load(program.keys);
    this.t = 0;
    this.fired = new Set();
    this.playing = true;
    this.paused = false;
    this.cc.setMode('cinematic');
  }

  load(keys) {
    this.keys = keys;
    // split at cuts: each shot is its own spline
    this.segments = [];
    let cur = [];
    for (const k of keys) {
      if (k[4] === 'cut' && cur.length) {
        this.segments.push(cur);
        cur = [];
      }
      cur.push(k);
    }
    this.segments.push(cur);
    this.segments = this.segments.map((seg) => this.spline(seg.length > 1 ? seg : [seg[0], [seg[0][0] + 1, seg[0][1].map((x) => x + 1e-3), seg[0][2].map((x) => x + 1e-3), seg[0][3]]]));
    this._p = new THREE.Vector3();
    this._l = new THREE.Vector3();
  }

  spline(keys) {
    const v = (a) => new THREE.Vector3(...a);
    const posCurve = new THREE.CatmullRomCurve3(keys.map((k) => v(k[1])), false, 'centripetal');
    const lookCurve = new THREE.CatmullRomCurve3(keys.map((k) => v(k[2])), false, 'centripetal');
    const times = keys.map((k) => k[0]);
    return {
      t0: times[0],
      posCurve,
      lookCurve,
      posLen: posCurve.getLength(),
      lookLen: lookCurve.getLength(),
      posAt: monotone(times, controlLengths(posCurve, keys.length)),
      lookAt: monotone(times, controlLengths(lookCurve, keys.length)),
      fovAt: monotone(times, keys.map((k) => k[3])),
    };
  }

  /** How dark a dip to black is at time t (0 none, 1 black). */
  dipAt(t) {
    let a = 0;
    for (const d of this.program?.dips ?? []) {
      if (t > d - 0.25 && t <= d) a = Math.max(a, THREE.MathUtils.smoothstep(t, d - 0.25, d));
      else if (t > d && t < d + 0.35) a = Math.max(a, 1 - THREE.MathUtils.smoothstep(t, d, d + 0.35));
    }
    return a;
  }

  /** Jump to time t (testing, scrubbing): events up to t fire on the next frame, in order. */
  seek(t) {
    if (!this.playing) return;
    if (t < this.t) {
      // backwards: put the scene back to the start, then replay the cues up to t
      this.program.restart?.();
      this.fired = new Set();
    }
    this.t = THREE.MathUtils.clamp(t, 0, this.duration);
    this.program.seek?.(this.t);
  }

  stop(interrupted = false) {
    if (!this.playing) return;
    if (this.paused) this.program?.pause?.(false);
    this.playing = false;
    this.dip = 0;
    this.paused = false;
    const p = this.program;
    this.program = null;
    p?.end?.(interrupted);
  }

  togglePause() {
    if (this.playing) {
      this.paused = !this.paused;
      this.program.pause?.(this.paused);
    }
    return this.paused;
  }

  /** Start the current program again from the top. */
  replay() {
    if (!this.program) return;
    const p = this.program;
    if (this.paused) p.pause?.(false);
    if (p.start) this.play(p); // (start() resets everything itself)
    else {
      p.restart?.();
      this.play(p);
    }
  }

  update(dt) {
    if (!this.playing) return;
    const p = this.program;
    let step = this.paused ? 0 : dt;
    const c = !this.paused && p.clock ? p.clock() : null;
    if (c != null) {
      // follow the program's clock (the music), never running backwards
      step = Math.max(0, Math.min(this.duration, c) - this.t);
      this.t += step;
    } else this.t = Math.min(this.duration, this.t + step);
    for (const [i, ev] of (p.events ?? []).entries()) {
      if (!this.fired.has(i) && this.t >= ev.t) {
        this.fired.add(i);
        ev.fn();
      }
    }
    if (step) p.onFrame?.(this.t, step);
    let seg = this.segments[0];
    for (const sg of this.segments) if (this.t >= sg.t0) seg = sg;
    const u = THREE.MathUtils.clamp(seg.posAt(this.t) / seg.posLen, 0, 1);
    const w = THREE.MathUtils.clamp(seg.lookAt(this.t) / seg.lookLen, 0, 1);
    seg.posCurve.getPointAt(u, this._p);
    seg.lookCurve.getPointAt(w, this._l);
    let fov = seg.fovAt(this.t);
    if (this.portrait) fov = this.toPortrait(this._p, this._l, fov);
    this.camera.position.copy(this._p);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this._l);
    this.cc.controls.target.copy(this._l);
    this.cc.setFov(fov);
    this.dip = this.dipAt(this.t);
    if (this.t >= this.duration) {
      if (p.loop) {
        p.restart?.();
        this.t = 0;
        this.fired = new Set();
      } else this.stop(false);
    }
  }

  /** 9:16: step back along the line of sight (as far as walls allow) and widen the lens. */
  toPortrait(pos, look, fov) {
    const dir = pos.clone().sub(look);
    const len = dir.length();
    if (len < 1e-3) return fov + 14;
    dir.divideScalar(len);
    const want = len * 1.5;
    const col = this.collisionAt?.(pos);
    const room = col ? col.clearDistance(look, dir, want) : want;
    const k = Math.max(1, Math.min(want, room) / len);
    pos.copy(look).addScaledVector(dir, len * k);
    return Math.min(78, fov + 10 + (1.5 - k) * 28);
  }

  /** Which shot of the tour is on screen (1-8), for the UI. */
  get shot() {
    const marks = [0, 11, 15.5, 29, 33.5, 47, 52, 66.5];
    let s = 1;
    for (let i = 0; i < marks.length; i++) if (this.t >= marks[i]) s = i + 1;
    return s;
  }
}
