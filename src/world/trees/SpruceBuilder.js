// Conifers built the way real ones grow: a trunk, whorls of branches (and the smaller ones in
// between), each branch a curve that leaves the trunk, bends under its own weight and the snow,
// and turns up at the tip. Twig cards (NeedleAtlas) are laid along every branch, fanned out to the
// sides, and on spruces some hang below as curtains; snow lies on top of the branches as long,
// lumpy pillows. The same skeleton gives every level of detail:
//   LOD 0: all the cards, folded for depth, woody branches, full snow pillows (near the paths)
//   LOD 1: about a third of the cards, larger and flat, simpler snow (middle distance)
// Lighting: card normals lean outward from the trunk so the crown shades like a soft volume, and
// vertex colour carries the ambient occlusion (dark inside and low down, bright at the tips).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RNG, noise2 } from '../../utils/random.js';
import { CELL, cellUV } from './NeedleAtlas.js';

const UP = new THREE.Vector3(0, 1, 0);

/** The species and growth forms of the forest. */
export const SPECIES = {
  norway: { label: 'Norway spruce', kind: 'spruce', seed: 101, height: 13, radius: 3.2, crownBase: 0.05, whorls: 22, perWhorl: [5, 7], inter: 2, angle: -6, droop: 0.3, tipUp: 0.2, hang: 0.45, snow: 0.75, asym: 0.12, gaps: 0.06, profile: 1.0, trunk: 0.26, tint: [0.9, 1.0, 0.9] },
  young: { label: 'Young spruce', kind: 'spruce', seed: 202, height: 6.5, radius: 2.4, crownBase: 0.02, whorls: 15, perWhorl: [5, 6], inter: 2, angle: 6, droop: 0.12, tipUp: 0.12, hang: 0.08, snow: 0.85, asym: 0.08, gaps: 0.02, profile: 0.95, trunk: 0.14, tint: [0.95, 1.04, 0.92] },
  balsam: { label: 'Balsam fir', kind: 'fir', seed: 303, height: 11.5, radius: 2.15, crownBase: 0.06, whorls: 20, perWhorl: [4, 5], inter: 1, angle: 14, droop: 0.1, tipUp: 0.22, hang: 0, snow: 0.6, asym: 0.1, gaps: 0.04, profile: 1.1, trunk: 0.2, tint: [0.82, 0.95, 1.0] },
  old: { label: 'Old spruce', kind: 'spruce', seed: 404, height: 16, radius: 4.1, crownBase: 0.14, whorls: 24, perWhorl: [5, 8], inter: 2, angle: -16, droop: 0.42, tipUp: 0.24, hang: 0.6, snow: 0.9, asym: 0.35, gaps: 0.16, profile: 0.9, trunk: 0.38, tint: [0.84, 0.94, 0.86] },
  subalpine: { label: 'Subalpine fir', kind: 'fir', seed: 505, height: 11, radius: 1.45, crownBase: 0.04, whorls: 21, perWhorl: [4, 5], inter: 1, angle: -18, droop: 0.32, tipUp: 0.1, hang: 0, snow: 1.0, asym: 0.15, gaps: 0.05, profile: 1.25, trunk: 0.17, tint: [0.86, 0.97, 1.0], heavy: true },
  sapling: { label: 'Spruce sapling', kind: 'spruce', seed: 606, height: 3.3, radius: 1.4, crownBase: 0.03, whorls: 10, perWhorl: [4, 6], inter: 1, angle: 4, droop: 0.15, tipUp: 0.1, hang: 0.05, snow: 0.95, asym: 0.1, gaps: 0.03, profile: 1.0, trunk: 0.07, tint: [0.98, 1.05, 0.94] },
};

// --- the skeleton -------------------------------------------------------------------------------------
function skeleton(sp) {
  const rng = new RNG(sp.seed);
  const H = sp.height;
  const y0 = H * sp.crownBase;
  const y1 = H * 0.95;
  const asymDir = rng.float(0, Math.PI * 2);
  const branches = [];
  const crownR = (f) => sp.radius * Math.pow(Math.max(0, 1 - f), sp.profile) * (0.88 + 0.12 * Math.sin(f * 23 + sp.seed));
  const add = (y, az, scale, order) => {
    const f = (y - y0) / (y1 - y0);
    const L = crownR(f) * scale * rng.float(0.78, 1.12) * (1 + sp.asym * Math.cos(az - asymDir));
    if (L < 0.12) return;
    const angle = THREE.MathUtils.degToRad(sp.angle + rng.float(-6, 6) - (1 - f) * 6);
    // more weight (and snow) bends the long low branches further
    const droop = sp.droop * (0.5 + Math.min(1.6, L / 2.2)) * rng.float(0.8, 1.2);
    const tipUp = sp.tipUp * rng.float(0.6, 1.3) * (0.6 + f);
    const side = rng.float(-0.08, 0.08);
    const K = 7;
    const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    const pts = [];
    const tr = sp.trunk * (1 - f * 0.85) * 0.8;
    for (let k = 0; k < K; k++) {
      const s = k / (K - 1);
      const h = tr + L * s * Math.cos(angle);
      const dy = L * (Math.sin(angle) * s - droop * s * s + tipUp * s * s * s);
      pts.push(dir.clone().multiplyScalar(h).addScaledVector(perp, L * side * Math.sin(Math.PI * s)).setY(y + dy));
    }
    branches.push({ y, az, L, f, pts, order, snow: rng.chance(0.45 + 0.55 * sp.snow), rng: rng.float(0, 1) });
  };
  for (let w = 0; w < sp.whorls; w++) {
    const fw = w / (sp.whorls - 1);
    // whorls close up toward the top
    const y = y0 + (y1 - y0) * (1 - Math.pow(1 - fw, 1.15)) + rng.float(-0.06, 0.06);
    const n = rng.int(sp.perWhorl[0], sp.perWhorl[1]);
    const phase = rng.float(0, Math.PI * 2);
    for (let j = 0; j < n; j++) {
      if (rng.chance(sp.gaps * (1.4 - fw))) continue;
      add(y, phase + (j / n) * Math.PI * 2 + rng.float(-0.3, 0.3), 1, 0);
    }
    // smaller branches between the whorls
    if (w < sp.whorls - 2) {
      const yn = y0 + (y1 - y0) * (1 - Math.pow(1 - (w + 0.5) / (sp.whorls - 1), 1.15));
      for (let j = 0; j < sp.inter; j++) add(yn + rng.float(-0.05, 0.05), rng.float(0, Math.PI * 2), 0.62, 1);
    }
  }
  return { sp, H, y0, y1, branches, rng };
}

function pointAt(pts, s) {
  const x = s * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(x));
  return pts[i].clone().lerp(pts[i + 1], x - i);
}
function tangentAt(pts, s) {
  const x = s * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(x));
  return pts[i + 1].clone().sub(pts[i]).normalize();
}

// --- mesh assembly --------------------------------------------------------------------------------------
class Builder {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.c = [];
    this.f = [];
    this.i = [];
  }
  v(pos, nrm, u, v, col, fol) {
    this.p.push(pos.x, pos.y, pos.z);
    this.n.push(nrm.x, nrm.y, nrm.z);
    this.uv.push(u, v);
    this.c.push(col[0], col[1], col[2]);
    this.f.push(fol);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  geometry(computeNormals = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('foliage', new THREE.Float32BufferAttribute(this.f, 1));
    g.setIndex(this.i);
    if (computeNormals) g.computeVertexNormals();
    return g;
  }
}

/** A twig card: base at `base`, running along `fwd`, folded up along its centre line. */
function card(b, base, fwd, len, wid, cell, ao, tint, { fold = 0.12, droop = 0.08, roll = 0, flat = false, normalBend = 0.62 } = {}) {
  const t = fwd.clone().normalize();
  let r = new THREE.Vector3().crossVectors(t, UP);
  if (r.lengthSq() < 1e-4) r.set(1, 0, 0);
  r.normalize().applyAxisAngle(t, roll);
  let nrm = new THREE.Vector3().crossVectors(r, t).normalize();
  if (nrm.y < 0) {
    nrm.negate();
    r.negate();
  }
  const uv = cellUV(cell);
  const tip = base.clone().addScaledVector(t, len).addScaledVector(nrm, -len * droop);
  const mid = base.clone().addScaledVector(t, len * 0.5);
  const radial = (p) => new THREE.Vector3(p.x, Math.hypot(p.x, p.z) * 0.45 + 0.12, p.z).normalize();
  const bent = (p) => nrm.clone().multiplyScalar(1 - normalBend).addScaledVector(radial(p), normalBend).normalize();
  const col = [ao * tint[0], ao * tint[1], ao * tint[2]];
  const colIn = [ao * 0.8 * tint[0], ao * 0.8 * tint[1], ao * 0.8 * tint[2]];
  const nm = bent(mid);
  const hw = wid / 2;
  if (flat) {
    const a = b.v(base.clone().addScaledVector(r, -hw), nm, uv.u0, uv.v0, colIn, 1);
    const c = b.v(base.clone().addScaledVector(r, hw), nm, uv.u1, uv.v0, colIn, 1);
    const d = b.v(tip.clone().addScaledVector(r, -hw), nm, uv.u0, uv.v1, col, 1);
    const e = b.v(tip.clone().addScaledVector(r, hw), nm, uv.u1, uv.v1, col, 1);
    b.tri(a, c, d);
    b.tri(c, e, d);
    return;
  }
  const lift = nrm.clone().multiplyScalar(wid * fold);
  const um = (uv.u0 + uv.u1) / 2;
  const bl = b.v(base.clone().addScaledVector(r, -hw), nm, uv.u0, uv.v0, colIn, 1);
  const bc = b.v(base.clone().add(lift), nm, um, uv.v0, colIn, 1);
  const br = b.v(base.clone().addScaledVector(r, hw), nm, uv.u1, uv.v0, colIn, 1);
  const tl = b.v(tip.clone().addScaledVector(r, -hw), nm, uv.u0, uv.v1, col, 1);
  const tc = b.v(tip.clone().add(lift), nm, um, uv.v1, col, 1);
  const tr = b.v(tip.clone().addScaledVector(r, hw), nm, uv.u1, uv.v1, col, 1);
  b.tri(bl, bc, tl);
  b.tri(bc, tc, tl);
  b.tri(bc, br, tc);
  b.tri(br, tr, tc);
}

function tube(b, pts, r0, r1, sides, cell, col, { vRepeat = 1 } = {}) {
  const uv = cellUV(cell);
  const ring = [];
  for (let k = 0; k < pts.length; k++) {
    const s = k / (pts.length - 1);
    const t = (k < pts.length - 1 ? pts[k + 1].clone().sub(pts[k]) : pts[k].clone().sub(pts[k - 1])).normalize();
    let a = new THREE.Vector3().crossVectors(t, UP);
    if (a.lengthSq() < 1e-4) a.set(1, 0, 0);
    a.normalize();
    const c = new THREE.Vector3().crossVectors(a, t).normalize();
    const r = r0 + (r1 - r0) * s;
    const row = [];
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * Math.PI * 2;
      const n = a.clone().multiplyScalar(Math.cos(th)).addScaledVector(c, Math.sin(th));
      const v = uv.v0 + (uv.v1 - uv.v0) * ((s * vRepeat) % 1.0001);
      row.push(b.v(pts[k].clone().addScaledVector(n, r), n, uv.u0 + (uv.u1 - uv.u0) * (j / sides), v, col, 0));
    }
    ring.push(row);
  }
  for (let k = 0; k < ring.length - 1; k++) {
    for (let j = 0; j < sides; j++) {
      b.tri(ring[k][j], ring[k + 1][j], ring[k][j + 1]);
      b.tri(ring[k][j + 1], ring[k + 1][j], ring[k + 1][j + 1]);
    }
  }
}

function trunk(b, sk, sides, segs) {
  const { sp, H } = sk;
  const uv = cellUV(CELL.bark);
  const top = H * 0.8;
  const ringAt = (s) => {
    const y = -0.25 + (top + 0.25) * s;
    const flare = 1 + 0.55 * Math.exp(-Math.max(0, y) * 3.2); // root flare at the foot
    const r = Math.max(0.02, sp.trunk * (1 - s * 0.97)) * flare;
    const shade = 0.62 + 0.18 * Math.min(1, Math.max(0, y) / 2);
    const out = [];
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * Math.PI * 2;
      const bump = 1 + noise2(th * 2.1, y * 1.3) * 0.08;
      out.push({ p: new THREE.Vector3(Math.cos(th) * r * bump, y, Math.sin(th) * r * bump), n: new THREE.Vector3(Math.cos(th), 0.08, Math.sin(th)).normalize(), u: uv.u0 + (uv.u1 - uv.u0) * (j / sides), col: [shade, shade * 0.95, shade * 0.92] });
    }
    return out;
  };
  // each segment maps the bark cell once (the seams at the rings hide among the branches)
  for (let k = 0; k < segs; k++) {
    const lo = ringAt(k / segs).map((q) => b.v(q.p, q.n, q.u, uv.v0, q.col, 0));
    const hi = ringAt((k + 1) / segs).map((q) => b.v(q.p, q.n, q.u, uv.v1, q.col, 0));
    for (let j = 0; j < sides; j++) {
      b.tri(lo[j], hi[j], lo[j + 1]);
      b.tri(lo[j + 1], hi[j], hi[j + 1]);
    }
  }
}

/** Snow on top of a branch: one to three rounded lumps, the biggest near the trunk. */
function snowPillow(b, br, sk, { sections, cross, amount }) {
  const uv = cellUV(CELL.snow);
  const pts = br.pts;
  const n = 1 + (br.L > 1.4 ? 1 : 0) + (br.L > 2.6 ? 1 : 0);
  let s = 0.05 + 0.08 * br.rng;
  for (let lumpI = 0; lumpI < n; lumpI++) {
    const len = (0.3 + 0.25 * amount) * (1 - lumpI * 0.18) * (0.8 + 0.4 * ((br.rng * 7.3 + lumpI) % 1));
    const s0 = s;
    const s1 = Math.min(0.92, s + len);
    s = s1 + 0.06 + 0.08 * ((br.rng * 3.1 + lumpI) % 1);
    if (s1 - s0 < 0.08) break;
    const rows = [];
    for (let k = 0; k <= sections; k++) {
      const t = k / sections;
      const ss = s0 + (s1 - s0) * t;
      const c = pointAt(pts, ss);
      const tg = tangentAt(pts, ss);
      const r = new THREE.Vector3().crossVectors(tg, UP).normalize();
      const up = new THREE.Vector3().crossVectors(r, tg).normalize();
      const env = Math.pow(Math.sin(Math.PI * t), 0.7);
      const w = (sk.sp.pillow ?? 1) * (0.06 + 0.1 * Math.min(1, br.L / 2.6)) * (1 - 0.35 * ss) * (0.75 + 0.45 * amount) * env * (0.85 + 0.3 * noise2(br.az * 3 + lumpI, ss * 5));
      const h = w * (0.55 + 0.25 * amount);
      const lift = 0.045 + 0.02 * (1 - ss);
      const row = [];
      cross.forEach(([cx, cy], j) => {
        const jit = 1 + noise2(br.az * 7 + j + lumpI * 3, ss * 11 + br.y) * 0.22;
        const p = c.clone().addScaledVector(r, cx * w * jit).addScaledVector(up, lift + cy * h * jit - (cy === 0 ? 0.04 : 0));
        const col = cy === 0 ? [0.78, 0.83, 0.93] : cy < 0.8 ? [0.9, 0.93, 0.99] : [1, 1, 1];
        row.push(b.v(p, up, uv.u0 + (uv.u1 - uv.u0) * (j / (cross.length - 1)), uv.v0 + (uv.v1 - uv.v0) * t, col, 0));
      });
      rows.push(row);
    }
    for (let k = 0; k < rows.length - 1; k++) {
      for (let j = 0; j < cross.length - 1; j++) {
        b.tri(rows[k][j], rows[k][j + 1], rows[k + 1][j]);
        b.tri(rows[k][j + 1], rows[k + 1][j + 1], rows[k + 1][j]);
      }
    }
  }
}

/**
 * The snow at the foot of the tree: a "tree well" (shallow where the crown shelters the trunk)
 * ringed by a soft mound where the snow slides off the lowest branches.
 */
function treeWell(b, sk, near) {
  const { sp } = sk;
  const uv = cellUV(CELL.snow);
  const low = sk.branches.filter((br) => br.y < sk.H * 0.18);
  const reach = low.length ? low.reduce((a, br) => a + br.L, 0) / low.length : sp.radius * 0.5;
  const R = Math.max(sp.trunk * 3, Math.min(reach * 0.95, 3.2));
  const seg = near ? 18 : 9;
  // (radius as a fraction of R, height): the tree sits 0.15 m into the ground
  const prof = near
    ? [[0.0, 0.08], [0.22, 0.1], [0.5, 0.15], [0.72, 0.24], [0.88, 0.17], [1.0, 0.02]]
    : [[0.0, 0.08], [0.6, 0.2], [1.0, 0.02]];
  const rows = prof.map(([f, h], pi) => {
    const row = [];
    for (let k = 0; k <= seg; k++) {
      const th = (k / seg) * Math.PI * 2;
      const wob = 1 + noise2(Math.cos(th) * 2 + sp.seed, Math.sin(th) * 2) * 0.18;
      const r = Math.max(sp.trunk * 0.9, f * R * wob);
      const y = h * (0.75 + 0.5 * wob - 0.25) + (pi === 0 ? 0 : noise2(th * 3, f * 5 + sp.seed) * 0.04);
      const n = new THREE.Vector3(Math.cos(th) * 0.25, 1, Math.sin(th) * 0.25).normalize();
      const shade = f < 0.3 ? 0.82 : 1.0; // a little shadow under the crown
      row.push(b.v(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r), n, uv.u0 + (uv.u1 - uv.u0) * (k / seg), uv.v0 + (uv.v1 - uv.v0) * f, [shade * 0.95, shade * 0.97, shade], 0));
    }
    return row;
  });
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      // counter-clockwise seen from above: the snow faces up
      b.tri(rows[i][k], rows[i][k + 1], rows[i + 1][k]);
      b.tri(rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]);
    }
  }
}

const CROSS_FULL = [[-1, 0], [-0.62, 0.72], [-0.2, 1], [0.25, 0.95], [0.65, 0.68], [1, 0]];
const CROSS_LOW = [[-1, 0], [0, 1], [1, 0]];

function build(sk, lod) {
  const { sp } = sk;
  const rng = new RNG(sp.seed * 7 + lod);
  const cards = new Builder();
  const wood = new Builder();
  const snow = new Builder();
  const spruce = sp.kind === 'spruce';
  const green = spruce ? CELL.spruce : CELL.fir;
  const snowy = spruce ? CELL.spruceSnow : CELL.firSnow;
  const tint = sp.tint;
  const near = lod === 0;

  trunk(wood, sk, near ? 9 : 5, near ? Math.ceil(sk.H / 1.2) : 3);

  for (const br of sk.branches) {
    const L = br.L;
    const step = (near ? 0.22 : 0.4) + L * 0.02;
    const cardLen = Math.min(near ? 1.15 : 1.4, (near ? 0.5 : 0.7) + 0.3 * Math.sqrt(L));
    // which twigs carry snow: the upper sides of exposed branches
    const snowChance = sp.snow * (br.snow ? 1.0 : 0.4);
    const cellFor = (s) => {
      if (sp.heavy && rng.chance(sp.snow * 0.55) && s > 0.15 && s < 0.85) return CELL.spruceHeavy;
      if (spruce && sp.snow > 0.8 && rng.chance(0.18) && s > 0.25 && s < 0.75) return CELL.spruceHeavy;
      return rng.chance(snowChance * (0.45 + 0.55 * s)) ? snowy : green;
    };
    for (let s = Math.min(0.5, 0.12 + 0.1 / Math.max(L, 0.3)); s <= 1.0001; s += step / L) {
      const ss = Math.min(1, s);
      const c = pointAt(br.pts, ss);
      const t = tangentAt(br.pts, ss);
      const size = cardLen * (1 - 0.3 * ss) * rng.float(0.85, 1.15);
      const inner = sp.inner ?? 0.55;
      let ao = (inner + (1 - inner) * Math.pow(ss, 0.8)) * (0.8 + 0.2 * br.f) * (br.order ? 0.9 : 1);
      ao *= 1 + ((sp.tipLight ?? 1) - 1) * Math.max(0, Math.min(1, (ss - 0.6) / 0.4)); // lighter outer tips
      const base = c.clone().addScaledVector(t, -size * 0.3);
      card(cards, base, t, size, size * 0.85, cellFor(ss), ao, tint, { roll: rng.float(-0.35, 0.35), fold: near ? 0.13 : 0, flat: !near, droop: 0.06 + 0.06 * ss });
      // fanned side twigs
      const fan = near ? 1 : 0.6;
      for (const side of [-1, 1]) {
        if (!rng.chance(fan)) continue;
        const yaw = side * rng.float(0.55, 1.0);
        const f2 = t.clone().applyAxisAngle(UP, yaw).add(new THREE.Vector3(0, -0.14, 0)).normalize();
        const sz = size * rng.float(0.75, 0.95) * (near ? 1 : 1.2);
        card(cards, c.clone().addScaledVector(UP, -0.03), f2, sz, sz * 0.8, cellFor(ss), ao * 0.92, tint, { roll: rng.float(-0.5, 0.5) + side * 0.25, fold: near ? 0.12 : 0, flat: !near, droop: 0.1 });
      }
      // a drooping layer under the branch gives the crown its depth
      if (rng.chance(near ? 0.75 : 0.45)) {
        const f3 = t.clone().add(new THREE.Vector3(0, -0.7, 0)).applyAxisAngle(UP, rng.float(-0.6, 0.6)).normalize();
        const sz = size * rng.float(0.7, 0.9);
        card(cards, c.clone().addScaledVector(UP, -0.06), f3, sz, sz * 0.8, green, ao * 0.78, tint, { roll: rng.float(-0.4, 0.4), fold: 0, flat: true, droop: 0.05 });
      }
      // Norway spruce curtains: twigs hanging under the branch
      if (sp.hang && ss > 0.3 && rng.chance(sp.hang * (near ? 0.55 : 0.3))) {
        const out = new THREE.Vector3(c.x, 0, c.z).normalize();
        const down = new THREE.Vector3(0, -1, 0).addScaledVector(out, 0.25).normalize();
        const hl = rng.float(0.45, 0.8) * (0.7 + 0.3 * Math.min(1, L / 2));
        card(cards, c.clone().addScaledVector(UP, 0.02), down, hl, hl * 0.55, CELL.hanging, ao * 0.85, tint, { roll: Math.atan2(out.z, out.x) + Math.PI / 2, fold: 0, flat: true, droop: 0, normalBend: 0.8 });
      }
    }
    // the inner crown near the trunk, so the stem doesn't show through
    if (L > 0.5 && rng.chance(near ? 0.8 : 0.5)) {
      const c0 = pointAt(br.pts, 0.08);
      const out = new THREE.Vector3(Math.cos(br.az), -0.35, Math.sin(br.az)).normalize();
      const sz = Math.min(1.1, 0.45 + 0.3 * L);
      card(cards, c0.clone().addScaledVector(UP, 0.05), out, sz, sz * 0.9, green, 0.5, tint, { roll: rng.float(-0.6, 0.6), fold: 0, flat: true, droop: 0.1, normalBend: 0.8 });
    }
    // the branch itself, where it shows near the trunk
    if (near && L > 0.8 && br.order === 0) {
      const wp = [0, 0.2, 0.45, 0.7].map((s) => pointAt(br.pts, s));
      tube(wood, wp, 0.018 + 0.022 * Math.sqrt(L), 0.008, 4, CELL.bark, [0.55, 0.5, 0.46], {});
    }
    if (br.snow && sp.snow > 0.2 && L > 0.35) {
      snowPillow(snow, br, sk, near ? { sections: 5, cross: CROSS_FULL, amount: sp.snow } : { sections: 2, cross: CROSS_LOW, amount: sp.snow });
    }
  }
  // the leader: crossed upright twigs at the very top
  const topY = sk.H * 0.9;
  const lead = sk.H * 0.1 + 0.25;
  for (let k = 0; k < (near ? 4 : 2); k++) {
    const az = (k / (near ? 4 : 2)) * Math.PI;
    const fwd = new THREE.Vector3(Math.cos(az) * 0.05, 1, Math.sin(az) * 0.05).normalize();
    card(cards, new THREE.Vector3(0, topY - 0.1, 0), fwd, lead, lead * 0.55, sp.snow > 0.85 ? snowy : green, 1, tint, { roll: az, fold: 0, flat: true, droop: 0 });
  }
  if (!sp.noWell) treeWell(snow, sk, near);
  const parts = [cards.geometry(), wood.geometry()];
  if (snow.p.length) parts.push(snow.geometry(true));
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/** Build a species: { name, sp, lod: [geometry0, geometry1], height, radius, blockRadius }. */
export function buildSpecies(name) {
  const sp = SPECIES[name];
  const sk = skeleton(sp);
  const lod = [build(sk, 0), build(sk, 1)];
  const low = sk.branches.filter((b) => b.y < 1.6);
  const lowR = low.length ? low.reduce((a, b) => a + b.L, 0) / low.length : 0;
  return {
    name,
    sp,
    lod,
    height: sp.height,
    radius: sp.radius,
    // what you bump into: the lowest branches if they come down to head height, else the trunk
    blockRadius: Math.max(sp.trunk * 1.4, lowR * 0.55),
    box: lod[0].boundingBox.clone(),
  };
}

// --- one-off trees (the grand tree, the decorated village trees) ------------------------------------
/** The village's great Christmas fir: dense, symmetrical, lightly snowed so the decorations show. */
// (inner: how dark the foliage is deep in the crown; tipLight: how much lighter the outer tips are;
//  pillow: width of the snow on the boughs)
export const GRAND_FIR = { label: 'Grand fir', kind: 'fir', seed: 777, height: 16.5, radius: 5.4, crownBase: 0.035, whorls: 40, perWhorl: [8, 10], inter: 4, angle: 6, droop: 0.13, tipUp: 0.26, hang: 0, snow: 0.26, asym: 0.05, gaps: 0.03, profile: 1.02, trunk: 0.42, tint: [0.78, 0.98, 0.84], inner: 0.32, tipLight: 1.18, pillow: 0.55 };
/** Small trees dressed with lights around the village. */
export const DRESSED_FIR = { label: 'Dressed fir', kind: 'fir', seed: 811, height: 4.2, radius: 1.7, crownBase: 0.05, whorls: 14, perWhorl: [6, 7], inter: 2, angle: 6, droop: 0.12, tipUp: 0.22, hang: 0, snow: 0.45, asym: 0.04, gaps: 0.0, profile: 1.0, trunk: 0.1, tint: [0.9, 1.02, 0.92] };

/**
 * Build a single tree from parameters (not part of the forest library). Returns its geometry,
 * and helpers for decorating it: points along the outer branches, and the crown's radius at a height.
 */
export function buildConifer(sp, { lod = 0 } = {}) {
  const sk = skeleton(sp);
  const geometry = build(sk, lod);
  // crown radius by height: the furthest branch end near each height
  const step = 0.25;
  const n = Math.ceil(sp.height / step) + 1;
  const reach = new Float32Array(n);
  for (const br of sk.branches) {
    for (let k = 0; k < br.pts.length; k++) {
      const p = br.pts[k];
      const i = Math.round(p.y / step);
      const r = Math.hypot(p.x, p.z);
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) reach[j] = Math.max(reach[j], r);
    }
  }
  const radiusAt = (y) => {
    const f = Math.max(0, Math.min(n - 1.001, y / step));
    const i = Math.floor(f);
    return reach[i] * (1 - (f - i)) + reach[i + 1] * (f - i);
  };
  // and by direction (24 sectors): where the foliage actually ends on each side
  const SECT = 24;
  const reachA = new Float32Array(n * SECT);
  for (const br of sk.branches) {
    for (let k = 0; k < br.pts.length; k++) {
      const p = br.pts[k];
      const i = Math.round(p.y / step);
      const r = Math.hypot(p.x, p.z);
      let a = Math.atan2(p.z, p.x) / (Math.PI * 2);
      a -= Math.floor(a);
      const si = Math.floor(a * SECT) % SECT;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
        for (const ds of [-1, 0, 1]) {
          const q = j * SECT + ((si + ds + SECT) % SECT);
          reachA[q] = Math.max(reachA[q], r * (ds ? 0.92 : 1));
        }
      }
    }
  }
  const surfaceAt = (y, ang) => {
    const f = Math.max(0, Math.min(n - 1.001, y / step));
    const i = Math.floor(f);
    let a = ang / (Math.PI * 2);
    a -= Math.floor(a);
    const sa = a * SECT;
    const s0 = Math.floor(sa) % SECT;
    const s1 = (s0 + 1) % SECT;
    const fa = sa - Math.floor(sa);
    const at = (j) => reachA[j * SECT + s0] * (1 - fa) + reachA[j * SECT + s1] * fa;
    return at(i) * (1 - (f - i)) + at(i + 1) * (f - i);
  };
  const longer = sk.branches.filter((b) => b.L > 0.35);
  const total = longer.reduce((a, b) => a + b.L, 0);
  /** A point on a branch (weighted by branch length) between fractions sMin..sMax of its length. */
  const branchPoint = (rng, sMin = 0.55, sMax = 0.95) => {
    let r = rng.float(0, total);
    let br = longer[0];
    for (const b of longer) {
      if ((r -= b.L) <= 0) {
        br = b;
        break;
      }
    }
    const s = rng.float(sMin, sMax);
    return { p: pointAt(br.pts, s), t: tangentAt(br.pts, s), br, s };
  };
  return { geometry, sk, radiusAt, surfaceAt, branchPoint, height: sp.height };
}
