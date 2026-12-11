// Animation controller for the main skater: one AnimationMixer, one action per state,
// cross-fades between them. Clips come from the GLB when it has them (matched by name,
// so Blender clips exported as "Skate", "Spin"... replace the authored ones with no code
// change), otherwise from SkaterClips.
import * as THREE from 'three';

export const STATES = ['idle', 'skate', 'glide', 'turnLeft', 'turnRight', 'brake', 'spin', 'backward', 'jump', 'land', 'walk', 'walkFast', 'warmUp', 'sit', 'holdMug', 'sled', 'sledPush', 'sledBrake', 'sledCheer'];

// Names a GLB clip may use for each state (compared lowercase, ignoring _ - and spaces).
const ALIASES = {
  idle: ['idle', 'skateidle', 'stand'],
  skate: ['skate', 'skateforward', 'skating', 'forward', 'stride'],
  glide: ['glide', 'skateglide'],
  turnLeft: ['turnleft', 'skateturnleft', 'leanleft'],
  turnRight: ['turnright', 'skateturnright', 'leanright'],
  brake: ['brake', 'stop', 'hockeystop', 'skatestop'],
  spin: ['spin', 'skatespin', 'scratchspin'],
  backward: ['backwardskate', 'backward', 'skatebackward', 'backwards'],
  jump: ['jump', 'skatejump'],
  land: ['land', 'landing', 'skateland'],
  walk: ['walk', 'walking'],
  walkFast: ['walkfast', 'jog', 'run'],
  warmUp: ['warmup', 'warmhands'],
  sit: ['sit', 'sitting', 'benchsit'],
  holdMug: ['holdmug'],
  sled: ['sled', 'sledride', 'sledsit'],
  sledPush: ['sledpush'],
  sledBrake: ['sledbrake'],
  sledCheer: ['sledcheer'],
};
const ONE_SHOT = new Set(['brake', 'jump', 'land']);
// if a state has no clip at all, it borrows one (e.g. the authored stand-ins have no jump)
const FALLBACK = { backward: 'skate', jump: 'glide', land: 'glide', walk: 'idle', walkFast: 'walk', warmUp: 'idle', sit: 'idle', holdMug: 'idle', sled: 'sit', sledPush: 'sled', sledBrake: 'sled', sledCheer: 'sled' };
const norm = (s) => s.toLowerCase().replace(/[\s_\-.|]/g, '');

export class SkaterAnimator {
  constructor(model, { glbClips = [], authored = {} } = {}) {
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    this.sources = {};
    this.state = null;
    this.onFinished = null;

    const byName = new Map(glbClips.map((c) => [norm(c.name), c]));
    for (const state of STATES) {
      const fromGlb = ALIASES[state].map((n) => byName.get(n)).find(Boolean);
      const clip = fromGlb || authored[state];
      if (!clip) continue;
      this.register(state, clip, fromGlb ? 'glb' : 'authored');
    }
    for (const [state, other] of Object.entries(FALLBACK)) {
      if (!this.actions[state] && this.actions[other]) {
        this.register(state, this.actions[other].getClip(), `${this.sources[other]} (as ${other})`);
      }
    }
    this.glbClipNames = glbClips.map((c) => c.name);

    this.mixer.addEventListener('finished', (e) => {
      const state = Object.keys(this.actions).find((k) => this.actions[k] === e.action);
      this.onFinished?.(state);
    });
  }

  /** Add or replace the clip for a state (e.g. a Blender clip loaded later). */
  register(state, clip, source = 'custom') {
    // the same clip may serve two states (fallbacks): give each state its own action
    const action = Object.values(this.actions).some((a) => a.getClip() === clip) ? this.mixer.clipAction(clip.clone()) : this.mixer.clipAction(clip);
    if (ONE_SHOT.has(state)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    const old = this.actions[state];
    this.actions[state] = action;
    this.sources[state] = source;
    if (old && this.state === state) {
      action.reset().play();
      old.crossFadeTo(action, 0.2, false);
    }
    return action;
  }

  has(state) {
    return !!this.actions[state];
  }

  /** Cross-fade to a state. Re-playing a one-shot restarts it. `at` (0-1) starts a loop part
   *  way through, so several skaters playing the same clip stay out of step. */
  play(state, { fade = 0.35, restart = false, at = null } = {}) {
    const next = this.actions[state];
    if (!next) return false;
    if (state === this.state && !restart && !ONE_SHOT.has(state)) return true;
    const prev = this.state ? this.actions[this.state] : null;
    next.reset();
    if (at !== null) next.time = at * next.getClip().duration;
    next.enabled = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
    this.state = state;
    return true;
  }

  /** Speed up or slow down the current clip (stride rate follows speed). */
  setTimeScale(s) {
    if (this.state) this.actions[this.state].setEffectiveTimeScale(s);
  }

  /** How far through its clip the current state is, 0-1. */
  progress() {
    const a = this.state && this.actions[this.state];
    if (!a) return 0;
    const d = a.getClip().duration;
    return d ? (a.time % d) / d : 0;
  }

  /** Seconds since the current state started (one-shots clamp at their end). */
  elapsed() {
    const a = this.state && this.actions[this.state];
    return a ? a.time : 0;
  }

  update(dt) {
    this.mixer.update(dt);
  }
}
