// The Hot Chocolate Café: a cosy alpine room of warm boards and beams. A stone fireplace with a
// crackling fire and stockings on the mantel; a long counter with a coffee machine, a steaming
// cocoa pot and rows of mugs; chalkboard menus; round tables by the frosted windows; a cushioned
// bench, an armchair by the fire, a little Christmas tree, garlands, wreaths and candlelight.
//
// Interactions: pick up a hot chocolate (it steams in her hands), warm up by the fire, sit on the
// bench or in the armchair, and leave by the door.
import * as THREE from 'three';
import { ShopInterior } from './ShopInterior.js';
import { propLibrary } from './props/PropLibrary.js';
import { batchByMaterial } from '../utils/geometry.js';
import { FH, chalkboard } from './InteriorKit.js';
import { skateEvents } from '../systems/SkateEvents.js';

const P = Math.PI;

export class HotChocolateCafe extends ShopInterior {
  build() {
    const k = this.kit;
    const M = k.mat;
    const g = this.group;
    const { w, d } = this.info;
    const L = propLibrary();
    const dress = new THREE.Group(); // static props, merged by material at the end
    dress.name = 'CafeDressing';
    k.begin();
    const y1 = FH + 1.55;
    this.door = { u: 0, w: 1.5, h: 2.35, double: true };
    const room = (this.room = k.room(g, {
      w,
      d,
      height: 3.4,
      lowerMat: M.wallDark,
      faces: {
        front: [{ kind: 'door', u: 0, w: 1.5, h: 2.35 }, ...[-4.15, -2.45, 2.45, 4.15].map((u) => ({ kind: 'window', u, y: y1, w: 1.35, h: 1.65 }))],
        left: [-2.2, 1.8].map((u) => ({ kind: 'window', u, y: y1, w: 1.2, h: 1.5 })),
        right: [-2.2, 1.8].map((u) => ({ kind: 'window', u, y: y1, w: 1.2, h: 1.5 })),
        back: [{ kind: 'window', u: -2.5, y: y1, w: 1.2, h: 1.4 }],
      },
    }));
    k.beams(g, room, { step: 1.55 });
    // a ridge beam and two posts
    k.box(g, 0.24, 0.26, room.z1 - room.z0, M.beam, 0, room.top - 0.13, 0, 0, { cast: false });

    // --- fireplace on the left wall ----------------------------------------------------------------
    const fx = room.x0;
    const fz = -0.2;
    k.box(g, 0.75, 3.4, 2.1, M.brick, fx + 0.37, FH + 1.7, fz); // chimney breast
    k.box(g, 0.05, 0.85, 1.0, new THREE.MeshBasicMaterial({ color: '#120804' }), fx + 0.76, FH + 0.55, fz, 0, { cast: false }); // firebox
    k.box(g, 0.95, 0.12, 2.35, M.stone, fx + 0.5, FH + 0.06, fz); // hearth
    k.box(g, 0.32, 0.12, 2.3, M.beam, fx + 0.88, FH + 1.38, fz); // mantel
    for (const s of [-1, 1]) k.box(g, 0.12, 1.0, 0.25, M.stone, fx + 0.82, FH + 0.6, fz + s * 0.62);
    k.box(g, 0.12, 0.18, 1.5, M.stone, fx + 0.82, FH + 1.1, fz);
    const fire = k.fire(g, fx + 0.42, FH + 0.12, fz, 0.42);
    this.updaters.push((dt, t, cam) => this.faceCamera(fire, cam));
    // mantel: candles, garland, stockings, a clock
    k.garland(g, new THREE.Vector3(fx + 0.95, FH + 1.48, fz - 1.1), new THREE.Vector3(fx + 0.95, FH + 1.48, fz + 1.1), { sag: 0.18, bulbs: 9 });
    for (const dz of [-0.85, 0.85]) k.candle(g, fx + 0.88, FH + 1.44, fz + dz, { jar: false });
    // felt stockings hanging from the mantel shelf, toes toward the back of the room
    for (const [dz, mat, acc, tilt] of [[-0.55, M.red, M.white, 0.03], [0, M.green, M.red, -0.02], [0.55, M.red, M.green, 0.02]]) {
      k.stocking(g, fx + 1.06, FH + 1.33, fz + dz, P / 2, mat, acc, { tilt });
      k.cyl(g, 0.006, 0.006, 0.05, M.brass, fx + 1.03, FH + 1.335, fz + dz - 0.05, 6).rotation.z = P / 2;
    }
    k.wreath(g, fx + 0.76, FH + 2.3, fz, P / 2, 0.32);
    // firewood stack and an armchair by the fire
    for (let i = 0; i < 7; i++) {
      const log = k.cyl(g, 0.06, 0.06, 0.5, M.woodDark, fx + 0.35, FH + 0.07 + Math.floor(i / 3) * 0.11, fz + 1.35 + (i % 3) * 0.12 + (Math.floor(i / 3) % 2) * 0.05, 8);
      log.rotation.x = P / 2;
    }
    const ac = new THREE.Group();
    ac.position.set(-3.4, FH, 1.25);
    ac.rotation.y = Math.atan2(fx + 0.9 - -3.4, fz - 1.25);
    k.box(ac, 0.8, 0.42, 0.75, M.cushionRed, 0, 0.21, 0, 0, { rounded: 0.06 });
    k.box(ac, 0.8, 0.65, 0.18, M.cushionRed, 0, 0.62, -0.3, 0, { rounded: 0.06 });
    for (const s of [-1, 1]) k.box(ac, 0.16, 0.6, 0.72, M.cushionRed, s * 0.4, 0.33, 0, 0, { rounded: 0.06 });
    L.cushion(ac, 0, 0.47, 0.05, 0.6, 0.1, 0.55, L.m.fabricGreen);
    L.cushion(ac, 0, 0.7, -0.17, 0.4, 0.14, 0.4, L.m.fabricTartan, { rx: -1.25 });
    g.add(ac);
    this.armchair = { local: new THREE.Vector3(-3.4, FH, 1.25), yaw: ac.rotation.y, seat: FH + 0.47 };
    k.box(g, 2.2, 0.012, 1.6, M.rug, -3.3, FH + 0.035, fz, P / 2, { cast: false });
    this.rect(fx + 0.5, fz, 0.6, 1.25, 0, 3.4); // fireplace and chimney breast
    this.rect(fx + 0.35, fz + 1.5, 0.3, 0.3);
    this.rect(-3.4, 1.25, 0.5, 0.48, ac.rotation.y);
    // the fire's light from the firebox itself, not out in the room
    this.lamp(fx + 0.78, FH + 0.55, fz, { color: '#ff8c3a', intensity: 11, distance: 8, flicker: 0.22 });

    // --- counter along the back -----------------------------------------------------------------------
    const cz = room.z0 + 1.15;
    const cx0 = -4.4;
    const cx1 = 1.0;
    const cw = cx1 - cx0;
    const ccx = (cx0 + cx1) / 2;
    k.box(g, cw, 1.0, 0.62, M.woodDark, ccx, FH + 0.5, cz);
    k.box(g, cw + 0.08, 0.06, 0.74, M.counterTop, ccx, FH + 1.03, cz + 0.02);
    for (let x = cx0 + 0.45; x < cx1; x += 0.9) k.box(g, 0.7, 0.62, 0.02, M.wood, x, FH + 0.5, cz + 0.32); // front panels
    k.garland(g, new THREE.Vector3(cx0, FH + 1.0, cz + 0.36), new THREE.Vector3(cx1, FH + 1.0, cz + 0.36), { sag: 0.12, bulbs: 14 });
    this.rect(ccx, cz, cw / 2 + 0.05, 0.38, 0, 1.05);
    // back cabinet, shelves, mugs, jars, coffee machine
    const bz = room.z0 + 0.25;
    k.box(g, cw + 0.4, 0.9, 0.45, M.wood, ccx, FH + 0.45, bz);
    k.box(g, cw + 0.44, 0.05, 0.5, M.counterTop, ccx, FH + 0.92, bz);
    this.rect(ccx, bz, cw / 2 + 0.25, 0.28, 0, 1.0);
    for (const y of [FH + 1.55, FH + 2.0]) {
      k.shelf(g, ccx, y, bz - 0.06, cw, 0, { depth: 0.26 });
      for (let x = cx0 + 0.25; x < cx1 - 0.1; x += 0.24) {
        if (y > FH + 1.8) {
          // jars of cocoa beans, marshmallows, candy canes and cinnamon, and syrup bottles
          const n = Math.round((x - cx0) / 0.24);
          const J = [['beans', 'Cocoa'], ['marshmallow', 'Marshmallows'], null, ['canes', 'Candy canes'], ['sticks', 'Cinnamon'], null][n % 6];
          if (J) L.jar(dress, x, y + 0.02, bz - 0.06, { contents: J[0], name: J[1], h: 0.18, r: 0.058 });
          else L.bottle(dress, x, y + 0.02, bz - 0.06, n % 12 === 2 ? { liquid: '#7a1f12', name: 'Caramel' } : { liquid: '#2e6b3a', name: 'Peppermint' });
        }
        else k.mug(g, x, y + 0.02, bz - 0.05, [M.ceramicRed, M.ceramic, M.ceramicGreen][Math.round(x * 4) % 3 < 0 ? 0 : Math.round(x * 4) % 3], { cocoa: false, cream: false });
      }
    }
    // chalkboard menus
    const menu1 = chalkboard('Hot Chocolate', [['Classic cocoa', '3.50'], ['Peppermint', '4.00'], ['Salted caramel', '4.20'], ['Marshmallow cloud', '4.50']]);
    const menu2 = chalkboard('Winter Treats', [['Gingerbread', '2.20'], ['Stollen slice', '3.00'], ['Cinnamon star', '1.80'], ['Mulled apple', '3.80']]);
    for (const [x, tex] of [[-3.2, menu1], [-1.0, menu2]]) k.chalkboardFrame(g, tex, x, FH + 2.78, room.z0 + 0.001, { w: 1.3, h: 0.98 });
    // an espresso machine and a grinder on the back counter
    L.espresso(dress, -2.1, FH + 0.945, bz + 0.02);
    L.grinder(dress, -1.45, FH + 0.945, bz + 0.02, -0.2);
    // cocoa pot, mugs and a cake stand on the counter
    const pot = k.cyl(g, 0.12, 0.14, 0.26, M.brass, 0.4, FH + 1.19, cz - 0.05, 18);
    this.steam = k.createSteam(g);
    this.steam.add(this.world(0.4, FH + 1.35, cz - 0.05), 7, 0.06, 1.3);
    for (let i = 0; i < 5; i++) k.mug(g, -3.9 + i * 0.22, FH + 1.06, cz - 0.15, i % 2 ? M.ceramicRed : M.ceramicGreen, { cocoa: false, cream: false });
    const stand = k.cyl(g, 0.22, 0.05, 0.02, M.ceramic, -2.6, FH + 1.2, cz, 20);
    k.cyl(g, 0.02, 0.02, 0.14, M.ceramic, -2.6, FH + 1.13, cz, 8);
    L.christmasCake(dress, -2.6, FH + 1.21, cz, { s: 1.0, ry: 0.4 });
    void pot;
    void stand;
    // the hot chocolate she can pick up, steaming, on the front edge of the counter
    this.cocoaHome = this.world(-0.9, FH + 1.06, cz + 0.2);
    // the hero mug is a size up from the shelf mugs, so it reads in her mittens
    this.cocoaMug = k.mug(g, -0.9, FH + 1.06, cz + 0.2, M.ceramicRed);
    this.cocoaMug.scale.setScalar(1.25);
    this.cocoaMug.rotation.y = P / 2; // handle toward the room
    this.cocoaSteam = this.steam.add(this.cocoaHome.clone().add(new THREE.Vector3(0, 0.17, 0)), 4, 0.03, 0.8);
    k.candle(g, -0.4, FH + 1.06, cz + 0.2);

    // --- tables by the windows, a bench along the right wall ------------------------------------------
    // (the middle table stands clear of the way in from the door)
    for (const [tx, tz] of [[-3.3, 2.75], [3.3, 2.75], [3.6, -2.4], [1.5, 0.9]]) {
      k.roundTable(g, tx, tz);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * P * 2 + 0.6;
        k.chair(g, tx + Math.cos(a) * 0.72, tz + Math.sin(a) * 0.72, Math.atan2(-Math.cos(a), -Math.sin(a)), { cushion: i % 2 ? M.cushionGreen : M.cushionRed }); // facing the table
      }
      k.candle(g, tx, FH + 0.765, tz);
      k.mug(g, tx + 0.18, FH + 0.765, tz - 0.1, M.ceramic);
      // a cinnamon roll on a saucer
      L.mesh(dress, L.g('saucer', () => new THREE.CylinderGeometry(0.075, 0.06, 0.012, 24)), L.m.porcelain, tx - 0.16, FH + 0.771, tz + 0.08);
      L.cinnamonRoll(dress, tx - 0.16, FH + 0.777, tz + 0.08, { ry: tx });
      this.steam.add(this.world(tx + 0.18, FH + 0.88, tz - 0.1), 2.5, 0.015, 0.8);
      this.circle(tx, tz, 1.05);
    }
    const bx = room.x1 - 0.3;
    const bench = new THREE.Group();
    bench.position.set(bx, FH, 0.25);
    k.box(bench, 0.5, 0.42, 2.3, M.wood, 0, 0.21, 0);
    k.box(bench, 0.14, 0.5, 2.3, M.wood, 0.2, 0.7, 0);
    // piped seat cushions and back cushions in red, green and tartan
    for (let i = -1; i <= 1; i++) L.cushion(bench, -0.02, 0.475, i * 0.73, 0.46, 0.1, 0.7, [L.m.fabricRed, L.m.fabricTartan, L.m.fabricGreen][i + 1]);
    for (let i = -1; i <= 1; i++) L.cushion(bench, 0.06, 0.74, i * 0.68, 0.38, 0.13, 0.42, [L.m.fabricGreen, L.m.fabricRed, L.m.fabricTartan][i + 1], { ry: P / 2, rx: -1.35 });
    g.add(bench);
    this.bench = { local: new THREE.Vector3(bx - 0.05, FH, 0.25), yaw: -P / 2, seat: FH + 0.52 };
    this.rect(bx, 0.25, 0.3, 1.2);

    // --- Christmas tree, garlands, wreaths, lamps ------------------------------------------------------
    k.tree(g, room.x1 - 0.75, room.z1 - 0.7, 2.2);
    this.circle(room.x1 - 0.75, room.z1 - 0.7, 0.65, 2.2); // the tree
    for (let i = 0; i < 4; i++) k.present(g, room.x1 - 1.3 + (i % 2) * 0.5, FH, room.z1 - 1.25 + Math.floor(i / 2) * 0.4, 0.22 + (i % 3) * 0.04, [M.red, M.green, M.gold][i % 3], i % 2 ? M.gold : M.red, i);
    const zf = room.z1 - 0.05;
    k.garland(g, new THREE.Vector3(room.x0 + 0.2, room.top - 0.25, zf), new THREE.Vector3(-1.0, room.top - 0.25, zf), { sag: 0.3, bulbs: 14 });
    k.garland(g, new THREE.Vector3(1.0, room.top - 0.25, zf), new THREE.Vector3(room.x1 - 0.2, room.top - 0.25, zf), { sag: 0.3, bulbs: 14 });
    k.garland(g, new THREE.Vector3(room.x1 - 0.05, room.top - 0.3, room.z0 + 0.3), new THREE.Vector3(room.x1 - 0.05, room.top - 0.3, room.z1 - 0.3), { sag: 0.35, bulbs: 18 });
    k.wreath(g, 0, FH + 2.75, zf - 0.02, P);
    k.wreath(g, room.x1 - 0.02, FH + 2.5, -0.2, -P / 2);
    for (const [x, z] of [[-1.8, cz + 0.1], [-0.2, cz + 0.1], [-3.3, 2.75], [3.3, 2.75], [3.6, -2.4], [1.5, 0.9]]) k.pendant(g, x, room.top, z, { drop: 0.85 });
    this.lamp(-1.0, FH + 2.5, cz + 0.4, { color: '#ffbf73', intensity: 11, distance: 8 });
    // the pendant over the middle tables (it had hung in the air between pendants, beside the door)
    this.lamp(1.5, FH + 2.4, 0.9, { color: '#ffc27a', intensity: 8, distance: 9 });
    // candles on the window sills
    for (const u of [-4.15, -2.45, 2.45, 4.15]) k.candle(g, u, y1 - 0.8, room.z1 - 0.12);
    g.add(batchByMaterial(dress));
    k.finishBulbs(g);

    // --- interactions ---------------------------------------------------------------------------------
    this.cocoaZone = this.addZone({ id: 'cocoa', x: -0.9, z: cz + 0.95, radius: 1.0, label: 'Pick up hot chocolate', action: () => this.toggleCocoa() });
    this.addZone({ id: 'fire', x: fx + 1.95, z: fz, radius: 1.0, label: 'Warm up by the fire', action: () => this.hooks.warmUp(this.world(fx + 0.4, FH, fz), 'Warm hands by the café fire', 'cafe-fire') });
    const bf = this.world(bx - 0.65, FH, 0.25);
    this.addZone({ id: 'bench', x: bx - 0.65, z: 0.25, radius: 0.75, label: 'Sit on the bench', action: () => this.hooks.sit({ seat: this.world(bx - 0.08, FH, 0.25), front: bf, yaw: this.yaw(-P / 2), height: FH + 0.51 }) });
    const af = new THREE.Vector3(Math.sin(ac.rotation.y), 0, Math.cos(ac.rotation.y)).multiplyScalar(0.7).add(new THREE.Vector3(-3.4, FH, 1.25));
    this.addZone({ id: 'armchair', x: af.x, z: af.z, radius: 0.6, label: 'Sit by the fire', action: () => this.hooks.sit({ seat: this.world(-3.4, FH, 1.25), front: this.world(af.x, FH, af.z), yaw: this.yaw(ac.rotation.y), height: FH + 0.49 }) });

    this.held = false;
    this.updaters.push((dt, t, cam, renderer) => {
      this.steam.update(dt, cam, renderer);
      for (const f of k.flickers) f.scale.y = 1.6 + Math.sin(t * 13 + f.id) * 0.25;
      if (this.held) this.followHands();
    });
    this.flickers = k.flickers;
    return this;
  }

  // Pick up / put down. Held, the mug rides in her cupped hands when she stands, in her right hand
  // when she walks, steaming all the while.
  toggleCocoa(opts) {
    const h = this.hooks;
    if (!this.held) {
      this.held = true;
      h.skater.mugHold.pickUp(this.cocoaMug, opts); // glides into her hands, then rides on her right hand
      h.setIdle('holdMug');
      this.cocoaZone.label = 'Put the mug back';
      h.toast('Hot chocolate with whipped cream and marshmallows. Warm hands, happy heart.');
      skateEvents.emit('cocoa', { phase: 'up', position: this.cocoaHome.clone(), strength: 0.5 });
      h.discover('cafe-cocoa');
    } else {
      this.putBack();
    }
    h.refresh();
  }

  putBack() {
    if (!this.held) return;
    this.held = false;
    this.hooks.skater.mugHold.release();
    this.group.attach(this.cocoaMug);
    this.cocoaMug.position.copy(this.cocoaHome.clone().applyMatrix4(this.info.matrix.clone().invert()));
    this.cocoaMug.rotation.set(0, P / 2, 0);
    this.cocoaMug.scale.setScalar(1.25);
    this.cocoaSteam.p.copy(this.cocoaHome).add(new THREE.Vector3(0, 0.17, 0));
    this.hooks.setIdle('idle');
    this.cocoaZone.label = 'Pick up hot chocolate';
    skateEvents.emit('cocoa', { phase: 'down', position: this.cocoaHome.clone(), strength: 0.5 });
  }

  /** Steam rises from the cream wherever the mug is (it rides on her hand bone). */
  followHands() {
    const top = new THREE.Vector3(0, 0.125, 0).applyMatrix4(this.cocoaMug.matrixWorld);
    this.cocoaSteam.p.copy(top);
  }

  onExit() {
    if (this.held) {
      this.putBack();
      this.hooks.toast('You leave the mug on the counter for next time');
    }
  }
}
