// A classic bent-wood sled, built as real geometry (the target's design): two honey-coloured
// runners, each one piece of bent ash with a flat bottom, a big C-shaped curl at the front and a
// short upturn at the back; two square legs a side with iron brackets and bolts; two crossbeams;
// four long red slats for the seat, worn at the edges; a round bar between the tops of the curls
// where the rope is tied.
//
// Sled space: +z forward (toward the curls), +x the rider's left, y up, origin under the middle of
// the runners where they meet the snow. 1.08 m long, 0.44 m wide, the seat 0.27 m high.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as PT from '../../interiors/props/PropTextures.js';
import { radialGlow } from '../../utils/textures.js';

export const SLED = {
  halfWidth: 0.2, // runner centre lines at x = +/- 0.2
  seatY: 0.268, // top of the slats
  seatZ: -0.04, // where she sits (her hips over this): far enough forward for her heels to reach the bar
  bar: new THREE.Vector3(0, 0.31, 0.4), // the front bar's middle
  ropeX: 0.21, // the rope is tied round the bar's ends, just outside the curls (clear of her boots)
};

const P = Math.PI;
const mats = new Map();
let contactMaterial = null;

/** Materials, shared by every sled with the same paint ('red', 'green' or 'blue' slats). */
function materials(paint) {
  if (mats.has(paint)) return mats.get(paint);
  const grain = (base, seed, repeat, extra = {}) => {
    const w = PT.woodGrain(base, { seed });
    const map = w.map.clone();
    const normalMap = w.normalMap.clone();
    map.repeat.set(...repeat);
    normalMap.repeat.set(...repeat);
    map.needsUpdate = normalMap.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.42, envMapIntensity: 0.9, ...extra });
  };
  const slat = { red: '#b8322b', green: '#2f6a48', blue: '#2d4f8a' }[paint] ?? '#b8322b';
  const m = {
    runner: grain('#c48c4c', 21, [1, 4]),
    wood: grain('#c08a4a', 23, [1, 1]),
    slat: grain(slat, 24, [1, 3], { roughness: 0.5 }),
    iron: new THREE.MeshStandardMaterial({ color: '#8a8d94', roughness: 0.38, metalness: 0.85, envMapIntensity: 1.0 }),
    rope: new THREE.MeshStandardMaterial({ color: '#5e3c24', roughness: 0.85 }),
  };
  mats.set(paint, m);
  return m;
}

// --- the runner's side profile (z, y): back upturn, flat bottom, the front curl ---------------------
function runnerCurve() {
  const pts = [];
  // a short upturn at the back, rounded off
  pts.push(new THREE.Vector2(-0.515, 0.085), new THREE.Vector2(-0.505, 0.045), new THREE.Vector2(-0.48, 0.015), new THREE.Vector2(-0.44, 0.002));
  for (let z = -0.38; z <= 0.36; z += 0.05) pts.push(new THREE.Vector2(z, 0));
  // the front: up and round in a big C, standing taller than the seat, curled back at the end
  const cx = 0.4;
  const cy = 0.165;
  const r = 0.165;
  for (let a = -P / 2 + 0.2; a <= P * 1.02; a += 0.1) pts.push(new THREE.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  return new THREE.SplineCurve(pts);
}

/** A bent-wood strip along a 2D curve (z, y), `w` deep (inward from the curve), `t` thick in x. */
function stripAlong(curve, w, t, n = 120) {
  const outer = [];
  const inner = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = curve.getPointAt(u);
    const tg = curve.getTangentAt(u);
    const nrm = new THREE.Vector2(-tg.y, tg.x); // up, and into the curl
    outer.push(p.clone());
    inner.push(p.clone().addScaledVector(nrm, w));
  }
  const shape = new THREE.Shape([...outer, ...inner.reverse()]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: t - 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.0035, bevelSegments: 2, curveSegments: 1 });
  // centre the depth, then turn it so the profile runs along the sled (z) and the depth across (x)
  g.translate(0, 0, -(t - 0.008) / 2);
  g.rotateY(-P / 2);
  // grain along the bend: u by arc length
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getY(i) * 5, pos.getZ(i) * 1.4);
  return g;
}

const box = (w, h, d, r = 0.005) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) =>
  g.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));

let geoCache = null;

/** The sled's geometry, one merged geometry per material (shared by every sled). */
function sledGeometry() {
  if (geoCache) return geoCache;
  const curve = runnerCurve();
  const parts = { runner: [], wood: [], slat: [], iron: [], rope: [] };
  const hw = SLED.halfWidth;
  for (const s of [-1, 1]) {
    // the runner: bent ash, 4 cm deep, 3.2 cm thick
    parts.runner.push(at(stripAlong(curve, 0.04, 0.032), s * hw, 0, 0));
    // a thin iron shoe under the flat of the runner
    parts.iron.push(at(box(0.026, 0.007, 0.84, 0.003), s * hw, 0.0, -0.04));
    // two square legs a side, with small iron brackets and bolts at the foot and the head
    for (const z of [-0.33, 0.15]) {
      parts.wood.push(at(box(0.034, 0.19, 0.036, 0.004), s * hw, 0.13, z));
      for (const y of [0.062, 0.205]) {
        parts.iron.push(at(box(0.005, 0.036, 0.042, 0.002), s * (hw + 0.0185), y, z));
        for (const dz of [-0.011, 0.011]) parts.iron.push(at(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 8).rotateZ(P / 2), s * (hw + 0.022), y, z + dz));
      }
    }
  }
  // the crossbeams under the seat, standing a little proud of the legs
  for (const z of [-0.33, 0.15]) parts.wood.push(at(box(2 * hw + 0.07, 0.034, 0.05, 0.006), 0, 0.235, z));
  // the seat: four long red slats, ends rounded, stopping short of the curls
  for (const x of [-0.135, -0.045, 0.045, 0.135]) parts.slat.push(at(box(0.08, 0.02, 0.76, 0.009), x, 0.258, -0.1));
  // the front bar between the tops of the curls
  parts.wood.push(at(new THREE.CylinderGeometry(0.014, 0.014, 2 * hw + 0.04, 14).rotateZ(P / 2), 0, SLED.bar.y, SLED.bar.z));
  // the rope, tied at both ends of the bar and lying back over the seat (hidden while she rides)
  const by = SLED.bar.y;
  const bz = SLED.bar.z;
  const rope = new THREE.CatmullRomCurve3([
    new THREE.Vector3(SLED.ropeX, by, bz),
    new THREE.Vector3(0.18, 0.3, 0.27),
    new THREE.Vector3(0.1, 0.273, 0.12),
    new THREE.Vector3(0.0, 0.271, 0.05),
    new THREE.Vector3(-0.1, 0.273, 0.12),
    new THREE.Vector3(-0.18, 0.3, 0.27),
    new THREE.Vector3(-SLED.ropeX, by, bz),
  ]);
  const ropeGeo = new THREE.TubeGeometry(rope, 64, 0.007, 6);
  for (const s of [-1, 1]) parts.wood.push(at(new THREE.TorusGeometry(0.019, 0.006, 6, 12), s * SLED.ropeX, by, bz, 0, P / 2, 0));
  const out = {};
  for (const [k, list] of Object.entries(parts)) {
    if (!list.length) continue;
    out[k] = mergeGeometries(
      list.map((g) => {
        const n = g.index ? g.toNonIndexed() : g;
        for (const name of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(name)) n.deleteAttribute(name);
        return n;
      }),
      false
    );
  }
  out.rope = ropeGeo;
  geoCache = out;
  return out;
}

/** A sled with `paint` slats. Its parked rope is `sled.userData.rope` (hide it while riding). */
export function buildSled(paint = 'red') {
  const g = new THREE.Group();
  g.name = 'Sled';
  const geo = sledGeometry();
  const m = materials(paint);
  for (const [k, geometry] of Object.entries(geo)) {
    const mesh = new THREE.Mesh(geometry, m[k]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
    if (k === 'rope') g.userData.rope = mesh;
  }
  // a soft dark patch under the runners, so the sled sits in the snow rather than on it (the
  // moon's shadow falls well off to one side)
  contactMaterial ??= new THREE.MeshBasicMaterial({ map: radialGlow('rgba(0,0,0,1)', 'rgba(0,0,0,0)', 128), color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false, fog: false });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.25).rotateX(-P / 2), contactMaterial);
  contact.position.set(0, 0.014, -0.03);
  contact.renderOrder = 3;
  contact.name = 'SledContactShadow';
  g.add(contact);
  return g;
}

/**
 * Ropes from the ends of the front bar to her hands while she rides. Each is a thin tube along a
 * curve, rebuilt in place every frame: `set(i, a, c, b)` runs rein i from a to b, bowing toward c
 * (a quadratic curve). With her heels on the bar her hands rest on her shins, just behind her
 * ankles, so a straight rope would run through her boots; bowed out round her ankles it shows.
 */
export function buildReins(paint = 'red') {
  const m = materials(paint).rope;
  const N = 14; // segments along the rope
  const R = 6; // sides round it
  const radius = 0.0068;
  const reins = [];
  const geos = [];
  for (let k = 0; k < 2; k++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * R * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array((N + 1) * R * 3), 3));
    const idx = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < R; j++) {
        const a = i * R + j;
        const b = i * R + ((j + 1) % R);
        idx.push(a, b, a + R, b, b + R, a + R);
      }
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    mesh.frustumCulled = false; // its vertices move every frame; it is always beside her
    reins.push(mesh);
    geos.push(g);
  }
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const n = new THREE.Vector3();
  const bn = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3(1, 0, 0);
  const d1 = new THREE.Vector3();
  const d2 = new THREE.Vector3();
  return {
    meshes: reins,
    /** run rein i from world point a to world point b, bowing toward world point c */
    set(i, a, c, b) {
      const pos = geos[i].attributes.position;
      const nor = geos[i].attributes.normal;
      d1.subVectors(c, a);
      d2.subVectors(b, c);
      for (let s = 0; s <= N; s++) {
        const u = s / N;
        const v = 1 - u;
        p.set(0, 0, 0).addScaledVector(a, v * v).addScaledVector(c, 2 * u * v).addScaledVector(b, u * u);
        t.set(0, 0, 0).addScaledVector(d1, v).addScaledVector(d2, u);
        if (t.lengthSq() < 1e-12) t.subVectors(b, a);
        t.normalize();
        n.crossVectors(t, Math.abs(t.y) > 0.9 ? side : up).normalize();
        bn.crossVectors(t, n);
        for (let j = 0; j < R; j++) {
          const th = (j / R) * Math.PI * 2;
          const cx = Math.cos(th);
          const sy = Math.sin(th);
          const k = s * R + j;
          const nx = n.x * cx + bn.x * sy;
          const ny = n.y * cx + bn.y * sy;
          const nz = n.z * cx + bn.z * sy;
          pos.setXYZ(k, p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
          nor.setXYZ(k, nx, ny, nz);
        }
      }
      pos.needsUpdate = true;
      nor.needsUpdate = true;
    },
  };
}
