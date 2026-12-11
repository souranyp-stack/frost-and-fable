// Sound for Frost & Fable: music, spatial ambiences and event-driven effects, all synthesised
// (SoundBank, MusicBox), with nothing downloaded.
//
// Browsers only allow sound after the visitor interacts, so the engine waits for the first key
// press, click or touch, then starts. Music and effects can each be switched off and have their
// own volume (remembered in this browser). Everything fades rather than cuts.
//
//   master -> compressor -> meter -> speakers
//     music:     MusicBox (and a reverb send)
//     effects:   outdoor bed (fire, rink, market, wind)  -> muffled and lowered indoors
//                interior beds (café, gift shop, bakery)  -> up only inside that shop
//                one-shots (steps, blades, doors, chimes) -> spatial, limited to 14 at once
// The listener is the camera, so sounds pan and fade with distance as you move around.
import * as THREE from 'three';
import { SoundBank } from './SoundBank.js';
import { MusicBox } from './MusicBox.js';
import { FIRE_PLAZA, RINK } from '../world/layout.js';
import { skateEvents } from '../systems/SkateEvents.js';

const KEY = 'frost-fable-audio';
// ?mute: a silent test mode. The whole sound graph runs (music clock, meters, toggles), but its
// output goes into a media stream that nothing plays, never to the speakers.
export const SILENT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('mute');
const MAX_VOICES = 14;

export class AudioEngine {
  constructor(app) {
    this.app = app;
    this.ctx = null;
    this.settings = { music: true, sound: true, musicVolume: 0.55, soundVolume: 0.85 };
    try {
      Object.assign(this.settings, JSON.parse(localStorage.getItem(KEY) || '{}'));
    } catch {
      /* defaults */
    }
    this.voices = 0;
    this.started = false;
    this.onChange = null;
    const unlock = () => this.start();
    for (const type of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(type, unlock, { capture: true, passive: true });
    this._fwd = new THREE.Vector3();
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.settings));
    } catch {
      /* this visit only */
    }
    this.onChange?.(this.settings);
  }

  // --- start-up (after the first gesture) ---------------------------------------------------------------
  start() {
    if (this.started) return;
    this.started = true;
    this.startedAt = performance.now();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    ctx.resume?.();
    this.bank = new SoundBank(ctx);

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 2048;
    this.master.connect(comp).connect(this.meter).connect(SILENT ? ctx.createMediaStreamDestination() : ctx.destination);

    // reverb: a soft hall, generated
    this.reverb = ctx.createConvolver();
    const len = Math.floor(2.6 * ctx.sampleRate);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.reverb.connect(wet).connect(this.master);

    this.musicBus = this.bus(this.master, this.settings.music ? this.settings.musicVolume : 0);
    this.sfxBus = this.bus(this.master, this.settings.sound ? this.settings.soundVolume : 0);
    this.sfxSend = ctx.createGain();
    this.sfxSend.gain.value = 0.25;
    this.sfxBus.connect(this.sfxSend).connect(this.reverb);
    // outdoor sounds pass through a low-pass that closes when you go inside
    this.outdoorFilter = ctx.createBiquadFilter();
    this.outdoorFilter.type = 'lowpass';
    this.outdoorFilter.frequency.value = 18000;
    this.outdoor = this.bus(this.outdoorFilter, 1);
    this.outdoorFilter.connect(this.sfxBus);
    this.interior = this.bus(this.sfxBus, 1);
    this.meters = {};
    for (const [name, node] of [['music', this.musicBus], ['outdoor', this.outdoor], ['interior', this.interior], ['effects', this.sfxBus]]) {
      const a = ctx.createAnalyser();
      a.fftSize = 1024;
      node.connect(a);
      this.meters[name] = a;
    }

    this.music = new MusicBox(ctx, this.musicBus, this.reverb);
    this.music.start();
    this.music.fadeTo(1, 4);

    this.createAmbience();
    this.listen();
    this.master.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
    this.onChange?.(this.settings);
  }

  bus(dest, gain) {
    const g = this.ctx.createGain();
    g.gain.value = gain;
    g.connect(dest);
    return g;
  }

  panner(pos, { ref = 3, rolloff = 1, max = 120 } = {}) {
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = rolloff;
    p.maxDistance = max;
    p.positionX.value = pos.x;
    p.positionY.value = pos.y;
    p.positionZ.value = pos.z;
    return p;
  }

  /** A looping sound, optionally placed in the world. */
  loop(name, { pos = null, gain = 1, bus = this.outdoor, ref, rolloff, rate = 1 } = {}) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.bank.get(name);
    src.loop = true;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    let p = null;
    if (pos) {
      p = this.panner(pos, { ref, rolloff });
      g.connect(p).connect(bus);
    } else g.connect(bus);
    src.start(this.ctx.currentTime + Math.random() * 0.3);
    return { src, gain: g, panner: p, base: gain };
  }

  // --- ambience beds ---------------------------------------------------------------------------------
  createAmbience() {
    const v = this.app;
    this.beds = {
      fire: this.loop('fire', { pos: new THREE.Vector3(FIRE_PLAZA.x, 0.6, FIRE_PLAZA.z), gain: 0.9, ref: 2.5, rolloff: 1.3 }),
      rink: this.loop('rink', { pos: new THREE.Vector3(0, 0.6, 0), gain: 0.35, ref: 9, rolloff: 1 }),
      wind: this.loop('wind', { gain: 0.15 }),
    };
    // a gentle market murmur in front of each shop
    this.market = [];
    for (const id of ['cafe', 'gift', 'bakery']) {
      const b = v.buildings?.byId?.[id];
      if (!b) continue;
      const front = new THREE.Vector3(0, 1.5, b.d / 2 + 3).applyMatrix4(b.matrix);
      this.market.push(this.loop('market', { pos: front, gain: 0.3, ref: 4, rolloff: 1.4, rate: 0.9 + this.market.length * 0.07 }));
    }
    // inside each shop: its own bed, silent until the camera goes in
    const shops = v.shopInteriors?.shops ?? {};
    const local = (id, x, y, z) => (shops[id] ? new THREE.Vector3(x, y, z).applyMatrix4(shops[id].info.matrix) : null);
    this.interiorBeds = {
      cafe: [this.loop('cafe', { bus: this.interior, gain: 0 }), this.loop('fire', { bus: this.interior, gain: 0, pos: local('cafe', -5.0, 1.0, -0.2), ref: 1.5, rolloff: 1.2 })],
      gift: [this.loop('giftAmb', { bus: this.interior, gain: 0 })],
      bakery: [this.loop('oven', { bus: this.interior, gain: 0, pos: local('bakery', 2.9, 1.2, -2.6), ref: 1.6, rolloff: 1.1 }), this.loop('cafe', { bus: this.interior, gain: 0, rate: 0.85 })],
    };
    this.interiorLevels = { cafe: [0.4, 0.9], gift: [0.35], bakery: [0.8, 0.25] };
    // the player's own blades on the ice: louder with speed
    this.glide = this.loop('glide', { pos: new THREE.Vector3(), gain: 0, ref: 2, rolloff: 1.2 });
    this.nextPop = 2;
    this.inside = null;
  }

  // --- one-shots --------------------------------------------------------------------------------------
  play(name, { pos = null, gain = 1, rate = 1, bus = this.outdoor, delay = 0, ref = 2.5, rolloff = 1.2, priority = 1 } = {}) {
    if (!this.ctx || !this.settings.sound) return;
    if (this.voices >= MAX_VOICES && priority < 2) return; // too busy: skip the minor ones
    const buf = this.bank.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    let p = null;
    if (pos) {
      p = this.panner(pos, { ref, rolloff });
      g.connect(p).connect(bus);
    } else g.connect(bus);
    this.voices++;
    src.onended = () => {
      this.voices--;
      g.disconnect();
      p?.disconnect();
    };
    src.start(this.ctx.currentTime + delay);
  }

  /** where a sound should come from, and which bus it belongs to */
  where(detail) {
    const pos = detail.position ?? detail.skater?.position ?? null;
    const indoors = this.app.modes?.place && this.app.modes.place !== 'outside';
    return { pos: pos ? pos.clone().setY((pos.y ?? 0) + 0.3) : null, bus: indoors ? this.interior : this.outdoor };
  }

  listen() {
    const on = (type, fn) => skateEvents.on(type, (e) => this.ctx && fn(e.detail || {}));
    const isPlayer = (d) => d.skater === this.app.skater;
    on('footstep', (d) => {
      const { pos, bus } = this.where(d);
      const indoors = this.app.modes?.place !== 'outside';
      this.play(indoors ? 'woodStep' : 'crunch', { pos, bus, gain: 0.35 + 0.35 * (d.strength ?? 0.5), rate: indoors ? 1 : 0.9 + Math.random() * 0.2 });
    });
    on('push-off', (d) => this.play('push', { ...this.where(d), gain: isPlayer(d) ? 0.4 : 0.18 }));
    on('ice-scrape', (d) => d.phase === 'start' && this.play('scrape', { ...this.where(d), gain: (isPlayer(d) ? 0.8 : 0.35) * Math.max(0.4, d.strength ?? 0.6), priority: 2 }));
    on('jump-takeoff', (d) => this.play('whoosh', { ...this.where(d), gain: 0.18, rate: 2.2 }));
    on('jump-land', (d) => this.play(d.surface === 'snow' ? 'landSnow' : 'land', { ...this.where(d), gain: 0.6 + 0.3 * (d.strength ?? 0.5), priority: 2 }));
    on('spin-start', (d) => this.play('whoosh', { ...this.where(d), gain: isPlayer(d) ? 0.22 : 0.1, rate: 1.4 }));
    on('door', (d) => {
      const pos = this.app.shopInteriors?.shops?.[d.shop]?.door?.anchor.getWorldPosition(new THREE.Vector3());
      if (d.phase === 'open') {
        this.play('doorOpen', { pos, gain: 0.55, priority: 2 });
        this.play('doorBell', { pos, gain: 0.35, delay: 0.12, priority: 2 });
      } else this.play('doorClose', { pos, gain: 0.5, delay: 0.3, priority: 2 });
    });
    on('cocoa', (d) => {
      const { pos } = this.where(d);
      if (d.phase === 'up') {
        this.play('pour', { pos, bus: this.interior, gain: 0.5, priority: 2 });
        this.play('mugUp', { pos, bus: this.interior, gain: 0.55, delay: 1.0, priority: 2 });
      } else this.play('mugDown', { pos, bus: this.interior, gain: 0.6, priority: 2 });
    });
    on('gift', (d) => {
      const { pos } = this.where(d);
      this.play('paper', { pos, bus: this.interior, gain: 0.55, priority: 2 });
      if (d.open) this.play('chime', { pos, bus: this.interior, gain: 0.4, delay: 0.35, priority: 2 });
    });
    on('globe', (d) => this.play('globe', { ...this.where(d), bus: this.interior, gain: 0.6, priority: 2 }));
    on('ornament', (d) => this.play('bell', { ...this.where(d), bus: this.interior, gain: 0.3, rate: 1.5, priority: 2 }));
    on('pastry', (d) => {
      this.play('knock', { ...this.where(d), bus: this.interior, gain: 0.5, priority: 2 });
      this.play('bell', { ...this.where(d), bus: this.interior, gain: 0.12, rate: 2, delay: 0.1 });
    });
    on('gingerbread', (d) => this.play('sparkle', { ...this.where(d), bus: this.interior, gain: 0.3, rate: 0.8, priority: 2 }));
    on('oven', (d) => this.play('ovenDoor', { ...this.where(d), bus: this.interior, gain: 0.55, priority: 2 }));
    on('collect', (d) => this.play('sparkle', { pos: null, bus: this.sfxBus, gain: 0.32, delay: 0.6, priority: 3 }));
    on('wish', (d) => this.play('wish', { pos: null, bus: this.sfxBus, gain: 0.4, priority: 3 }));
    on('warm-up', (d) => this.play('pop', { ...this.where(d), gain: 0.4 }));
    on('footwear', (d) => this.play('knock', { ...this.where(d), gain: 0.35 }));
    on('travel', (d) => d.mode === 'quick' && this.play('whoosh', { pos: null, bus: this.sfxBus, gain: 0.12, rate: 1.3 }));
    on('travel-start', (d) => this.play('whoosh', { pos: null, bus: this.sfxBus, gain: d.mode === 'scenic' ? 0.25 : 0.12, rate: d.mode === 'scenic' ? 0.7 : 1.3, priority: 2 }));
  }

  // --- controls ------------------------------------------------------------------------------------------
  setMusic(on) {
    this.settings.music = on;
    this.save();
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(on ? this.settings.musicVolume : 0, this.ctx.currentTime, 0.5);
  }

  setSound(on) {
    this.settings.sound = on;
    this.save();
    if (!this.ctx) return;
    this.sfxBus.gain.setTargetAtTime(on ? this.settings.soundVolume : 0, this.ctx.currentTime, 0.3);
  }

  setVolume(kind, v) {
    this.settings[kind === 'music' ? 'musicVolume' : 'soundVolume'] = v;
    this.save();
    if (!this.ctx) return;
    if (kind === 'music' && this.settings.music) this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
    if (kind === 'sound' && this.settings.sound) this.sfxBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1);
  }

  /** Soften the music under a moment (e.g. the title), then bring it back. */
  duck(level, seconds = 1) {
    this.music?.fadeTo(level, seconds);
  }

  // --- per frame ---------------------------------------------------------------------------------------------
  update(dt, camera) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const L = this.ctx.listener;
    camera.getWorldDirection(this._fwd);
    const p = camera.position;
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, now, 0.02);
      L.positionY.setTargetAtTime(p.y, now, 0.02);
      L.positionZ.setTargetAtTime(p.z, now, 0.02);
      L.forwardX.setTargetAtTime(this._fwd.x, now, 0.02);
      L.forwardY.setTargetAtTime(this._fwd.y, now, 0.02);
      L.forwardZ.setTargetAtTime(this._fwd.z, now, 0.02);
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(this._fwd.x, this._fwd.y, this._fwd.z, 0, 1, 0);
    }
    const v = this.app;
    // inside a shop: the outdoors muffles and drops, that shop's bed comes up
    const inside = v.shopInteriors?.cameraInside ?? null;
    if (inside !== this.inside) {
      this.inside = inside;
      this.outdoor.gain.setTargetAtTime(inside ? 0.16 : 1, now, 0.5);
      this.outdoorFilter.frequency.setTargetAtTime(inside ? 650 : 18000, now, 0.4);
      for (const [id, beds] of Object.entries(this.interiorBeds)) {
        beds.forEach((b, i) => b.gain.gain.setTargetAtTime(id === inside ? this.interiorLevels[id][i] : 0, now, 0.6));
      }
    }
    // wind: stronger toward the forest and higher up
    const r = Math.hypot(p.x, p.z);
    const windLevel = 0.1 + 0.3 * THREE.MathUtils.smoothstep(r, 30, 80) + 0.2 * THREE.MathUtils.smoothstep(p.y, 10, 50);
    this.beds.wind.gain.gain.setTargetAtTime(windLevel, now, 0.5);
    // her blades: the hiss follows her speed on the ice
    const sk = v.skater;
    if (sk) {
      const sp = Math.hypot(sk.velocity.x, sk.velocity.z);
      const onIce = sk.footwear === 'skates' && sk.air < 0.02 && Math.abs(sk.position.x) < RINK.a && Math.abs(sk.position.z) < RINK.b;
      const g = onIce ? Math.min(0.55, sp / 7) : 0;
      this.glide.gain.gain.setTargetAtTime(g, now, 0.12);
      this.glide.src.playbackRate.setTargetAtTime(0.85 + Math.min(0.4, sp / 15), now, 0.2);
      this.glide.panner.positionX.setTargetAtTime(sk.position.x, now, 0.03);
      this.glide.panner.positionY.setTargetAtTime(sk.position.y + 0.1, now, 0.03);
      this.glide.panner.positionZ.setTargetAtTime(sk.position.z, now, 0.03);
    }
    // the plaza fire spits the odd pop, but only when you're near enough to hear it
    this.nextPop -= dt;
    if (this.nextPop <= 0) {
      this.nextPop = 1.2 + Math.random() * 3;
      const near = Math.hypot(p.x - FIRE_PLAZA.x, p.z - FIRE_PLAZA.z) < 22;
      if (near && !inside) this.play('pop', { pos: new THREE.Vector3(FIRE_PLAZA.x, 0.6, FIRE_PLAZA.z), gain: 0.5 + Math.random() * 0.4, ref: 2, rolloff: 1.4 });
      if (inside === 'cafe') this.play('pop', { pos: this.interiorBeds.cafe[1].panner ? new THREE.Vector3(this.interiorBeds.cafe[1].panner.positionX.value, 1, this.interiorBeds.cafe[1].panner.positionZ.value) : null, bus: this.interior, gain: 0.35 });
    }
  }

  /** RMS level of each bus (for QA: lets the tests confirm sound is being produced, muted) */
  levels() {
    if (!this.ctx) return null;
    const rms = (a) => {
      const d = new Float32Array(a.fftSize);
      a.getFloatTimeDomainData(d);
      let s = 0;
      for (const x of d) s += x * x;
      return +Math.sqrt(s / d.length).toFixed(4);
    };
    const out = { state: this.ctx.state, master: rms(this.meter), voices: this.voices };
    for (const [k, a] of Object.entries(this.meters)) out[k] = rms(a);
    return out;
  }
}
