// The Winter Bakery: a warm room of honey wood with a brick oven glowing at the back, a glass
// display counter of croissants, cinnamon rolls, cakes and cookies, shelves of loaves and jars,
// a gingerbread man on a stand, a small table with hot drinks and lights strung overhead.
//
// Interactions: choose a pastry at the counter (four to taste), inspect the gingerbread man (he
// waves), peek into the oven, and leave by the door.
import * as THREE from 'three';
import { ShopInterior } from './ShopInterior.js';
import { propLibrary, uvScale } from './props/PropLibrary.js';
import { batchByMaterial } from '../utils/geometry.js';
import { FH } from './InteriorKit.js';
import { skateEvents } from '../systems/SkateEvents.js';

const P = Math.PI;

export class WinterBakery extends ShopInterior {
  build() {
    const k = this.kit;
    const M = k.mat;
    const g = this.group;
    const { w, d } = this.info;
    k.begin();
    this.door = { u: 1.6, w: 1.25, h: 2.3, double: false };
    const room = (this.room = k.room(g, {
      w,
      d,
      height: 3.1,
      wallMat: M.wallCream,
      lowerMat: M.wall,
      faces: {
        front: [
          { kind: 'door', u: 1.6, w: 1.25, h: 2.3 },
          { kind: 'window', u: -2.1, y: FH + 1.7, w: 2.7, h: 1.75 },
          { kind: 'window', u: 3.75, y: FH + 1.7, w: 1.0, h: 1.4 },
        ],
        left: [-1.8, 1.8].map((u) => ({ kind: 'window', u, y: FH + 1.7, w: 1.1, h: 1.4 })),
        right: [-1.8, 1.8].map((u) => ({ kind: 'window', u, y: FH + 1.7, w: 1.1, h: 1.4 })),
        back: [{ kind: 'window', u: 1.5, y: FH + 1.7, w: 1.1, h: 1.3 }],
      },
    }));
    k.beams(g, room, { step: 1.5 });
    this.pm = {
      crust: new THREE.MeshStandardMaterial({ color: '#c98a3e', roughness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ color: '#8a4a1e', roughness: 0.6 }),
      icing: new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.4 }),
      choc: new THREE.MeshStandardMaterial({ color: '#4a2412', roughness: 0.35 }),
      ginger: new THREE.MeshStandardMaterial({ color: '#a8622a', roughness: 0.7 }),
      sponge: new THREE.MeshStandardMaterial({ color: '#f0d59a', roughness: 0.8 }),
      cherry: new THREE.MeshPhysicalMaterial({ color: '#b5121b', roughness: 0.2, clearcoat: 1 }),
    };
    const pm = this.pm;

    // --- the brick oven (back right) -------------------------------------------------------------------
    const ox = 2.9;
    const oz = room.z0 + 0.55;
    const oven = new THREE.Group();
    oven.position.set(ox, FH, oz);
    k.box(oven, 1.9, 1.7, 1.0, M.brick, 0, 0.85, 0);
    k.box(oven, 0.9, 1.5, 0.8, M.brick, 0, 2.35, -0.1);
    k.box(oven, 2.0, 0.12, 1.1, M.stone, 0, 1.74, 0.02);
    // glowing mouth with fire inside
    this.ovenGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.9, 0.25) });
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24, 0, P), this.ovenGlow);
    mouth.position.set(0, 0.62, 0.505);
    oven.add(mouth);
    k.box(oven, 0.9, 0.62, 0.02, this.ovenGlow, 0, 0.31, 0.505, 0, { cast: false });
    const fire = k.fire(oven, 0, 0.12, 0.25, 0.26);
    this.updaters.push((dt, t, cam) => this.faceCamera(fire, cam));
    // iron door, hinged at the bottom
    this.ovenDoor = new THREE.Group();
    this.ovenDoor.position.set(0, 0.0, 0.53);
    k.box(this.ovenDoor, 0.95, 0.95, 0.04, M.iron, 0, 0.5, 0);
    k.box(this.ovenDoor, 0.3, 0.05, 0.06, M.brass, 0, 0.82, 0.04);
    oven.add(this.ovenDoor);
    this.ovenOpen = 0;
    this.ovenTimer = 0;
    // loaves cooling on top, wood stacked beside
    for (let i = 0; i < 4; i++) this.loaf(oven, -0.6 + i * 0.4, 1.82, 0.15, i);
    g.add(oven);
    this.rect(ox, oz, 1.0, 0.55, 0, 3.1); // the oven and its chimney
    // heat haze at the oven's mouth (out in the room it read as a bulb hanging in the air)
    k.glow(g, ox, FH + 0.48, oz + 0.56, 1.1, '#ff8a30', 0.4);
    // the fire's light comes from the oven's mouth (it had sat half a metre out in the room, where she
    // stands to peek in, and blazed on her)
    this.lamp(ox, FH + 0.5, oz + 0.64, { color: '#ff8a3c', intensity: 10, distance: 7, flicker: 0.2 });

    // --- glass display counter --------------------------------------------------------------------------
    const cz = -0.65;
    const cx0 = -3.9;
    const cx1 = 0.6;
    const ccx = (cx0 + cx1) / 2;
    const cw = cx1 - cx0;
    k.box(g, cw, 0.9, 0.75, M.wood, ccx, FH + 0.45, cz);
    k.box(g, cw + 0.06, 0.05, 0.8, M.counterTop, ccx, FH + 0.92, cz);
    const caseGlass = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.1, 0.45, 0.6), k.mat.glass);
    caseGlass.position.set(ccx, FH + 1.17, cz);
    caseGlass.renderOrder = 4;
    g.add(caseGlass);
    k.box(g, cw - 0.06, 0.03, 0.64, M.woodDark, ccx, FH + 1.41, cz);
    this.rect(ccx, cz, cw / 2 + 0.05, 0.42, 0, 1.45); // the display case
    // pastries in rows on trays inside the case
    const rows = [
      (x, z) => this.croissant(g, x, FH + 0.965, z, 1.35),
      (x, z) => this.cinnamonRoll(g, x, FH + 0.965, z, 1.3),
      (x, z) => this.cookie(g, x, FH + 0.965, z, 1.4),
    ];
    // three rows of pastries along the case, plenty of them
    const rowsN = 11;
    for (let i = 0; i < rowsN * 3; i++) {
      const col = i % rowsN;
      const row = Math.floor(i / rowsN);
      const x = cx0 + 0.25 + col * ((cw - 0.5 - 1.6) / (rowsN - 1)) + (row % 2) * 0.06;
      const z = cz - 0.17 + row * 0.17;
      rows[(col + row) % 3](x, z);
    }
    this.cake(g, ccx + 1.5, FH + 0.95, cz, 0.9);
    // a garland and bulbs along the counter front
    k.garland(g, new THREE.Vector3(cx0, FH + 0.88, cz + 0.4), new THREE.Vector3(cx1, FH + 0.88, cz + 0.4), { sag: 0.1, bulbs: 12 });
    // the presented pastry, on a plate at the front of the counter
    this.plate = k.cyl(g, 0.13, 0.11, 0.015, M.ceramic, -1.6, FH + 1.43, cz + 0.12, 20);
    this.presented = new THREE.Group();
    this.presented.position.set(-1.6, FH + 1.44, cz + 0.12);
    g.add(this.presented);
    this.pastries = [
      { id: 'bakery-cinnamon', name: 'Cinnamon roll', text: 'Still warm, glazed with vanilla icing.', make: (p) => this.cinnamonRoll(p, 0, 0, 0, 1.6) },
      { id: 'bakery-croissant', name: 'Butter croissant', text: 'Flaky and golden, baked at dawn.', make: (p) => this.croissant(p, 0, 0, 0, 1.6) },
      { id: 'bakery-stollen', name: 'Christmas cake', text: 'A slice of fruit cake with a cherry on top.', make: (p) => this.cake(p, 0, 0, 0, 0.55) },
      { id: 'bakery-cookie', name: 'Cinnamon star', text: 'A star-shaped biscuit, dusted with sugar.', make: (p) => this.cookie(p, 0, 0, 0, 2.2) },
    ];
    this.pastryIndex = -1;
    this.steam = k.createSteam(g);
    this.plateSteam = this.steam.add(this.world(-1.6, FH + 1.55, cz + 0.12), 0, 0.03, 0.9);

    // --- shelves of bread and jars (back left), a gingerbread stand (right) --------------------------------
    // open shelving (a solid box would hide everything on it): back, sides, top
    k.box(g, 3.0, 2.2, 0.04, M.woodDark, -2.9, FH + 1.1, room.z0 + 0.03);
    for (const sx of [-1, 1]) k.box(g, 0.05, 2.2, 0.46, M.woodDark, -2.9 + sx * 1.5, FH + 1.1, room.z0 + 0.24);
    k.box(g, 3.08, 0.05, 0.5, M.woodDark, -2.9, FH + 2.2, room.z0 + 0.25);
    this.rect(-2.9, room.z0 + 0.23, 1.5, 0.25, 0, 2.25); // bread shelves
    for (let s = 0; s < 4; s++) {
      const y = FH + 0.3 + s * 0.5;
      k.box(g, 3.0, 0.04, 0.46, M.wood, -2.9, y, room.z0 + 0.25);
      for (let i = 0; i < 6; i++) {
        const x = -4.2 + i * 0.5;
        if (s % 2) this.loaf(g, x, y + 0.02, room.z0 + 0.25, i);
        else {
          const J = [['marshmallow', 'Sugar'], ['beans', 'Raisins'], ['sticks', 'Cinnamon'], ['canes', 'Candy canes'], ['marshmallow', 'Flour'], ['beans', 'Cocoa']][(i + s) % 6];
          propLibrary().jar(g, x, y + 0.02, room.z0 + 0.27, { contents: J[0], name: J[1], h: 0.2, r: 0.065 });
        }
      }
    }
    // gingerbread man on a stand
    const gx = room.x1 - 0.75;
    const gz = 1.2;
    k.box(g, 0.7, 0.9, 0.5, M.wood, gx, FH + 0.45, gz);
    this.rect(gx, gz, 0.38, 0.28);
    this.gingerbread = this.gingerbreadMan();
    this.gingerbread.position.set(gx, FH + 0.92, gz);
    g.add(this.gingerbread);
    const jar = k.cyl(g, 0.11, 0.11, 0.28, k.mat.glass, gx + 0.22, FH + 1.04, gz - 0.12, 16);
    void jar;
    for (let i = 0; i < 5; i++) this.cookie(g, gx + 0.22 + (Math.random() - 0.5) * 0.1, FH + 0.92 + i * 0.03, gz - 0.12, 0.8);
    this.gingerT = -1;

    // --- a table with hot drinks by the big window -----------------------------------------------------------
    k.roundTable(g, -2.2, room.z1 - 0.9, { r: 0.45 });
    for (const a of [0.4, P - 0.4]) k.chair(g, -2.2 + Math.cos(a) * 0.7, room.z1 - 0.9 + Math.sin(a) * 0.55 - 0.3, Math.atan2(-Math.cos(a), 0.3), {});
    this.circle(-2.2, room.z1 - 0.9, 1.0);
    for (const dx of [-0.15, 0.17]) {
      k.mug(g, -2.2 + dx, FH + 0.765, room.z1 - 0.9, dx < 0 ? M.ceramicGreen : M.ceramicRed);
      this.steam.add(this.world(-2.2 + dx, FH + 0.88, room.z1 - 0.9), 2.5, 0.015, 0.8);
    }
    k.candle(g, -2.2, FH + 0.765, room.z1 - 0.75);
    // steam rising off the loaves on the oven
    this.steam.add(this.world(ox - 0.2, FH + 1.95, oz + 0.15), 4, 0.6, 1.2);

    // --- lights and decorations -----------------------------------------------------------------------------
    for (let i = 0; i < 3; i++) k.garland(g, new THREE.Vector3(room.x0 + 0.2, room.top - 0.15, room.z0 + 1.2 + i * 2.2), new THREE.Vector3(room.x1 - 0.2, room.top - 0.15, room.z0 + 1.2 + i * 2.2), { sag: 0.35, bulbs: 18 });
    for (const [x, z] of [[-2.4, cz], [-0.4, cz], [-2.2, room.z1 - 0.9]]) k.pendant(g, x, room.top, z, { drop: 0.75 });
    k.wreath(g, -4.0 + 4.4, FH + 2.5, room.z1 - 0.03, P);
    k.wreath(g, room.x0 + 0.02, FH + 2.3, 0, P / 2);
    k.tree(g, room.x0 + 0.6, room.z1 - 0.6, 1.6);
    this.circle(room.x0 + 0.6, room.z1 - 0.6, 0.5, 1.6);
    k.box(g, 2.2, 0.012, 1.4, M.rug, -0.4, FH + 0.035, 1.6, 0, { cast: false });
    this.lamp(-1.6, FH + 2.3, cz + 0.6, { color: '#ffc27a', intensity: 11, distance: 8 });
    this.lamp(-2.2, FH + 2.2, room.z1 - 1.1, { color: '#ffb86e', intensity: 8, distance: 6 });
    this.dress({ room, cz, cx0, cx1, ccx, cw, ox, oz });
    k.finishBulbs(g);

    // --- interactions --------------------------------------------------------------------------------------
    this.pastryZone = this.addZone({ id: 'counter', x: -1.6, z: cz + 1.0, radius: 1.0, label: 'Choose a pastry', action: () => this.nextPastry() });
    this.addZone({ id: 'gingerbread', x: gx - 0.9, z: gz, radius: 0.8, label: 'Inspect the gingerbread man', action: () => this.inspectGingerbread() });
    this.addZone({ id: 'oven', x: ox, z: oz + 1.35, radius: 0.85, label: 'Peek into the oven', action: () => this.peekOven() });

    this.updaters.push((dt, t, cam, renderer) => this.animate(dt, t, cam, renderer));
    return this;
  }

  // --- pastries ------------------------------------------------------------------------------------------------
  // --- pastries (the prop library's detailed ones) ---------------------------------------------------
  croissant(g, x, y, z, s = 1) {
    return propLibrary().croissant(g, x, y, z, { s: s * 0.78, ry: (x * 5.1 + z * 2.3) % (P * 2) });
  }

  cinnamonRoll(g, x, y, z, s = 1) {
    return propLibrary().cinnamonRoll(g, x, y, z, { s, ry: (x * 3.7) % (P * 2) });
  }

  /** A cinnamon star: gingerbread dough cut as a star, piped round the edge with icing. */
  cookie(g, x, y, z, s = 1) {
    const L = propLibrary();
    const geo = L.g('starCookie', () => {
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * P * 2;
        const rr = i % 2 ? 0.018 : 0.035;
        if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      return new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 });
    });
    const icing = L.g('starIcing', () => {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * P * 2;
        const rr = (i % 2 ? 0.018 : 0.035) * 0.78;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, 0.011));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.1), 60, 0.0015, 4, true);
    });
    const c = new THREE.Group();
    c.position.set(x, y, z);
    c.rotation.x = -P / 2;
    c.rotation.z = (x * 9.1) % P;
    c.scale.setScalar(s);
    L.mesh(c, geo, L.m.gingerbread);
    L.mesh(c, icing, L.m.icing);
    g.add(c);
    return c;
  }

  cake(g, x, y, z, s = 1) {
    return propLibrary().christmasCake(g, x, y, z, { s: s * 1.25 });
  }

  loaf(g, x, y, z, i = 0) {
    return propLibrary().loaf(g, x, y, z, { kind: i % 3 === 1 ? 'stollen' : 'round', ry: i * 0.7 });
  }

  /**
   * The rest of the bakery's dressing: trays under the pastries, flour sacks by the oven, a bread
   * rack of wicker baskets on the right wall, a basket of baguettes on the case. Merged by material.
   */
  dress({ room, cz, cx0, cx1, ccx, cw, ox, oz }) {
    const L = propLibrary();
    const d = new THREE.Group();
    d.name = 'BakeryDressing';
    // wooden trays under the pastries in the case
    for (const tz of [-0.12, 0.12]) L.tray(d, ccx - 0.3, FH + 0.945, cz + tz, { w: cw - 1.4, d: 0.2 });
    // flour sacks against the back wall, between the shelves and the oven
    const sx = ox - 1.55;
    L.flourSack(d, sx, FH, room.z0 + 0.32, { ry: 0.25 });
    L.flourSack(d, sx - 0.5, FH, room.z0 + 0.3, { ry: -0.3, s: 0.9, rye: true });
    L.flourSack(d, sx - 0.25, FH + 0.52, room.z0 + 0.34, { ry: 1.4, s: 0.75 });
    this.rect(sx - 0.25, room.z0 + 0.32, 0.55, 0.25);
    // a bread rack on the right wall: three tiers of baskets and loaves
    const rx = room.x1 - 0.32;
    const rz = -0.55;
    const rack = L.group(d, rx, FH, rz, -P / 2);
    for (const sxx of [-0.55, 0.55]) for (const szz of [-0.2, 0.2]) L.mesh(rack, L.g('rackPost', () => uvScale(new THREE.BoxGeometry(0.04, 1.5, 0.04).translate(0, 0.75, 0), 0.2, 2.5)), L.m.woodDark, sxx, 0, szz);
    for (let tier = 0; tier < 3; tier++) {
      const ty = 0.25 + tier * 0.5;
      L.mesh(rack, L.g('rackShelf', () => uvScale(new THREE.BoxGeometry(1.15, 0.03, 0.44), 2, 0.8)), L.m.woodMid, 0, ty, 0);
      const b1 = L.basket(rack, -0.28, ty + 0.015, 0, { r: 0.17, h: 0.1 });
      const b2 = L.basket(rack, 0.28, ty + 0.015, 0, { r: 0.17, h: 0.1 });
      if (tier === 0) {
        for (let k = 0; k < 3; k++) L.loaf(b1, -0.05 + k * 0.05, 0.06 + k * 0.012, 0, { kind: 'baguette', ry: 0.3 + k * 0.15 });
        for (let k = 0; k < 5; k++) this.cinnamonRoll(b2, (k % 3) * 0.09 - 0.09, 0.05 + Math.floor(k / 3) * 0.035, Math.floor(k / 3) * 0.08 - 0.03, 1.15);
      } else if (tier === 1) {
        L.loaf(b1, -0.05, 0.05, 0, { kind: 'round' });
        L.loaf(b1, 0.07, 0.07, 0.04, { kind: 'round', mat: L.m.crustRoll });
        for (let k = 0; k < 5; k++) this.croissant(b2, (k % 3) * 0.1 - 0.1, 0.05 + Math.floor(k / 3) * 0.03, Math.floor(k / 3) * 0.09 - 0.04, 1.2);
      } else {
        L.loaf(b1, 0, 0.05, 0, { kind: 'stollen', ry: 0.2 });
        L.loaf(b2, -0.04, 0.05, 0, { kind: 'round', mat: L.m.crustRoll });
        L.loaf(b2, 0.08, 0.07, 0.03, { kind: 'round' });
      }
    }
    this.rect(rx, rz, 0.24, 0.6, 0, 1.6); // the bread rack
    // a long basket of baguettes and a gingerbread tray on top of the case
    const bb = L.basket(d, cx0 + 0.55, FH + 1.43, cz - 0.08, { r: 0.16, h: 0.09, long: 1.7, ry: 0.1 });
    for (let k = 0; k < 4; k++) L.loaf(bb, -0.06 + k * 0.04, 0.04, 0, { kind: 'baguette', ry: 0.05 * k });
    const gt = L.tray(d, cx1 - 0.5, FH + 1.43, cz, { w: 0.42, d: 0.3, mat: L.m.woodDark });
    for (let k = 0; k < 6; k++) L.gingerbreadMan(gt, -0.13 + (k % 3) * 0.13, 0.02, (Math.floor(k / 3) - 0.5) * 0.12, { ry: (k % 2) * 0.3 - 0.15 });
    // a three-tier stand of Christmas cakes and stollen, on a small round table
    const st = L.group(d, -3.7, FH, 1.0);
    L.mesh(st, L.g('standTable', () => uvScale(new THREE.CylinderGeometry(0.42, 0.36, 0.72, 28).translate(0, 0.36, 0), 4.4, 1.2)), L.m.woodMid);
    L.mesh(st, L.g('standCloth', () => new THREE.CylinderGeometry(0.47, 0.47, 0.02, 28)), L.m.fabricTartan, 0, 0.73, 0);
    for (const [ty, tr] of [[0.75, 0.38], [1.05, 0.27], [1.3, 0.17]]) {
      L.mesh(st, L.g(`standPlate-${tr}`, () => new THREE.CylinderGeometry(tr, tr * 0.92, 0.015, 28)), L.m.porcelain, 0, ty + 0.0075, 0);
      L.mesh(st, L.g('standPole', () => new THREE.CylinderGeometry(0.012, 0.012, 0.3, 8).translate(0, 0.15, 0)), L.m.brass, 0, ty, 0);
    }
    L.christmasCake(st, 0.16, 0.765, 0.05, { s: 0.85 });
    L.loaf(st, -0.17, 0.765, -0.05, { kind: 'stollen', ry: 1.2 });
    for (let k = 0; k < 5; k++) this.croissant(st, Math.cos(k * 1.26) * 0.17, 1.07, Math.sin(k * 1.26) * 0.17, 1);
    L.christmasCake(st, 0, 1.32, 0, { s: 0.55, ry: 0.6 });
    this.rect(-3.7, 1.0, 0.45, 0.45, 0, 1.45); // the cake stand
    // front-right corner: sacks and a basket of loaves
    L.flourSack(d, room.x1 - 0.45, FH, room.z1 - 0.55, { ry: -0.6, s: 0.95 });
    L.flourSack(d, room.x1 - 0.95, FH, room.z1 - 0.4, { ry: 0.4, s: 0.8, rye: true });
    const cb = L.basket(d, room.x1 - 0.5, FH, room.z1 - 1.25, { r: 0.24, h: 0.2 });
    for (let k = 0; k < 3; k++) L.loaf(cb, (k - 1) * 0.08, 0.1, 0, { kind: 'baguette', ry: 1.3 + k * 0.2 });
    this.rect(room.x1 - 0.7, room.z1 - 0.8, 0.5, 0.65);
    this.group.add(batchByMaterial(d));
  }

  gingerbreadMan() {
    const s = new THREE.Shape();
    s.absarc(0, 0.25, 0.07, 0, P * 2, false);
    const body = new THREE.Shape();
    body.moveTo(-0.05, 0.18);
    body.lineTo(-0.14, 0.15);
    body.quadraticCurveTo(-0.17, 0.12, -0.14, 0.1);
    body.lineTo(-0.06, 0.1);
    body.lineTo(-0.1, -0.08);
    body.quadraticCurveTo(-0.09, -0.12, -0.05, -0.1);
    body.lineTo(0, -0.02);
    body.lineTo(0.05, -0.1);
    body.quadraticCurveTo(0.09, -0.12, 0.1, -0.08);
    body.lineTo(0.06, 0.1);
    body.lineTo(0.14, 0.1);
    body.quadraticCurveTo(0.17, 0.12, 0.14, 0.15);
    body.lineTo(0.05, 0.18);
    body.closePath();
    const opts = { depth: 0.025, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2 };
    const g = new THREE.Group();
    const stand = new THREE.Group();
    stand.position.y = 0.14;
    g.add(stand);
    for (const sh of [s, body]) {
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, opts), propLibrary().m.gingerbread);
      m.castShadow = true;
      stand.add(m);
    }
    // icing: eyes, smile, buttons
    const dot = (x, y, r = 0.01) => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), propLibrary().m.icing);
      d.position.set(x, y, 0.04);
      stand.add(d);
    };
    dot(-0.025, 0.27);
    dot(0.025, 0.27);
    for (const x of [-0.03, -0.015, 0, 0.015, 0.03]) dot(x, 0.225 - Math.abs(x) * -0.4 - 0.01, 0.005);
    for (const y of [0.12, 0.06, 0.0]) dot(0, y, 0.013);
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.008, 6, 10), this.kit.mat.red);
    bow.scale.set(1.8, 0.8, 1);
    bow.position.set(0, 0.17, 0.04);
    stand.add(bow);
    this.gingerArm = stand;
    return g;
  }

  // --- interactions -------------------------------------------------------------------------------------------
  nextPastry() {
    const h = this.hooks;
    this.pastryIndex = (this.pastryIndex + 1) % this.pastries.length;
    const p = this.pastries[this.pastryIndex];
    skateEvents.emit('pastry', { position: this.presented.getWorldPosition(new THREE.Vector3()), strength: 0.5 });
    this.presented.clear();
    p.make(this.presented);
    this.presentT = 0;
    this.plateSteam.rate = 5;
    h.toast(`${p.name}: ${p.text}`);
    h.discover(p.id);
    this.pastryZone.label = 'Try another pastry';
    h.refresh();
  }

  inspectGingerbread() {
    this.gingerT = 0;
    skateEvents.emit('gingerbread', { position: this.gingerbread.getWorldPosition(new THREE.Vector3()), strength: 0.5 });
    this.hooks.toast('A gingerbread man with an icing smile. He seems pleased to meet you.');
    this.hooks.discover('bakery-gingerbread');
  }

  peekOven() {
    this.ovenTimer = 4;
    skateEvents.emit('oven', { position: this.ovenDoor.getWorldPosition(new THREE.Vector3()), strength: 0.6 });
    this.hooks.toast('Fresh loaves, nearly golden. The heat warms your face.');
    this.hooks.discover('bakery-oven');
  }

  animate(dt, t, cam, renderer) {
    this.steam.update(dt, cam, renderer);
    // the oven breathes: glow flickers, the door drops open while you peek
    this.ovenTimer = Math.max(0, this.ovenTimer - dt);
    this.ovenOpen += ((this.ovenTimer > 0 ? 1 : 0) - this.ovenOpen) * (1 - Math.exp(-dt * 3));
    this.ovenDoor.rotation.x = this.ovenOpen * 1.35;
    const f = 1 + 0.12 * Math.sin(t * 7.3) + 0.08 * Math.sin(t * 13.1);
    this.ovenGlow.color.setRGB(2.2 * f * (1 + this.ovenOpen * 0.5), 0.9 * f, 0.25);
    // the presented pastry pops up onto its plate
    if (this.presentT !== undefined) {
      this.presentT += dt;
      const k = Math.min(1, this.presentT / 0.4);
      this.presented.scale.setScalar(0.4 + 0.6 * (1 - Math.pow(1 - k, 3)));
      this.presented.rotation.y = t * 0.4;
      if (this.presentT > 6) this.plateSteam.rate = 1;
    }
    // the gingerbread man hops and waves when inspected
    if (this.gingerT >= 0) {
      this.gingerT += dt;
      const k = this.gingerT;
      this.gingerbread.position.y = FH + 0.92 + Math.max(0, Math.sin(k * 6)) * 0.05 * Math.max(0, 1 - k / 3);
      this.gingerArm.rotation.z = Math.sin(k * 9) * 0.25 * Math.max(0, 1 - k / 3);
      this.gingerbread.rotation.y = Math.sin(k * 2) * 0.4 * Math.max(0, 1 - k / 3);
      if (k > 3) this.gingerT = -1;
    }
  }
}
