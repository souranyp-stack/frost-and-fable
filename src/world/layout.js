// The village plan. Every component reads positions from here so the ground paths,
// buildings, lamps and forest clearings always agree. Units are metres; +z points
// toward the opening camera (south), the rink sits at the origin.
import * as THREE from 'three';

export const RINK = {
  a: 17, // half length (x)
  b: 10.5, // half width (z)
  n: 2.5, // superellipse exponent: 2 = ellipse, higher = squarer oval
  iceY: 0.14,
  entranceAngle: Math.PI / 2, // south side (+z)
  entranceHalfWidth: 1.9, // metres either side of the entrance centre
};

// Point on the rink outline at parameter theta, pushed outward by `offset` metres.
export function rinkPoint(theta, offset = 0, target = new THREE.Vector3()) {
  const { a, b, n } = RINK;
  const e = 2 / n;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const x = a * Math.sign(c) * Math.pow(Math.abs(c), e);
  const z = b * Math.sign(s) * Math.pow(Math.abs(s), e);
  if (offset === 0) return target.set(x, 0, z);
  const nrm = rinkNormal(theta);
  return target.set(x + nrm.x * offset, 0, z + nrm.z * offset);
}

export function rinkNormal(theta) {
  const d = 1e-3;
  const p0 = rinkPoint(theta - d);
  const p1 = rinkPoint(theta + d);
  const tx = p1.x - p0.x;
  const tz = p1.z - p0.z;
  const len = Math.hypot(tx, tz) || 1;
  return new THREE.Vector3(tz / len, 0, -tx / len);
}

// Arc-length-uniform samples around the outline (theta values).
export function rinkThetas(count, from = 0, to = Math.PI * 2) {
  const N = 2048;
  const lens = [0];
  let prev = rinkPoint(from);
  for (let i = 1; i <= N; i++) {
    const p = rinkPoint(from + ((to - from) * i) / N);
    lens.push(lens[i - 1] + p.distanceTo(prev));
    prev = p;
  }
  const total = lens[N];
  const out = [];
  let j = 0;
  const closed = Math.abs(to - from - Math.PI * 2) < 1e-6;
  const steps = closed ? count : count - 1;
  for (let k = 0; k < count; k++) {
    const target = (total * k) / steps;
    while (j < N && lens[j + 1] < target) j++;
    const f = (target - lens[j]) / Math.max(1e-6, lens[j + 1] - lens[j]);
    out.push(from + ((to - from) * (j + f)) / N);
  }
  return { thetas: out, length: total };
}

// Angular half-width of the entrance gap in theta-space.
export function entranceThetaHalf(offset = 0) {
  // theta near pi/2: x ≈ a * cos^(2/n) — solve x = halfWidth numerically
  const target = RINK.entranceHalfWidth;
  let lo = 0;
  let hi = 0.8;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const x = Math.abs(rinkPoint(Math.PI / 2 - mid, offset).x);
    if (x < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const WALKWAY = { inner: 3.2, outer: 8.2 }; // offsets from the ice edge

export const BIG_TREE = { x: 0, z: -25, height: 16.5, radius: 5.4 };

export const FIRE_PLAZA = { x: 26, z: 19, radius: 6.8 };

// Buildings face the rink unless `face` (radians) is given. type picks the builder.
export const BUILDINGS = [
  { id: 'cafe', type: 'cafe', x: -20, z: -29 },
  { id: 'gift', type: 'gift', x: 20, z: -29 },
  { id: 'bakery', type: 'bakery', x: -37, z: -4 },
  { id: 'ornaments', type: 'cabin', x: 37, z: -4, sign: 'Ornaments', sub: 'candles & baubles', icon: 'star' },
  { id: 'cider', type: 'stall', x: -33, z: 17, sign: 'Mulled Cider', icon: 'mug', color: '#7a2a20' },
  { id: 'chestnut', type: 'stall', x: -21, z: 27, sign: 'Chestnuts', icon: 'flake', color: '#2d4f3a' },
  { id: 'toys', type: 'stall', x: 41, z: 30, sign: 'Wooden Toys', icon: 'gift', color: '#2c3f6b', faceTo: [26, 19] },
  // background homes give the village depth
  { id: 'h1', type: 'house', x: -45, z: -31, seed: 1 },
  { id: 'h2', type: 'house', x: -8, z: -47, seed: 2 },
  { id: 'h3', type: 'house', x: 12, z: -48, seed: 3 },
  { id: 'h4', type: 'house', x: 46, z: -29, seed: 4 },
  { id: 'h5', type: 'house', x: -53, z: 6, seed: 5 },
  { id: 'h6', type: 'house', x: 54, z: 8, seed: 6 },
  { id: 'h7', type: 'house', x: -31, z: -46, seed: 7 },
  { id: 'h8', type: 'house', x: 33, z: -46, seed: 8 },
];

export function buildingFacing(b) {
  if (b.face !== undefined) return b.face;
  const [tx, tz] = b.faceTo || [0, 0];
  return Math.atan2(tx - b.x, tz - b.z);
}

// The village clearing; the forest starts outside this ellipse.
export const CLEARING = { rx: 64, rz: 60 };

export function insideClearing(x, z, margin = 0) {
  const ex = x / (CLEARING.rx + margin);
  const ez = z / (CLEARING.rz + margin);
  return ex * ex + ez * ez < 1;
}

// Main avenue from the south into the rink entrance.
export const AVENUE = { x: 0, zFrom: 13, zTo: 95, width: 4.6 };

export const GROUND_SPAN = 180; // painted ground texture covers [-90, 90]

// A lantern-lit trail looping through the western forest, from the edge of the clearing by the
// cider stall out into the pines and back in behind the north-west houses.
const TRAIL_KEYS = [
  [-57, 22],
  [-66, 31],
  [-77, 27],
  [-84, 12],
  [-85, -5],
  [-80, -22],
  [-69, -35],
  [-56, -41],
  [-47, -40],
];
// Catmull-Rom through the keys, about every 1.5 m, so the painted path, the tree clearing and
// the walkable corridor all follow the same smooth curve
export const FOREST_TRAIL = (() => {
  const out = [];
  const P = TRAIL_KEYS;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(P.length - 1, i + 2)];
    const steps = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.5);
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(P[P.length - 1]);
  return out;
})();

export function distanceToPolyline(x, z, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
