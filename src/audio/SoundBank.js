// Every sound effect and ambience in Frost & Fable, synthesised in code into reusable
// AudioBuffers when audio first starts. No recordings or third-party samples are used, so there
// is nothing to license: all of it is original to this project.
//
// Each sound is a short formula: filtered noise for snow, ice and fire, decaying sine partials
// for bells, mugs and chimes, and a few envelopes. Loops are written so that their ends
// crossfade into their starts, which makes them seamless.

const TAU = Math.PI * 2;

// small deterministic noise source, so every load sounds the same
function rng(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

export class SoundBank {
  constructor(ctx) {
    this.ctx = ctx;
    this.rate = ctx.sampleRate;
    this.buffers = {};
    this.variants = {};
    this.build();
  }

  // --- helpers ---------------------------------------------------------------------------------------
  make(seconds, fill, { channels = 1, loop = false, fade = 0.4 } = {}) {
    const n = Math.floor(seconds * this.rate);
    const buf = this.ctx.createBuffer(channels, n, this.rate);
    for (let c = 0; c < channels; c++) {
      const d = buf.getChannelData(c);
      fill(d, n, c);
      if (loop) {
        // crossfade the tail into the head so the loop has no seam
        const f = Math.floor(fade * this.rate);
        for (let i = 0; i < f; i++) {
          const k = i / f;
          d[i] = d[i] * k + d[n - f + i] * (1 - k);
        }
      }
      // normalise peak to 0.9
      let peak = 0;
      for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
      if (peak > 0) for (let i = 0; i < n; i++) d[i] *= 0.9 / peak;
    }
    if (loop) return this.trim(buf, Math.floor(fade * this.rate));
    return buf;
  }

  /** drop the last `f` samples (they were folded into the start) */
  trim(buf, f) {
    const n = buf.length - f;
    const out = this.ctx.createBuffer(buf.numberOfChannels, n, this.rate);
    for (let c = 0; c < buf.numberOfChannels; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(0, n));
    return out;
  }

  /** one-pole low-pass in place */
  static lowpass(d, cutoff, rate) {
    const a = Math.exp((-TAU * cutoff) / rate);
    let y = 0;
    for (let i = 0; i < d.length; i++) {
      y = (1 - a) * d[i] + a * y;
      d[i] = y;
    }
  }

  /** one-pole high-pass in place */
  static highpass(d, cutoff, rate) {
    const a = Math.exp((-TAU * cutoff) / rate);
    let y = 0;
    let x0 = 0;
    for (let i = 0; i < d.length; i++) {
      y = a * (y + d[i] - x0);
      x0 = d[i];
      d[i] = y;
    }
  }

  /** a struck partial: sine with exponential decay */
  static partial(d, rate, f, amp, decay, start = 0) {
    const s0 = Math.floor(start * rate);
    for (let i = s0; i < d.length; i++) {
      const t = (i - s0) / rate;
      d[i] += Math.sin(TAU * f * t) * amp * Math.exp(-t / decay) * Math.min(1, t * 800);
    }
  }

  add(name, buf) {
    this.buffers[name] = buf;
  }

  get(name) {
    const v = this.variants[name];
    if (v) return v[Math.floor(Math.random() * v.length)];
    return this.buffers[name];
  }

  // --- the sounds ------------------------------------------------------------------------------------------
  build() {
    const R = this.rate;
    const lp = SoundBank.lowpass;
    const hp = SoundBank.highpass;
    const partial = SoundBank.partial;

    // snow crunch: a cluster of tiny crackles, packed snow under a boot
    this.variants.crunch = [1, 2, 3, 4].map((seed) =>
      this.make(0.2, (d, n) => {
        const r = rng(seed * 11);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          const env = Math.exp(-t / 0.05) * Math.min(1, t * 400);
          const grain = Math.abs(r()) > 0.82 ? r() : r() * 0.25;
          d[i] = grain * env;
        }
        lp(d, 3200, R);
        hp(d, 300, R);
      }),
    );

    // wooden floor step: a soft low knock and a little board click
    this.variants.woodStep = [1, 2, 3].map((seed) =>
      this.make(0.16, (d, n) => {
        const r = rng(seed * 7);
        partial(d, R, 95 + seed * 12, 0.9, 0.035);
        partial(d, R, 190 + seed * 20, 0.3, 0.02);
        for (let i = 0; i < Math.min(n, 0.01 * R); i++) d[i] += r() * 0.35 * (1 - i / (0.01 * R));
      }),
    );

    // ice: the hiss of a gliding blade (loop), a sharp scrape, a push, a landing
    this.add(
      'glide',
      this.make(
        2.4,
        (d, n) => {
          const r = rng(5);
          for (let i = 0; i < n; i++) d[i] = r();
          hp(d, 2400, R);
          lp(d, 7000, R);
          for (let i = 0; i < n; i++) d[i] *= 0.75 + 0.25 * Math.sin((TAU * i) / R / 0.8);
        },
        { loop: true },
      ),
    );
    this.add(
      'scrape',
      this.make(0.9, (d, n) => {
        const r = rng(9);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          const grit = 0.6 + 0.4 * Math.abs(r());
          d[i] = r() * grit * Math.min(1, t * 40) * Math.exp(-t / 0.45);
        }
        hp(d, 1300, R);
        lp(d, 9000, R);
      }),
    );
    this.add(
      'push',
      this.make(0.28, (d, n) => {
        const r = rng(13);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] = r() * Math.min(1, t * 60) * Math.exp(-t / 0.09);
        }
        hp(d, 1800, R);
      }),
    );
    this.add(
      'land',
      this.make(0.45, (d, n) => {
        const r = rng(17);
        partial(d, R, 70, 1, 0.08);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] += r() * 0.5 * Math.exp(-t / 0.12);
        }
        lp(d, 4000, R);
      }),
    );
    this.add(
      'landSnow',
      this.make(0.4, (d, n) => {
        const r = rng(19);
        partial(d, R, 60, 0.7, 0.06);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] += (Math.abs(r()) > 0.75 ? r() : 0) * Math.exp(-t / 0.1);
        }
        lp(d, 2600, R);
      }),
    );
    this.add(
      'whoosh',
      this.make(1.6, (d, n) => {
        const r = rng(23);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] = r() * Math.sin((Math.PI * t) / 1.6);
        }
        lp(d, 1400, R);
        hp(d, 200, R);
      }),
    );

    // fire: a crackling bed (loop) and the odd pop
    this.add(
      'fire',
      this.make(
        4,
        (d, n) => {
          const r = rng(29);
          let b = 0;
          for (let i = 0; i < n; i++) {
            b = b * 0.985 + r() * 0.06; // low rumble of the flames
            d[i] = b * 0.6;
          }
          const pops = 60;
          for (let k = 0; k < pops; k++) {
            const at = Math.floor(Math.abs(r()) * (n - 0.02 * R));
            const amp = 0.2 + Math.abs(r()) * 0.8;
            for (let i = 0; i < 0.012 * R; i++) d[at + i] += r() * amp * Math.exp(-i / (0.002 * R));
          }
          hp(d, 60, R);
        },
        { loop: true },
      ),
    );
    this.add(
      'pop',
      this.make(0.25, (d, n) => {
        const r = rng(31);
        for (let i = 0; i < n; i++) d[i] = r() * Math.exp(-i / (0.006 * R));
        partial(d, R, 340, 0.3, 0.03);
      }),
    );

    // wind in the pines: slow gusts (loop)
    this.add(
      'wind',
      this.make(
        9,
        (d, n) => {
          const r = rng(37);
          let b = 0;
          for (let i = 0; i < n; i++) {
            b = b * 0.995 + r() * 0.05;
            const t = i / R;
            const gust = 0.55 + 0.25 * Math.sin((TAU * t) / 9) + 0.2 * Math.sin((TAU * t) / 3.1 + 1);
            d[i] = b * gust;
          }
          hp(d, 90, R);
        },
        { loop: true, fade: 1.2 },
      ),
    );

    // distant skating on the rink: a soft bed of blade hiss swelling and fading (loop)
    this.add(
      'rink',
      this.make(
        6,
        (d, n) => {
          const r = rng(41);
          for (let i = 0; i < n; i++) {
            const t = i / R;
            d[i] = r() * (0.5 + 0.3 * Math.sin((TAU * t) / 2.1) + 0.2 * Math.sin((TAU * t) / 1.3 + 2));
          }
          hp(d, 2000, R);
          lp(d, 5500, R);
        },
        { loop: true, fade: 1 },
      ),
    );

    // a market murmur: soft voices-like rumble with the odd distant sleigh bell (loop)
    this.add(
      'market',
      this.make(
        8,
        (d, n) => {
          const r = rng(43);
          let b = 0;
          for (let i = 0; i < n; i++) {
            b = b * 0.97 + r() * 0.08;
            const t = i / R;
            d[i] = b * (0.6 + 0.4 * Math.sin((TAU * t) / 1.7) * Math.sin((TAU * t) / 0.6));
          }
          lp(d, 900, R);
          hp(d, 180, R);
          for (const [at, f] of [[1.2, 2093], [1.32, 2349], [4.6, 1760], [4.75, 2093], [6.9, 2637]]) partial(d, R, f, 0.08, 0.5, at);
        },
        { loop: true, fade: 1 },
      ),
    );

    // café: a warm murmur and the occasional cup clink (loop)
    this.add(
      'cafe',
      this.make(
        7,
        (d, n) => {
          const r = rng(47);
          let b = 0;
          for (let i = 0; i < n; i++) {
            b = b * 0.975 + r() * 0.07;
            const t = i / R;
            d[i] = b * (0.65 + 0.35 * Math.sin((TAU * t) / 2.3));
          }
          lp(d, 700, R);
          hp(d, 150, R);
          for (const at of [0.9, 2.7, 5.1]) {
            partial(d, R, 2700, 0.05, 0.12, at);
            partial(d, R, 4100, 0.03, 0.08, at);
          }
        },
        { loop: true, fade: 1 },
      ),
    );

    // gift shop: faint music-box shimmer (loop)
    this.add(
      'giftAmb',
      this.make(
        8,
        (d) => {
          const notes = [1568, 1976, 2349, 1760, 2093, 2637, 1976, 2349];
          notes.forEach((f, k) => {
            partial(d, R, f, 0.12, 0.9, 0.3 + k * 0.95);
            partial(d, R, f * 2, 0.03, 0.4, 0.3 + k * 0.95);
          });
        },
        { loop: true, fade: 1 },
      ),
    );

    // bakery oven: low hum with a soft crackle (loop)
    this.add(
      'oven',
      this.make(
        5,
        (d, n) => {
          const r = rng(53);
          let b = 0;
          for (let i = 0; i < n; i++) {
            b = b * 0.99 + r() * 0.04;
            const t = i / R;
            d[i] = b + Math.sin(TAU * 55 * t) * 0.05 + (Math.abs(r()) > 0.9993 ? r() * 0.6 : 0);
          }
          lp(d, 600, R);
        },
        { loop: true, fade: 1 },
      ),
    );

    // bells: a shop-door bell, a single soft bell, chimes
    const bell = (seconds, strikes, _unused, amp = 1) =>
      this.make(seconds, (d) => {
        for (const [at, f] of strikes) {
          for (const [ratio, a, dec] of [[1, 1, 0.9], [2.76, 0.4, 0.4], [5.4, 0.18, 0.2], [8.9, 0.08, 0.1]]) partial(d, R, f * ratio, a * amp, dec, at);
        }
      });
    this.add('doorBell', bell(1.8, [[0, 2349], [0.14, 2793], [0.3, 2349]]));
    this.add('bell', bell(2.0, [[0, 1568]]));
    this.add('chime', bell(2.2, [[0, 2093], [0.12, 2637], [0.24, 3136], [0.36, 4186]], 0, 0.7));
    this.add('sparkle', bell(1.6, [[0, 3136], [0.07, 3951], [0.14, 4699], [0.21, 5274], [0.3, 6272]], 0, 0.5));
    this.add('wish', bell(3.2, [[0, 1047], [0.25, 1319], [0.5, 1568], [0.75, 2093], [1.0, 2637], [1.3, 3136]], 0, 0.6));

    // doors: a wooden creak with a latch, and a closing thud
    this.add(
      'doorOpen',
      this.make(0.9, (d, n) => {
        const r = rng(59);
        let ph = 0;
        for (let i = 0; i < n; i++) {
          const t = i / R;
          const f = 180 + 60 * Math.sin(t * 9) + 25 * r();
          ph += (TAU * f) / R;
          const saw = (ph / TAU) % 1;
          d[i] = (saw - 0.5) * 0.4 * Math.sin((Math.PI * t) / 0.9);
        }
        lp(d, 1500, R);
        partial(d, R, 1200, 0.5, 0.02, 0.01);
      }),
    );
    this.add(
      'doorClose',
      this.make(0.5, (d) => {
        partial(d, R, 80, 1, 0.07);
        partial(d, R, 160, 0.4, 0.05);
        partial(d, R, 1500, 0.3, 0.015, 0.05);
      }),
    );

    // ceramics: picking up a mug, putting it down, pouring cocoa
    this.add(
      'mugUp',
      this.make(0.4, (d) => {
        partial(d, R, 2470, 0.5, 0.12);
        partial(d, R, 3710, 0.3, 0.08);
        partial(d, R, 820, 0.2, 0.05);
      }),
    );
    this.add(
      'mugDown',
      this.make(0.35, (d) => {
        partial(d, R, 220, 0.8, 0.04);
        partial(d, R, 2470, 0.25, 0.08, 0.005);
      }),
    );
    this.add(
      'pour',
      this.make(1.3, (d, n) => {
        const r = rng(61);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] = r() * Math.sin((Math.PI * t) / 1.3) * (0.7 + 0.3 * Math.sin(t * 60));
        }
        lp(d, 1800, R);
        hp(d, 400, R);
      }),
    );

    // paper: unwrapping a present, wrapping it back up
    this.add(
      'paper',
      this.make(0.7, (d, n) => {
        const r = rng(67);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] = (Math.abs(r()) > 0.6 ? r() : r() * 0.2) * Math.exp(-t / 0.3) * (0.6 + 0.4 * Math.sin(t * 70));
        }
        hp(d, 2200, R);
      }),
    );

    // snow globe: a liquid swish and tiny tinkles
    this.add(
      'globe',
      this.make(1.4, (d, n) => {
        const r = rng(71);
        for (let i = 0; i < n; i++) {
          const t = i / R;
          d[i] = r() * 0.4 * Math.sin((Math.PI * t) / 1.4);
        }
        lp(d, 1200, R);
        for (const [at, f] of [[0.15, 4186], [0.3, 4699], [0.5, 5274], [0.7, 6272]]) partial(d, R, f, 0.15, 0.25, at);
      }),
    );

    // bakery: the oven door, a wooden counter knock
    this.add(
      'ovenDoor',
      this.make(0.8, (d, n) => {
        const r = rng(73);
        partial(d, R, 140, 0.6, 0.15);
        partial(d, R, 523, 0.2, 0.2);
        for (let i = 0; i < n; i++) d[i] += r() * 0.2 * Math.exp(-i / R / 0.3);
        lp(d, 2500, R);
      }),
    );
    this.add(
      'knock',
      this.make(0.3, (d) => {
        partial(d, R, 180, 0.9, 0.05);
        partial(d, R, 420, 0.3, 0.03);
      }),
    );
  }
}
