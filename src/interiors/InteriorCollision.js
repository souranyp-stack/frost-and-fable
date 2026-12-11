// Walking and camera limits inside one shop. The room and its furniture footprints (rectangles
// and circles, in the building's own coordinates) are rasterised into an 8 cm grid with a
// distance field, so walking slides along counters and tables exactly as it does outside.
// Same interface as the village CollisionSystem, so the WalkingController and the camera
// simply switch to it at the door.
import * as THREE from 'three';

const CELL = 0.08;

export class InteriorCollision {
  /** matrix: building local -> world. room: { x0, x1, z0, z1, floor, top }. obstacles: rect/circle. */
  constructor(matrix, room, obstacles = [], { doorway = null } = {}) {
    this.matrix = matrix.clone();
    this.inv = matrix.clone().invert();
    this.room = room;
    this.nx = Math.ceil((room.x1 - room.x0) / CELL);
    this.nz = Math.ceil((room.z1 - room.z0) / CELL);
    const n = this.nx * this.nz;
    const d = (this.dist = new Float32Array(n));
    const INF = 1e6;
    for (let r = 0; r < this.nz; r++) {
      for (let c = 0; c < this.nx; c++) {
        const x = room.x0 + (c + 0.5) * CELL;
        const z = room.z0 + (r + 0.5) * CELL;
        let blocked = false;
        for (const o of obstacles) {
          if (o.circle) {
            const [cx, cz, cr] = o.circle;
            if (Math.hypot(x - cx, z - cz) < cr) blocked = true;
          } else {
            const [cx, cz, hw, hd, ry = 0] = o.rect;
            const dx = x - cx;
            const dz = z - cz;
            const lx = dx * Math.cos(ry) - dz * Math.sin(ry);
            const lz = dx * Math.sin(ry) + dz * Math.cos(ry);
            if (Math.abs(lx) < hw && Math.abs(lz) < hd) blocked = true;
          }
          if (blocked) break;
        }
        // the room's edges count as walls (the outer ring of cells)
        if (r === 0 || c === 0 || r === this.nz - 1 || c === this.nx - 1) blocked = true;
        d[r * this.nx + c] = blocked ? 0 : INF;
      }
    }
    // chamfer distance transform
    const a = CELL;
    const b = CELL * Math.SQRT2;
    const W = this.nx;
    for (let r = 0; r < this.nz; r++)
      for (let c = 0; c < W; c++) {
        const i = r * W + c;
        if (!d[i]) continue;
        let v = d[i];
        if (c > 0) v = Math.min(v, d[i - 1] + a);
        if (r > 0) v = Math.min(v, d[i - W] + a, c > 0 ? d[i - W - 1] + b : INF, c < W - 1 ? d[i - W + 1] + b : INF);
        d[i] = v;
      }
    for (let r = this.nz - 1; r >= 0; r--)
      for (let c = W - 1; c >= 0; c--) {
        const i = r * W + c;
        if (!d[i]) continue;
        let v = d[i];
        if (c < W - 1) v = Math.min(v, d[i + 1] + a);
        if (r < this.nz - 1) v = Math.min(v, d[i + W] + a, c < W - 1 ? d[i + W + 1] + b : INF, c > 0 ? d[i + W - 1] + b : INF);
        d[i] = v;
      }
    // things tall enough to stand between her and the camera (trees, shelving, a chimney breast)
    this.tall = obstacles.filter((o) => o.top > 0);
    this._v = new THREE.Vector3();
    this._w = new THREE.Vector3();
  }

  /** Along a ray (building-local origin o, direction d), how far before it enters a tall thing
   *  below its top (with a margin); Infinity if it never does. */
  tallHit(o, d) {
    let best = Infinity;
    const m = 0.22;
    for (const ob of this.tall) {
      const top = this.room.floor + ob.top + 0.12;
      let t = Infinity;
      if (ob.circle) {
        const [cx, cz, r0] = ob.circle;
        const r = r0 + m;
        const ox = o.x - cx;
        const oz = o.z - cz;
        const a = d.x * d.x + d.z * d.z;
        const c = ox * ox + oz * oz - r * r;
        if (a < 1e-9 || c < 0) continue; // starting beside or inside it: let the walls decide
        const b = 2 * (ox * d.x + oz * d.z);
        const disc = b * b - 4 * a * c;
        if (disc < 0) continue;
        t = (-b - Math.sqrt(disc)) / (2 * a);
      } else {
        const [cx, cz, hw0, hd0, ry = 0] = ob.rect;
        const hw = hw0 + m;
        const hd = hd0 + m;
        const cs = Math.cos(ry);
        const sn = Math.sin(ry);
        const ox = (o.x - cx) * cs - (o.z - cz) * sn;
        const oz = (o.x - cx) * sn + (o.z - cz) * cs;
        const dx = d.x * cs - d.z * sn;
        const dz = d.x * sn + d.z * cs;
        if (Math.abs(ox) < hw && Math.abs(oz) < hd) continue;
        let t0 = -Infinity;
        let t1 = Infinity;
        for (const [p, v, h] of [[ox, dx, hw], [oz, dz, hd]]) {
          if (Math.abs(v) < 1e-9) {
            if (Math.abs(p) > h) t0 = Infinity;
            continue;
          }
          const a = (-h - p) / v;
          const b = (h - p) / v;
          t0 = Math.max(t0, Math.min(a, b));
          t1 = Math.min(t1, Math.max(a, b));
        }
        if (t0 > t1) continue;
        t = t0;
      }
      if (t < 0 || t >= best) continue;
      if (o.y + d.y * t < top) best = t;
    }
    return best;
  }

  toLocal(x, y, z) {
    return this._v.set(x, y, z).applyMatrix4(this.inv);
  }

  /** Keep a camera position (world, changed in place) inside the room, clear of its walls and
   *  ceiling. Returns whether it had to move. */
  clampCamera(p, m = 0.16) {
    const l = this.toLocal(p.x, p.y, p.z);
    const R = this.room;
    const x = Math.min(Math.max(l.x, R.x0 + m), R.x1 - m);
    const z = Math.min(Math.max(l.z, R.z0 + m), R.z1 - m);
    const y = Math.min(l.y, R.top - m);
    if (x === l.x && z === l.z && y === l.y) return false;
    p.set(x, y, z).applyMatrix4(this.matrix);
    return true;
  }

  /** Is a world point inside this room (with a margin)? */
  contains(p, margin = 0) {
    const l = this.toLocal(p.x, p.y, p.z);
    const R = this.room;
    return l.x > R.x0 - margin && l.x < R.x1 + margin && l.z > R.z0 - margin && l.z < R.z1 + margin && l.y > R.floor - 1 && l.y < R.top + 0.2;
  }

  distance(x, z) {
    const l = this.toLocal(x, 0, z);
    const fc = (l.x - this.room.x0) / CELL - 0.5;
    const fr = (l.z - this.room.z0) / CELL - 0.5;
    const c = Math.floor(fc);
    const r = Math.floor(fr);
    if (c < 0 || r < 0 || c >= this.nx - 1 || r >= this.nz - 1) return 0;
    const u = fc - c;
    const v = fr - r;
    const i = r * this.nx + c;
    const d = this.dist;
    return (d[i] * (1 - u) + d[i + 1] * u) * (1 - v) + (d[i + this.nx] * (1 - u) + d[i + this.nx + 1] * u) * v;
  }

  resolve(pos, r) {
    for (let k = 0; k < 3; k++) {
      const d = this.distance(pos.x, pos.z);
      if (d >= r) return pos;
      const e = CELL;
      let gx = this.distance(pos.x + e, pos.z) - this.distance(pos.x - e, pos.z);
      let gz = this.distance(pos.x, pos.z + e) - this.distance(pos.x, pos.z - e);
      const len = Math.hypot(gx, gz);
      if (len < 1e-6) return pos;
      pos.x += (gx / len) * (r - d + 0.005);
      pos.z += (gz / len) * (r - d + 0.005);
    }
    return pos;
  }

  free(x, z, r) {
    return this.distance(x, z) >= r;
  }

  groundHeight() {
    return this.room.floor;
  }

  onPlaza() {
    return true; // no snow prints on a wooden floor
  }

  topAt() {
    return this.room.floor;
  }

  /** Camera rays stop short of the walls and the ceiling, and of anything tall (low furniture,
   *  tables and chairs, the camera simply looks over). */
  clearDistance(from, dir, max) {
    const R = this.room;
    const o = this.toLocal(from.x, from.y, from.z).clone();
    if (!this.contains(from)) return max;
    const dl = this._w.copy(dir).transformDirection(this.inv);
    const m = 0.18;
    const lo = [R.x0 + m, R.floor + 0.25, R.z0 + m];
    const hi = [R.x1 - m, R.top - 0.12, R.z1 - m];
    let t = max;
    const oa = [o.x, o.y, o.z];
    const da = [dl.x, dl.y, dl.z];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(da[k]) < 1e-6) continue;
      const tt = ((da[k] > 0 ? hi[k] : lo[k]) - oa[k]) / da[k];
      if (tt >= 0) t = Math.min(t, tt);
    }
    t = Math.min(t, this.tallHit(o, dl) - 0.1);
    return Math.max(0.3, t);
  }
}
