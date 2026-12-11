// The Showcase: a 60-second film for sharing, cut to the music. "Lanterns on the Ice" is a waltz at
// 66 bpm, so a bar lasts 2.73 s and 22 bars are exactly 60 s. The score restarts with the film,
// the picture follows the music's own clock, and every cut lands on a bar line (most with a dip to
// black a quarter of a second long, so nothing jumps).
//
//   bar  0  00.0  01 high over the forest and the mountains, the village lit below
//   bar  2  05.5  02 down to the entrance and through the arches of light
//   bar  4  10.9  03 low on the ice: she flies past the lens, the other three skaters beyond
//   bar  5  13.6     alongside her: skating, a turn, a spin, a long glide
//   bar  7  19.1  04 round the grand tree
//   bar  9  24.5  05 behind her through the market to the café door
//   bar 10  27.3     inside: the door swings open and she comes in, crosses to the counter, picks up a hot
//                    chocolate and turns to the room
//   bar 13  35.5  06 the cozy café: she holds the steaming mug and sips
//   bar 15  40.9  07 the gift shop: presents, snow globes, her by the globes
//   bar 18  49.1  08 outside past the fire, where she warms her hands, rising over the village;
//                    the title from 54.5 s (the only words on screen)
//
// Medium shots throughout (she is never closer than about 1.8 m to the lens). Every take is the
// same: her moves are functions of time, the other skaters restart their routines, the mug's sip
// is timed to its shot. When it ends (or loops), everything is put back as it was.
import * as THREE from 'three';
import { RINK, FIRE_PLAZA, BIG_TREE } from '../world/layout.js';
import { FH } from '../interiors/InteriorKit.js';
import { BAR_SECONDS } from '../audio/MusicBox.js';

const P = Math.PI;
const B = BAR_SECONDS; // 2.727 s
const bar = (n) => +(n * B).toFixed(3);
export const SHOWCASE_SECONDS = bar(22); // 60.0

const ease = (k) => k * k * (3 - 2 * k);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A path through points in the ground plane, walked by arc length (a smooth centripetal curve). */
function groundPath(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const length = curve.getLength();
  return {
    length,
    at(s, out = new THREE.Vector3()) {
      return curve.getPointAt(clamp01(s / length), out);
    },
    dir(s) {
      const t = curve.getTangentAt(clamp01(s / length));
      return Math.atan2(t.x, t.z);
    },
  };
}

// --- her moves on the ice (shot 03) ------------------------------------------------------------------
// clear of the other skaters' loops: along the south of the rink, curving into the middle to spin
const SKATE = groundPath([[13.2, 6.9], [9.5, 7.15], [6.5, 6.95], [4.0, 6.25], [2.2, 5.3], [1.0, 4.5]]);
const GLIDE = groundPath([[1.0, 4.5], [-1.4, 5.3], [-3.9, 6.05]]);
const T_SKATE = [bar(4), 15.5];
const T_SPIN = [15.5, 16.9];
const T_GLIDE = [16.9, bar(7)];

/** Where she is on the ice at time t: { p, heading, speed }. */
function onIce(t) {
  if (t < T_SPIN[0]) {
    const k = clamp01((t - T_SKATE[0]) / (T_SKATE[1] - T_SKATE[0]));
    const f = (x) => x * (1.25 - 0.25 * x); // easing into the spin
    const s = SKATE.length * f(k);
    const speed = (SKATE.length * (1.25 - 0.5 * k)) / (T_SKATE[1] - T_SKATE[0]);
    return { p: SKATE.at(s), heading: SKATE.dir(s), speed };
  }
  if (t < T_SPIN[1]) {
    // three turns on the spot, drifting a hand's width on
    const k = (t - T_SPIN[0]) / (T_SPIN[1] - T_SPIN[0]);
    const p = SKATE.at(SKATE.length);
    const h0 = SKATE.dir(SKATE.length);
    p.x -= 0.25 * k;
    return { p, heading: h0 + ease(k) * P * 6, speed: 0.2 };
  }
  const k = clamp01((t - T_GLIDE[0]) / (T_GLIDE[1] - T_GLIDE[0]));
  const s = GLIDE.length * k * (1.35 - 0.35 * k);
  const p = GLIDE.at(s);
  p.x -= 0.25;
  return { p, heading: GLIDE.dir(s), speed: (GLIDE.length * (1.35 - 0.7 * k)) / (T_GLIDE[1] - T_GLIDE[0]) };
}

export function buildShowcase(app) {
  const modes = app.modes;
  const shops = app.shopInteriors;
  const sk = app.skater;
  const ground = shops.village; // the outdoor collision: groundHeight(x, z)
  const cafe = shops.ensure('cafe');
  const gift = shops.ensure('gift');
  const cs = cafe.interior;
  const gs = gift.interior;
  const LC = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(cafe.info.matrix);
  const LG = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(gift.info.matrix);
  const arr = (v) => v.toArray().map((x) => +x.toFixed(3));
  const iceY = RINK.iceY;

  // --- the café walk (shot 05) ------------------------------------------------------------------------
  const dp = cs.doorPoints();
  const out = dp.axisOut; // out of the café front
  const side = new THREE.Vector3(out.z, 0, -out.x);
  const counter = { x: -0.9, z: cs.room.z0 + 2.08 };
  const herCafe = LC(counter.x, FH, counter.z);
  const via = LC(counter.x + 0.6, FH, counter.z + 1.15);
  const start = dp.outside.clone().addScaledVector(out, 2.3).addScaledVector(side, 0.7);
  const mid = dp.outside.clone().addScaledVector(out, 0.9).addScaledVector(side, 0.12);
  // up to the door step (shot 05, outside), then from the step to the counter (inside)
  const WALK_OUT = groundPath([start, mid, dp.outside, dp.step].map((v) => [v.x, v.z]));
  const WALK_IN = groundPath([dp.step, dp.inside, via, herCafe].map((v) => [v.x, v.z]));
  const T_OUT = [bar(9), bar(10)];
  const T_IN = [bar(10), 32.2];
  const snowAtDoor = ground.groundHeight(dp.outside.x, dp.outside.z);
  const toLocal = cafe.info.matrix.clone().invert();
  const walkAt = (t) => {
    const outside = t < T_OUT[1];
    const path = outside ? WALK_OUT : WALK_IN;
    const [t0, t1] = outside ? T_OUT : T_IN;
    const k = clamp01((t - t0) / (t1 - t0));
    // a steady stroll; indoors she slows for the last steps to the counter
    const f = outside ? k : k < 0.8 ? k * 1.08 : 0.864 + 0.136 * (1 - (1 - (k - 0.8) / 0.2) ** 2);
    const s = path.length * f;
    const p = path.at(s);
    const l = p.clone().applyMatrix4(toLocal);
    // the floor indoors, the step at the door, the snow outside
    p.y = l.z < cafe.info.d / 2 - 0.2 ? cs.room.floor : l.z < cafe.info.d / 2 + 1.0 ? cs.doorwayGround(p, snowAtDoor) : ground.groundHeight(p.x, p.z);
    const speed = k < 1 ? (path.length * (outside || k < 0.8 ? 1.0 : 0.5)) / (t1 - t0) : 0;
    return { p, heading: path.dir(Math.min(s, path.length - 0.05)), speed };
  };

  // --- where she warms her hands (shot 08) ------------------------------------------------------------
  const fireSpot = new THREE.Vector3(FIRE_PLAZA.x - 1.75, 0, FIRE_PLAZA.z + 1.45);
  fireSpot.y = ground.groundHeight(fireSpot.x, fireSpot.z);
  const fireYaw = Math.atan2(FIRE_PLAZA.x - fireSpot.x, FIRE_PLAZA.z - fireSpot.z);

  // --- in the gift shop, by the snow globes (shot 07) -------------------------------------------------
  const herGift = LG(3.05, FH, 0.82); // behind the table, the globes between her and the room
  const giftYaw = gs.yaw(0); // facing the front of the shop

  // --- the camera ---------------------------------------------------------------------------------------
  // alongside her on the ice: 2.6 m out on her left (the south), a little behind, lens at hip height
  const beside = (t) => {
    const a = onIce(t + 0.2);
    const h = t > T_SPIN[0] - 0.4 && t < T_SPIN[1] + 0.3 ? SKATE.dir(SKATE.length) : a.heading;
    const f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const left = new THREE.Vector3(f.z, 0, -f.x);
    const cam = a.p.clone().addScaledVector(left, 2.7).addScaledVector(f, 0.35).setY(iceY + 1.0);
    const look = onIce(t).p.addScaledVector(f, 0.45).setY(iceY + 0.78);
    return [arr(cam), arr(look)];
  };
  // following her to the café: over her shoulder, the door ahead
  const behind = (t, back = 2.3, up = 1.55, off = 0.45) => {
    const w = walkAt(t);
    const f = new THREE.Vector3(Math.sin(w.heading), 0, Math.cos(w.heading));
    const r = new THREE.Vector3(-f.z, 0, f.x);
    const cam = w.p.clone().addScaledVector(f, -back).addScaledVector(r, off);
    cam.y = w.p.y + up;
    const look = w.p.clone().addScaledVector(f, 2.2);
    look.y = w.p.y + 1.0;
    return [arr(cam), arr(look)];
  };
  const orbit = (deg, r, y, lookY) => [[BIG_TREE.x + Math.sin((deg * P) / 180) * r, y, BIG_TREE.z + Math.cos((deg * P) / 180) * r], [BIG_TREE.x, lookY, BIG_TREE.z]];
  const head = (y) => arr(LC(counter.x, FH + y, counter.z));

  const K = (t, [p, l], fov, cut) => (cut ? [t, p, l, fov, 'cut'] : [t, p, l, fov]);
  const keys = [
    // 01 the mountains, the forest, the village below
    [0, [12, 74, 172], [0, 44, -210], 44],
    [3.2, [8, 54, 142], [0, 20, -70], 45],
    // 02 down to the entrance and through the arches
    [bar(2), [4.5, 22, 104], [0, 3.5, 44], 47],
    [7.6, [1.6, 6.2, 74], [0, 2.4, 50], 50],
    [9.4, [0.4, 2.1, 57], [0, 1.9, 42], 54],
    [bar(4) - 0.01, [0, 1.85, 46.5], [0, 1.75, 32], 54],
    // 03 low on the ice: she comes toward the lens and sweeps past, the other skaters beyond
    K(bar(4), [[6.4, iceY + 0.45, 9.35], [11.5, 0.9, 6.2]], 48, true),
    K(12.3, [[6.3, iceY + 0.47, 9.4], [8.6, 0.9, 6.4]], 48),
    K(bar(5) - 0.01, [[6.0, iceY + 0.5, 9.45], [3.8, 0.95, 5.4]], 48),
    // alongside her: skating, the turn, the spin, the glide
    K(bar(5), beside(bar(5)), 46, true),
    K(14.6, beside(14.6), 46),
    K(15.5, beside(15.5), 46),
    K(16.3, beside(16.3), 47),
    K(17.2, beside(17.2), 47),
    K(18.2, beside(18.2), 46),
    K(bar(7) - 0.01, beside(bar(7) - 0.01), 46),
    // 04 round the grand tree (all of it in frame)
    K(bar(7), orbit(30, 21.5, 4.0, 7.2), 50, true),
    K(20.9, orbit(10, 21.2, 5.0, 7.4), 50),
    K(22.7, orbit(-10, 21, 6.2, 7.6), 50),
    K(bar(9) - 0.01, orbit(-28, 21, 7.2, 7.8), 50),
    // 05 behind her through the market to the café; the door opens as she reaches it
    K(bar(9), behind(bar(9), 2.7, 1.62, 0.55), 48, true),
    K(25.9, behind(25.9, 2.6, 1.6, 0.4), 48),
    K(bar(10) - 0.01, behind(bar(10) - 0.01, 2.5, 1.58, 0.3), 50),
    // inside, as she comes through the door and crosses to the counter (looking in through the
    // doorway between the open leaves, which now swing into the room, not past the left one)
    [bar(10), arr(LC(-1.35, FH + 1.48, 0.85)), arr(LC(0, FH + 1.1, 3.9)), 50, 'cut'],
    // (kept back, about 2.4 m, as she crosses past toward the counter)
    [29.2, arr(LC(-2.45, FH + 1.55, 1.6)), arr(LC(-0.1, FH + 0.95, 1.1)), 50],
    [31.0, arr(LC(-2.3, FH + 1.55, 0.3)), arr(LC(counter.x + 0.2, FH + 0.9, counter.z + 0.3)), 50],
    // at the counter, from the side: she picks up the mug and turns to the room
    [32.4, arr(LC(counter.x + 1.55, FH + 1.42, counter.z + 1.75)), head(0.9), 50],
    [33.6, arr(LC(counter.x + 1.25, FH + 1.36, counter.z + 2.05)), head(0.85), 48],
    [bar(13) - 0.01, arr(LC(counter.x + 0.95, FH + 1.3, counter.z + 2.2)), head(0.82), 46],
    // 06 the cozy café: the mug, the steam, the sip
    [bar(13), arr(LC(counter.x - 0.75, FH + 1.18, counter.z + 2.15)), head(0.84), 42, 'cut'],
    [38.2, arr(LC(counter.x - 0.2, FH + 1.16, counter.z + 2.0)), head(0.85), 41],
    [bar(15) - 0.01, arr(LC(counter.x + 0.45, FH + 1.2, counter.z + 2.05)), head(0.86), 42],
    // 07 the gift shop: the tree and the stacked presents, then the snow globes, her beyond them
    [bar(15), arr(LG(-2.7, FH + 1.5, 3.1)), arr(LG(0.0, FH + 0.8, 0.3)), 50, 'cut'],
    [44.8, arr(LG(0.2, FH + 1.45, 3.3)), arr(LG(2.1, FH + 0.9, 1.4)), 48],
    [bar(18) - 0.01, arr(LG(1.75, FH + 1.38, 3.35)), arr(LG(3.0, FH + 0.92, 1.3)), 44],
    // 08 out past the fire, up over the village
    [bar(18), [16.8, 2.2, 13.2], [26, 1.0, 19], 46, 'cut'],
    [52.0, [20.3, 2.5, 26.3], [26.2, 1.0, 19.6], 46],
    [55.4, [27.5, 8.5, 35], [12, 2, 4], 45],
    [bar(22), [26, 38, 74], [0, 4, -12], 42],
  ];
  const dips = [0, bar(4), bar(7), bar(9), bar(10), bar(13), bar(15), bar(18), bar(22)];

  // --- her, as a function of time -------------------------------------------------------------------------
  let part = null; // which of her scenes is running: 'ice', 'walk', 'cafe', 'gift', 'fire'
  let turn = null;
  const setPart = (p) => {
    part = p;
  };
  const toIce = () => {
    shops.leaveInstantly();
    sk.setFootwear('skates');
    sk.snap = 'feet';
    modes.state = 'scripted';
    modes.place = 'outside';
    app.walking.stop();
    app.skaterController.locomotion = false;
    const a = onIce(bar(4));
    sk.placeAt(a.p.x, a.p.z, a.heading);
    sk.position.y = iceY;
    sk.groundY = iceY;
    sk.animator.play('skate', { fade: 0 });
    setPart('ice');
  };
  const toWalk = () => {
    sk.setFootwear('boots');
    const w = walkAt(bar(9));
    sk.placeAt(w.p.x, w.p.z, w.heading);
    sk.position.y = w.p.y;
    sk.groundY = w.p.y;
    sk.animator.play('walk', { fade: 0 });
    setPart('walk');
  };
  const inCafe = () => {
    // (as she steps through the door) the café's rules and lights
    modes.place = 'cafe';
    app.walking.collision = cafe.collision;
    shops.lighting.activate('cafe', cs.lampSpots());
  };
  const toGift = () => {
    cs.onExit?.(); // the mug back on the counter
    cafe.door.close();
    modes.place = 'gift';
    app.walking.collision = gift.collision;
    shops.lighting.activate('gift', gs.lampSpots());
    sk.placeAt(herGift.x, herGift.z, giftYaw);
    sk.position.y = gs.room.floor;
    sk.groundY = gs.room.floor;
    sk.animator.play('idle', { fade: 0 });
    setPart('gift');
  };
  const toFire = () => {
    shops.leaveInstantly();
    modes.place = 'outside';
    sk.placeAt(fireSpot.x, fireSpot.z, fireYaw);
    sk.position.y = fireSpot.y;
    sk.groundY = fireSpot.y;
    sk.animator.play('warmUp', { fade: 0 });
    setPart('fire');
  };

  const restore = () => {
    // put everything back: the mug, the shops, her on the rink as at the start
    cs.onExit?.();
    shops.leaveInstantly();
    cafe.door.close();
    app.ui?.title?.(false);
    app.ui?.caption?.(null);
    sk.snap = 'feet';
    sk.setFootwear('skates');
    app.skaterController.placeAtStart();
    sk.position.y = RINK.iceY;
    sk.groundY = RINK.iceY;
    const s = app.skaterController;
    s.vel.set(0, 0, 0);
    s.speed = 0;
    s.state = null;
    s.mode = 'skate';
    s.locomotion = true;
    app.walking.stop();
    modes.state = 'skating';
    modes.place = 'outside';
    part = null;
    turn = null;
  };

  // the score: restart it with the picture, and follow its clock
  let base = null;
  const startMusic = () => {
    const a = app.audio;
    if (!a?.music) return (base = null);
    base = a.music.restart();
    a.music.fadeTo(1, 0.4);
  };
  const restartAll = () => {
    restore();
    for (const npc of app.npcs ?? []) npc.reset(true);
    startMusic();
    toIce(); // she is placed (out of shot) so shadows and animation are settled by her entrance
  };

  const events = [
    { t: bar(4), fn: () => toIce() },
    { t: 13.3, fn: () => sk.animator.play('turnRight', { fade: 0.35 }) },
    { t: 14.6, fn: () => sk.animator.play('skate', { fade: 0.35 }) },
    { t: T_SPIN[0] - 0.1, fn: () => sk.animator.play('spin', { fade: 0.25 }) },
    { t: T_GLIDE[0], fn: () => sk.animator.play('glide', { fade: 0.4 }) },
    { t: bar(9), fn: () => toWalk() },
    { t: bar(10) - 0.1, fn: () => cafe.door.open() }, // (in the dip: it swings open as the shot inside begins)
    { t: bar(10), fn: () => inCafe() },
    { t: 29.4, fn: () => cafe.door.close() },
    {
      t: 32.3,
      fn: () => {
        // she picks up the hot chocolate (the first sip lands in the next shot) and turns to the room
        // (placed at the counter in case the film was jumped to this point)
        setPart('cafe');
        sk.placeAt(herCafe.x, herCafe.z, cs.yaw(P));
        sk.position.y = cs.room.floor;
        sk.groundY = cs.room.floor;
        sk.setFootwear('boots');
        modes.place = 'cafe';
        if (!cs.held) cs.toggleCocoa({ firstSip: 36.1 - 32.3 });
        sk.animator.play('holdMug', { fade: 0.4 });
      },
    },
    { t: 33.0, fn: () => (turn = { from: sk.heading, to: cs.yaw(0.2), t: 0 }) },
    { t: bar(15), fn: () => toGift() },
    { t: bar(18), fn: () => toFire() },
    { t: 54.5, fn: () => app.ui?.title?.(true) },
    { t: 57.6, fn: () => app.audio?.duck(0.0, 2.3) },
  ];

  return {
    name: 'showcase',
    keys,
    events,
    dips,
    loop: true,
    interruptible: ['Escape'],
    clock() {
      const a = app.audio;
      if (base == null || !a?.ctx || a.ctx.state !== 'running') return null;
      return Math.max(0, a.ctx.currentTime - base);
    },
    pause(paused) {
      // the score waits with the picture, so they stay together
      const ctx = app.audio?.ctx;
      if (ctx) paused ? ctx.suspend() : ctx.resume();
    },
    seek(t) {
      if (base != null && app.audio?.ctx) base = app.audio.ctx.currentTime - t;
    },
    onFrame(t, dt) {
      if (part === 'ice') {
        const a = onIce(t);
        sk.position.set(a.p.x, iceY, a.p.z);
        sk.heading = t >= T_SPIN[0] && t < T_SPIN[1] ? a.heading : sk.heading + wrap(a.heading - sk.heading) * Math.min(1, dt * 8);
        const st = sk.animator.state;
        if (st === 'skate' || st === 'turnRight') sk.animator.setTimeScale(THREE.MathUtils.clamp(0.75 + a.speed / 6, 0.8, 1.35));
        else sk.animator.setTimeScale(1);
      } else if (part === 'walk') {
        const w = walkAt(t);
        sk.position.set(w.p.x, w.p.y, w.p.z);
        sk.groundY = w.p.y;
        sk.heading += wrap(w.heading - sk.heading) * Math.min(1, dt * 7);
        if (w.speed > 0.05) sk.animator.setTimeScale(THREE.MathUtils.clamp(w.speed / app.walking.p.clipSpeed.walk, 0.6, 1.8));
        else if (sk.animator.state === 'walk') sk.animator.play('idle', { fade: 0.3 });
      }
      if (turn) {
        turn.t = Math.min(1, turn.t + dt / 1.0);
        sk.heading = turn.from + wrap(turn.to - turn.from) * ease(turn.t);
        if (turn.t >= 1) turn = null;
      }
    },
    start() {
      restartAll();
    },
    restart() {
      restartAll();
      app.audio?.duck(1, 0.3);
    },
    end(interrupted) {
      restore();
      app.audio?.duck(1, 1.5);
      app.onFilmEnd?.('showcase', interrupted);
    },
  };
}
