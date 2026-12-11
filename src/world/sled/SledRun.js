// The toboggan run: a groomed run carved down the forested hillside to the north-west of the
// village, from a start platform on the hilltop behind the café down to an outrun at the edge of
// the clearing. Everything about its shape lives here, as plain functions, so the ground, the
// forest, the walkable map, the scenery and the ride all agree:
//
//   s   metres along the run from the start (downhill +)
//   d   metres across it, + to the rider's right looking down the hill (the west side)
//
// The natural slope rises about 11 m over 65 m. The run keeps those two end heights but replaces
// the bumpy natural ground between them with a smooth, rider-friendly
// profile: a short flat start, a quick steepening to about 19 degrees a third of the way down,
// then a long easing into a flat outrun. Across it: a slightly dished bed 5.2 m wide, rounded
// snowbanks either side, and beyond them the ground blending back into the hillside.
import * as THREE from 'three';

// centreline keys, top to bottom (x, z): from the hilltop north-west of the café, down past the
// house behind it to the edge of the clearing; seen from the village overview it rises above the
// café, left of the grand tree. The upper keys are pushed sideways (to the rider's right, then
// back), so the run swings out round the hillside and back into the outrun instead of running
// straight like a runway (tightest bend about 18 m); the top and the last three keys stay put, so
// the pavilion, the outrun and the path from the village don't move.
const STRAIGHT = [
  [-76.0, -104.0],
  [-66.0, -94.5],
  [-56.5, -85.0],
  [-47.5, -76.0],
  [-40.5, -68.5],
  [-35.5, -62.8],
  [-32.0, -58.0],
];
const BEND = [0, 3, 5, 2.5, 0, 0, 0]; // metres to the rider's right at each key
const KEYS = STRAIGHT.map(([x, z], i) => {
  const a = STRAIGHT[Math.max(0, i - 1)];
  const b = STRAIGHT[Math.min(STRAIGHT.length - 1, i + 1)];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tx = (b[0] - a[0]) / len;
  const tz = (b[1] - a[1]) / len;
  return [x - tz * BEND[i], z + tx * BEND[i]];
});

export const RUN = {
  bed: 2.6, // half-width of the groomed bed
  bank: 2.0, // width of each snowbank, outside the bed
  bankHeight: 0.62,
  blend: 9.5, // beyond the banks, the ground eases back into the hillside over this
  platform: 5.5, // flat start
  slopeEnd: 54, // where the outrun begins
  length: 0, // filled below
  top: 10.6, // start height (about the hilltop's own height there)
  bottom: 0.3, // outrun height
};

// --- the centreline, sampled every 0.5 m --------------------------------------------------------
const STEP = 0.5;
const PTS = (() => {
  const dense = [];
  for (let i = 0; i < KEYS.length - 1; i++) {
    const p0 = KEYS[Math.max(0, i - 1)];
    const p1 = KEYS[i];
    const p2 = KEYS[i + 1];
    const p3 = KEYS[Math.min(KEYS.length - 1, i + 2)];
    const n = 60;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, e) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(KEYS[KEYS.length - 1]);
  // resample at even arc length
  const out = [dense[0]];
  let acc = 0;
  let next = STEP;
  for (let i = 1; i < dense.length; i++) {
    const [ax, az] = dense[i - 1];
    const [bx, bz] = dense[i];
    const seg = Math.hypot(bx - ax, bz - az);
    while (acc + seg >= next) {
      const k = (next - acc) / seg;
      out.push([ax + (bx - ax) * k, az + (bz - az) * k]);
      next += STEP;
    }
    acc += seg;
  }
  RUN.length = (out.length - 1) * STEP;
  return out;
})();

/** Point on the centreline at s (extended straight past either end). */
export function runPoint(s, out = new THREE.Vector2()) {
  const n = PTS.length - 1;
  if (s <= 0) {
    const t = runTangent(0);
    return out.set(PTS[0][0] + t.x * s, PTS[0][1] + t.y * s);
  }
  if (s >= RUN.length) {
    const t = runTangent(RUN.length);
    return out.set(PTS[n][0] + t.x * (s - RUN.length), PTS[n][1] + t.y * (s - RUN.length));
  }
  const f = s / STEP;
  const i = Math.floor(f);
  const k = f - i;
  return out.set(PTS[i][0] + (PTS[i + 1][0] - PTS[i][0]) * k, PTS[i][1] + (PTS[i + 1][1] - PTS[i][1]) * k);
}

/** Unit direction down the run at s (x, z in a Vector2). */
export function runTangent(s, out = new THREE.Vector2()) {
  const n = PTS.length - 1;
  const i = THREE.MathUtils.clamp(Math.round(s / STEP), 1, n - 1);
  return out.set(PTS[i + 1][0] - PTS[i - 1][0], PTS[i + 1][1] - PTS[i - 1][1]).normalize();
}

/** How fast the run turns at s, in radians per metre: + when it bends toward the rider's left
 *  (the heading atan2(x, z) growing), so the outside of the bend is then + d. */
export function runCurvature(s) {
  const a = runTangent(s - 1, _k1);
  const b = runTangent(s + 1, _k2);
  return Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y) / -2;
}
const _k1 = new THREE.Vector2();
const _k2 = new THREE.Vector2();

/** The rider's right at s (x, z): + d. */
export function runRight(s, out = new THREE.Vector2()) {
  const t = runTangent(s, out);
  return out.set(-t.y, t.x);
}

/** World (x, z) for run coordinates (s, d). */
export function runToWorld(s, d, out = new THREE.Vector3()) {
  const p = runPoint(s, _a);
  const r = runRight(s, _b);
  return out.set(p.x + r.x * d, 0, p.y + r.y * d);
}
const _a = new THREE.Vector2();
const _b = new THREE.Vector2();

// a box round everything the run touches, for a quick "nowhere near" answer
const BOX = (() => {
  const m = RUN.bed + RUN.bank + RUN.blend + 10;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const [x, z] of PTS) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  return { x0: x0 - m, x1: x1 + m, z0: z0 - m, z1: z1 + m };
})();

/** Run coordinates of a world point: { s, d } (s may run past either end), or null when it is
 *  nowhere near the run. */
export function runCoords(x, z, out = { s: 0, d: 0 }) {
  if (x < BOX.x0 || x > BOX.x1 || z < BOX.z0 || z > BOX.z1) return null;
  let best = Infinity;
  let bi = 0;
  let bk = 0;
  const n = PTS.length - 1;
  for (let i = 0; i < n; i++) {
    const [ax, az] = PTS[i];
    const dx = PTS[i + 1][0] - ax;
    const dz = PTS[i + 1][1] - az;
    const k = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const ex = x - ax - dx * k;
    const ez = z - az - dz * k;
    const dd = ex * ex + ez * ez;
    if (dd < best) {
      best = dd;
      bi = i;
      bk = k;
    }
  }
  let s = (bi + bk) * STEP;
  // past an end: measure along the extended line instead
  const t = runTangent(s, _a);
  const p = runPoint(s, _b);
  let along = (x - p.x) * t.x + (z - p.y) * t.y;
  if ((bi === 0 && bk === 0 && along < 0) || (bi === n - 1 && bk === 1 && along > 0)) s += along;
  else along = 0;
  const q = runPoint(s, _b);
  const r = runRight(s, _a);
  out.s = s;
  out.d = (x - q.x) * r.x + (z - q.y) * r.y;
  return out;
}

// --- the shape ----------------------------------------------------------------------------------------
const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Height of the run's centreline at s: flat start, steepest a third of the way, easing out. */
export function runProfile(s) {
  const { platform, slopeEnd, top, bottom } = RUN;
  if (s <= platform) return top;
  if (s >= slopeEnd) return bottom;
  const t = (s - platform) / (slopeEnd - platform);
  // slope proportional to t(1-t)^2: zero at both ends, steepest at t = 1/3
  const G = 6 * t * t - 8 * t * t * t + 3 * t * t * t * t;
  return top + (bottom - top) * G;
}

/** Slope of the profile (dh/ds, negative going down). */
export function runSlope(s) {
  return (runProfile(s + 0.25) - runProfile(s - 0.25)) / 0.5;
}

/** The groomed surface across the run (no blending): the dished bed, the banks. */
export function runSurface(s, d) {
  const { bed, bank, bankHeight, platform, slopeEnd } = RUN;
  const a = Math.abs(d);
  let h = runProfile(s);
  // banks grow in just after the start, and stand all the way to the end of the outrun
  const banks = smooth(platform - 2.5, platform + 3, s);
  if (a < bed) {
    // a slight dish keeps the sled to the middle
    h -= 0.09 * (1 - (a / bed) ** 2) * banks;
    // soft moguls on the slope: something for the sled to bob over
    const slope = smooth(platform + 4, platform + 10, s) * (1 - smooth(slopeEnd - 6, slopeEnd + 2, s));
    h += slope * (0.045 * Math.sin(s * 0.92 + 1.3) * Math.sin(s * 0.31) + 0.02 * Math.sin(s * 2.1 + d * 0.9));
  } else if (a < bed + bank) {
    const u = (a - bed) / bank;
    // a rounded snowbank: steep on the inside, a long soft back
    const mound = Math.sin(Math.PI * Math.pow(u, 0.72)) ** 1.4;
    // a gentle swell along the run (no diagonal ripple across the bank: that read as dunes)
    h += bankHeight * mound * banks * (0.94 + 0.06 * Math.sin(s * 0.23));
  }
  return h;
}

/** How much the run decides the ground here (1 on the run and its banks, easing to 0 in the
 *  hillside, and past either end). */
export function runMask(s, d) {
  const { bed, bank, blend, length } = RUN;
  const across = 1 - smooth(bed + bank, bed + bank + blend, Math.abs(d));
  const along = smooth(-9, -2, s) * (1 - smooth(length + 1, length + 9, s));
  return across * along;
}

/** The ground with the run cut into it: `natural` is the hillside's own height at (x, z). */
export function withRun(x, z, natural) {
  const c = runCoords(x, z, _c);
  if (!c) return natural;
  const m = runMask(c.s, c.d);
  if (m <= 0) return natural;
  // past the ends the run's own surface continues level: the start platform and the outrun
  return natural + (runSurface(c.s, c.d) - natural) * m;
}
const _c = { s: 0, d: 0 };

/** Inside the glade round the run, where the forest is cleared: open snow out to 12.5 m either
 *  side of the run (the footpaths beside it end at 10 m), then thinning to the forest's edge at
 *  20 m, so the run winds down through the trees rather than across an open field (a fixed hash of
 *  the spot decides which trees go, so the forest's own layout is untouched everywhere else). */
export function inRunCorridor(x, z) {
  const c = runCoords(x, z, _c);
  if (!c) return false;
  const a = Math.abs(c.d);
  if (c.s < -18 || c.s > RUN.length + 10 || a > 20) return false;
  // round the ends off
  const ends = Math.max(0, -3 - c.s, c.s - RUN.length - 2);
  const r = Math.hypot(a, ends);
  if (r < 12.5) return true;
  if (r > 20) return false;
  const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
  return h < 1 - (r - 12.5) / 7.5;
}

/** Where people may walk round the run: the run, its banks and the hillside paths beside it. */
export function runWalkable(x, z) {
  const c = runCoords(x, z, _c);
  if (!c) return false;
  return c.s > -9 && c.s < RUN.length + 5 && Math.abs(c.d) < RUN.bed + RUN.bank + 5.5;
}

/** How far the village's coarse ground mesh tucks under the run's own finer surface (0..1); the
 *  run's surface reaches a little past where this ends, and wins where both meet. */
export function runCover(x, z) {
  const c = runCoords(x, z, _c);
  if (!c) return 0;
  const across = 1 - smooth(12.5, 15.5, Math.abs(c.d));
  const along = smooth(-11, -8, c.s) * (1 - smooth(RUN.length + 8, RUN.length + 11, c.s));
  return across * along;
}
