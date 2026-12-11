// Detailed, textured props for the shop interiors. Every model is real geometry (turned on a
// lathe, extruded, swept along curves) with painted textures and normal maps (PropTextures), not a
// coloured box. Geometries are shared between copies, and each shop merges its dressing by
// material at the end (batchByMaterial), so a shelf of forty mugs costs a handful of draw calls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RNG } from '../../utils/random.js';
import * as T from './PropTextures.js';

const P = Math.PI;
const V2 = (x, y) => new THREE.Vector2(x, y);

export class PropLibrary {
  constructor() {
    this.geo = new Map();
    this.mats = new Map();
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: 0.5, ...o });
    const phys = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.25, metalness: 0, envMapIntensity: 0.8, ...o });
    const wood = (c, seed, o = {}) => std({ ...T.woodGrain(c, { seed }), roughness: 0.62, ...o });
    const glazed = (c, rim) => phys({ ...T.glaze(c, { rim }), roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15 });
    this.m = {
      woodLight: wood('#b8834e', 31),
      woodMid: wood('#8a5a34', 32),
      woodDark: wood('#4e3019', 33),
      woodRed: wood('#a3262a', 34, { roughness: 0.4 }),
      woodGreen: wood('#2c6342', 35, { roughness: 0.4 }),
      woodBlue: wood('#2f4f86', 36, { roughness: 0.4 }),
      woodCream: wood('#efe1c2', 37, { roughness: 0.45 }),
      mugRed: glazed('#b3282d', '#f3e9da'),
      mugGreen: glazed('#2f6b47', '#efe6d4'),
      mugCream: glazed('#efe5d2', '#a3262a'),
      mugBlue: glazed('#2f4f86', '#efe6d4'),
      porcelain: std({ color: '#f3eee4', roughness: 0.55, envMapIntensity: 0.08 }),
      glass: phys({ color: '#dfeefb', roughness: 0.04, transparent: true, opacity: 0.22, depthWrite: false, clearcoat: 1 }),
      glassAmber: phys({ color: '#b56a1c', roughness: 0.06, transparent: true, opacity: 0.55, depthWrite: false, clearcoat: 1 }),
      chrome: std({ ...T.brushed(), color: '#e8ebef', metalness: 0.92, roughness: 0.28, envMapIntensity: 1.1 }),
      enamelRed: phys({ color: '#9e1a20', roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
      blackBakelite: phys({ color: '#141210', roughness: 0.35, clearcoat: 0.6 }),
      brass: std({ color: '#d0a456', metalness: 0.9, roughness: 0.3, envMapIntensity: 1 }),
      copper: std({ color: '#c9744a', metalness: 0.9, roughness: 0.32, envMapIntensity: 1 }),
      iron: std({ color: '#26262a', metalness: 0.6, roughness: 0.5 }),
      gaugeFace: std({ map: gaugeFace(), roughness: 0.3 }),
      fabricRed: std({ ...T.weave('#a32025'), roughness: 0.95 }),
      fabricGreen: std({ ...T.weave('#2d5a3f'), roughness: 0.95 }),
      fabricTartan: std({ ...T.weave('#8e1b22', { check: '#1d4a33' }), roughness: 0.95 }),
      fabricCream: std({ ...T.weave('#e9dcc2'), roughness: 0.95 }),
      plushBrown: std({ ...T.plush('#9a6236'), roughness: 1 }),
      plushHoney: std({ ...T.plush('#c99358', 8), roughness: 1 }),
      plushCream: std({ ...T.plush('#e6d2b0', 9), roughness: 1 }),
      buttonBlack: phys({ color: '#0c0a08', roughness: 0.15, clearcoat: 1 }),
      ribbonRed: phys({ color: '#b3121d', roughness: 0.35, sheen: 1, sheenColor: new THREE.Color('#ff9a9a') }),
      ribbonGold: std({ color: '#d8b060', metalness: 0.55, roughness: 0.3 }),
      burlap: std({ ...T.burlap('FLOUR'), roughness: 1 }),
      burlapRye: std({ ...T.burlap('RYE', 10), roughness: 1 }),
      wicker: std({ ...T.wicker(), roughness: 0.85 }),
      crustCroissant: phys({ ...T.crust({ base: '#c87a2c' }), roughness: 0.45, clearcoat: 0.35 }),
      crustBread: std({ ...T.crust({ base: '#a8642a', streaks: false, flour: 0.6 }), roughness: 0.85 }),
      crustRoll: phys({ ...T.crust({ base: '#c58a46', streaks: false }), roughness: 0.5, clearcoat: 0.2 }),
      crustStollen: std({ ...T.crust({ base: '#d9a466', streaks: false, flour: 2.2 }), roughness: 0.9 }),
      cinnamon: std({ color: '#6b3514', roughness: 0.6 }),
      gingerbread: std({ ...T.gingerbread(), roughness: 0.75 }),
      icing: phys({ color: '#fbf7f0', roughness: 0.35, clearcoat: 0.3 }),
      sponge: std({ color: '#e7c48e', roughness: 0.9 }),
      chocolate: phys({ color: '#3b1d0e', roughness: 0.25, clearcoat: 0.6 }),
      berry: phys({ color: '#b10f1c', roughness: 0.15, clearcoat: 1 }),
      holly: phys({ color: '#1f5a33', roughness: 0.3, clearcoat: 0.6 }),
      cocoa: phys({ color: '#4a2412', roughness: 0.15, clearcoat: 0.8 }),
      cream: phys({ color: '#fff6e8', roughness: 0.62, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color('#fffaf2'), envMapIntensity: 0.4 }),
      mallow: phys({ color: '#fbf5ea', roughness: 0.8, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'), envMapIntensity: 0.3 }),
      mallowPink: phys({ color: '#f7dde0', roughness: 0.8, sheen: 0.4, sheenColor: new THREE.Color('#ffffff'), envMapIntensity: 0.3 }),
      cocoaDust: std({ color: '#8a5030', roughness: 0.95 }),
      marshmallow: std({ map: contents('marshmallow'), roughness: 0.9 }),
      beans: std({ map: contents('beans'), roughness: 0.5 }),
      canes: std({ map: contents('canes'), roughness: 0.4 }),
      sticks: std({ map: contents('sticks'), roughness: 0.8 }),
      // (made on demand and kept, so every copy shares one material and merges into one draw call)
      paper: (base, ink, pat) => this.cached(`paper-${base}-${ink}-${pat}`, () => std({ ...T.wrapping(base, ink, pat), roughness: 0.55 })),
      label: (text, o = {}) => this.cached(`label-${text}-${o.bg || ''}`, () => std({ ...T.label(text, o), roughness: 0.8 })),
      tinted: (color, o = {}) => this.cached(`tint-${color}-${JSON.stringify(o)}`, () => phys({ color, ...o })),
      faceSkin: std({ color: '#f1c9a5', roughness: 0.6 }),
      beard: std({ ...T.plush('#f4f1ea', 12), roughness: 1 }),
      blackPaint: phys({ color: '#141414', roughness: 0.3, clearcoat: 0.8 }),
    };
    this.papers = [
      this.m.paper('#b3172a', '#f2d27c', 'stars'),
      this.m.paper('#1e5a3c', '#efe6d2', 'stripes'),
      this.m.paper('#efe6d2', '#b3172a', 'dots'),
      this.m.paper('#22365e', '#e9eef6', 'snow'),
      this.m.paper('#c9a23a', '#7a0d18', 'dots'),
      this.m.paper('#7a0d18', '#e8c46a', 'snow'),
    ];
  }

  cached(key, make) {
    if (!this.mats.has(key)) this.mats.set(key, make());
    return this.mats.get(key);
  }

  g(key, make) {
    if (!this.geo.has(key)) this.geo.set(key, make());
    return this.geo.get(key);
  }

  mesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    if (Array.isArray(s)) m.scale.set(...s);
    else m.scale.setScalar(s);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  group(parent, x, y, z, ry = 0, s = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    g.scale.setScalar(s);
    parent.add(g);
    return g;
  }

  // ================================================================ café ================================
  /** A glazed mug, wider at the rim, with a looped handle; optionally full of cocoa and cream. */
  mug(parent, x, y, z, { mat = this.m.mugRed, ry = 0, full = false, s = 1 } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const body = this.g('mugBody', () => {
      // outer wall, lip, then down the inside
      const pts = [V2(0, 0), V2(0.036, 0), V2(0.04, 0.006), V2(0.042, 0.05), V2(0.046, 0.095), V2(0.047, 0.1), V2(0.042, 0.1), V2(0.04, 0.06), V2(0.035, 0.012), V2(0, 0.012)];
      return new THREE.LatheGeometry(pts, 28);
    });
    this.mesh(g, body, mat);
    const handle = this.g('mugHandle', () => new THREE.TorusGeometry(0.026, 0.0075, 8, 18, P * 1.15).rotateZ(-P * 0.58));
    this.mesh(g, handle, mat, 0.046, 0.052, 0);
    if (full) {
      this.mesh(g, this.g('cocoaTop', () => new THREE.CylinderGeometry(0.041, 0.041, 0.004, 24)), this.m.cocoa, 0, 0.088, 0);
      // whipped cream piped from a star nozzle: a ridged rope coiling up into a soft peak
      this.mesh(g, this.g('creamPiped', () => pipedSwirl()), this.m.cream, 0, 0.09, 0);
      // mini marshmallows tumbled over it, a dusting of cocoa on top
      const rng = new RNG(Math.round((x * 13.1 + z * 7.7) * 100) || 5);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * P * 2 + rng.float(-0.3, 0.3);
        const r = i % 2 ? 0.03 : 0.018;
        const y = 0.09 + (i % 2 ? 0.012 : 0.026) + rng.float(-0.002, 0.003);
        this.mesh(g, this.g('miniMallow', () => roundedPuck(0.0062, 0.0085)), i === 2 ? this.m.mallowPink : this.m.mallow, Math.cos(a) * r, y, Math.sin(a) * r, rng.float(-1.2, 1.2), rng.float(0, P), rng.float(-1.2, 1.2));
      }
      this.mesh(g, this.g('cocoaDust', () => dust(0.015, 14)), this.m.cocoaDust, 0, 0.09, 0);
    }
    return g;
  }

  /** A glass jar with a turned wooden lid, its contents showing through, and a paper label. */
  jar(parent, x, y, z, { contents = 'marshmallow', name = 'Marshmallows', h = 0.2, r = 0.065, lid = this.m.woodMid } = {}) {
    const g = this.group(parent, x, y, z);
    const key = `jar-${h}-${r}`;
    const glass = this.g(key, () => new THREE.LatheGeometry([V2(0, 0), V2(r * 0.92, 0), V2(r, r * 0.12), V2(r, h * 0.86), V2(r * 0.78, h * 0.93), V2(r * 0.76, h)], 24));
    const fill = this.g(`${key}-fill`, () => new THREE.CylinderGeometry(r * 0.93, r * 0.9, h * 0.72, 22).translate(0, h * 0.37, 0));
    this.mesh(g, fill, this.m[contents === 'marshmallow' ? 'marshmallow' : contents]);
    const gm = this.mesh(g, glass, this.m.glass);
    gm.castShadow = false;
    gm.renderOrder = 2;
    this.mesh(g, this.g(`${key}-lid`, () => new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.024, 22)), lid, 0, h + 0.012, 0);
    this.mesh(g, this.g(`${key}-knob`, () => new THREE.SphereGeometry(r * 0.26, 12, 8)), lid, 0, h + 0.03, 0, 0, 0, 0, [1, 0.6, 1]);
    const lab = this.g(`${key}-label`, () => new THREE.CylinderGeometry(r * 1.004, r * 1.004, h * 0.28, 16, 1, true, -0.65, 1.3));
    this.mesh(g, lab, this.m.label(name), 0, h * 0.42, 0);
    return g;
  }

  /** A tall syrup bottle with a pourer spout and a label. */
  bottle(parent, x, y, z, { liquid = '#7a1f12', name = 'Caramel' } = {}) {
    const g = this.group(parent, x, y, z);
    const body = this.g('bottle', () => new THREE.LatheGeometry([V2(0, 0), V2(0.032, 0), V2(0.034, 0.01), V2(0.034, 0.17), V2(0.014, 0.22), V2(0.012, 0.25)], 20));
    const liq = this.g('bottleLiquid', () => new THREE.CylinderGeometry(0.03, 0.03, 0.15, 16).translate(0, 0.085, 0));
    this.mesh(g, liq, this.m.tinted(liquid, { roughness: 0.1, clearcoat: 1 }));
    const b = this.mesh(g, body, this.m.glass);
    b.castShadow = false;
    b.renderOrder = 2;
    this.mesh(g, this.g('pourer', () => new THREE.CylinderGeometry(0.004, 0.01, 0.05, 8).rotateZ(0.5)), this.m.chrome, 0.008, 0.27, 0);
    this.mesh(g, this.g('bottleLabel', () => new THREE.CylinderGeometry(0.0345, 0.0345, 0.06, 14, 1, true, -0.7, 1.4)), this.m.label(name, { bg: '#f3ead6' }), 0, 0.09, 0);
    return g;
  }

  /** A two-group espresso machine: brushed steel and red enamel, gauges, portafilters, steam wand. */
  espresso(parent, x, y, z, ry = 0) {
    const g = this.group(parent, x, y, z, ry);
    const M = this.m;
    this.mesh(g, this.g('emBody', () => new RoundedBoxGeometry(0.72, 0.42, 0.46, 4, 0.04).translate(0, 0.21 + 0.06, 0)), M.chrome);
    this.mesh(g, this.g('emPanel', () => new RoundedBoxGeometry(0.66, 0.2, 0.02, 3, 0.008)), M.enamelRed, 0, 0.36, 0.232);
    this.mesh(g, this.g('emTop', () => new RoundedBoxGeometry(0.74, 0.04, 0.48, 3, 0.015)), M.chrome, 0, 0.5, 0);
    // cup warmer rail and cups on top
    for (let i = 0; i < 5; i++) this.mug(g, -0.26 + i * 0.13, 0.52, -0.05 + (i % 2) * 0.09, { mat: M.porcelain, s: 0.7, ry: i });
    this.mesh(g, this.g('emRail', () => new THREE.TorusGeometry(0.34, 0.006, 6, 40, P).rotateX(P / 2)), M.chrome, 0, 0.56, 0, 0, 0, 0, [1, 1, 0.6]);
    // feet and drip tray
    this.mesh(g, this.g('emTray', () => new RoundedBoxGeometry(0.62, 0.035, 0.18, 2, 0.008)), M.chrome, 0, 0.075, 0.16);
    for (const sx of [-0.3, 0.3]) for (const sz of [-0.18, 0.18]) this.mesh(g, this.g('emFoot', () => new THREE.CylinderGeometry(0.02, 0.025, 0.06, 10)), M.blackBakelite, sx, 0.03, sz);
    // group heads with portafilters
    for (const sx of [-0.16, 0.16]) {
      this.mesh(g, this.g('emGroup', () => new THREE.CylinderGeometry(0.045, 0.05, 0.07, 18)), M.chrome, sx, 0.24, 0.24);
      this.mesh(g, this.g('emBasket', () => new THREE.CylinderGeometry(0.04, 0.036, 0.03, 18)), M.chrome, sx, 0.195, 0.25);
      this.mesh(g, this.g('emHandle', () => new THREE.CapsuleGeometry(0.014, 0.1, 4, 8).rotateX(P / 2)), M.blackBakelite, sx, 0.19, 0.34, -0.25, 0, 0);
      this.mug(g, sx, 0.095, 0.2, { mat: M.porcelain, s: 0.6 });
    }
    // gauges
    for (const sx of [-0.12, 0.12]) {
      this.mesh(g, this.g('emGaugeRim', () => new THREE.CylinderGeometry(0.04, 0.04, 0.02, 20).rotateX(P / 2)), M.brass, sx, 0.4, 0.24);
      this.mesh(g, this.g('emGaugeFace', () => new THREE.CircleGeometry(0.034, 20)), M.gaugeFace, sx, 0.4, 0.251);
    }
    // steam wand
    const wand = this.g('emWand', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, -0.02, 0.04), new THREE.Vector3(0.07, -0.14, 0.06), new THREE.Vector3(0.07, -0.22, 0.05)]), 16, 0.007, 8));
    this.mesh(g, wand, M.chrome, 0.32, 0.36, 0.2);
    this.mesh(g, this.g('emKnob', () => new THREE.CylinderGeometry(0.018, 0.022, 0.03, 12).rotateX(P / 2)), M.blackBakelite, 0.3, 0.42, 0.25);
    return g;
  }

  /** A burr grinder: glass hopper of beans on a steel body. */
  grinder(parent, x, y, z, ry = 0) {
    const g = this.group(parent, x, y, z, ry);
    const M = this.m;
    this.mesh(g, this.g('grBody', () => new RoundedBoxGeometry(0.16, 0.28, 0.2, 3, 0.02).translate(0, 0.14, 0)), M.chrome);
    this.mesh(g, this.g('grBeans', () => new THREE.CylinderGeometry(0.065, 0.03, 0.12, 18).translate(0, 0.33, 0)), M.beans);
    const hop = this.mesh(g, this.g('grHopper', () => new THREE.CylinderGeometry(0.08, 0.035, 0.18, 20, 1, true).translate(0, 0.36, 0)), M.glass);
    hop.castShadow = false;
    hop.renderOrder = 2;
    this.mesh(g, this.g('grLid', () => new THREE.CylinderGeometry(0.082, 0.082, 0.018, 20)), M.blackBakelite, 0, 0.455, 0);
    this.mesh(g, this.g('grSpout', () => new THREE.BoxGeometry(0.04, 0.03, 0.06)), M.chrome, 0, 0.12, 0.11);
    return g;
  }

  /** A soft cushion with piped edges. */
  cushion(parent, x, y, z, w, h, d, mat, { ry = 0, rx = 0 } = {}) {
    const g = this.group(parent, x, y, z, ry);
    g.rotation.x = rx;
    this.mesh(g, this.g(`cush-${w}-${h}-${d}`, () => puffy(new RoundedBoxGeometry(w, h, d, 4, Math.min(w, h, d) * 0.45), 0.18)), mat);
    // piping round the seam
    const pip = this.g(`pipe-${w}-${d}`, () => {
      const pts = [];
      const rx2 = w / 2 - 0.01;
      const rz2 = d / 2 - 0.01;
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * P * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        pts.push(new THREE.Vector3(Math.sign(c) * Math.abs(c) ** 0.3 * rx2, 0, Math.sign(s) * Math.abs(s) ** 0.3 * rz2));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.008, 6, true);
    });
    this.mesh(g, pip, this.m.fabricCream);
    return g;
  }

  // ================================================================ gift shop ===========================
  /** A plush teddy bear sitting up, with a satin bow. */
  teddy(parent, x, y, z, { s = 1, ry = 0, fur = this.m.plushBrown, bow = this.m.ribbonRed } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const M = this.m;
    const sph = this.g('tSph', () => new THREE.SphereGeometry(1, 20, 14));
    const light = fur === M.plushCream ? M.plushHoney : M.plushCream;
    this.mesh(g, sph, fur, 0, 0.13, 0, 0, 0, 0, [0.1, 0.12, 0.085]); // body
    this.mesh(g, sph, light, 0, 0.12, 0.05, 0, 0, 0, [0.065, 0.075, 0.045]); // tummy
    this.mesh(g, sph, fur, 0, 0.28, 0.01, 0, 0, 0, 0.078); // head
    this.mesh(g, sph, light, 0, 0.265, 0.07, 0, 0, 0, [0.04, 0.032, 0.03]); // muzzle
    this.mesh(g, sph, M.buttonBlack, 0, 0.278, 0.097, 0, 0, 0, [0.013, 0.01, 0.009]); // nose
    for (const sx of [-1, 1]) {
      this.mesh(g, sph, M.buttonBlack, sx * 0.027, 0.3, 0.068, 0, 0, 0, 0.0085); // eyes
      this.mesh(g, sph, fur, sx * 0.058, 0.345, 0, 0, 0, 0, [0.028, 0.028, 0.016]); // ears
      this.mesh(g, sph, light, sx * 0.058, 0.345, 0.007, 0, 0, 0, [0.017, 0.017, 0.01]);
      this.mesh(g, sph, fur, sx * 0.095, 0.16, 0.03, 0, 0, sx * 0.5, [0.03, 0.065, 0.03]); // arms
      this.mesh(g, sph, fur, sx * 0.06, 0.04, 0.07, -1.2, 0, 0, [0.038, 0.07, 0.036]); // legs
      this.mesh(g, sph, light, sx * 0.06, 0.03, 0.135, 0, 0, 0, [0.03, 0.03, 0.01]); // paw pads
    }
    // bow at the neck
    const loop = this.g('bowLoop', () => new THREE.TorusGeometry(0.02, 0.007, 6, 14));
    this.mesh(g, loop, bow, 0.022, 0.215, 0.068, 0, 0.5, 0.4);
    this.mesh(g, loop, bow, -0.022, 0.215, 0.068, 0, -0.5, -0.4);
    this.mesh(g, sph, bow, 0, 0.214, 0.072, 0, 0, 0, 0.01);
    return g;
  }

  /** A painted wooden locomotive (with a tender and two wagons) on an oval of track. */
  trainSet(parent, x, y, z, { ry = 0, rx = 0.55, rz = 0.32 } = {}) {
    const g = this.group(parent, x, y, z, ry);
    const M = this.m;
    // track: two rails and sleepers round an oval
    const N = 64;
    const ptsA = [];
    const ptsB = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * P * 2;
      ptsA.push(new THREE.Vector3(Math.cos(a) * (rx + 0.022), 0.012, Math.sin(a) * (rz + 0.022)));
      ptsB.push(new THREE.Vector3(Math.cos(a) * (rx - 0.022), 0.012, Math.sin(a) * (rz - 0.022)));
      if (i % 2 === 0) this.mesh(g, this.g('sleeper', () => new THREE.BoxGeometry(0.075, 0.008, 0.014)), M.woodDark, Math.cos(a) * rx, 0.005, Math.sin(a) * rz, 0, -a, 0);
    }
    for (const pts of [ptsA, ptsB]) this.mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 128, 0.004, 4, true), M.iron);
    // engine and cars, placed along the oval
    const at = (a) => ({ x: Math.cos(a) * rx, z: Math.sin(a) * rz, ry: -a - P / 2 + P });
    const loco = this.group(g, at(0.3).x, 0.012, at(0.3).z, at(0.3).ry);
    const wheel = this.g('tWheel', () => new THREE.CylinderGeometry(0.018, 0.018, 0.008, 16).rotateZ(P / 2));
    for (const wz of [-0.05, -0.01, 0.04]) for (const sx of [-1, 1]) this.mesh(loco, wheel, wz > 0.03 ? M.woodRed : M.blackPaint, sx * 0.032, 0.02, wz, 0, 0, 0, wz > 0.03 ? 1.2 : 1);
    this.mesh(loco, this.g('tChassis', () => new RoundedBoxGeometry(0.07, 0.016, 0.16, 2, 0.004)), M.woodDark, 0, 0.035, 0);
    this.mesh(loco, this.g('tBoiler', () => new THREE.CylinderGeometry(0.028, 0.028, 0.1, 18).rotateX(P / 2)), M.woodGreen, 0, 0.068, -0.025);
    for (const bz of [-0.06, -0.02, 0.01]) this.mesh(loco, this.g('tBand', () => new THREE.TorusGeometry(0.0285, 0.0025, 4, 18)), M.brass, 0, 0.068, bz);
    this.mesh(loco, this.g('tChimney', () => new THREE.CylinderGeometry(0.014, 0.01, 0.045, 12)), M.blackPaint, 0, 0.11, -0.055);
    this.mesh(loco, this.g('tDome', () => new THREE.SphereGeometry(0.014, 12, 8, 0, P * 2, 0, P / 2)), M.brass, 0, 0.095, -0.015);
    this.mesh(loco, this.g('tCab', () => new RoundedBoxGeometry(0.07, 0.07, 0.05, 2, 0.006)), M.woodRed, 0, 0.08, 0.05);
    this.mesh(loco, this.g('tRoof', () => new RoundedBoxGeometry(0.082, 0.01, 0.065, 2, 0.004)), M.blackPaint, 0, 0.118, 0.05);
    this.mesh(loco, this.g('tLamp', () => new THREE.CylinderGeometry(0.008, 0.008, 0.01, 10).rotateX(P / 2)), M.brass, 0, 0.068, -0.078);
    for (let k = 0; k < 2; k++) {
      const p = at(0.3 + 0.34 * (k + 1));
      const car = this.group(g, p.x, 0.012, p.z, p.ry);
      for (const wz of [-0.035, 0.035]) for (const sx of [-1, 1]) this.mesh(car, wheel, M.blackPaint, sx * 0.032, 0.02, wz);
      this.mesh(car, this.g('tCar', () => new RoundedBoxGeometry(0.07, 0.04, 0.12, 2, 0.005)), k ? M.woodBlue : M.woodCream, 0, 0.05, 0);
      // cargo: a tiny gift, or logs
      if (k) this.giftBox(car, 0, 0.07, 0, { w: 0.045, h: 0.03, d: 0.05, paper: this.papers[0], bowScale: 0.5 });
      else for (let l = 0; l < 3; l++) this.mesh(car, this.g('tLog', () => new THREE.CylinderGeometry(0.009, 0.009, 0.1, 8).rotateX(P / 2)), M.woodMid, -0.018 + l * 0.018, 0.077, 0);
    }
    return g;
  }

  /** A painted wooden nutcracker soldier. */
  nutcracker(parent, x, y, z, { ry = 0, s = 1, coat = this.m.woodRed, trousers = this.m.woodBlue } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const M = this.m;
    this.mesh(g, this.g('ncBase', () => new THREE.CylinderGeometry(0.07, 0.075, 0.03, 20).translate(0, 0.015, 0)), M.woodGreen);
    for (const sx of [-1, 1]) {
      this.mesh(g, this.g('ncBoot', () => new RoundedBoxGeometry(0.035, 0.05, 0.055, 2, 0.008).translate(0, 0.055, 0.005)), M.blackPaint, sx * 0.022, 0, 0);
      this.mesh(g, this.g('ncLeg', () => new THREE.CylinderGeometry(0.016, 0.017, 0.1, 12).translate(0, 0.13, 0)), trousers, sx * 0.022, 0, 0);
    }
    this.mesh(g, this.g('ncCoat', () => new THREE.LatheGeometry([V2(0, 0.17), V2(0.05, 0.17), V2(0.052, 0.2), V2(0.046, 0.3), V2(0.05, 0.31), V2(0, 0.31)], 20)), coat);
    this.mesh(g, this.g('ncBelt', () => new THREE.CylinderGeometry(0.051, 0.051, 0.014, 20)), M.blackPaint, 0, 0.215, 0);
    for (let i = 0; i < 3; i++) this.mesh(g, this.g('ncButton', () => new THREE.SphereGeometry(0.006, 8, 6)), M.brass, 0, 0.24 + i * 0.022, 0.049);
    for (const sx of [-1, 1]) {
      this.mesh(g, this.g('ncArm', () => new THREE.CapsuleGeometry(0.013, 0.08, 4, 8)), coat, sx * 0.062, 0.25, 0, 0, 0, sx * 0.12);
      this.mesh(g, this.g('ncEpaulette', () => new THREE.SphereGeometry(0.018, 10, 6, 0, P * 2, 0, P / 2)), M.brass, sx * 0.05, 0.305, 0);
    }
    this.mesh(g, this.g('ncHead', () => new THREE.CylinderGeometry(0.038, 0.04, 0.07, 18)), M.faceSkin, 0, 0.35, 0);
    this.mesh(g, this.g('ncBeard', () => new THREE.SphereGeometry(0.04, 14, 10, -0.6, 1.2 + P - 1.2, P * 0.45, P * 0.55)), M.beard, 0, 0.345, 0.004);
    this.mesh(g, this.g('ncNose', () => new THREE.SphereGeometry(0.009, 8, 6)), M.faceSkin, 0, 0.355, 0.04);
    for (const sx of [-1, 1]) this.mesh(g, this.g('ncEye', () => new THREE.SphereGeometry(0.005, 8, 6)), M.blackPaint, sx * 0.014, 0.368, 0.035);
    this.mesh(g, this.g('ncHat', () => new THREE.CylinderGeometry(0.036, 0.04, 0.085, 18)), M.blackPaint, 0, 0.425, 0);
    this.mesh(g, this.g('ncPlume', () => new THREE.SphereGeometry(0.014, 10, 8)), M.woodRed, 0, 0.475, 0, 0, 0, 0, [1, 1.6, 1]);
    this.mesh(g, this.g('ncBadge', () => new THREE.CylinderGeometry(0.012, 0.012, 0.004, 10).rotateX(P / 2)), M.brass, 0, 0.42, 0.039);
    return g;
  }

  /** A wrapped gift: patterned paper, a ribbon both ways, and a bow of two loops, knot and tails. */
  giftBox(parent, x, y, z, { w = 0.2, h = 0.15, d = 0.2, ry = 0, paper = this.papers[0], ribbon = this.m.ribbonGold, bowScale = 1 } = {}) {
    const g = this.group(parent, x, y, z, ry);
    this.mesh(g, this.g('giftBox', () => new RoundedBoxGeometry(1, 1, 1, 2, 0.02).translate(0, 0.5, 0)), paper, 0, 0, 0, 0, 0, 0, [w, h, d]);
    const band = this.g('giftBand', () => new THREE.BoxGeometry(1.015, 1.015, 0.13).translate(0, 0.5, 0));
    this.mesh(g, band, ribbon, 0, 0, 0, 0, 0, 0, [w, h, Math.min(w, d)]);
    this.mesh(g, band, ribbon, 0, 0, 0, 0, P / 2, 0, [d, h, Math.min(w, d)]);
    const bs = Math.min(w, d) * bowScale;
    const loop = this.g('giftLoop', () => new THREE.TorusGeometry(0.22, 0.06, 8, 18, P * 1.7));
    this.mesh(g, loop, ribbon, bs * 0.15, h + bs * 0.12, 0, 0, P / 2, P * 0.62, bs);
    this.mesh(g, loop, ribbon, -bs * 0.15, h + bs * 0.12, 0, 0, -P / 2, -P * 0.62, bs);
    this.mesh(g, this.g('giftKnot', () => new THREE.SphereGeometry(0.07, 10, 8)), ribbon, 0, h + bs * 0.03, 0, 0, 0, 0, bs);
    return g;
  }

  /** An open box of glass baubles, two rows of three in a lined tray. */
  baubleBox(parent, x, y, z, { ry = 0, colors = ['#b3121d', '#c9a23a', '#e3cfa1', '#1f5a3d'] } = {}) {
    const g = this.group(parent, x, y, z, ry);
    this.mesh(g, this.g('bbTray', () => new RoundedBoxGeometry(0.27, 0.05, 0.18, 2, 0.01).translate(0, 0.025, 0)), this.m.paper('#7a0d18', '#e8c46a', 'snow'));
    this.mesh(g, this.g('bbLid', () => new RoundedBoxGeometry(0.27, 0.012, 0.18, 2, 0.004)), this.m.paper('#7a0d18', '#e8c46a', 'snow'), 0, 0.12, -0.1, -1.1, 0, 0);
    let i = 0;
    for (const bz of [-0.04, 0.04]) {
      for (const bx of [-0.085, 0, 0.085]) {
        const mat = this.m.tinted(colors[i++ % colors.length], { metalness: 0.55, roughness: 0.15, clearcoat: 1, envMapIntensity: 1.2 });
        this.mesh(g, this.g('bbBall', () => new THREE.SphereGeometry(0.036, 16, 12)), mat, bx, 0.07, bz);
        this.mesh(g, this.g('bbCap', () => new THREE.CylinderGeometry(0.008, 0.01, 0.01, 8)), this.m.brass, bx, 0.108, bz);
      }
    }
    return g;
  }

  // ================================================================ bakery ==============================
  /** A croissant: a crescent of rolled, flaky layers swelling to the middle. */
  croissant(parent, x, y, z, { ry = 0, s = 1 } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const geo = this.g('croissant', () => {
      // sweep a varying circle along a crescent; the radius pulses with the rolled layers
      const N = 40;
      const R = 10;
      const pos = [];
      const uv = [];
      const idx = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const a = -1.15 + t * 2.3;
        const c = new THREE.Vector3(Math.sin(a) * 0.055, 0, -Math.cos(a) * 0.055 + 0.04);
        const tg = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const swell = Math.sin(t * P) ** 0.8;
        const layers = 1 + 0.16 * Math.abs(Math.sin(t * P * 5));
        const r = (0.008 + 0.026 * swell) * layers;
        for (let j = 0; j <= R; j++) {
          const th = (j / R) * P * 2;
          const n = new THREE.Vector3(0, Math.sin(th) * 0.8, 0).addScaledVector(new THREE.Vector3().crossVectors(tg, new THREE.Vector3(0, 1, 0)), Math.cos(th));
          const p = c.clone().addScaledVector(n, r);
          p.y = Math.max(0, p.y + r * 0.75); // flat underside, resting on the tray
          pos.push(p.x, p.y, p.z);
          uv.push(t * 2, j / R);
        }
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
        const a = i * (R + 1) + j;
        idx.push(a, a + R + 1, a + 1, a + 1, a + R + 1, a + R + 2);
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      gg.setIndex(idx);
      gg.computeVertexNormals();
      return gg;
    });
    this.mesh(g, geo, this.m.crustCroissant);
    return g;
  }

  /** A cinnamon roll: a coiled spiral of dough with an icing drizzle. */
  cinnamonRoll(parent, x, y, z, { ry = 0, s = 1 } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const coil = this.g('cinCoil', () => {
      const pts = [];
      for (let i = 0; i <= 80; i++) {
        const t = i / 80;
        const a = t * P * 2 * 2.6;
        const r = 0.008 + t * 0.04;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.018, Math.sin(a) * r));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.012, 10, false).scale(1, 1.3, 1);
    });
    this.mesh(g, coil, this.m.crustRoll);
    this.mesh(g, this.g('cinCore', () => new THREE.CylinderGeometry(0.045, 0.047, 0.026, 20).translate(0, 0.013, 0)), this.m.cinnamon);
    const drizzle = this.g('cinIcing', () => {
      const pts = [];
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        pts.push(new THREE.Vector3(-0.045 + t * 0.09, 0.036 + Math.sin(t * P) * 0.004, Math.sin(t * P * 6) * 0.035));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.0035, 6, false);
    });
    this.mesh(g, drizzle, this.m.icing);
    return g;
  }

  /** A gingerbread man with piped icing (outline, buttons, smile). */
  gingerbreadMan(parent, x, y, z, { ry = 0, s = 1, flat = true } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const shape = this.g('gbShape', () => {
      const sh = new THREE.Shape();
      const pts = [];
      // head, arms, body, legs as a closed outline
      const outline = [[0, 0.085], [0.022, 0.08], [0.028, 0.065], [0.02, 0.052], [0.05, 0.045], [0.055, 0.032], [0.022, 0.03], [0.024, 0.0], [0.042, -0.04], [0.032, -0.048], [0.008, -0.018], [-0.008, -0.018], [-0.032, -0.048], [-0.042, -0.04], [-0.024, 0.0], [-0.022, 0.03], [-0.055, 0.032], [-0.05, 0.045], [-0.02, 0.052], [-0.028, 0.065], [-0.022, 0.08]];
      outline.forEach(([px, py], i) => (i ? sh.lineTo(px, py) : sh.moveTo(px, py)));
      for (const [px, py] of outline) pts.push(new THREE.Vector3(px * 0.86, py * 0.86 + 0.002, 0));
      return { shape: sh, icing: pts };
    });
    const body = this.g('gbBody', () => new THREE.ExtrudeGeometry(shape.shape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 6 }));
    const holder = this.group(g, 0, flat ? 0.004 : 0.05, 0);
    if (flat) holder.rotation.x = -P / 2;
    this.mesh(holder, body, this.m.gingerbread);
    const line = this.g('gbIcing', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shape.icing, true), 80, 0.0016, 4, true).translate(0, 0, 0.0105));
    this.mesh(holder, line, this.m.icing);
    for (const by of [0.03, 0.012]) this.mesh(holder, this.g('gbButton', () => new THREE.SphereGeometry(0.0035, 8, 6)), this.m.berry, 0, by, 0.011);
    for (const ex of [-0.008, 0.008]) this.mesh(holder, this.g('gbEye', () => new THREE.SphereGeometry(0.0028, 8, 6)), this.m.icing, ex, 0.07, 0.011);
    return g;
  }

  /** A Christmas cake: drip-frosted, with berries and holly on top. */
  christmasCake(parent, x, y, z, { ry = 0, s = 1 } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const M = this.m;
    this.mesh(g, this.g('ckSponge', () => new THREE.CylinderGeometry(0.11, 0.11, 0.1, 32).translate(0, 0.05, 0)), M.chocolate);
    // white frosting on top, running down the sides in drips
    const frost = this.g('ckFrost', () => {
      const geo = new THREE.CylinderGeometry(0.113, 0.113, 0.05, 48, 6, false).translate(0, 0.08, 0);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vz = p.getZ(i);
        const vy = p.getY(i);
        const a = Math.atan2(vz, vx);
        const drip = 0.03 * Math.max(0, Math.sin(a * 9) * 0.6 + Math.sin(a * 23) * 0.4);
        if (vy < 0.07) p.setY(i, Math.max(0.055 - drip, vy));
      }
      geo.computeVertexNormals();
      return geo;
    });
    this.mesh(g, frost, M.icing);
    this.mesh(g, this.g('ckTop', () => new THREE.CylinderGeometry(0.113, 0.113, 0.006, 32)), M.icing, 0, 0.105, 0);
    const berry = this.g('ckBerry', () => new THREE.SphereGeometry(0.012, 10, 8));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * P * 2;
      this.mesh(g, berry, M.berry, Math.cos(a) * 0.08, 0.114, Math.sin(a) * 0.08);
    }
    for (const a of [0.3, 2.4, 4.4]) this.mesh(g, this.g('ckHolly', () => hollyLeaf()), M.holly, Math.cos(a) * 0.03, 0.112, Math.sin(a) * 0.03, -P / 2 + 0.15, a, 0);
    this.mesh(g, berry, M.berry, 0, 0.12, 0, 0, 0, 0, 1.2);
    return g;
  }

  /** A scored loaf (round or long) dusted with flour; or a baguette. */
  loaf(parent, x, y, z, { ry = 0, kind = 'round', mat = null } = {}) {
    const g = this.group(parent, x, y, z, ry);
    const M = this.m;
    if (kind === 'baguette') {
      this.mesh(g, this.g('baguette', () => scored(new THREE.CapsuleGeometry(0.03, 0.42, 6, 14).rotateZ(P / 2), 5, 0.006)), mat || M.crustRoll, 0, 0.028, 0, 0, 0, 0, [1, 0.85, 1]);
    } else if (kind === 'stollen') {
      this.mesh(g, this.g('stollen', () => new THREE.CapsuleGeometry(0.06, 0.18, 6, 14).rotateZ(P / 2)), M.crustStollen, 0, 0.045, 0, 0, 0, 0, [1, 0.72, 1]);
    } else {
      this.mesh(g, this.g('boule', () => scored(new THREE.SphereGeometry(0.1, 28, 18), 3, 0.01)), mat || M.crustBread, 0, 0.055, 0, 0, 0, 0, [1, 0.62, 1]);
    }
    return g;
  }

  /** A wicker basket (round or long), lined with a cloth. */
  basket(parent, x, y, z, { ry = 0, r = 0.18, h = 0.12, long = 1 } = {}) {
    const g = this.group(parent, x, y, z, ry);
    const body = this.g(`basket-${r}-${h}`, () => new THREE.LatheGeometry([V2(0, 0), V2(r * 0.8, 0), V2(r * 0.92, h * 0.4), V2(r, h), V2(r * 1.03, h), V2(r * 0.97, h * 0.96), V2(r * 0.9, h * 0.45), V2(r * 0.76, 0.01), V2(0, 0.01)], 28));
    this.mesh(g, body, this.m.wicker, 0, 0, 0, 0, 0, 0, [long, 1, 1]);
    this.mesh(g, this.g(`basketRim-${r}-${h}`, () => new THREE.TorusGeometry(r * 1.01, 0.008, 6, 32).rotateX(P / 2)), this.m.wicker, 0, h, 0, 0, 0, 0, [long, 1, 1]);
    // a gingham cloth draped over one side
    this.mesh(g, this.g(`basketCloth-${r}`, () => drape(r)), this.m.fabricTartan, 0, h - 0.005, 0, 0, 0.6, 0, [long, 1, 1]);
    return g;
  }

  /** A full, sagging flour sack tied at the neck. */
  flourSack(parent, x, y, z, { ry = 0, s = 1, rye = false } = {}) {
    const g = this.group(parent, x, y, z, ry, s);
    const body = this.g('sack', () => {
      const geo = new THREE.BoxGeometry(0.42, 0.62, 0.3, 10, 14, 8);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let vx = p.getX(i);
        let vy = p.getY(i);
        let vz = p.getZ(i);
        const ty = (vy + 0.31) / 0.62; // 0 bottom .. 1 top
        // swell out at the bottom, gather in at the top, round the corners off
        const bulge = 1 + 0.18 * Math.sin(Math.min(1, ty * 1.3) * P) - 0.55 * Math.max(0, ty - 0.78) / 0.22;
        const round = 1 - 0.2 * (Math.abs(vx) / 0.21) * (Math.abs(vz) / 0.15);
        vx *= bulge * round;
        vz *= bulge * round;
        if (ty < 0.05) vy = -0.31; // flat on the floor
        p.setXYZ(i, vx, vy + 0.31 + (Math.sin(vx * 30) * 0.004), vz);
      }
      geo.computeVertexNormals();
      return geo;
    });
    this.mesh(g, body, rye ? this.m.burlapRye : this.m.burlap);
    this.mesh(g, this.g('sackNeck', () => new THREE.ConeGeometry(0.06, 0.1, 14, 1, true).rotateX(P)), rye ? this.m.burlapRye : this.m.burlap, 0, 0.66, 0);
    this.mesh(g, this.g('sackTie', () => new THREE.TorusGeometry(0.035, 0.006, 6, 16).rotateX(P / 2)), this.m.ribbonRed, 0, 0.635, 0);
    return g;
  }

  /** A glass-fronted display cabinet: oak frame, glass sides, three glass shelves. Returns shelf heights. */
  displayCabinet(parent, x, y, z, { w = 1.4, h = 1.0, d = 0.6, ry = 0 } = {}) {
    const g = this.group(parent, x, y, z, ry);
    const M = this.m;
    this.mesh(g, uvScale(new RoundedBoxGeometry(w, 0.32, d, 2, 0.02).translate(0, 0.16, 0), w / 0.6, 0.5), M.woodMid);
    this.mesh(g, new RoundedBoxGeometry(w + 0.04, 0.04, d + 0.04, 2, 0.01).translate(0, 0.34, 0), M.woodDark);
    const post = new THREE.BoxGeometry(0.035, h - 0.36, 0.035).translate(0, (h - 0.36) / 2 + 0.36, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.mesh(g, post, M.woodDark, sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02));
    this.mesh(g, new RoundedBoxGeometry(w + 0.04, 0.035, d + 0.04, 2, 0.01).translate(0, h, 0), M.woodDark);
    const pane = (pw, ph) => new THREE.PlaneGeometry(pw, ph);
    const glass = [
      [pane(w - 0.04, h - 0.38), 0, (h + 0.36) / 2, d / 2 - 0.01, 0],
      [pane(w - 0.04, h - 0.38), 0, (h + 0.36) / 2, -d / 2 + 0.01, P],
      [pane(d - 0.04, h - 0.38), w / 2 - 0.01, (h + 0.36) / 2, 0, P / 2],
      [pane(d - 0.04, h - 0.38), -w / 2 + 0.01, (h + 0.36) / 2, 0, -P / 2],
    ];
    for (const [geo, gx, gy, gz, gry] of glass) {
      const m = this.mesh(g, geo, M.glass, gx, gy, gz, 0, gry, 0);
      m.castShadow = false;
      m.renderOrder = 3;
      m.userData.noBatch = true;
    }
    const shelves = [0.36, 0.36 + (h - 0.36) * 0.5];
    for (const sy of shelves.slice(1)) {
      const m = this.mesh(g, new THREE.BoxGeometry(w - 0.06, 0.012, d - 0.06), M.glass, 0, sy, 0);
      m.castShadow = false;
      m.userData.noBatch = true;
    }
    return { group: g, shelves: shelves.map((s) => s + 0.006) };
  }

  /** A wooden board/tray (for pastries), with a lip. */
  tray(parent, x, y, z, { w = 0.4, d = 0.28, ry = 0, mat = this.m.woodLight } = {}) {
    const g = this.group(parent, x, y, z, ry);
    this.mesh(g, this.g(`tray-${w}-${d}`, () => new RoundedBoxGeometry(w, 0.02, d, 2, 0.006).translate(0, 0.01, 0)), mat);
    return g;
  }
}

// --- shape helpers ---------------------------------------------------------------------------------------
/** Scale a geometry's UVs so a texture keeps its real size on a big piece (about 0.6 m per repeat). */
export function uvScale(geo, su, sv = su) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

/** Push the faces of a rounded box outward a little: a stuffed cushion. */
/**
 * Whipped cream piped from a star nozzle: a ridged rope coiling inward and upward (two and a half
 * turns), resting on the layer below, rising into a soft peak. Swept by hand (TubeGeometry only
 * takes round sections). Sits on y = 0 with an outer radius of about 0.04.
 */
function pipedSwirl({ r0 = 0.0285, turns = 2.4, height = 0.036, thick0 = 0.0125, thick1 = 0.0065, ridges = 7, steps = 150, sides = 28 } = {}) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = u * turns * P * 2;
    const rad = r0 * Math.pow(1 - u, 0.8) + 0.0015;
    const y = thick0 * 0.45 + height * Math.pow(u, 1.15);
    pts.push(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad));
  }
  const pos = [];
  const uv = [];
  const Y = new THREE.Vector3(0, 1, 0);
  const T = new THREE.Vector3();
  const side = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    T.subVectors(pts[Math.min(steps, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    side.crossVectors(T, Y).normalize();
    nrm.crossVectors(side, T).normalize();
    // the rope thins as it climbs, swells a little where it was squeezed, and closes into the peak
    const tip = Math.min(1, (1 - u) / 0.12) ** 0.55;
    const start = 0.85 + 0.15 * Math.min(1, u / 0.03);
    const t = (thick0 + (thick1 - thick0) * u) * tip * start * (1 + 0.06 * Math.sin(u * 40));
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * P * 2;
      const rr = t * (1 + 0.17 * Math.cos(ridges * th + u * 9));
      const c = pts[i];
      // slightly squashed: each coil settles onto the one below
      pos.push(c.x + (side.x * Math.cos(th) + nrm.x * Math.sin(th) * 0.82) * rr, c.y + (side.y * Math.cos(th) + nrm.y * Math.sin(th) * 0.82) * rr, c.z + (side.z * Math.cos(th) + nrm.z * Math.sin(th) * 0.82) * rr);
      uv.push(j / sides, u);
    }
  }
  const idx = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A mini marshmallow: a short cylinder with soft, rounded edges. */
function roundedPuck(r, h) {
  const e = h * 0.32;
  const pts = [V2(0, -h / 2)];
  for (let i = 0; i <= 4; i++) {
    const a = -P / 2 + (i / 4) * (P / 2);
    pts.push(V2(r - e + Math.cos(a) * e, -h / 2 + e + Math.sin(a) * e));
  }
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (P / 2);
    pts.push(V2(r - e + Math.cos(a) * e, h / 2 - e + Math.sin(a) * e));
  }
  pts.push(V2(0, h / 2));
  return new THREE.LatheGeometry(pts, 12);
}

/** A light dusting of cocoa powder: tiny flakes scattered over the top of the swirl. */
function dust(radius, count) {
  const rng = new RNG(77);
  const flake = new THREE.CircleGeometry(0.0011, 5);
  const parts = [];
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(rng.next()) * radius;
    const a = rng.float(0, P * 2);
    const k = r / radius;
    const g = flake.clone().rotateX(-P / 2 + rng.float(-0.5, 0.5));
    g.translate(Math.cos(a) * r, 0.036 + 0.012 * (1 - k * k) + 0.002, Math.sin(a) * r);
    parts.push(g);
  }
  const pos = [];
  const idx = [];
  for (const g of parts) {
    const o = pos.length / 3;
    pos.push(...g.attributes.position.array);
    for (const i of g.index.array) idx.push(o + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function puffy(geo, amount) {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const half = b.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / half.x;
    const z = p.getZ(i) / half.z;
    const y = p.getY(i);
    const k = (1 - x * x) * (1 - z * z);
    p.setY(i, y * (1 + amount * k * 2));
  }
  geo.computeVertexNormals();
  return geo;
}

/** Score a loaf: shallow grooves across its top. */
function scored(geo, cuts, depth) {
  const p = geo.attributes.position;
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  const top = b.max.y;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    if (y < top * 0.35) continue;
    const u = (x - b.min.x) / (b.max.x - b.min.x);
    const groove = Math.max(0, Math.cos((u * cuts + z * 4) * P * 2)) ** 8;
    const k = 1 - (groove * depth) / Math.max(0.001, Math.hypot(x, y, z) * 0.2);
    p.setXYZ(i, x, y * Math.max(0.85, k), z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** A cloth folded over the rim of a basket. */
function drape(r) {
  const geo = new THREE.PlaneGeometry(r * 1.2, r * 0.9, 10, 8).rotateX(-P / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const out = Math.max(0, z + r * 0.1) / (r * 0.55);
    p.setY(i, -out * out * r * 0.5 + Math.sin(x * 40) * 0.004);
    p.setZ(i, z + r * 0.55);
  }
  geo.computeVertexNormals();
  return geo;
}

function hollyLeaf() {
  const s = new THREE.Shape();
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const w = Math.sin(t * P) * 0.012 * (1 + 0.35 * Math.cos(t * P * 6));
    pts.push([t * 0.045, w]);
  }
  s.moveTo(0, 0);
  for (const [x, y] of pts) s.lineTo(x, y);
  for (const [x, y] of pts.slice().reverse()) s.lineTo(x, -y);
  return new THREE.ExtrudeGeometry(s, { depth: 0.001, bevelEnabled: false });
}

// --- small painted textures ----------------------------------------------------------------------------
function gaugeFace() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f2ece0';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#222';
  for (let i = 0; i <= 10; i++) {
    const a = P * 0.75 + (i / 10) * P * 1.5;
    g.lineWidth = i % 5 ? 2 : 4;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46);
    g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
    g.stroke();
  }
  g.strokeStyle = '#b3121d';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(64, 64);
  g.lineTo(64 + Math.cos(P * 1.7) * 44, 64 + Math.sin(P * 1.7) * 44);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function contents(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const rng = new RNG(kind.length * 31);
  const bg = { marshmallow: '#efe8de', beans: '#3a1d0c', canes: '#f4f0ea', sticks: '#7a3d18' }[kind];
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) {
    const x = rng.float(0, 128);
    const y = rng.float(0, 128);
    if (kind === 'marshmallow') {
      g.fillStyle = rng.chance(0.25) ? '#f6c9d0' : '#fffaf2';
      g.strokeStyle = 'rgba(160,140,120,0.5)';
      g.beginPath();
      g.roundRect(x, y, 16, 14, 4);
      g.fill();
      g.stroke();
    } else if (kind === 'beans') {
      g.fillStyle = rng.chance(0.5) ? '#5a2e14' : '#2a1408';
      g.beginPath();
      g.ellipse(x, y, 6, 4, rng.float(0, 3), 0, P * 2);
      g.fill();
      g.strokeStyle = '#1a0a04';
      g.beginPath();
      g.moveTo(x - 4, y);
      g.lineTo(x + 4, y);
      g.stroke();
    } else if (kind === 'canes') {
      g.save();
      g.translate(x, y);
      g.rotate(rng.float(-0.4, 0.4));
      g.fillStyle = '#fff';
      g.fillRect(-3, -20, 6, 40);
      g.fillStyle = '#c4161c';
      for (let k = -20; k < 20; k += 6) g.fillRect(-3, k, 6, 2.5);
      g.restore();
    } else {
      g.fillStyle = rng.chance(0.5) ? '#8a4a20' : '#5e2d10';
      g.fillRect(x, y, 5, 40);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let shared = null;
/** One library for all three shops (textures and geometries are made once). */
export function propLibrary() {
  if (!shared) shared = new PropLibrary();
  return shared;
}
