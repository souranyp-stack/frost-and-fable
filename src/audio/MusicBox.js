// "Lanterns on the Ice": an original instrumental written for Frost & Fable and played live by
// Web Audio instruments, so there is no recording and nothing to license.
//
// A gentle waltz in D major at 66 bpm, 16 bars (about 44 s) that loop seamlessly because
// notes are scheduled continuously, bar after bar. Four voices:
//   - soft piano: broken chords in quavers
//   - strings: a slow pad under each chord
//   - celesta: the melody, an octave up
//   - bells: a quiet strike at the start of each phrase
// Everything goes through a warm low-pass and a shared reverb.

const BPM = 66;
const BEAT = 60 / BPM;
const BAR = BEAT * 3;

const mid = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note -> Hz

// chords as MIDI notes (bass, then the upper voicing)
const C = {
  D: [50, 62, 66, 69],
  Bm: [47, 62, 66, 71],
  G: [43, 62, 67, 71],
  A: [45, 61, 64, 69],
  DF: [42, 62, 66, 69],
  Em7: [40, 62, 67, 71],
  A7: [45, 61, 64, 67],
};
const PROGRESSION = ['D', 'Bm', 'G', 'A', 'DF', 'G', 'Em7', 'A7', 'Bm', 'G', 'D', 'A', 'G', 'A', 'D', 'D'];

// melody: [beat within the bar, MIDI note, length in beats] per bar
const MELODY = [
  [[0, 78, 2], [2, 81, 1]],
  [[0, 86, 2], [2, 83, 1]],
  [[0, 79, 1], [1, 81, 1], [2, 83, 1]],
  [[0, 81, 3]],
  [[0, 78, 2], [2, 81, 1]],
  [[0, 83, 2], [2, 86, 1]],
  [[0, 88, 1], [1, 86, 1], [2, 83, 1]],
  [[0, 81, 3]],
  [[0, 78, 2], [2, 83, 1]],
  [[0, 86, 2], [2, 83, 1]],
  [[0, 81, 1], [1, 78, 1], [2, 81, 1]],
  [[0, 76, 3]],
  [[0, 79, 1], [1, 83, 1], [2, 86, 1]],
  [[0, 85, 2], [2, 81, 1]],
  [[0, 86, 3]],
  [],
];

export class MusicBox {
  constructor(ctx, destination, reverb) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    // a warm tone: roll off the top
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 5200;
    this.out.connect(this.tone).connect(destination);
    this.send = ctx.createGain();
    this.send.gain.value = 0.55;
    this.out.connect(this.send).connect(reverb);
    // every note goes through the current "take", so a restart can drop the notes already queued
    this.take = ctx.createGain();
    this.take.connect(this.out);
    this.playing = false;
    this.bar = 0;
    this.nextBarTime = 0;
    this.timer = null;
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.bar = 0;
    this.nextBarTime = this.ctx.currentTime + 0.15;
    const tick = () => {
      // schedule every bar that starts within the next second
      while (this.nextBarTime < this.ctx.currentTime + 1.0) {
        this.scheduleBar(this.bar % PROGRESSION.length, this.nextBarTime);
        this.nextBarTime += BAR;
        this.bar++;
      }
    };
    tick();
    this.timer = setInterval(tick, 250);
  }

  stop() {
    this.playing = false;
    clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * Start again from bar 1 (the Showcase, so the film and the score line up on every take).
   * Notes already queued fade out in a few milliseconds. Returns the audio time of the first bar.
   */
  restart() {
    const old = this.take;
    const now = this.ctx.currentTime;
    old.gain.setValueAtTime(old.gain.value, now);
    old.gain.linearRampToValueAtTime(0, now + 0.06);
    setTimeout(() => old.disconnect(), 400);
    this.take = this.ctx.createGain();
    this.take.connect(this.out);
    this.stop();
    this.start();
    return this.nextBarTime - (this.bar * BAR);
  }

  /** Fade the music to `level` (0-1) over `seconds`. */
  fadeTo(level, seconds = 1.5) {
    const g = this.out.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(level, now + seconds);
  }

  scheduleBar(i, t) {
    const chord = C[PROGRESSION[i]];
    // strings: the chord held through the bar, swelling in
    for (const n of chord.slice(1)) this.strings(mid(n - 12), t, BAR + 0.4, 0.05);
    this.strings(mid(chord[0]), t, BAR + 0.4, 0.06);
    // piano: bass on the downbeat, then the chord broken in quavers
    this.piano(mid(chord[0]), t, 0.32);
    const arp = [chord[1], chord[2], chord[3], chord[2] + 12, chord[3], chord[2]];
    arp.forEach((n, k) => this.piano(mid(n), t + (k * BEAT) / 2, k === 0 ? 0.16 : 0.11));
    // celesta melody
    for (const [beat, n, len] of MELODY[i]) this.celesta(mid(n), t + beat * BEAT, len * BEAT, 0.13);
    // bells at the start of each four-bar phrase
    if (i % 4 === 0) this.bell(mid(chord[1] + 24), t, 0.05);
  }

  // --- instruments ----------------------------------------------------------------------------------
  env(t, peak, attack, decay, end) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack, decay);
    g.connect(this.take);
    setTimeout(() => g.disconnect(), (end - this.ctx.currentTime + 0.5) * 1000);
    return g;
  }

  osc(type, f, t, dur, dest, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(t + dur);
    return o;
  }

  piano(f, t, amp) {
    const g = this.env(t, amp, 0.006, 0.55, t + 3);
    this.osc('sine', f, t, 3, g);
    const h = this.ctx.createGain();
    h.gain.value = 0.25;
    h.connect(g);
    this.osc('triangle', f * 2, t, 3, h);
  }

  strings(f, t, dur, amp) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 1.1);
    g.gain.setValueAtTime(amp, t + dur - 0.6);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.5);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    g.connect(lp).connect(this.take);
    for (const det of [-7, 0, 6]) this.osc('sawtooth', f, t, dur + 0.6, g, det);
    setTimeout(() => lp.disconnect(), (t + dur + 1.5 - this.ctx.currentTime) * 1000);
  }

  celesta(f, t, len, amp) {
    const g = this.env(t, amp, 0.004, 0.45 + len * 0.15, t + 3);
    this.osc('sine', f, t, 3, g);
    const h = this.ctx.createGain();
    h.gain.setValueAtTime(0.35, t);
    h.gain.setTargetAtTime(0, t, 0.08);
    h.connect(g);
    this.osc('sine', f * 4, t, 1, h);
  }

  bell(f, t, amp) {
    for (const [ratio, a, dec] of [[1, 1, 1.4], [2.76, 0.35, 0.6], [5.4, 0.15, 0.3]]) {
      const g = this.env(t, amp * a, 0.003, dec, t + 5);
      this.osc('sine', f * ratio, t, 5, g);
    }
  }
}

export const BAR_SECONDS = BAR;
export const SCORE = { title: 'Lanterns on the Ice', bpm: BPM, bars: PROGRESSION.length, seconds: +(PROGRESSION.length * BAR).toFixed(1) };
