// Holding a mug, properly. The mug is parented to her right hand bone at a fixed grip, so it goes
// wherever the hand goes. Each frame, after the animation has posed her, a two-bone IK puts that
// hand where the mug should be, and the left hand comes up to support it from the other side:
//
//   cup   (standing):  both mittens cupping the mug in front of her chest, palms flat against
//                      its sides (no fingers through the china), and every few seconds she lifts
//                      it toward her mouth, tilts it and lowers it again
//   carry (walking):   in the right hand only, at the waist; the left arm keeps its walk swing
//
// The mug's frame drives the hands, never the other way round, so the palms always meet the mug
// at the same place: their surfaces were measured from the mesh (the mittens are about 10 cm
// thick, palm on the hand bone's -x for the right hand, +x for the left, thumb along +z).
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _t = new THREE.Vector3();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

const ease = (x) => x * x * (3 - 2 * x);
const smooth = (x) => ease(THREE.MathUtils.clamp(x, 0, 1));

/** Rotate a bone by world-space rotation r (about its own origin). */
function rotateWorld(bone, r) {
  bone.getWorldQuaternion(_q);
  const parent = bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(parent.invert().multiply(r).multiply(_q));
  bone.updateMatrixWorld(true);
}

/** Set a bone's world rotation. */
function setWorldQuaternion(bone, q) {
  const parent = bone.parent.getWorldQuaternion(_q2);
  bone.quaternion.copy(parent.invert().multiply(q));
  bone.updateMatrixWorld(true);
}

/**
 * Two-bone IK: turn upper and fore so that the hand's origin reaches `target`, with the elbow
 * swung toward `pole`. Keeps the bend direction the animation already gives the elbow.
 */
function solveArm(upper, fore, hand, target, pole) {
  const a = upper.getWorldPosition(_a);
  const b = fore.getWorldPosition(_b);
  const c = hand.getWorldPosition(_c);
  const lab = b.distanceTo(a);
  const lcb = c.distanceTo(b);
  const lat = THREE.MathUtils.clamp(_t.subVectors(target, a).length(), 0.02, (lab + lcb) * 0.999);
  const ang = (u, v) => Math.acos(THREE.MathUtils.clamp(u.dot(v) / (u.length() * v.length() || 1), -1, 1));
  const ac = _v.subVectors(c, a);
  const ab = _w.subVectors(b, a);
  const acab0 = ang(ac, ab);
  const babc0 = ang(new THREE.Vector3().subVectors(a, b), new THREE.Vector3().subVectors(c, b));
  const acab1 = Math.acos(THREE.MathUtils.clamp((lcb * lcb - lab * lab - lat * lat) / (-2 * lab * lat), -1, 1));
  const babc1 = Math.acos(THREE.MathUtils.clamp((lat * lat - lab * lab - lcb * lcb) / (-2 * lab * lcb), -1, 1));
  const axis = new THREE.Vector3().crossVectors(ac, ab);
  if (axis.lengthSq() < 1e-10) axis.crossVectors(ac, _t.subVectors(pole, a));
  axis.normalize();
  rotateWorld(upper, new THREE.Quaternion().setFromAxisAngle(axis, acab1 - acab0));
  rotateWorld(fore, new THREE.Quaternion().setFromAxisAngle(axis, babc1 - babc0));
  // swing the whole arm about the shoulder onto the target
  hand.getWorldPosition(_c);
  const toC = new THREE.Vector3().subVectors(_c, a).normalize();
  const toT = new THREE.Vector3().subVectors(target, a).normalize();
  rotateWorld(upper, new THREE.Quaternion().setFromUnitVectors(toC, toT));
  // and twist it about the shoulder-target line so the elbow points at the pole
  const n = toT;
  const e = fore.getWorldPosition(new THREE.Vector3()).sub(a);
  const p = new THREE.Vector3().subVectors(pole, a);
  e.addScaledVector(n, -e.dot(n));
  p.addScaledVector(n, -p.dot(n));
  if (e.lengthSq() > 1e-8 && p.lengthSq() > 1e-8) {
    const tw = Math.atan2(new THREE.Vector3().crossVectors(e, p).dot(n), e.dot(p));
    rotateWorld(upper, new THREE.Quaternion().setFromAxisAngle(n, tw));
  }
}

export class MugHold {
  /** skater: the MainSkater. radius, height: the mug's size as she holds it (m). */
  constructor(skater, { radius = 0.059, height = 0.125, scale = 1.25 } = {}) {
    this.sk = skater;
    this.R = radius;
    this.H = height;
    this.mugScale = scale;
    this.mug = null;
    this.weight = 0; // 0..1, eases in on pick-up
    this.time = 0; // since pick-up: the sip cycle runs on it, the same on every take
    this.lift = 0; // 0 at the chest, 1 at her mouth
    this.rate = 1; // the sip clock's speed (0 holds a moment still, for close-up checks)
    this.cupW = 1; // 1 cupped in both hands (standing), 0 carried in the right (walking)
    // Two frames ride together. The hold frame H: x to her left, y up, z forward (tilted with the
    // sip); the hands are placed in it. The mug sits in it turned a quarter, so its handle
    // (local +x) points forward, away from her and clear of both mittens.
    this.mugInHold = new THREE.Matrix4().makeRotationY(-Math.PI / 2).scale(new THREE.Vector3(scale, scale, scale));
    this.grip = { r: this.makeGrip(1), l: this.makeGrip(-1) };
    // the mug in the right hand's frame: fixed, so the mug simply rides on the bone
    this.mugInHand = this.grip.r.clone().invert().multiply(this.mugInHold);
  }

  /**
   * A hand's frame in the hold frame. side = +1: the right hand, on her right (-x); -1: the left,
   * on her left (+x). Palms face the mug (the right palm is the bone's -x, the left's +x, so both
   * hands have x = -X), fingers forward and a little up, thumbs up.
   */
  makeGrip(side) {
    const pitch = THREE.MathUtils.degToRad(16);
    // the palm lies against the wall a little round toward the front, so the fingers wrap it
    const wrap = THREE.MathUtils.degToRad(24);
    const c = Math.cos(wrap);
    const s = Math.sin(wrap);
    const x = new THREE.Vector3(-c, 0, side * s);
    const y = new THREE.Vector3(side * s * Math.cos(pitch), Math.sin(pitch), c * Math.cos(pitch));
    const z = new THREE.Vector3().crossVectors(x, y); // up (the thumb)
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    // the palm's centre in the hand bone's frame, measured from the glove mesh
    const palm = new THREE.Vector3(side > 0 ? -0.036 : 0.036, 0.095, 0.02).applyMatrix4(m);
    // where it touches: the side wall a little below the middle, 2 mm off the glaze
    const r = this.R + 0.002;
    const contact = new THREE.Vector3(-side * r * c, this.H * 0.45, r * s);
    return m.setPosition(contact.sub(palm));
  }

  /** Take hold of a mug (an Object3D with y up and its handle on local +x). */
  pickUp(mug, { firstSip = 1.6 } = {}) {
    this.mug = mug;
    this.firstSip = firstSip; // seconds before the first sip (the films time it to a shot)
    this.time = 0;
    this.weight = 0;
    this.attached = false;
    mug.updateMatrixWorld(true);
    this.from = mug.matrixWorld.clone(); // it glides from here into her hands
  }

  /** Let go (the caller puts the mug back where it belongs). */
  release() {
    const m = this.mug;
    this.mug = null;
    this.attached = false;
    return m;
  }

  get holding() {
    return !!this.mug;
  }

  /** Her frame: on the ground under her, x to her left, y up, z forward. */
  bodyFrame(out) {
    const f = this.sk.forward(new THREE.Vector3());
    const left = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, f);
    return out.makeBasis(left, THREE.Object3D.DEFAULT_UP, f).setPosition(this.sk.root.position.x, this.sk.groundY, this.sk.root.position.z);
  }

  /** The hold frame in her body frame, cupped (with the sip) or carried. */
  holdLocal(cup) {
    if (!cup) {
      // the right hand at her side, a little forward, the mug upright
      return { p: new THREE.Vector3(-0.17, 0.58, 0.2), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.2) };
    }
    // breathing, and the sip: a slow lift to just below her lips, a tilt toward her, back down
    const rest = new THREE.Vector3(0, 0.71 + 0.006 * Math.sin(this.time * 1.9), 0.27);
    const sip = new THREE.Vector3(0, 0.86, 0.395);
    const tilt = THREE.MathUtils.degToRad(26) * smooth((this.lift - 0.35) / 0.65);
    return { p: rest.lerp(sip, this.lift), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -tilt) };
  }

  /** The sip cycle: at the chest most of the time; up, a pause, down. Same timing on every take. */
  sipCurve(t) {
    const period = 7.2;
    const first = this.firstSip ?? 1.6; // the first sip comes soon after picking it up
    if (t < first) return 0;
    const k = (t - first) % period;
    if (k < 1.25) return smooth(k / 1.25);
    if (k < 2.55) return 1;
    if (k < 3.8) return 1 - smooth((k - 2.55) / 1.25);
    return 0;
  }

  /** Call after the animation has posed her and her feet are on the ground. */
  update(dt) {
    const mug = this.mug;
    if (!mug) return;
    const sk = this.sk;
    const B = sk.bones;
    const cup = sk.animator.state === 'holdMug';
    this.time += dt * this.rate;
    this.weight = Math.min(1, this.weight + dt / 0.45);
    this.cupW = THREE.MathUtils.damp(this.cupW, cup ? 1 : 0, 5, dt);
    this.lift = this.sipCurve(this.time) * smooth((this.cupW - 0.5) / 0.5);

    // the hold frame in the world: carried and cupped blended, so stopping and walking flow
    const a = this.holdLocal(false);
    const b = this.holdLocal(true);
    const hold = new THREE.Matrix4().compose(a.p.lerp(b.p, this.cupW), a.q.slerp(b.q, this.cupW), new THREE.Vector3(1, 1, 1));
    hold.premultiply(this.bodyFrame(new THREE.Matrix4()));

    const w = ease(this.weight);
    const f = sk.forward(new THREE.Vector3());
    const left = new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP, f);
    const pole = (side) => new THREE.Vector3(sk.root.position.x, sk.groundY + 0.5, sk.root.position.z).addScaledVector(left, side * 0.36).addScaledVector(f, -0.1);

    // the right hand onto its grip (blended in from the animated pose as she reaches)
    this.placeHand(B.rArm, B.rFore, B.rHand, new THREE.Matrix4().multiplyMatrices(hold, this.grip.r), w, pole(-1));

    if (!this.attached && this.weight >= 1) {
      // from here on the mug rides on the right hand bone, at the grip
      B.rHand.add(mug);
      const s = new THREE.Vector3();
      B.rHand.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
      const local = this.mugInHand.clone();
      // undo any scale on the bone so the mug keeps its size and the grip its distances
      local.elements[12] /= s.x;
      local.elements[13] /= s.y;
      local.elements[14] /= s.z;
      local.decompose(mug.position, mug.quaternion, mug.scale);
      mug.scale.divide(s);
      this.attached = true;
    } else if (!this.attached) {
      // gliding up from the counter into her hands
      const to = new THREE.Matrix4().multiplyMatrices(B.rHand.matrixWorld, this.mugInHand);
      const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), sa = new THREE.Vector3();
      const pb = new THREE.Vector3(), qb = new THREE.Quaternion(), sb = new THREE.Vector3();
      this.from.decompose(pa, qa, sa);
      to.decompose(pb, qb, sb);
      pa.lerp(pb, w).y += Math.sin(w * Math.PI) * 0.04;
      const world = new THREE.Matrix4().compose(pa, qa.slerp(qb, w), sa.lerp(sb, w));
      mug.parent.updateMatrixWorld(true);
      world.premultiply(new THREE.Matrix4().copy(mug.parent.matrixWorld).invert());
      world.decompose(mug.position, mug.quaternion, mug.scale);
    }
    mug.updateMatrixWorld(true);

    // the left hand on the other side, placed from where the mug actually is
    const wl = w * this.cupW;
    if (wl > 0.001) {
      const actualHold = new THREE.Matrix4().multiplyMatrices(B.rHand.matrixWorld, this.grip.r.clone().invert());
      this.placeHand(B.lArm, B.lFore, B.lHand, actualHold.multiply(this.grip.l), wl, pole(1));
    }

    // as the mug comes up she bows her head to it a little
    if (this.lift > 0) rotateWorld(B.head, new THREE.Quaternion().setFromAxisAngle(left, THREE.MathUtils.degToRad(5) * this.lift));
  }

  /** IK an arm so its hand bone takes the given world frame, blended by w with the animated pose. */
  placeHand(upper, fore, hand, frame, w, pole) {
    if (w <= 0) return;
    const pos = new THREE.Vector3();
    const rot = new THREE.Quaternion();
    frame.decompose(pos, rot, new THREE.Vector3());
    const start = hand.getWorldPosition(new THREE.Vector3());
    const startQ = hand.getWorldQuaternion(new THREE.Quaternion());
    solveArm(upper, fore, hand, start.lerp(pos, w), pole);
    setWorldQuaternion(hand, startQ.slerp(rot, w));
  }
}
