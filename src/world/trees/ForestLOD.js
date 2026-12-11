// Draws thousands of conifers at three levels of detail.
//   LOD 0 (closer than ~26 m): the full tree, every card and snow pillow, casting shadows
//   LOD 1 (to ~70 m): the light version of the same tree, casting shadows
//   LOD 2 (beyond): impostors, two triangles each
// Each species has one instanced mesh per level. Every frame the trees near the camera are sorted
// into the LOD 0 and LOD 1 meshes (only those in or close to the view, so off-screen trees cost
// nothing); the impostor mesh holds every tree and its shader hides the ones that are near
// enough to be drawn for real, using the same distance, so the two never overlap or leave gaps.
import * as THREE from 'three';

export const LOD0 = 26;
export const LOD1 = 70;
const HYST = 1.5;

export class ForestLOD {
  constructor(ctx, library) {
    this.ctx = ctx;
    this.lib = library;
    this.group = new THREE.Group();
    this.group.name = 'ConiferForest';
    this.trees = []; // { s: species index, x, y, z, m: Float32Array(16), tint: Color, lod, h, r }
    this._v = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this.stats = { lod0: 0, lod1: 0, impostors: 0 };
  }

  /** Queue a tree. yaw in radians; scale s (sy: vertical); tilt: small lean (radians). */
  add(speciesName, x, y, z, { yaw = 0, s = 1, sy = s, tilt = [0, 0], tint = new THREE.Color(1, 1, 1) } = {}) {
    const si = this.lib.species.findIndex((sp) => sp.name === speciesName);
    const sp = this.lib.species[si];
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt[0], yaw, tilt[1], 'YXZ')),
      new THREE.Vector3(s, sy, s)
    );
    this.trees.push({ si, x, y, z, m: Float32Array.from(m.elements), tint, lod: 1, h: sp.height * sy, r: sp.radius * s, block: sp.blockRadius * s });
  }

  /** Create the instanced meshes once every tree is queued. */
  finish() {
    const lib = this.lib;
    this.meshes = lib.species.map((sp, si) => {
      const list = this.trees.filter((t) => t.si === si);
      const make = (geo, mat, n, shadow) => {
        const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
        im.count = 0;
        im.frustumCulled = false; // culled per tree here instead
        im.castShadow = shadow;
        im.receiveShadow = true;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.setColorAt(0, new THREE.Color(1, 1, 1));
        im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        im.name = `Conifer-${sp.name}`;
        this.group.add(im);
        return im;
      };
      const lod0 = make(sp.lod[0], lib.material, list.length, true);
      const lod1 = make(sp.lod[1], lib.material, list.length, true);
      const imp = new THREE.InstancedMesh(lib.quad, sp.impostorMaterial, Math.max(1, list.length));
      imp.frustumCulled = false;
      imp.castShadow = false;
      imp.receiveShadow = false;
      imp.name = `ConiferImpostors-${sp.name}`;
      list.forEach((t, i) => {
        imp.instanceMatrix.array.set(t.m, i * 16);
        imp.setColorAt(i, t.tint);
      });
      imp.count = list.length;
      imp.instanceMatrix.needsUpdate = true;
      if (imp.instanceColor) imp.instanceColor.needsUpdate = true;
      this.group.add(imp);
      return { lod0, lod1, imp };
    });
    this.ctx.scene.add(this.group);
    return this;
  }

  /** QA: draw every tree at one level (0, 1 or 2 = impostor), or null for normal. */
  forceLevel(level) {
    this.force = level;
    const near = level === 2 ? 0 : level === 0 || level === 1 ? 1e6 : LOD1;
    for (const sp of this.lib.species) sp.impostorMaterial.userData.uniforms.uNear.value = near;
  }

  /** Sort the near trees into the detailed meshes for this camera. */
  update(camera) {
    const force = this.force ?? null;
    const far = force === 0 || force === 1 ? 1e6 : force === 2 ? 0 : LOD1;
    const cam = camera.position;
    const f = camera.getWorldDirection(this._f);
    const aspect = camera.aspect || 1.6;
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.sqrt(1 + aspect * aspect));
    const counts = this.meshes.map(() => [0, 0]);
    let n0 = 0;
    let n1 = 0;
    for (const t of this.trees) {
      const dx = t.x - cam.x;
      const dy = t.y - cam.y;
      const dz = t.z - cam.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz); // the impostor shader uses this same distance
      if (d >= far) continue;
      // in (or casting a shadow into) the view?
      if (d > 14) {
        const cy = t.y + t.h * 0.5 - cam.y;
        const dc = Math.sqrt(dx * dx + cy * cy + dz * dz);
        const cos = (dx * f.x + cy * f.y + dz * f.z) / dc;
        const margin = Math.atan((t.r + t.h * 0.5) / dc) + 0.12;
        if (cos < Math.cos(Math.min(Math.PI, half + margin))) continue;
      }
      if (force === 0 || force === 1) t.lod = force;
      else if (t.lod === 0 && d > LOD0 + HYST) t.lod = 1;
      else if (t.lod === 1 && d < LOD0 - HYST) t.lod = 0;
      const ms = this.meshes[t.si];
      const im = t.lod === 0 ? ms.lod0 : ms.lod1;
      const c = counts[t.si];
      const i = c[t.lod]++;
      im.instanceMatrix.array.set(t.m, i * 16);
      im.instanceColor.setXYZ(i, t.tint.r, t.tint.g, t.tint.b);
      if (t.lod === 0) n0++;
      else n1++;
    }
    this.meshes.forEach((ms, si) => {
      for (const [k, im] of [[0, ms.lod0], [1, ms.lod1]]) {
        const n = counts[si][k];
        if (n !== im.count || n) {
          im.count = n;
          im.instanceMatrix.clearUpdateRanges();
          im.instanceMatrix.addUpdateRange(0, n * 16);
          im.instanceMatrix.needsUpdate = true;
          im.instanceColor.clearUpdateRanges();
          im.instanceColor.addUpdateRange(0, n * 3);
          im.instanceColor.needsUpdate = true;
        }
      }
    });
    this.stats.lod0 = n0;
    this.stats.lod1 = n1;
    this.stats.impostors = this.trees.length - n0 - n1;
  }

  // --- collision -----------------------------------------------------------------------------------------
  /**
   * The collision map is drawn from above once at load (CollisionSystem), keeping only surfaces
   * between 0.3 m and 1.9 m above the ground. Trees take part as flat disks at about 1.1 m (seen
   * from above, a disk inside that band; a tall cylinder would show only its caps, outside it)
   * the size of what you would bump into: the trunk, or the lowest branches where they hang to
   * head height.
   */
  collisionProxy(span = 180) {
    const list = this.trees.filter((t) => Math.abs(t.x) < span / 2 + 6 && Math.abs(t.z) < span / 2 + 6);
    const geo = new THREE.CylinderGeometry(1, 1, 0.12, 12).translate(0, 1.1, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), Math.max(1, list.length));
    const m = new THREE.Matrix4();
    list.forEach((t, i) => {
      // (t.y is a little below the ground, where the trunk starts)
      m.compose(new THREE.Vector3(t.x, t.y + 0.15, t.z), new THREE.Quaternion(), new THREE.Vector3(t.block, 1, t.block));
      im.setMatrixAt(i, m);
    });
    im.count = list.length;
    im.frustumCulled = false;
    im.name = 'ConiferCollision';
    return im;
  }

  /** Swap the LOD meshes for the collision cylinders while the collision map is drawn. */
  beginCollision() {
    this.proxy = this.collisionProxy();
    this.group.visible = false;
    this.ctx.scene.add(this.proxy);
  }

  endCollision() {
    this.ctx.scene.remove(this.proxy);
    this.proxy.geometry.dispose();
    this.proxy.material.dispose();
    this.proxy = null;
    this.group.visible = true;
  }
}
