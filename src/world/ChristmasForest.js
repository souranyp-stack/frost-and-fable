// The snowy conifer forest around the clearing, and the trees inside the village.
//
// Six species (src/world/trees): Norway spruce with hanging twig curtains, young spruce, balsam
// fir, wide old spruce, narrow subalpine fir under heavy snow, and saplings. They are mixed by
// ring: near the clearing every species including saplings, further out the taller ones, and on
// the far hills a dense band that is only ever seen as impostors. ForestLOD draws them at three
// levels of detail, so only the trees near the camera are real geometry.
import * as THREE from 'three';
import { RNG, fbm2 } from '../utils/random.js';
import { insideClearing, CLEARING, FOREST_TRAIL, distanceToPolyline } from './layout.js';
import { inRunCorridor } from './sled/SledRun.js';
import { treeLibrary } from './trees/TreeLibrary.js';
import { ForestLOD, LOD1 } from './trees/ForestLOD.js';

const MIX = {
  near: [['norway', 30], ['young', 16], ['balsam', 14], ['old', 10], ['subalpine', 14], ['sapling', 16]],
  far: [['norway', 34], ['balsam', 20], ['old', 14], ['subalpine', 22], ['young', 10]],
  hills: [['norway', 36], ['balsam', 22], ['subalpine', 30], ['old', 12]],
  slopes: [['subalpine', 42], ['norway', 30], ['balsam', 20], ['old', 8]],
};

function pickWeighted(rng, list) {
  const total = list.reduce((a, [, w]) => a + w, 0);
  let r = rng.float(0, total);
  for (const [name, w] of list) {
    if ((r -= w) <= 0) return name;
  }
  return list[0][0];
}

export class ChristmasForest {
  constructor(ctx) {
    this.ctx = ctx;
    this.rng = new RNG(4242);
    const t0 = performance.now();
    this.lib = treeLibrary(ctx.renderer);
    this.buildMs = { library: Math.round(performance.now() - t0) };
    this.lod = new ForestLOD(ctx, this.lib);
    this.placeForest();
    this.placeVillageTrees();
    this.lod.finish();
    for (const sp of this.lib.species) sp.impostorMaterial.userData.uniforms.uNear.value = LOD1;
    this.group = this.lod.group;
    this.buildMs.total = Math.round(performance.now() - t0);
  }

  blocked(x, z, r = 0) {
    for (const b of this.ctx.blockers) {
      const dx = x - b.x;
      const dz = z - b.z;
      if (dx * dx + dz * dz < (b.r + r) * (b.r + r)) return true;
    }
    return false;
  }

  avenueClear(x, z) {
    // keep the southern avenue and its approach open
    if (z > 30 && Math.abs(x - (z > 60 ? -(z - 60) * 0.2 : 0)) < 9 + (z - 30) * 0.05) return false;
    return true;
  }

  tint(rng) {
    const b = rng.float(0.82, 1.06);
    return new THREE.Color(b * rng.float(0.94, 1.04), b, b * rng.float(0.92, 1.06));
  }

  placeForest() {
    const rng = this.rng;
    const placed = [];
    const M = this.ctx.mountains;
    const tryPlace = (minR, maxR, count, minDist, mix) => {
      let tries = 0;
      let n = 0;
      while (n < count && tries < count * 25) {
        tries++;
        const a = rng.float(0, Math.PI * 2);
        const r = Math.sqrt(rng.float(minR * minR, maxR * maxR));
        const x = Math.cos(a) * r * (CLEARING.rx / CLEARING.rz);
        const z = Math.sin(a) * r;
        if (insideClearing(x, z, -2)) continue;
        if (!this.avenueClear(x, z)) continue;
        if (distanceToPolyline(x, z, FOREST_TRAIL) < 3.4) continue; // keep the trail open
        if (this.blocked(x, z, 2)) continue;
        // clumps and glades: denser where the noise is high
        const dens = fbm2(x * 0.03, z * 0.03, 3);
        if (dens < -0.25 && rng.chance(0.7)) continue;
        // on the mountain slopes: below a ragged tree line, not on cliffs, thinning as it climbs
        if (mix === 'slopes') {
          const mh = M?.heightAt(x, z);
          if (mh == null) continue;
          const line = 150 + fbm2(x * 0.004, z * 0.004, 2) * 60;
          if (mh > line || M.slopeAt(x, z) > 0.7) continue;
          if (rng.chance(Math.max(0, (mh - 60) / (line - 60)) * 0.7)) continue;
        }
        const species = pickWeighted(rng, MIX[mix]);
        const small = species === 'sapling' || species === 'young';
        const md = small ? minDist * 0.55 : minDist;
        let ok = true;
        for (let i = Math.max(0, placed.length - 500); i < placed.length; i++) {
          const p = placed[i];
          const need = Math.min(md, p.md);
          if ((p.x - x) ** 2 + (p.z - z) ** 2 < need * need) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        placed.push({ x, z, md });
        const y = (this.ctx.surfaceHeight ?? this.ctx.heightAt)(x, z) - 0.15;
        const s = rng.float(0.78, 1.3);
        const opts = {
          yaw: rng.float(0, Math.PI * 2),
          s,
          sy: s * rng.float(0.9, 1.15),
          tilt: [rng.float(-0.035, 0.035), rng.float(-0.035, 0.035)],
          tint: this.tint(rng),
        };
        // the toboggan run's corridor is cleared, but every tree still draws its random numbers,
        // so the rest of the forest stands exactly where it always did
        if (!inRunCorridor(x, z)) this.lod.add(species, x, y, z, opts);
        n++;
      }
    };
    tryPlace(60, 112, 1450, 2.8, 'near');
    tryPlace(106, 190, 3300, 3.3, 'far');
    tryPlace(185, 300, 3600, 4.6, 'hills');
    // up the lower slopes of the mountains (always far enough to be impostors)
    if (M) tryPlace(296, 760, 6500, 6.0, 'slopes');
  }

  // A few trees inside the village to soften the layout, like in a real market square.
  placeVillageTrees() {
    const spots = [
      [-27, -17, 1.1], [-29, -20, 0.8], [27, -17, 1.0], [30, -14, 0.75],
      [-45, -12, 1.2], [-47, -18, 0.9], [46, -12, 1.1], [44, -17, 0.85],
      [-14, -40, 1.0], [3, -39, 0.85], [24, -40, 1.1], [-38, -38, 0.9], [40, -38, 1.0],
      [-48, 20, 1.1], [-44, 26, 0.9], [-40, 32, 1.2], [48, 22, 1.0], [53, 19, 0.85],
      [-12, 38, 0.9], [12, 40, 1.0], [-20, 42, 1.15], [18, 46, 1.1],
      [36, 6, 0.7], [-36, 6, 0.75], [9, -33, 0.7], [-9, -34, 0.75],
    ];
    // about the height of the old village trees (8-12 m): mostly young spruce and fir
    const kinds = [['young', 1.45], ['norway', 0.85], ['balsam', 0.95], ['young', 1.35], ['subalpine', 1.0]];
    const rng = new RNG(77);
    spots.forEach(([x, z, s], i) => {
      const [species, k] = kinds[i % kinds.length];
      const sc = s * k;
      this.lod.add(species, x, this.ctx.heightAt(x, z) - 0.1, z, {
        yaw: i * 1.7,
        s: sc,
        sy: sc * (1 + (i % 3) * 0.06),
        tint: this.tint(rng),
      });
    });
  }

  update(camera) {
    this.lod.update(camera);
  }
}
