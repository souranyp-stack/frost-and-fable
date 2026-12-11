// Geometry helpers: world-scaled UVs, static batching by material, and an instancing builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// BoxGeometry whose UVs are in metres / tile, so textures keep their scale on any size.
export function box(w, h, d, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // faces: px, nx, py, ny, pz, nz — 4 verts each
  const dims = [
    [d, h], [d, h],
    [w, d], [w, d],
    [w, h], [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / tile, (uv.getY(i) * dims[f][1]) / tile);
    }
  }
  return g;
}

export function roundedBox(w, h, d, r = 0.05, seg = 2) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
}

// Rescale a geometry's UVs by a factor (for cylinder/extrude geometries).
export function scaleUV(g, su, sv = su) {
  const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

function normaliseForMerge(geo, keepColor) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  for (const name of Object.keys(g.attributes)) {
    if (name === 'position' || name === 'normal' || name === 'uv') continue;
    if (keepColor && name === 'color') continue;
    g.deleteAttribute(name);
  }
  if (keepColor && !g.attributes.color) {
    const arr = new Float32Array(g.attributes.position.count * 3).fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

// Merge every mesh under `root` that shares a material into one mesh per material.
// Meshes flagged with userData.noBatch are kept as they are (animated or special objects).
export function batchByMaterial(root, { castShadow = true, receiveShadow = true } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const keep = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (o.userData.noBatch) {
      keep.push(o);
      return;
    }
    const mat = o.material;
    if (!buckets.has(mat)) buckets.set(mat, { geos: [], cast: false, recv: false });
    const b = buckets.get(mat);
    const g = normaliseForMerge(o.geometry, !!mat.vertexColors);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    b.geos.push(g);
    b.cast ||= !o.userData.noShadow;
    b.recv = true;
  });
  const out = new THREE.Group();
  out.name = root.name;
  out.position.copy(root.position);
  out.quaternion.copy(root.quaternion);
  out.scale.copy(root.scale);
  for (const [mat, b] of buckets) {
    const merged = mergeGeometries(b.geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = castShadow && b.cast && !mat.userData.noShadow;
    m.receiveShadow = receiveShadow && b.recv;
    out.add(m);
  }
  for (const k of keep) {
    // re-parent while preserving the transform relative to root
    const m = new THREE.Matrix4().multiplyMatrices(inv, k.matrixWorld);
    k.parent.remove(k);
    m.decompose(k.position, k.quaternion, k.scale);
    out.add(k);
  }
  return out;
}

// Merge several (geometry, matrix) pairs into one geometry.
export function mergeParts(parts, keepColor = false) {
  const geos = parts.map(({ geometry, matrix, color }) => {
    const g = normaliseForMerge(geometry, keepColor);
    if (matrix) g.applyMatrix4(matrix);
    if (keepColor && color) {
      const c = new THREE.Color(color);
      const arr = g.attributes.color.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = c.r;
        arr[i + 1] = c.g;
        arr[i + 2] = c.b;
      }
    }
    return g;
  });
  return mergeGeometries(geos, false);
}

export function m4(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz)
  );
  return m;
}

// Collects transforms for a prop made of several (geometry, material) parts and
// builds one InstancedMesh per part.
export class PropInstancer {
  constructor(name, parts, { castShadow = true, receiveShadow = true } = {}) {
    this.name = name;
    this.parts = parts; // [{ geometry, material, castShadow? }]
    this.matrices = [];
    this.colors = [];
    this.colors2 = [];
    this.castShadow = castShadow;
    this.receiveShadow = receiveShadow;
  }
  add(matrix, color = null, color2 = null) {
    this.matrices.push(matrix.clone());
    this.colors.push(color != null ? new THREE.Color(color) : null);
    this.colors2.push(color2 != null ? new THREE.Color(color2) : null);
    return this;
  }
  place(x, y, z, ry = 0, s = 1, color = null, color2 = null) {
    return this.add(m4(x, y, z, 0, ry, 0, s), color, color2);
  }
  get count() {
    return this.matrices.length;
  }
  build() {
    const group = new THREE.Group();
    group.name = this.name;
    if (!this.matrices.length) return group;
    for (const part of this.parts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, this.matrices.length);
      this.matrices.forEach((m, i) => {
        im.setMatrixAt(i, m);
        const c = part.colorKey === 'color2' ? this.colors2[i] : part.colorKey === 'none' ? null : this.colors[i];
        if (c) im.setColorAt(i, c);
      });
      im.castShadow = part.castShadow ?? this.castShadow;
      im.receiveShadow = this.receiveShadow;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    }
    return group;
  }
}

// Sample points along a hanging catenary-like curve between two points.
export function sagCurve(a, b, sag, count) {
  const pts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}
