// Reusable street furniture and decorations, built once and drawn with instancing.
// Other components register placements; ChristmasDecorations builds them at the end.
import * as THREE from 'three';
import { PropInstancer, mergeParts, m4, box, roundedBox } from '../utils/geometry.js';

const P = Math.PI;

function lampGeometries() {
  const iron = mergeParts([
    { geometry: new THREE.CylinderGeometry(0.26, 0.32, 0.24, 8), matrix: m4(0, 0.12, 0) },
    { geometry: new THREE.CylinderGeometry(0.15, 0.22, 0.7, 12), matrix: m4(0, 0.58, 0) },
    { geometry: new THREE.TorusGeometry(0.16, 0.03, 6, 16), matrix: m4(0, 0.95, 0, P / 2) },
    { geometry: new THREE.CylinderGeometry(0.055, 0.075, 3.0, 10), matrix: m4(0, 2.45, 0) },
    { geometry: new THREE.TorusGeometry(0.085, 0.025, 6, 14), matrix: m4(0, 1.4, 0, P / 2) },
    { geometry: new THREE.TorusGeometry(0.075, 0.025, 6, 14), matrix: m4(0, 3.6, 0, P / 2) },
    // scroll brackets under the lantern
    { geometry: new THREE.TorusGeometry(0.16, 0.02, 5, 12, P), matrix: m4(0.16, 3.85, 0, 0, 0, P / 2) },
    { geometry: new THREE.TorusGeometry(0.16, 0.02, 5, 12, P), matrix: m4(-0.16, 3.85, 0, 0, P, P / 2) },
    { geometry: new THREE.CylinderGeometry(0.24, 0.16, 0.08, 4), matrix: m4(0, 4.02, 0, 0, P / 4) },
    ...[0, 1, 2, 3].map((i) => ({
      geometry: new THREE.BoxGeometry(0.035, 0.58, 0.035),
      matrix: m4(Math.cos((i * P) / 2 + P / 4) * 0.21, 4.33, Math.sin((i * P) / 2 + P / 4) * 0.21),
    })),
    { geometry: new THREE.ConeGeometry(0.36, 0.32, 4), matrix: m4(0, 4.78, 0, 0, P / 4) },
    { geometry: new THREE.SphereGeometry(0.06, 8, 6), matrix: m4(0, 5.02, 0) },
  ]);
  const glass = mergeParts([{ geometry: new THREE.CylinderGeometry(0.22, 0.16, 0.56, 4, 1), matrix: m4(0, 4.33, 0, 0, P / 4) }]);
  const snow = mergeParts([
    { geometry: new THREE.SphereGeometry(0.27, 10, 6), matrix: m4(0, 4.84, 0, 0, 0, 0, 1, 0.32, 1) },
    { geometry: new THREE.SphereGeometry(0.28, 10, 6), matrix: m4(0, 0.25, 0, 0, 0, 0, 1, 0.22, 1) },
  ]);
  return { iron, glass, snow };
}

function lanternGeometries() {
  const frame = mergeParts([
    { geometry: new THREE.BoxGeometry(0.3, 0.04, 0.3), matrix: m4(0, 0.02, 0) },
    ...[0, 1, 2, 3].map((i) => ({
      geometry: new THREE.BoxGeometry(0.03, 0.34, 0.03),
      matrix: m4(i < 2 ? -0.13 : 0.13, 0.21, i % 2 ? -0.13 : 0.13),
    })),
    { geometry: new THREE.ConeGeometry(0.25, 0.18, 4), matrix: m4(0, 0.47, 0, 0, P / 4) },
    { geometry: new THREE.TorusGeometry(0.06, 0.012, 5, 12), matrix: m4(0, 0.6, 0) },
  ]);
  const glass = mergeParts([{ geometry: new THREE.BoxGeometry(0.22, 0.3, 0.22), matrix: m4(0, 0.2, 0) }]);
  const snow = mergeParts([{ geometry: new THREE.SphereGeometry(0.17, 8, 5), matrix: m4(0, 0.52, 0, 0, 0, 0, 1, 0.3, 1) }]);
  return { frame, glass, snow };
}

function benchGeometries() {
  const iron = mergeParts(
    [-0.8, 0.8].flatMap((x) => [
      { geometry: new THREE.BoxGeometry(0.06, 0.45, 0.06), matrix: m4(x, 0.225, 0.18) },
      { geometry: new THREE.BoxGeometry(0.06, 0.9, 0.06), matrix: m4(x, 0.45, -0.2, -0.12) },
      { geometry: new THREE.BoxGeometry(0.06, 0.05, 0.5), matrix: m4(x, 0.62, 0.0) },
      { geometry: new THREE.BoxGeometry(0.06, 0.2, 0.05), matrix: m4(x, 0.52, 0.2) },
      { geometry: new THREE.BoxGeometry(0.05, 0.05, 0.42), matrix: m4(x, 0.42, 0) },
    ])
  );
  const wood = mergeParts([
    ...[-0.14, 0, 0.14].map((z) => ({ geometry: box(1.9, 0.045, 0.12, 1), matrix: m4(0, 0.46, z) })),
    ...[0.66, 0.84].map((y, i) => ({ geometry: box(1.9, 0.12, 0.035, 1), matrix: m4(0, y, -0.22 - i * 0.025, -0.12) })),
  ]);
  const snow = mergeParts([
    { geometry: roundedBox(1.75, 0.09, 0.36, 0.04), matrix: m4(0, 0.52, 0) },
    { geometry: roundedBox(1.8, 0.07, 0.08, 0.03), matrix: m4(0, 0.93, -0.25, -0.12) },
  ]);
  return { iron, wood, snow };
}

function presentGeometries() {
  const body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const ribbon = mergeParts([
    { geometry: new THREE.BoxGeometry(1.015, 1.015, 0.16), matrix: m4(0, 0.5, 0) },
    { geometry: new THREE.BoxGeometry(0.16, 1.015, 1.015), matrix: m4(0, 0.5, 0) },
    { geometry: new THREE.TorusGeometry(0.17, 0.05, 6, 14), matrix: m4(-0.15, 1.1, 0, 0, 0, 0.5, 1, 0.8, 1) },
    { geometry: new THREE.TorusGeometry(0.17, 0.05, 6, 14), matrix: m4(0.15, 1.1, 0, 0, 0, -0.5, 1, 0.8, 1) },
    { geometry: new THREE.SphereGeometry(0.07, 8, 6), matrix: m4(0, 1.03, 0) },
  ]);
  return { body, ribbon };
}

function wreathGeometries() {
  const ring = new THREE.TorusGeometry(0.4, 0.13, 10, 32);
  ring.scale(1, 1, 0.8);
  const berriesParts = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * P * 2 + (i % 2) * 0.13;
    const r = 0.4 + (i % 3 === 0 ? 0.07 : -0.05);
    berriesParts.push({ geometry: new THREE.SphereGeometry(0.035, 6, 5), matrix: m4(Math.cos(a) * r, Math.sin(a) * r, 0.11) });
  }
  const berries = mergeParts(berriesParts);
  const bow = mergeParts([
    { geometry: new THREE.TorusGeometry(0.12, 0.04, 6, 12), matrix: m4(-0.13, -0.38, 0.12, 0, 0, 0.3, 1, 0.65, 1) },
    { geometry: new THREE.TorusGeometry(0.12, 0.04, 6, 12), matrix: m4(0.13, -0.38, 0.12, 0, 0, -0.3, 1, 0.65, 1) },
    { geometry: new THREE.BoxGeometry(0.07, 0.3, 0.02), matrix: m4(-0.06, -0.55, 0.12, 0, 0, -0.25) },
    { geometry: new THREE.BoxGeometry(0.07, 0.3, 0.02), matrix: m4(0.06, -0.55, 0.12, 0, 0, 0.25) },
    { geometry: new THREE.SphereGeometry(0.05, 8, 6), matrix: m4(0, -0.38, 0.13) },
  ]);
  return { ring, berries, bow };
}

function candyCaneGeometry() {
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(0, (i / 10) * 1.05, 0));
  for (let i = 1; i <= 16; i++) {
    const a = P - (i / 16) * P;
    pts.push(new THREE.Vector3(0.24 + Math.cos(a) * 0.24, 1.05 + Math.sin(a) * 0.24, 0));
  }
  pts.push(new THREE.Vector3(0.48, 0.92, 0));
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 80, 0.055, 10, false);
}

export function createProps(M) {
  const lamp = lampGeometries();
  const lantern = lanternGeometries();
  const bench = benchGeometries();
  const present = presentGeometries();
  const wreath = wreathGeometries();
  const candy = M.candy.map;
  candy.repeat.set(9, 1);

  const icicle = new THREE.ConeGeometry(0.05, 1, 5).rotateX(P).translate(0, -0.5, 0);

  return {
    lamps: new PropInstancer('StreetLamps', [
      { geometry: lamp.iron, material: M.iron },
      { geometry: lamp.glass, material: M.lampGlass, castShadow: false },
      { geometry: lamp.snow, material: M.snow },
    ]),
    lanterns: new PropInstancer('Lanterns', [
      { geometry: lantern.frame, material: M.iron },
      { geometry: lantern.glass, material: M.lampGlass, castShadow: false },
      { geometry: lantern.snow, material: M.snow },
    ]),
    benches: new PropInstancer('Benches', [
      { geometry: bench.iron, material: M.iron },
      { geometry: bench.wood, material: M.woodHoney },
      { geometry: bench.snow, material: M.snow },
    ]),
    presents: new PropInstancer('Presents', [
      { geometry: present.body, material: M.present, colorKey: 'color' },
      { geometry: present.ribbon, material: M.presentRibbon, colorKey: 'color2' },
    ]),
    wreaths: new PropInstancer('Wreaths', [
      { geometry: wreath.ring, material: M.needles },
      { geometry: wreath.berries, material: M.berry, castShadow: false },
      { geometry: wreath.bow, material: M.ribbon },
    ]),
    candyCanes: new PropInstancer('CandyCanes', [{ geometry: candyCaneGeometry(), material: M.candy }]),
    icicles: new PropInstancer('Icicles', [{ geometry: icicle, material: M.ice, castShadow: false }], { castShadow: false }),
  };
}

const PRESENT_COLORS = [
  ['#b3172a', '#f3d27a'],
  ['#1e5a3c', '#e9e2d0'],
  ['#e9e4d8', '#b3172a'],
  ['#21407a', '#e2c06a'],
  ['#d7a63c', '#8e1424'],
  ['#6b1f4f', '#f2e7c9'],
  ['#c9473a', '#ffffff'],
  ['#2c6a5a', '#d84a3a'],
];

// Scatter a pile of wrapped presents around (x, z).
export function addPresentPile(props, rng, x, y, z, { count = 6, spread = 1.2, scale = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    const [c1, c2] = rng.pick(PRESENT_COLORS);
    const w = rng.float(0.35, 0.8) * scale;
    const h = rng.float(0.3, 0.75) * scale;
    const d = rng.float(0.35, 0.75) * scale;
    const a = rng.float(0, Math.PI * 2);
    const r = Math.sqrt(rng.next()) * spread;
    props.presents.add(m4(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, rng.float(0, Math.PI), 0, w, h, d), c1, c2);
    // sometimes stack a small one on top
    if (rng.chance(0.3)) {
      const [s1, s2] = rng.pick(PRESENT_COLORS);
      const s = Math.min(w, d) * rng.float(0.45, 0.7);
      props.presents.add(m4(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, 0, rng.float(0, Math.PI), 0, s, s * rng.float(0.7, 1.2), s), s1, s2);
    }
  }
}
