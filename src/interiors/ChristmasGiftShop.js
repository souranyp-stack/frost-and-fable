// The Christmas Gift Shop: warm wood, green wainscot, tall shelves of presents, teddy bears,
// toy drums and boxed baubles, a centre table of wrapped gifts, a snow globe table, a counter with
// ribbon spools, stockings along the back wall, an ornament tree and a candle chandelier.
//
// Interactions: open three presents (each hides a different little surprise), shake two snow
// globes, inspect the special ornaments on the tree, and leave by the door.
import * as THREE from 'three';
import { ShopInterior } from './ShopInterior.js';
import { propLibrary, uvScale } from './props/PropLibrary.js';
import { batchByMaterial } from '../utils/geometry.js';
import { FH } from './InteriorKit.js';
import { skateEvents } from '../systems/SkateEvents.js';

const P = Math.PI;
const ease = (x) => x * x * (3 - 2 * x);

export class ChristmasGiftShop extends ShopInterior {
  build() {
    const k = this.kit;
    const M = k.mat;
    const g = this.group;
    const { w, d } = this.info;
    k.begin();
    this.door = { u: 0, w: 1.7, h: 2.45, double: true };
    const room = (this.room = k.room(g, {
      w,
      d,
      height: 3.4,
      lowerMat: M.wallGreen,
      faces: {
        front: [{ kind: 'door', u: 0, w: 1.7, h: 2.45 }, ...[-3.25, 3.25].map((u) => ({ kind: 'window', u, y: FH + 1.85, w: 2.6, h: 2.05 }))],
        left: [-1.8, 1.8].map((u) => ({ kind: 'window', u, y: FH + 1.8, w: 1.2, h: 1.5 })),
        right: [-1.8, 1.8].map((u) => ({ kind: 'window', u, y: FH + 1.8, w: 1.2, h: 1.5 })),
        back: [{ kind: 'window', u: 0, y: FH + 1.8, w: 1.4, h: 1.4 }],
      },
    }));
    k.beams(g, room, { step: 1.7, along: 'z' });
    this.mat = {
      teddy: new THREE.MeshStandardMaterial({ color: '#9a6236', roughness: 1 }),
      teddyLight: new THREE.MeshStandardMaterial({ color: '#d7aa78', roughness: 1 }),
      // patterned wrapping papers (snowflakes, dots) from the prop library
      wrapA: propLibrary().papers[3],
      wrapB: propLibrary().papers[2],
      silver: new THREE.MeshStandardMaterial({ color: '#dfe5ee', metalness: 0.9, roughness: 0.2 }),
      glassRed: new THREE.MeshPhysicalMaterial({ color: '#c8102e', metalness: 0.2, roughness: 0.08, clearcoat: 1 }),
      globe: new THREE.MeshPhysicalMaterial({ color: '#e6f2ff', roughness: 0.03, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 1 }),
    };
    const G = this.mat;

    // --- tall shelving on both side walls, between the windows ----------------------------------------
    this.shelfDress = new THREE.Group();
    for (const side of [-1, 1]) {
      const x = side * (room.x1 - 0.22);
      const unit = new THREE.Group();
      unit.position.set(x, FH, 0);
      // open shelving (a solid box would hide everything on it): back, sides, top and shelves
      k.box(unit, 0.04, 2.5, 2.2, M.woodDark, side * 0.18, 1.25, 0);
      for (const sz of [-1, 1]) k.box(unit, 0.42, 2.5, 0.05, M.woodDark, 0, 1.25, sz * 1.1);
      k.box(unit, 0.44, 0.05, 2.28, M.woodDark, 0, 2.5, 0);
      for (let i = 0; i < 5; i++) k.box(unit, 0.4, 0.035, 2.16, M.wood, -side * 0.01, 0.2 + i * 0.52, 0);
      g.add(unit);
      this.rect(x, 0, 0.25, 1.15, 0, 2.3); // shelving
      // goods on the shelves
      for (let shelf = 0; shelf < 4; shelf++) {
        const y = FH + 0.24 + shelf * 0.52;
        for (let j = 0; j < 5; j++) {
          const z = -0.85 + j * 0.42;
          const xx = x - side * 0.04;
          const pick = (shelf * 5 + j + (side > 0 ? 3 : 0)) % 5;
          const L = propLibrary();
          const face = side > 0 ? -P / 2 : P / 2;
          if (pick === 0) this.teddy(g, xx, y, z, 0.55, face);
          else if (pick === 1) {
            L.giftBox(this.shelfDress, xx, y, z - 0.06, { w: 0.2, h: 0.16, d: 0.18, ry: j * 0.4, paper: L.papers[(j + shelf) % L.papers.length] });
            L.giftBox(this.shelfDress, xx, y, z + 0.12, { w: 0.12, h: 0.1, d: 0.12, ry: -j * 0.3, paper: L.papers[(j + shelf + 2) % L.papers.length], ribbon: L.m.ribbonRed });
          } else if (pick === 2) L.nutcracker(this.shelfDress, xx, y, z, { ry: face, s: 0.92, coat: [L.m.woodRed, L.m.woodBlue, L.m.woodGreen][(j + shelf) % 3], trousers: [L.m.woodBlue, L.m.woodCream, L.m.woodRed][(j + shelf) % 3] });
          else if (pick === 3) L.baubleBox(this.shelfDress, xx, y, z, { ry: face + P / 2, colors: [['#b3121d', '#c9a23a', '#e3cfa1'], ['#1f5a3d', '#c9a23a', '#efe2c4'], ['#22365e', '#dfe5ee', '#b3121d']][(j + shelf) % 3] });
          else {
            L.giftBox(this.shelfDress, xx, y, z, { w: 0.18, h: 0.14, d: 0.2, ry: -j * 0.5, paper: L.papers[(j * 2 + shelf) % L.papers.length], ribbon: L.m.ribbonRed });
            L.giftBox(this.shelfDress, xx, y + 0.14, z, { w: 0.11, h: 0.08, d: 0.11, ry: j * 0.6, paper: L.papers[(j + 4) % L.papers.length] });
          }
        }
      }
      k.garland(g, new THREE.Vector3(x - side * 0.2, FH + 2.6, -1.1), new THREE.Vector3(x - side * 0.2, FH + 2.6, 1.1), { sag: 0.15, bulbs: 10 });
    }

    // --- counter with a till and ribbon spools (back left) ----------------------------------------------
    const cz = room.z0 + 0.75;
    k.box(g, 3.2, 0.95, 0.6, M.woodDark, -3.0, FH + 0.475, cz);
    k.box(g, 3.3, 0.06, 0.7, M.counterTop, -3.0, FH + 0.98, cz);
    this.rect(-3.0, cz, 1.65, 0.36, 0, 1.0);
    const till = new THREE.Group();
    till.position.set(-3.9, FH + 1.01, cz);
    k.box(till, 0.4, 0.22, 0.3, M.brass, 0, 0.11, 0, 0, { rounded: 0.03 });
    k.box(till, 0.34, 0.14, 0.04, M.brass, 0, 0.27, -0.08, -0.3);
    g.add(till);
    for (let i = 0; i < 4; i++) {
      const spool = k.cyl(g, 0.07, 0.07, 0.06, [M.red, M.gold, M.green, G.silver][i], -3.2 + i * 0.2, FH + 1.11, cz - 0.15, 14);
      spool.rotation.x = P / 2;
    }
    k.box(g, 0.5, 0.01, 0.4, G.wrapB, -2.2, FH + 1.015, cz + 0.05, 0.2, { cast: false });
    // stockings along the back wall
    for (let i = 0; i < 6; i++) {
      const m = [M.red, M.green, M.red, M.white, M.green, M.red][i];
      const acc = [M.white, M.red, M.green, M.red, M.white, M.green][i];
      // hung from the garland's sag (lowest in the middle), each at its own small angle
      const u = (-4.6 + i * 0.5 + 3.1) / 1.8;
      k.stocking(g, -4.6 + i * 0.5, FH + 2.38 - 0.11 * (1 - u * u), room.z0 + 0.07, 0, m, acc, { scale: 1.12, tilt: (i % 2 ? -1 : 1) * 0.04 });
    }
    k.garland(g, new THREE.Vector3(-4.9, FH + 2.45, room.z0 + 0.06), new THREE.Vector3(-1.3, FH + 2.45, room.z0 + 0.06), { sag: 0.12, bulbs: 12 });

    // --- the ornament tree (back right) with three special ornaments ------------------------------------
    const tx = 3.4;
    const tz = room.z0 + 0.85;
    k.tree(g, tx, tz, 2.4);
    this.circle(tx, tz, 0.75, 2.4); // the ornament tree
    for (let i = 0; i < 5; i++) k.present(g, tx - 0.6 + i * 0.3, FH, tz + 0.55 + (i % 2) * 0.15, 0.2 + (i % 3) * 0.05, [M.red, G.wrapA, M.gold][i % 3], i % 2 ? M.red : M.gold, i);
    this.ornaments = [
      { name: 'Glass Star', text: 'Hand-blown glass, with a gold flake caught inside.', mesh: this.ornamentStar(), at: new THREE.Vector3(tx + 0.42, FH + 1.35, tz + 0.42) },
      { name: 'Silver Bell', text: 'It still rings, very softly, if you tap it.', mesh: this.ornamentBell(), at: new THREE.Vector3(tx - 0.44, FH + 1.15, tz + 0.4) },
      { name: 'Red Bauble', text: 'Painted with a tiny village, rink and all.', mesh: this.ornamentBauble(), at: new THREE.Vector3(tx + 0.02, FH + 1.75, tz + 0.36) },
    ];
    for (const o of this.ornaments) {
      o.mesh.position.copy(o.at);
      g.add(o.mesh);
    }
    this.inspecting = -1;
    this.inspectT = 0;

    // --- centre display table with three presents to open ------------------------------------------------
    k.box(g, 1.9, 0.75, 1.0, M.wood, 0, FH + 0.375, 0.2, 0, { rounded: 0.02 });
    k.box(g, 2.0, 0.05, 1.1, M.counterTop, 0, FH + 0.77, 0.2);
    this.rect(0, 0.2, 1.0, 0.55);
    k.tree(g, 0, 0.2, 0.7, { y: FH + 0.79 });
    const surprises = [
      { id: 'gift-teddy', label: 'a tiny teddy bear', build: (p) => this.teddy(p, 0, 0, 0, 0.45, 0) },
      { id: 'gift-star', label: 'a golden star that glows', build: (p) => this.goldStar(p) },
      { id: 'gift-snowman', label: 'a little snowman', build: (p) => this.snowman(p) },
    ];
    this.presents = [
      { x: -0.6, z: 0.25, s: 0.3, wrap: M.red, ribbon: M.gold, zone: [-0.6, 1.05] },
      { x: 0.6, z: 0.25, s: 0.28, wrap: G.wrapA, ribbon: G.silver, zone: [0.6, 1.05] },
      { x: -3.6, z: room.z1 - 1.2, s: 0.42, wrap: M.green, ribbon: M.red, zone: [-3.6, room.z1 - 2.0], floor: true },
    ].map((p, i) => {
      const y = p.floor ? FH : FH + 0.795;
      const pr = k.present(g, p.x, y, p.z, p.s, p.wrap, p.ribbon, i * 0.5);
      const surprise = new THREE.Group();
      surprise.position.set(0, p.s * 0.3, 0);
      surprises[i].build(surprise);
      surprise.scale.setScalar(0.001);
      pr.group.add(surprise);
      const lidRest = pr.lid.position.clone();
      const state = { ...p, ...pr, surprise, info: surprises[i], open: 0, target: 0, lidRest };
      state.zoneDef = this.addZone({ id: `present-${i}`, x: p.zone[0], z: p.zone[1], radius: 0.75, label: 'Open the present', action: () => this.togglePresent(state) });
      return state;
    });
    if (this.presents[2]) this.circle(this.presents[2].x, this.presents[2].z, 0.45);

    // --- snow globe table (front right) -----------------------------------------------------------------
    k.roundTable(g, 3.0, 1.6, { r: 0.5 });
    this.circle(3.0, 1.6, 0.6);
    this.globes = [
      { x: 2.82, z: 1.5, scene: 'house' },
      { x: 3.2, z: 1.72, scene: 'tree' },
    ].map((o, i) => {
      const gl = this.snowGlobe(o.scene);
      gl.group.position.set(o.x, FH + 0.765, o.z);
      g.add(gl.group);
      const st = { ...o, ...gl, shake: 0 };
      this.addZone({ id: `globe-${i}`, x: o.x - 0.35 + i * 0.7, z: 2.5, radius: 0.7, label: 'Shake the snow globe', action: () => this.shakeGlobe(st, i) });
      return st;
    });
    this.addZone({ id: 'ornaments', x: tx, z: tz + 1.45, radius: 0.9, label: 'Inspect an ornament', action: () => this.inspectNext() });

    // --- teddy bench by the window, chandelier, pendants, garlands ------------------------------------------
    k.box(g, 1.4, 0.45, 0.45, M.wood, 3.2, FH + 0.225, room.z1 - 0.45);
    this.rect(3.2, room.z1 - 0.45, 0.72, 0.25);
    for (let i = 0; i < 3; i++) this.teddy(g, 2.75 + i * 0.45, FH + 0.45, room.z1 - 0.45, 0.85 - i * 0.12, P);
    this.chandelier(g, 0, room.top, 0.2);
    for (const [x, z] of [[-3.0, cz + 0.2], [3.0, 1.6]]) k.pendant(g, x, room.top, z, { drop: 0.9 });
    const zf = room.z1 - 0.05;
    k.garland(g, new THREE.Vector3(room.x0 + 0.2, room.top - 0.2, zf), new THREE.Vector3(-1.2, room.top - 0.2, zf), { sag: 0.3, bulbs: 14 });
    k.garland(g, new THREE.Vector3(1.2, room.top - 0.2, zf), new THREE.Vector3(room.x1 - 0.2, room.top - 0.2, zf), { sag: 0.3, bulbs: 14 });
    k.wreath(g, 0, FH + 2.85, zf - 0.02, P);
    k.wreath(g, 0, FH + 2.85, room.z0 + 0.04, 0);
    k.box(g, 2.6, 0.012, 1.6, M.rug, 0, FH + 0.035, 1.9, 0, { cast: false });
    this.lamp(0, FH + 2.6, 0.4, { color: '#ffc27a', intensity: 13, distance: 9 });
    this.lamp(-3.0, FH + 2.4, cz + 0.6, { color: '#ffb468', intensity: 9, distance: 7 });
    // on the right-hand pendant (it had hung in the air over the shelves)
    this.lamp(3.0, FH + 2.4, 1.6, { color: '#ffb468', intensity: 9, distance: 7 });
    this.dress({ room, cz });
    k.finishBulbs(g);

    this.updaters.push((dt, t) => this.animate(dt, t));
    return this;
  }

  // --- little props --------------------------------------------------------------------------------------
  /** A plush teddy bear (the prop library's), sized like the old ones. */
  teddy(g, x, y, z, s = 1, ry = 0) {
    const L = propLibrary();
    const furs = [L.m.plushBrown, L.m.plushHoney, L.m.plushCream];
    const k = Math.abs(Math.round(x * 3 + z * 5)) % 3;
    return L.teddy(g, x, y, z, { s: s * 0.82, ry, fur: furs[k], bow: k === 2 ? L.m.ribbonGold : L.m.ribbonRed });
  }

  /**
   * The rest of the shop's dressing: nutcrackers standing guard on top of the shelf units, a wooden
   * train running round a snowy display table, gift stacks and boxes of baubles on the counter.
   * Everything static is merged by material.
   */
  dress({ room, cz }) {
    const L = propLibrary();
    const d = this.shelfDress;
    d.name = 'GiftDressing';
    for (const side of [-1, 1]) {
      const x = side * (room.x1 - 0.24);
      for (let i = 0; i < 3; i++) L.nutcracker(d, x, FH + 2.5, -0.7 + i * 0.7, { ry: side > 0 ? -P / 2 : P / 2, s: 1.25, coat: [L.m.woodRed, L.m.woodGreen, L.m.woodBlue][i], trousers: [L.m.woodBlue, L.m.woodRed, L.m.woodCream][i] });
    }
    // the train table: a round platform with a felt snowfield, a little fir and the train
    const tx = -2.75;
    const tz = -0.15;
    const table = L.group(d, tx, FH, tz);
    L.mesh(table, L.g('ttBase', () => uvScale(new THREE.CylinderGeometry(0.7, 0.74, 0.5, 40).translate(0, 0.25, 0), 7, 0.8)), L.m.woodMid);
    L.mesh(table, L.g('ttRim', () => new THREE.TorusGeometry(0.74, 0.025, 8, 48).rotateX(P / 2)), L.m.woodDark, 0, 0.5, 0);
    L.mesh(table, L.g('ttFelt', () => new THREE.CylinderGeometry(0.72, 0.72, 0.02, 40)), L.m.fabricCream, 0, 0.51, 0);
    L.trainSet(table, 0, 0.52, 0, { rx: 0.52, rz: 0.36, ry: 0.2 });
    L.giftBox(table, -0.08, 0.52, 0.05, { w: 0.12, h: 0.09, d: 0.12, paper: L.papers[0] });
    L.giftBox(table, 0.1, 0.52, -0.05, { w: 0.09, h: 0.12, d: 0.09, ry: 0.5, paper: L.papers[3], ribbon: L.m.ribbonRed });
    this.kit.tree(this.group, tx, tz, 0.55, { y: FH + 0.52 });
    this.circle(tx, tz, 0.78, 1.1);
    // a round dais stacked with wrapped gifts, a teddy on top
    const dx = 2.2;
    const dz = -0.3;
    const dais = L.group(d, dx, FH, dz);
    L.mesh(dais, L.g('daisLow', () => uvScale(new THREE.CylinderGeometry(0.55, 0.58, 0.18, 36).translate(0, 0.09, 0), 6, 0.3)), L.m.woodDark);
    L.mesh(dais, L.g('daisFelt', () => new THREE.CylinderGeometry(0.53, 0.53, 0.015, 36)), L.m.fabricRed, 0, 0.185, 0);
    L.mesh(dais, L.g('daisHigh', () => uvScale(new THREE.CylinderGeometry(0.3, 0.32, 0.22, 30).translate(0, 0.11, 0), 3.2, 0.35)), L.m.woodDark, 0, 0.19, 0);
    L.mesh(dais, L.g('daisFelt2', () => new THREE.CylinderGeometry(0.29, 0.29, 0.015, 30)), L.m.fabricRed, 0, 0.41, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * P * 2 + 0.3;
      L.giftBox(dais, Math.cos(a) * 0.42, 0.19, Math.sin(a) * 0.42, { w: 0.16 + (i % 3) * 0.04, h: 0.12 + (i % 2) * 0.06, d: 0.16, ry: a, paper: L.papers[i % L.papers.length], ribbon: i % 2 ? L.m.ribbonRed : L.m.ribbonGold });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * P * 2;
      L.giftBox(dais, Math.cos(a) * 0.17, 0.42, Math.sin(a) * 0.17, { w: 0.13, h: 0.11, d: 0.13, ry: a + 0.4, paper: L.papers[(i + 3) % L.papers.length] });
    }
    L.teddy(dais, 0, 0.53, 0, { s: 0.75, ry: 0.4, fur: L.m.plushHoney });
    this.circle(dx, dz, 0.6);
    // the counter: a stack of gifts, two boxes of baubles, a nutcracker
    L.baubleBox(d, -2.3, FH + 1.01, cz - 0.05, { ry: 0.15 });
    L.baubleBox(d, -1.85, FH + 1.01, cz + 0.08, { ry: -0.2, colors: ['#1f5a3d', '#e3cfa1', '#b3121d'] });
    L.giftBox(d, -4.45, FH + 1.01, cz, { w: 0.22, h: 0.16, d: 0.2, ry: 0.3, paper: L.papers[1] });
    L.giftBox(d, -4.45, FH + 1.17, cz, { w: 0.14, h: 0.1, d: 0.14, ry: -0.2, paper: L.papers[4], ribbon: L.m.ribbonRed });
    L.nutcracker(d, -1.55, FH + 1.01, cz - 0.1, { ry: 0.3, s: 0.9 });
    this.group.add(batchByMaterial(d));
  }

  drum(g, x, y, z) {
    const M = this.kit.mat;
    this.kit.cyl(g, 0.09, 0.09, 0.14, M.red, x, y + 0.07, z, 16);
    for (const dy of [0.005, 0.135]) this.kit.cyl(g, 0.095, 0.095, 0.015, M.gold, x, y + dy, z, 16);
  }

  goldStar(p) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * P * 2 + P / 2;
      const r = i % 2 ? 0.05 : 0.12;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }), new THREE.MeshStandardMaterial({ color: '#ffd36a', metalness: 0.6, roughness: 0.25, emissive: new THREE.Color('#ffb52e'), emissiveIntensity: 1.4 }));
    star.position.y = 0.2;
    p.add(star);
    this.kit.glow(p, 0, 0.2, 0, 0.6, '#ffcc66', 0.7);
  }

  snowman(p) {
    const M = this.kit.mat;
    for (const [r, y] of [[0.08, 0.08], [0.06, 0.2], [0.045, 0.3]]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), M.white);
      b.position.y = y;
      p.add(b);
    }
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 10), M.iron);
    hat.position.y = 0.36;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.05, 6), new THREE.MeshStandardMaterial({ color: '#ff7a1a' }));
    nose.rotation.x = P / 2;
    nose.position.set(0, 0.3, 0.06);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 14), M.red);
    scarf.rotation.x = P / 2;
    scarf.position.y = 0.255;
    p.add(hat, nose, scarf);
  }

  ornamentStar() {
    const g = new THREE.Group();
    this.goldStar(g);
    g.children.forEach((c) => (c.position.y -= 0.2));
    g.scale.setScalar(0.8);
    return g;
  }

  ornamentBell() {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(new THREE.Vector2(0.015 + 0.075 * Math.pow(t, 1.8), 0.12 - t * 0.12));
    }
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 20), this.mat.silver));
    const clap = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), this.kit.mat.gold);
    clap.position.y = -0.01;
    g.add(clap);
    return g;
  }

  ornamentBauble() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 20, 14), this.mat.glassRed));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.025, 10), this.kit.mat.gold);
    cap.position.y = 0.075;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.006, 6, 24), this.kit.mat.gold);
    band.rotation.x = P / 2;
    g.add(cap, band);
    return g;
  }

  snowGlobe(scene) {
    const M = this.kit.mat;
    const group = new THREE.Group();
    const R = 0.12;
    this.kit.cyl(group, 0.1, 0.12, 0.07, M.woodDark, 0, 0.035, 0, 20);
    this.kit.cyl(group, 0.105, 0.105, 0.015, M.gold, 0, 0.075, 0, 20);
    const inner = new THREE.Group();
    inner.position.y = 0.08 + R;
    group.add(inner);
    const snowFloor = new THREE.Mesh(new THREE.CircleGeometry(R * 0.92, 20), M.white);
    snowFloor.rotation.x = -P / 2;
    snowFloor.position.y = -R * 0.55;
    inner.add(snowFloor);
    if (scene === 'house') {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.06), this.kit.mat.red);
      h.position.y = -R * 0.55 + 0.025;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.04, 4), M.white);
      roof.position.y = -R * 0.55 + 0.07;
      roof.rotation.y = P / 4;
      inner.add(h, roof);
    } else {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 10), M.pine);
      t.position.y = -R * 0.55 + 0.06;
      inner.add(t);
    }
    const glass = new THREE.Mesh(new THREE.SphereGeometry(R, 28, 20), this.mat.globe);
    glass.renderOrder = 6;
    inner.add(glass);
    // snowflakes inside: settled at the bottom until shaken
    const N = 90;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(Math.random() - 0.5) * R, -R * 0.5, (Math.random() - 0.5) * R], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const flakes = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.008, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false }));
    flakes.renderOrder = 7;
    inner.add(flakes);
    return { group, inner, flakes, pos, vel, R };
  }

  chandelier(g, x, top, z) {
    const M = this.kit.mat;
    const c = new THREE.Group();
    c.position.set(x, top, z);
    this.kit.cyl(c, 0.008, 0.008, 0.6, M.iron, 0, -0.3, 0, 6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 36), M.brass);
    ring.rotation.x = P / 2;
    ring.position.y = -0.62;
    c.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * P * 2;
      this.kit.candle(c, Math.cos(a) * 0.5, -0.6, Math.sin(a) * 0.5, { jar: false });
    }
    this.kit.glow(c, 0, -0.55, 0, 2.4, '#ffbf70', 0.35);
    g.add(c);
  }

  // --- interactions -------------------------------------------------------------------------------------------
  togglePresent(p) {
    const h = this.hooks;
    p.target = p.target ? 0 : 1;
    const at = p.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, p.s, 0));
    skateEvents.emit('gift', { open: !!p.target, position: at, strength: 0.6 });
    if (p.target) {
      h.toast(`Inside: ${p.info.label}!`);
      h.discover(p.info.id);
      p.zoneDef.label = 'Wrap it up again';
    } else {
      p.zoneDef.label = 'Open the present';
    }
    h.refresh();
  }

  shakeGlobe(gl, i) {
    gl.shake = 1;
    skateEvents.emit('globe', { position: gl.group.getWorldPosition(new THREE.Vector3()), strength: 0.6 });
    for (let j = 0; j < gl.pos.length / 3; j++) gl.vel.set([(Math.random() - 0.5) * 0.5, Math.random() * 0.5 + 0.1, (Math.random() - 0.5) * 0.5], j * 3);
    this.hooks.toast(i ? 'A little forest in a snowstorm' : 'Snow swirls round a tiny red house');
    this.hooks.discover(`gift-globe-${i}`);
  }

  inspectNext() {
    const h = this.hooks;
    this.inspecting = (this.inspecting + 1) % this.ornaments.length;
    this.inspectT = 0;
    const o = this.ornaments[this.inspecting];
    skateEvents.emit('ornament', { position: o.mesh.getWorldPosition(new THREE.Vector3()), strength: 0.4 });
    h.toast(`${o.name}: ${o.text}`);
    h.discover(`gift-ornament-${this.inspecting}`);
  }

  animate(dt, t) {
    // presents: the lid lifts and tips off, the bows shrink away, the surprise rises and turns
    for (const p of this.presents) {
      p.open += Math.sign(p.target - p.open) * Math.min(Math.abs(p.target - p.open), dt * 1.4);
      const e = ease(p.open);
      const lid = ease(Math.min(1, p.open * 1.8));
      p.lid.position.set(p.lidRest.x - lid * p.s * 0.9, p.lidRest.y + lid * p.s * 0.6 - Math.max(0, lid - 0.6) * p.s * 1.2, p.lidRest.z);
      p.lid.rotation.z = lid * 1.1;
      for (const b of p.bows) b.visible = p.open < 0.3;
      const up = ease(Math.max(0, (p.open - 0.35) / 0.65));
      p.surprise.scale.setScalar(Math.max(0.001, up));
      p.surprise.position.y = p.s * 0.3 + up * p.s * 0.9;
      p.surprise.rotation.y = t * 0.8;
    }
    // snow globes: wobble, then the snow drifts down and settles
    for (const gl of this.globes) {
      gl.shake = Math.max(0, gl.shake - dt * 0.8);
      gl.inner.rotation.z = Math.sin(t * 22) * 0.12 * Math.pow(gl.shake, 2);
      const R = gl.R * 0.88;
      let moving = false;
      for (let i = 0; i < gl.pos.length; i += 3) {
        const v = gl.vel;
        if (v[i] === 0 && v[i + 1] === 0 && v[i + 2] === 0) continue;
        moving = true;
        v[i + 1] -= 0.06 * dt; // slow fall in the liquid
        const swirl = 0.15 * gl.shake;
        v[i] += -gl.pos[i + 2] * swirl * dt * 8;
        v[i + 2] += gl.pos[i] * swirl * dt * 8;
        for (let k = 0; k < 3; k++) {
          v[i + k] *= Math.exp(-1.6 * dt);
          gl.pos[i + k] += v[i + k] * dt;
        }
        const len = Math.hypot(gl.pos[i], gl.pos[i + 1], gl.pos[i + 2]);
        if (len > R) for (let k = 0; k < 3; k++) gl.pos[i + k] *= R / len;
        if (gl.pos[i + 1] < -gl.R * 0.5) {
          gl.pos[i + 1] = -gl.R * 0.5;
          if (gl.shake < 0.05) v[i] = v[i + 1] = v[i + 2] = 0;
        }
      }
      if (moving) gl.flakes.geometry.attributes.position.needsUpdate = true;
    }
    // the inspected ornament lifts off the tree, turns in the light, then settles back
    this.inspectT += dt;
    this.ornaments.forEach((o, i) => {
      const on = i === this.inspecting && this.inspectT < 6;
      o.lift = THREE.MathUtils.lerp(o.lift ?? 0, on ? 1 : 0, 1 - Math.exp(-dt * 4));
      o.mesh.position.set(o.at.x, o.at.y + o.lift * 0.35, o.at.z + o.lift * 0.45);
      o.mesh.rotation.y = on ? t * 1.2 : o.mesh.rotation.y * (1 - dt * 2);
      o.mesh.scale.setScalar(1 + o.lift * 0.8);
    });
  }
}
