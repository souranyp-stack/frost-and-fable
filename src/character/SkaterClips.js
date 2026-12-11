// Authored skating clips, baked into ordinary THREE.AnimationClips so they play through the
// same AnimationMixer as clips from a GLB. They are the stand-ins until hand-made Blender
// animations arrive: a GLB clip with a matching name always wins (see SkaterAnimator).
//
// Poses are written in the character's own space: she faces +Z, +X is her left, +Y is up.
// Each bone gets [x, y, z] degrees applied about those axes at the bone, on top of the rest
// pose, so the numbers read the same for every bone whatever its roll:
//   thighs  -X forward / +X back, Z out to the side (left +Z, right -Z)
//   shins   +X bends the knee       feet  +X toes down
//   spine   +X leans forward, +Y turns to her left, -Z leans to her left
//   arms    left +Z raises, -Y swings forward (right side mirrored: [x, -y, -z])
//   hips    the whole body; `hipsPos` moves it in metres
import * as THREE from 'three';
import { mirrorKey } from './skeleton.js';

const D2R = Math.PI / 180;
const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;

/** Rest-pose data needed to turn character-space rotations into bone-local quaternions. */
export class PoseRig {
  constructor(model, bones) {
    this.bones = bones;
    this.rest = {};
    model.updateMatrixWorld(true);
    const modelInv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    const m = new THREE.Matrix4();
    for (const [key, bone] of Object.entries(bones)) {
      m.multiplyMatrices(modelInv, bone.matrixWorld);
      const qModel = new THREE.Quaternion();
      m.decompose(new THREE.Vector3(), qModel, new THREE.Vector3());
      this.rest[key] = {
        qLocal: bone.quaternion.clone(),
        qModel,
        qModelInv: qModel.clone().invert(),
        pos: bone.position.clone(),
      };
    }
    // hips offsets are given in character space; convert through the hips' parent
    const hips = bones.hips;
    m.multiplyMatrices(modelInv, hips.parent.matrixWorld);
    this.hipsParentInv = new THREE.Matrix3().setFromMatrix4(m).invert();
    this._e = new THREE.Euler();
    this._q = new THREE.Quaternion();
  }

  /** bone-local quaternion for a character-space rotation given in degrees */
  local(key, deg, out = new THREE.Quaternion()) {
    const r = this.rest[key];
    if (!deg) return out.copy(r.qLocal);
    this._q.setFromEuler(this._e.set(deg[0] * D2R, deg[1] * D2R, deg[2] * D2R, 'YXZ'));
    // qLocal * (qModel^-1 * delta * qModel): rotate about character axes at the bone
    return out.copy(r.qModelInv).multiply(this._q).multiply(r.qModel).premultiply(r.qLocal);
  }

  hipsPosition(offset, out = new THREE.Vector3()) {
    out.set(offset[0], offset[1], offset[2]).applyMatrix3(this.hipsParentInv);
    return out.add(this.rest.hips.pos);
  }
}

/** Sample pose(t) at fps and bake quaternion tracks (plus a hips position track). */
export function bakeClip(rig, name, duration, poseAt, fps = 30) {
  const frames = Math.max(2, Math.round(duration * fps) + 1);
  const samples = [];
  const keys = new Set();
  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * duration;
    const p = poseAt(t);
    samples.push({ t, p });
    for (const k of Object.keys(p)) if (k !== 'hipsPos') keys.add(k);
  }
  const tracks = [];
  const q = new THREE.Quaternion();
  for (const key of keys) {
    const bone = rig.bones[key];
    if (!bone) continue;
    const times = [];
    const values = [];
    for (const s of samples) {
      times.push(s.t);
      rig.local(key, s.p[key], q);
      values.push(q.x, q.y, q.z, q.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
  }
  if (samples.some((s) => s.p.hipsPos)) {
    const v = new THREE.Vector3();
    const times = [];
    const values = [];
    for (const s of samples) {
      times.push(s.t);
      rig.hipsPosition(s.p.hipsPos || [0, 0, 0], v);
      values.push(v.x, v.y, v.z);
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${rig.bones.hips.name}.position`, times, values));
  }
  return new THREE.AnimationClip(name, duration, tracks);
}

// --- pose helpers -----------------------------------------------------------------------

/** set a left-side value and its mirrored right-side twin */
function sym(p, part, deg) {
  p['l' + part] = deg;
  p['r' + part] = [deg[0], -deg[1], -deg[2]];
}

/** mirror a whole pose left <-> right (for turnRight from turnLeft) */
function mirrorPose(p) {
  const out = {};
  for (const [k, v] of Object.entries(p)) {
    if (k === 'hipsPos') out.hipsPos = [-v[0], v[1], v[2]];
    else out[mirrorKey(k)] = [v[0], -v[1], -v[2]];
  }
  return out;
}

// Knees soft, blades flat: a thigh flex f needs roughly a 2f knee bend and f foot correction.
function legs(p, side, flex, out = 0, bendExtra = 0) {
  const s = side === 'l' ? 1 : -1;
  p[side + 'Thigh'] = [-flex, 0, out * s];
  p[side + 'Shin'] = [flex * 1.75 + bendExtra, 0, 0];
  p[side + 'Foot'] = [-flex * 0.75 - bendExtra, 0, 0];
}

// --- the clips ----------------------------------------------------------------------------

function idle(t) {
  const w = (TAU * t) / 4;
  const p = {};
  p.hipsPos = [0.01 * Math.sin(w), -0.018 - 0.004 * Math.sin(2 * w), 0];
  p.hips = [0, 0, 1.4 * Math.sin(w)];
  legs(p, 'l', 9 + 1.5 * Math.sin(w));
  legs(p, 'r', 9 - 1.5 * Math.sin(w));
  p.spine = [3 + 1.2 * Math.sin(2 * w), 0, -1.4 * Math.sin(w)];
  p.chest = [2 + 1.5 * Math.sin(2 * w + 0.4), 0, 0];
  p.neck = [0, 0, 0];
  p.head = [-3 + 2 * Math.sin(2 * w + 1), 9 * Math.sin(w + 1), 2 * Math.sin(w)];
  sym(p, 'Arm', [0, -6, -30 + 2 * Math.sin(2 * w)]);
  sym(p, 'Fore', [0, -14, 0]);
  sym(p, 'Hand', [0, 0, 4]);
  p.pony = [4 * Math.sin(2 * w + 0.6), 0, 3 * Math.sin(w + 0.3)];
  p.pony1 = [3 * Math.sin(2 * w + 1.2), 0, 3 * Math.sin(w + 0.9)];
  return p;
}

// A personal idle for the secondary skaters: same breathing and weight shift as idle(), with
// their own stance, arm hold and head tilt, and a different rhythm so no two sway in sync.
//   style: { period, flex, hipShift, lean, armY, armZ, fore, headTilt, headTurn, weight }
function styledIdle(t, s) {
  const w = (TAU * t) / s.period;
  const p = {};
  p.hipsPos = [s.hipShift + 0.01 * Math.sin(w), -0.018 - 0.004 * Math.sin(2 * w), 0];
  p.hips = [0, s.weight * 4, 1.4 * Math.sin(w) + s.weight * 3];
  legs(p, 'l', s.flex + 1.5 * Math.sin(w) + s.weight * 3);
  legs(p, 'r', s.flex - 1.5 * Math.sin(w) - s.weight * 3);
  p.spine = [s.lean + 1.2 * Math.sin(2 * w), 0, -1.4 * Math.sin(w) - s.weight * 2];
  p.chest = [2 + 1.5 * Math.sin(2 * w + 0.4), 0, 0];
  p.neck = [0, 0, 0];
  p.head = [-3 + 2 * Math.sin(2 * w + 1), s.headTurn + 7 * Math.sin(w + 1), s.headTilt + 2 * Math.sin(w)];
  sym(p, 'Arm', [0, s.armY, s.armZ + 2 * Math.sin(2 * w)]);
  sym(p, 'Fore', [0, s.fore, 0]);
  sym(p, 'Hand', [0, 0, 4]);
  p.pony = [4 * Math.sin(2 * w + 0.6), 0, 3 * Math.sin(w + 0.3)];
  p.pony1 = [3 * Math.sin(2 * w + 1.2), 0, 3 * Math.sin(w + 0.9)];
  return p;
}

/** An idle clip in a given style (see styledIdle). */
export function idleClip(rig, style) {
  return bakeClip(rig, 'Idle', style.period, (t) => styledIdle(t, style));
}

function skate(t, period) {
  const ph = (TAU * t) / period; // one cycle = a push on each leg
  const sl = 0.5 + 0.5 * Math.sin(ph); // left push amount
  const sr = 1 - sl;
  const p = {};
  p.hipsPos = [0.045 * Math.sin(ph), -0.1 + 0.014 * Math.cos(2 * ph), 0];
  p.hips = [4, 6 * Math.sin(ph), -3 * Math.sin(ph)];
  // support leg deep, push leg extends out and back
  for (const [side, s] of [['l', sl], ['r', sr]]) {
    const sg = side === 'l' ? 1 : -1;
    p[side + 'Thigh'] = [lerp(-38, 6, s), 0, sg * lerp(0, 24, s)];
    p[side + 'Shin'] = [lerp(62, 16, s), 0, 0];
    p[side + 'Foot'] = [lerp(-22, 12, s), 0, sg * lerp(0, -8, s)];
  }
  p.spine = [20, -4 * Math.sin(ph), 2 * Math.sin(ph)];
  p.chest = [10, -7 * Math.sin(ph), 0];
  p.neck = [-8, 0, 0];
  p.head = [-14, 3 * Math.sin(ph), 0];
  // contralateral arm swing
  const sw = Math.sin(ph);
  p.lArm = [0, 48 * sw, -40 + 8 * Math.abs(sw)];
  p.rArm = [0, 48 * sw, 40 - 8 * Math.abs(sw)];
  p.lFore = [0, -22 - 10 * Math.max(0, -sw), 0];
  p.rFore = [0, 22 + 10 * Math.max(0, sw), 0];
  sym(p, 'Hand', [0, 0, 6]);
  p.pony = [-18 + 4 * Math.sin(2 * ph), 0, 5 * Math.sin(ph)];
  p.pony1 = [-10 + 5 * Math.sin(2 * ph + 0.8), 0, 6 * Math.sin(ph + 0.6)];
  return p;
}

function glide(t) {
  const w = (TAU * t) / 3;
  const p = {};
  p.hipsPos = [0.012 * Math.sin(w), -0.06, 0];
  p.hips = [2, 0, 2.5 * Math.sin(w)];
  legs(p, 'l', 20, 2);
  legs(p, 'r', 20, 2);
  p.spine = [14, 0, -2 * Math.sin(w)];
  p.chest = [5, 0, -1 * Math.sin(w)];
  p.neck = [-4, 0, 0];
  p.head = [-8, 4 * Math.sin(w * 0.5 + 0.5), 0];
  p.lArm = [0, -10, 22 + 3 * Math.sin(w)];
  p.rArm = [0, 10, -22 + 3 * Math.sin(w)];
  sym(p, 'Fore', [0, -10, 0]);
  sym(p, 'Hand', [0, 0, -6]);
  p.pony = [-12 + 3 * Math.sin(w * 2), 0, 3 * Math.sin(w)];
  p.pony1 = [-8 + 3 * Math.sin(w * 2 + 0.7), 0, 3 * Math.sin(w + 0.6)];
  return p;
}

function turnLeft(t) {
  const w = (TAU * t) / 2;
  const p = glide(t);
  p.hipsPos = [0.03, -0.075, 0];
  p.hips = [3, 7, -11 + 1.5 * Math.sin(w)]; // lean into the turn
  legs(p, 'l', 26, 0);
  legs(p, 'r', 18, -4);
  p.spine = [12, 7, -3];
  p.chest = [4, 8, 0];
  p.head = [-6, 16, 5];
  p.lArm = [0, 8, -8]; // inside arm low and back
  p.rArm = [0, 34, -14]; // outside arm reaches forward
  p.rFore = [0, 18, 0];
  p.pony = [-10, 0, 10];
  p.pony1 = [-6, 0, 12 + 2 * Math.sin(w * 2)];
  return p;
}

function brake(t, dur) {
  // hockey stop: hips swing side-on, knees drop, upper body stays facing forward
  const k = Math.min(1, t / (dur * 0.28));
  const e = 1 - Math.pow(1 - k, 3);
  const settle = t > dur * 0.28 ? Math.sin(((t - dur * 0.28) / (dur * 0.72)) * Math.PI) * 0.15 : 0;
  const p = {};
  p.hipsPos = [0, lerp(-0.02, -0.13, e) + 0.03 * settle, 0];
  p.hips = [lerp(0, -4, e), lerp(0, 62, e), lerp(0, 9, e)];
  for (const side of ['l', 'r']) {
    const sg = side === 'l' ? 1 : -1;
    p[side + 'Thigh'] = [lerp(-9, -42, e), 0, sg * lerp(0, 10, e)];
    p[side + 'Shin'] = [lerp(16, 72, e), 0, 0];
    p[side + 'Foot'] = [lerp(-7, -28, e), 0, sg * lerp(0, -6, e)];
  }
  p.spine = [lerp(3, 12, e), lerp(0, -30, e), lerp(0, -6, e)];
  p.chest = [lerp(2, 6, e), lerp(0, -26, e), 0];
  p.neck = [0, lerp(0, -6, e), 0];
  p.head = [lerp(-3, -6, e), lerp(0, -4, e), 0];
  p.lArm = [0, lerp(-6, -36, e), lerp(-30, 6, e)];
  p.rArm = [0, lerp(6, 30, e), lerp(30, -16, e)];
  sym(p, 'Fore', [0, lerp(-14, -26, e), 0]);
  p.pony = [lerp(0, -16, e) + 8 * settle, 0, lerp(0, 18, e)];
  p.pony1 = [lerp(0, -10, e), 0, lerp(0, 22, e) - 10 * settle];
  return p;
}

function spin(t, period) {
  const a = (360 * t) / period;
  const p = {};
  p.hipsPos = [-0.04, -0.01, 0];
  p.hips = [0, a, 0];
  // stand on the left blade, free leg tucked with the boot by the knee
  p.lThigh = [-4, 0, -5];
  p.lShin = [7, 0, 0];
  p.lFoot = [-3, 0, 5];
  p.rThigh = [-50, 0, -12];
  p.rShin = [95, 0, 0];
  p.rFoot = [20, 0, 0];
  p.spine = [-2, 0, 0];
  p.chest = [-2, 0, 0];
  p.head = [-4, 0, 0];
  // arms pulled into the chest
  sym(p, 'Arm', [0, -62, -14]);
  sym(p, 'Fore', [0, -78, 0]);
  sym(p, 'Hand', [0, 0, 0]);
  p.pony = [-30, 0, 24];
  p.pony1 = [-22, 0, 28];
  return p;
}

// --- on a sled -------------------------------------------------------------------------------------
// Sitting on the sled: upright, legs stretched forward along the slats with the knees a little up,
// the boots tipped forward with the heels on the front bar, and both hands up on the rope. The
// numbers live in SLED_POSE so they can be tuned against the model; they were found by measuring
// her joints against the sled (her legs are short for her boots, so she sits well forward on the
// deck, SLED.seatZ, to reach the bar).
export const SLED_POSE = {
  thigh: -122, // forward and up
  splay: 1, // knees together, so her boots stay inside the runners' curls
  shin: 30, // a soft bend at the knee
  foot: 38, // toes up: the heels rest on the bar, the soles face down the hill
  spine: -2,
  chest: 4,
  head: -4,
  arm: [0, -70, 18], // upper arms forward and a little out, past her knees
  fore: [0, -58, 0], // elbows bent, hands up on the rope above her knees
  hand: [0, 0, 6],
};

function sledSit(t, P = SLED_POSE) {
  const w = (TAU * t) / 3;
  const p = {};
  p.hips = [0, 0, 0];
  for (const side of ['l', 'r']) {
    const sg = side === 'l' ? 1 : -1;
    p[side + 'Thigh'] = [P.thigh, 0, sg * P.splay];
    p[side + 'Shin'] = [P.shin, 0, -sg * 4];
    p[side + 'Foot'] = [P.foot, 0, 0];
  }
  p.spine = [P.spine + 1.2 * Math.sin(w), 0, 0];
  p.chest = [P.chest + 1.0 * Math.sin(w + 0.5), 0, 0];
  p.neck = [0, 0, 0];
  p.head = [P.head + 1.5 * Math.sin(w + 1), 4 * Math.sin(w * 0.5), 0];
  sym(p, 'Arm', P.arm);
  sym(p, 'Fore', P.fore);
  sym(p, 'Hand', P.hand);
  p.pony = [-8 + 3 * Math.sin(2 * w), 0, 4 * Math.sin(w)];
  p.pony1 = [-6 + 3 * Math.sin(2 * w + 0.7), 0, 4 * Math.sin(w + 0.6)];
  return p;
}

/** Pushing off: both hands down in the snow beside the sled, a stroke every `period` seconds
 *  (planted ahead, swept back for the first 60%, then lifted forward again). */
function sledPush(t, period) {
  const p = sledSit(t);
  const ph = (t % period) / period;
  const sweep = ph < 0.6 ? ph / 0.6 : 1 - (ph - 0.6) / 0.4; // 0 hands ahead, 1 hands back
  const lift = ph < 0.6 ? 0 : Math.sin(((ph - 0.6) / 0.4) * Math.PI); // in the air going forward
  const e = sweep * sweep * (3 - 2 * sweep);
  // leaning well forward at the plant, so her hands reach down past the runners into the snow
  p.spine = [lerp(34, 8, e), 0, 0];
  p.chest = [lerp(18, 2, e), 0, 0];
  p.head = [lerp(-24, -10, e), 0, 0];
  sym(p, 'Arm', [0, lerp(-44, 22, e), -30 + 16 * lift]);
  sym(p, 'Fore', [0, -8 - 10 * lift, 0]);
  sym(p, 'Hand', [0, 0, 18]);
  p.pony = [lerp(-14, -4, e), 0, 0];
  p.pony1 = [lerp(-10, -2, e), 0, 0];
  return p;
}

/** Heels in the snow: legs out wide and straighter, leaning back, pulling on the rope. */
function sledBrake(t) {
  const w = (TAU * t) / 0.5;
  const p = sledSit(t);
  for (const side of ['l', 'r']) {
    const sg = side === 'l' ? 1 : -1;
    p[side + 'Thigh'] = [-80 + 1.5 * Math.sin(w + sg), 0, sg * 24];
    p[side + 'Shin'] = [16, 0, 0];
    p[side + 'Foot'] = [-30, 0, sg * -6];
  }
  p.spine = [-12, 0, 0];
  p.chest = [-2, 0, 0];
  p.head = [6, 0, 0];
  sym(p, 'Arm', [0, -48, -16]);
  sym(p, 'Fore', [0, -58, 0]);
  p.pony = [6, 0, 3 * Math.sin(w)];
  p.pony1 = [8, 0, 3 * Math.sin(w + 0.6)];
  return p;
}

/** Stopped at the bottom: both arms up, a happy little bounce. */
function sledCheer(t) {
  const w = (TAU * t) / 0.9;
  const p = sledSit(t);
  const up = Math.min(1, t / 0.35);
  const e = up * up * (3 - 2 * up);
  p.spine = [lerp(0, -8, e) + 2 * Math.sin(w), 0, 3 * Math.sin(w * 0.5)];
  p.chest = [lerp(4, -4, e), 0, 0];
  p.head = [lerp(-4, -14, e), 8 * Math.sin(w * 0.5), 4 * Math.sin(w * 0.5)];
  // a V: up and out to the sides, waving a little
  p.lArm = [0, lerp(-64, 4, e), lerp(-12, 92, e) + 7 * Math.sin(w)];
  p.rArm = [0, lerp(64, -4, e), lerp(12, -92, e) - 7 * Math.sin(w + 0.5)];
  sym(p, 'Fore', [0, lerp(-34, -8, e), 0]);
  sym(p, 'Hand', [0, 0, 0]);
  p.pony = [-6 + 6 * Math.sin(w), 0, 6 * Math.sin(w * 0.5)];
  p.pony1 = [-4 + 6 * Math.sin(w + 0.7), 0, 6 * Math.sin(w * 0.5 + 0.6)];
  return p;
}

/** The sled clips, rebuilt from SLED_POSE (call again after changing it). */
export function sledClips(rig) {
  const PUSH = 0.7;
  return {
    sled: bakeClip(rig, 'Sled', 3, (t) => sledSit(t)),
    sledPush: bakeClip(rig, 'SledPush', PUSH, (t) => sledPush(t, PUSH)),
    sledBrake: bakeClip(rig, 'SledBrake', 1, sledBrake),
    sledCheer: bakeClip(rig, 'SledCheer', 1.8, sledCheer),
  };
}

/** Every authored clip, keyed by animator state. */
export function authoredClips(rig) {
  const SKATE = 1.3;
  const SPIN = 0.8;
  const BRAKE = 1.1;
  return {
    idle: bakeClip(rig, 'Idle', 4, idle),
    skate: bakeClip(rig, 'Skate', SKATE, (t) => skate(t, SKATE)),
    glide: bakeClip(rig, 'Glide', 3, glide),
    turnLeft: bakeClip(rig, 'TurnLeft', 2, turnLeft),
    turnRight: bakeClip(rig, 'TurnRight', 2, (t) => mirrorPose(turnLeft(t))),
    brake: bakeClip(rig, 'Brake', BRAKE, (t) => brake(t, BRAKE)),
    spin: bakeClip(rig, 'Spin', SPIN, (t) => spin(t, SPIN), 45),
    ...sledClips(rig),
  };
}
