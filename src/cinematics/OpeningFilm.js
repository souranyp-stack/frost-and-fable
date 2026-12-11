// The opening film (about 40 s), and the same film looping as the Showcase.
//
//   01 0-5 s      high over the forest, the mountains, drifting toward the lit village
//   02 5-11 s     down to the illuminated entrance and through the arches
//   03 11-17 s    past the fire plaza, the Gift Shop and up to the Christmas tree
//   04 17-23 s    low over the ice: she skates across the rink among the others, blades spraying
//   05 23-26.5 s  to the Hot Chocolate Café; its door opens and the camera goes in
//   06 26.5-31.5 s the fire, the decorations, and her picking up a steaming hot chocolate
//   07 31.5-40 s  back out through the door, rising over the whole village, the title
//
// The camera is one continuous spline (CinematicDirector). The character is choreographed
// alongside it: she skates a set path on the ice while the camera follows, and is waiting at
// the café counter (out of sight) by the time the camera comes through the door. Afterwards
// everything is put back: the mug on the counter, the café closed, her on the rink.
import * as THREE from 'three';
import { RINK } from '../world/layout.js';
import { FH } from '../interiors/InteriorKit.js';

const P = Math.PI;

// her skating line across the middle of the rink, east to west (clear of the NPC loops)
const PATH = [
  [4.2, 2.0],
  [1.5, 2.6],
  [-1.5, 3.1],
  [-4.5, 3.3],
  [-7.5, 3.0],
  [-10.0, 2.2],
  [-11.8, 1.2],
];
const SKATE_FROM = 17;
const SKATE_TO = 23.6;

function pathAt(s) {
  // arc-length position along PATH
  let acc = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i];
    const [bx, bz] = PATH[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (s <= acc + len || i === PATH.length - 2) {
      const k = Math.min(1, Math.max(0, (s - acc) / len));
      return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, dir: Math.atan2(bx - ax, bz - az) };
    }
    acc += len;
  }
  return { x: PATH[0][0], z: PATH[0][1], dir: 0 };
}
const PATH_LEN = PATH.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - PATH[i][0], p[1] - PATH[i][1]), 0);

export function buildOpening(app, { showcase = false, captions = true } = {}) {
  const modes = app.modes;
  const shops = app.shopInteriors;
  const sk = app.skater;
  const cafe = shops.ensure('cafe');
  const shop = cafe.interior;
  const info = cafe.info;
  const L = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(info.matrix);
  const n = new THREE.Vector3(Math.sin(info.ry), 0, Math.cos(info.ry)); // out of the café front
  const door = L(0, 0, info.d / 2);
  const at = (base, along, up) => base.clone().addScaledVector(n, along).setY(up);
  const arr = (v) => v.toArray();
  const counter = { x: -0.9, z: shop.room.z0 + 2.08 }; // where she stands to reach the mug
  const herCafe = L(counter.x, FH, counter.z);
  const head = (y) => L(counter.x, FH + y, counter.z);

  // skating: where she is at time t (with a gentle speed curve)
  const sAt = (t) => {
    const k = THREE.MathUtils.clamp((t - SKATE_FROM) / (SKATE_TO - SKATE_FROM), 0, 1);
    return PATH_LEN * (0.12 * k + 0.88 * (k * k * (3 - 2 * k)) * 0.98 + 0.02 * k);
  };
  const posAt = (t) => {
    const p = pathAt(sAt(t));
    return new THREE.Vector3(p.x, RINK.iceY, p.z);
  };
  const follow = (t, side, up, back) => {
    // camera beside / behind her at time t: `side` metres to the south, `back` along her track
    const p = posAt(t);
    const d = pathAt(sAt(t)).dir;
    return [
      [p.x - Math.sin(d) * back, up, p.z + side - Math.cos(d) * back],
      // aim just ahead of her (not more, or the narrow 9:16 frame loses her at the edge)
      [p.x + Math.sin(d) * 0.35, 0.85, p.z + Math.cos(d) * 0.35],
    ];
  };
  const f1 = follow(18.6, -5.5, 1.5, -1.5);
  const f2 = follow(20.0, 2.6, 0.8, 0.6);
  const f3 = follow(21.5, 2.0, 0.85, 2.6);
  const f4 = follow(23.0, 1.0, 1.4, 3.6);

  // [time, camera, look, fov]
  const keys = [
    [0, [10, 72, 176], [0, 88, -700], 42], // 01 the mountains beyond the village (summits against the sky)
    [5, [6, 46, 132], [0, 10, -30], 44],
    [8.2, [3, 9.5, 76], [0, 3, 52], 48], // 02 the entrance
    [9.8, [0.4, 2.0, 57], [0, 1.9, 46], 52],
    [11.2, [0, 1.85, 40], [0, 1.7, 29], 54], // through the arches
    [13, [12, 4.6, 16], [26, 1.2, 19], 50], // 03 the fire plaza
    [15, [15, 6.8, -9.5], [20, 2.4, -28], 48], // the Gift Shop front
    [16.8, [5, 6, -13], [0, 7, -25], 48], // the Christmas tree
    [18.6, f1[0], f1[1], 46], // 04 down over the ice to her
    [20.0, f2[0], f2[1], 44],
    [21.5, f3[0], f3[1], 44],
    [23.0, f4[0], f4[1], 46],
    [23.9, [-9.6, 3.4, -6.5], arr(at(door, 2, 2.4)), 47], // 05 up off the ice toward the market
    [24.8, arr(at(door, 8.0, 2.9)), arr(door.clone().setY(2.0)), 48], // the café front
    [25.9, arr(at(door, 2.4, 1.65)), arr(at(door, -2, 1.5)), 52], // the door opens
    [26.6, arr(at(door, 0.0, 1.62)), arr(head(1.0)), 56], // through it
    [27.5, arr(at(door, -1.5, 1.6)), arr(L(-5.0, FH + 1.0, -0.2)), 56], // 06 the fire
    [29.0, arr(L(-0.1, FH + 1.42, counter.z + 2.15)), arr(head(0.95)), 48], // her at the counter (a medium shot)
    [30.6, arr(L(-0.6, FH + 1.28, counter.z + 1.95)), arr(head(0.85)), 45], // the steaming mug, at the same distance
    [32.0, arr(at(door, -1.1, 1.6)), arr(head(1.1)), 52], // 07 backing out, still looking in
    [33.3, arr(at(door, 1.6, 1.72)), arr(at(door, -3, 1.4)), 52],
    [36.2, arr(at(door, 14, 10)), arr(at(door, -3, 3)), 50], // rising
    [40.0, [20, 40, 60], [0, 2, -8], 44], // the whole village, the title
  ];

  let skating = false;
  const restore = () => {
    // put everything back: mug, café, her on the rink as at the start
    shop.onExit?.();
    shops.leaveInstantly();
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
    skating = false;
  };

  const cue = (text) => () => captions && app.ui?.caption?.(text);
  const events = [
    { t: 0.2, fn: cue(null) },
    { t: 5.5, fn: cue('The village') },
    { t: 11.5, fn: cue(null) },
    {
      t: SKATE_FROM - 0.4,
      fn: () => {
        // on her marks at the east end of the line, skates on
        shops.leaveInstantly();
        sk.setFootwear('skates');
        modes.state = 'scripted';
        modes.place = 'outside';
        app.walking.stop();
        app.skaterController.locomotion = false;
        const p = posAt(SKATE_FROM);
        sk.placeAt(p.x, p.z, pathAt(0).dir);
        sk.groundY = RINK.iceY;
        sk.animator.play('skate', { fade: 0.2 });
        skating = true;
      },
    },
    { t: 17.6, fn: cue('The ice rink') },
    { t: 21.3, fn: () => sk.animator.play('glide', { fade: 0.5 }) },
    { t: 22.4, fn: cue(null) },
    {
      t: 24.2,
      fn: () => {
        // (off camera) she is waiting at the café counter
        skating = false;
        sk.setFootwear('boots');
        modes.place = 'cafe';
        app.walking.collision = cafe.collision;
        shops.lighting.activate('cafe', shop.lampSpots());
        sk.placeAt(herCafe.x, herCafe.z, shop.yaw(P));
        sk.position.y = shop.room.floor;
        sk.groundY = shop.room.floor;
        sk.animator.play('idle', { fade: 0 });
        cafe.door.open();
        app.events.emit('door', { shop: 'cafe', phase: 'open', strength: 0.5 });
      },
    },
    { t: 24.6, fn: cue('Hot Chocolate Café') },
    {
      t: 27.8,
      fn: () => {
        // she picks up the hot chocolate and cups it in both hands
        if (!shop.held) shop.toggleCocoa();
        sk.animator.play('holdMug', { fade: 0.4 });
      },
    },
    { t: 28.6, fn: () => (turn = { from: sk.heading, to: shop.yaw(0.25), t: 0 }) }, // and turns to the room
    { t: 30.2, fn: cue(null) },
    { t: 33.7, fn: () => cafe.door.close() }, // once the camera is back outside
    { t: 34.4, fn: () => app.ui?.title?.(true) },
    { t: 34.0, fn: () => app.audio?.duck(0.75, 2) },
  ];
  let turn = null;

  return {
    name: showcase ? 'showcase' : 'opening',
    keys,
    events,
    loop: showcase,
    interruptible: showcase ? ['Escape'] : ['Escape', 'Enter', 'Space'],
    onFrame(t, dt) {
      if (skating) {
        const s = sAt(t);
        const p = pathAt(s);
        sk.position.set(p.x, RINK.iceY, p.z);
        const want = p.dir;
        sk.heading += Math.atan2(Math.sin(want - sk.heading), Math.cos(want - sk.heading)) * Math.min(1, dt * 6);
        const speed = (sAt(t + 0.05) - s) / 0.05;
        if (sk.animator.state === 'skate') sk.animator.setTimeScale(THREE.MathUtils.clamp(0.8 + speed / 5.5, 0.8, 1.4));
      }
      if (turn) {
        turn.t = Math.min(1, turn.t + dt / 0.9);
        const k = turn.t * turn.t * (3 - 2 * turn.t);
        sk.heading = turn.from + Math.atan2(Math.sin(turn.to - turn.from), Math.cos(turn.to - turn.from)) * k;
        if (turn.t >= 1) turn = null;
      }
    },
    restart() {
      restore();
      app.audio?.duck(1, 1.5);
    },
    end(interrupted) {
      restore();
      app.audio?.duck(1, 1.5);
      app.onFilmEnd?.(showcase ? 'showcase' : 'opening', interrupted);
    },
  };
}
