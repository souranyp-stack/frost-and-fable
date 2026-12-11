// Festive dressing for the whole village: the great Christmas tree, smaller decorated
// trees, street lamps, snowmen, candy canes, glowing light arches over the avenue,
// luminous wire orbs and stars. It also owns the shared prop instancers that other
// components register into, and builds them once everything has been placed.
import * as THREE from 'three';
import { RNG } from '../utils/random.js';
import { createProps, addPresentPile } from './Props.js';
import { buildConifer, GRAND_FIR, DRESSED_FIR } from './trees/SpruceBuilder.js';
import { treeMaterial } from './trees/TreeLibrary.js';
import { m4, mergeParts, batchByMaterial, scaleUV, sagCurve } from '../utils/geometry.js';
import { radialGlow } from '../utils/textures.js';
import { BIG_TREE, AVENUE, FOREST_TRAIL } from './layout.js';
import { BULB_COLORS, MULTI } from '../systems/FairyLights.js';

const P = Math.PI;

function starGeometry(outer = 1, inner = 0.42, depth = 0.22) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * P * 2 + P / 2;
    const r = i % 2 ? inner : outer;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: outer * 0.06, bevelSegments: 2 });
  g.translate(0, 0, -depth / 2);
  return g;
}

export class ChristmasDecorations {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'ChristmasDecorations';
    this.rng = new RNG(1225);
    ctx.props = createProps(ctx.materials);
    ctx.decor = this;
    this.smallTrees = [];
    this.stars = [];
    this.orbs = [];
  }

  /** A small dressed fir. `snug`: lights right up to the tip and the star sitting on it (seen up
   *  close, as on the Sledding Hill, the usual gap reads as a floating star). */
  addSmallTree(x, z, height, { colors = MULTI, snug = false } = {}) {
    this.smallTrees.push({ x, z, height, colors, snug });
  }

  addStar(position, size = 0.5, ry = 0) {
    this.stars.push({ position: position.clone(), size, ry });
  }

  // Everything that does not depend on other components.
  build() {
    const M = this.ctx.materials;
    const statics = new THREE.Group();
    this.createBigTree(M);
    this.createAvenue(statics, M);
    this.createTrailLights();
    this.createSnowmen(statics, M);
    this.createOrbs(M);
    statics.updateMatrixWorld(true);
    this.group.add(batchByMaterial(statics));
    this.ctx.scene.add(this.group);
  }

  // Called last, after every component has registered props, trees and stars.
  finalize() {
    this.buildSmallTrees();
    this.buildStars();
    for (const inst of Object.values(this.ctx.props)) this.group.add(inst.build());
  }

  // ------------------------------------------------------------------ the great tree
  // A grand fir built like the forest's trees (whorls of branches carrying needle sprays, dark
  // deep inside, lighter at the tips, a little snow on the boughs), dressed the way a real one is:
  //  - ornaments hung on short threads from the outer branch tips, in three sizes, red, gold and
  //    champagne, glossy metal (spheres and teardrops, each with a cap)
  //  - one continuous satin ribbon wound round the crown, resting on the boughs, tucking in and out
  //    of the needles, curved across its width, twisting into soft folds
  //  - warm lights along the branches, outside and deep inside the foliage, twinkling out of step
  //  - wrapped gifts with ribbons and bows under the lowest boughs, and a gold star
  createBigTree(M) {
    const { x, z, height } = BIG_TREE;
    const tree = buildConifer(GRAND_FIR);
    this.grandTree = tree;
    const conifer = treeMaterial();
    const mesh = new THREE.Mesh(tree.geometry, conifer);
    mesh.position.set(x, -0.15, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'GrandTree';
    this.group.add(mesh);
    const base = new THREE.Vector3(x, -0.15, z);
    const rng = this.rng;
    const R = BIG_TREE.radius;

    this.createGifts(M, x, z, R, rng);
    // what you bump into: the same ring as the old tree's lowest boughs (about 5.8 m out), drawn
    // into the collision map only (see beginCollision): a flat disk at 1.1 m, inside the band of
    // heights the collision map keeps
    this.treeProxy = new THREE.Mesh(new THREE.CylinderGeometry(5.75, 5.75, 0.12, 48).translate(0, 1.1, 0), new THREE.MeshBasicMaterial());
    this.treeProxy.position.set(x, 0, z);
    this.treeProxy.name = 'GrandTreeCollision';

    // --- ornaments on threads from the outer branch tips ---
    const palette = ['#9e0f1b', '#b8202a', '#c9a23a', '#e3cfa1', '#7a0d18', '#d8b765', '#efe2c4', '#b8202a', '#c9a23a'];
    const spheres = [];
    const drops = [];
    const caps = [];
    const threads = [];
    const sizes = [0.085, 0.125, 0.18];
    let placed = 0;
    for (let i = 0; i < 900 && placed < 430; i++) {
      const { p, br, s } = tree.branchPoint(rng, 0.74, 1.0);
      if (br.y > height * 0.9 || br.y < 0.9) continue;
      const k = rng.chance(0.16) ? 2 : rng.chance(0.42) ? 1 : 0;
      const sz = sizes[k] * rng.float(0.9, 1.12) * (1 - (br.y / height) * 0.3);
      const thread = rng.float(0.07, 0.16);
      const top = p.clone().add(base);
      top.y -= 0.03; // just under the twig
      const cy = top.y - thread; // the cap
      const col = new THREE.Color(rng.pick(palette));
      if (rng.chance(0.22)) drops.push({ m: m4(top.x, cy - sz * 1.0, top.z, 0, rng.float(0, P), 0, sz), c: col });
      else spheres.push({ m: m4(top.x, cy - sz * 0.98, top.z, 0, 0, 0, sz), c: col });
      caps.push(m4(top.x, cy, top.z, 0, 0, 0, sz));
      threads.push(m4(top.x, top.y - thread / 2, top.z, 0, 0, 0, 1, thread, 1));
      placed++;
    }
    const inst = (geo, list, mat, cast = true) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => {
        im.setMatrixAt(i, o.m || o);
        if (o.c) im.setColorAt(i, o.c);
      });
      im.castShadow = cast;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
      return im;
    };
    // glossy, but not a perfect mirror (a mirror only shows the dark sky at night), and warmed by
    // the tree's own lights so the gold and champagne read as gold and champagne
    const bauble = M.ornament.clone();
    bauble.metalness = 0.6;
    bauble.roughness = 0.22;
    bauble.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.55) * 0.1;');
    };
    bauble.customProgramCacheKey = () => 'tree-bauble';
    // (light meshes, and no shadows of their own: at this size they don't show, and they cost)
    inst(new THREE.SphereGeometry(1, 16, 11), spheres, bauble, false);
    const drop = new THREE.LatheGeometry(
      Array.from({ length: 16 }, (_, i) => {
        const t = i / 15;
        // a teardrop hanging point-down: wide below the middle, narrowing to the cap
        return new THREE.Vector2(Math.sin(t * P) * (1.0 - 0.45 * t) * 0.95, -1.5 + t * 2.5);
      }),
      12
    );
    inst(drop, drops, bauble, false);
    inst(new THREE.CylinderGeometry(0.2, 0.24, 0.18, 10).translate(0, 0.02, 0), caps, M.gold, false);
    inst(new THREE.CylinderGeometry(0.004, 0.004, 1, 3), threads, M.gold, false);

    // --- warm lights: along the outer branches and deeper inside the crown ---
    for (let i = 0; i < 1100; i++) {
      const deep = rng.chance(0.34);
      const { p, br } = tree.branchPoint(rng, deep ? 0.12 : 0.5, deep ? 0.5 : 1.0);
      if (br.y > height * 0.93) continue;
      const w = p.clone().add(base);
      w.y += 0.05;
      // dimmer and smaller than the village strands, so they glow in the green rather than wash it out
      this.ctx.fairy.addBulb(w, rng.chance(0.88) ? 'warm' : 'gold', deep ? 0.66 : 0.88, deep ? 2.6 : 4.3);
    }

    // --- the ribbon ---
    this.createTreeRibbon(tree, x, z, height);

    // --- star topper: gold, glowing from within, with a gentle halo (not a flare) ---
    const star = new THREE.Mesh(starGeometry(0.82, 0.34, 0.26), M.starGlow);
    star.position.set(x, height + 0.55, z);
    star.rotation.y = Math.atan2(46 - x, 66 - z);
    this.group.add(star);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialGlow('rgba(255,214,140,1)', 'rgba(255,180,80,0)'), color: new THREE.Color(0.95, 0.72, 0.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })
    );
    halo.scale.set(3.0, 3.0, 1);
    halo.position.copy(star.position);
    this.group.add(halo);
    // warm light on the tree, softer than before so the needles stay emerald
    this.ctx.lighting.addPoint({ color: '#ffb768', intensity: 48, distance: 30, position: new THREE.Vector3(x, 6, z + 6) });
    this.ctx.lighting.addPoint({ color: '#ffd28a', intensity: 20, distance: 14, position: new THREE.Vector3(x, height + 0.5, z + 1.5) });
    this.ctx.pools.add(x, z, R * 2.0, '#ffb066', 0.4);
  }

  /**
   * One continuous satin ribbon wound three and a half times round the crown. It rests on the
   * boughs a little inside their tips, tucks into the needles and comes out again, is curved
   * across its width like real fabric, and twists into soft folds along its length.
   */
  createTreeRibbon(tree, x, z, height) {
    const turns = 3.5;
    const N = 900;
    const W = 0.34;
    const cols = 5;
    const pos = [];
    const idx = [];
    const centre = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const y = 2.4 + t * (height - 4.2);
      const a = t * turns * P * 2 + 0.6;
      // weave: resting just inside the tips on each side, now and then sinking into the foliage
      const weave = Math.sin(a * 4.0 + 1.3);
      const r = Math.min(tree.surfaceAt(y, a), tree.radiusAt(y) * 0.9) * (0.74 + 0.06 * weave);
      const dip = Math.sin(y * 3.1) * 0.05 + Math.max(0, -weave) * 0.04;
      centre.push(new THREE.Vector3(x + Math.cos(a) * r, -0.15 + y - dip, z + Math.sin(a) * r));
    }
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const c = centre[i];
      const tg = centre[Math.min(N, i + 1)].clone().sub(centre[Math.max(0, i - 1)]).normalize();
      const out = new THREE.Vector3(c.x - x, 0, c.z - z).normalize();
      let across = new THREE.Vector3().crossVectors(out, tg).normalize();
      // folds: the band twists a little about its length, and pinches where it tucks in
      const twist = Math.sin(t * 95.0) * 0.32 + Math.sin(t * 37.0 + 1.0) * 0.18;
      across.applyAxisAngle(tg, twist);
      const n = new THREE.Vector3().crossVectors(tg, across).normalize();
      const pinch = 1 - 0.32 * Math.pow(Math.max(0, Math.sin(t * 95.0 + 0.6)), 6);
      for (let k = 0; k < cols; k++) {
        const u = k / (cols - 1) - 0.5; // -0.5 .. 0.5 across
        // curved across its width: the edges lie back a little toward the tree
        const curl = -0.035 * (4 * u * u) * (0.7 + 0.3 * pinch);
        const v = c.clone().addScaledVector(across, u * W * pinch).addScaledVector(n, curl);
        pos.push(v.x, v.y, v.z);
      }
      if (i < N) {
        for (let k = 0; k < cols - 1; k++) {
          const a0 = i * cols + k;
          idx.push(a0, a0 + 1, a0 + cols, a0 + 1, a0 + cols + 1, a0 + cols);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const satin = new THREE.MeshPhysicalMaterial({
      color: '#8e0c18',
      roughness: 0.38,
      metalness: 0,
      sheen: 1,
      sheenColor: new THREE.Color('#ff9a9a'),
      sheenRoughness: 0.35,
      side: THREE.DoubleSide,
    });
    const rib = new THREE.Mesh(g, satin);
    rib.castShadow = true;
    rib.receiveShadow = true;
    rib.name = 'TreeRibbon';
    this.group.add(rib);
  }

  /** Wrapped gifts under the lowest boughs and round the front: paper, crossed ribbons, a bow. */
  createGifts(M, x, z, R, rng) {
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // ribbons across the top and down the sides, slightly proud of the paper
    const band = mergeParts([
      { geometry: new THREE.BoxGeometry(1.02, 1.02, 0.12).translate(0, 0.5, 0), matrix: new THREE.Matrix4() },
      { geometry: new THREE.BoxGeometry(0.12, 1.02, 1.02).translate(0, 0.5, 0), matrix: new THREE.Matrix4() },
    ]);
    // a bow: two loops, a knot and two tails (in units of the box, scaled with it)
    const loop = new THREE.TorusGeometry(0.22, 0.05, 8, 20, P * 1.7);
    const bow = mergeParts([
      { geometry: loop.clone(), matrix: m4(0.14, 1.12, 0, 0, P / 2, P * 0.62) },
      { geometry: loop.clone(), matrix: m4(-0.14, 1.12, 0, 0, -P / 2, -P * 0.62) },
      { geometry: new THREE.SphereGeometry(0.07, 10, 8), matrix: m4(0, 1.04, 0) },
      { geometry: new THREE.BoxGeometry(0.08, 0.02, 0.3), matrix: m4(0.06, 1.02, 0.14, 0.2, 0.5, 0) },
      { geometry: new THREE.BoxGeometry(0.08, 0.02, 0.3), matrix: m4(-0.06, 1.02, 0.15, 0.2, -0.5, 0) },
    ]);
    const PAPER = ['#c41e2c', '#2a7a50', '#efe6d0', '#d0a23c', '#2f4b85', '#a3162a', '#f7f2e6', '#3d8a5e'];
    const RIBBON = { '#c41e2c': '#f0cf78', '#2a7a50': '#d42a36', '#efe6d0': '#c41e2c', '#d0a23c': '#8e0c18', '#2f4b85': '#efe2c4', '#a3162a': '#e8c46a', '#f7f2e6': '#2a7a50', '#3d8a5e': '#f2e6c8' };
    const papers = [];
    const ribbons = [];
    const bows = [];
    const add = (px, py, pz, w, h, d, ry, paper) => {
      papers.push({ m: m4(px, py, pz, 0, ry, 0, w, h, d), c: new THREE.Color(paper) });
      const rc = new THREE.Color(RIBBON[paper]);
      ribbons.push({ m: m4(px, py, pz, 0, ry, 0, w, h, d), c: rc });
      const bs = Math.min(w, d) * 1.1;
      bows.push({ m: m4(px, py + h - bs * 1.0 + 0.0, pz, 0, ry + rng.float(-0.4, 0.4), 0, bs, bs, bs), c: rc });
    };
    for (let i = 0; i < 26; i++) {
      const a = rng.float(0, P * 2);
      const r = rng.chance(0.65) ? rng.float(2.4, 4.4) : rng.float(4.6, 6.0); // under the boughs, and a few in front
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const w = rng.float(0.32, 0.78);
      const h = rng.float(0.26, 0.62);
      const d = rng.float(0.32, 0.74);
      const paper = rng.pick(PAPER);
      const ry = rng.float(0, P);
      add(px, 0.02, pz, w, h, d, ry, paper);
      if (rng.chance(0.35)) {
        const s2 = Math.min(w, d) * rng.float(0.5, 0.72);
        add(px + rng.float(-0.05, 0.05), 0.02 + h, pz + rng.float(-0.05, 0.05), s2, s2 * rng.float(0.7, 1.1), s2, ry + rng.float(-0.6, 0.6), rng.pick(PAPER));
      }
    }
    // the tree's lights fall on the gifts beneath it: a warm glow of their own colour
    const glow = (mat, k) => {
      mat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.82, 0.6) * ${k};`);
      };
      mat.customProgramCacheKey = () => `gift-glow-${k}`;
      return mat;
    };
    const paperMat = glow(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.05 }), '0.16');
    const satinMat = glow(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32, metalness: 0.25 }), '0.2');
    const mk = (geo, list, mat) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((o, i) => {
        im.setMatrixAt(i, o.m);
        im.setColorAt(i, o.c);
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      im.name = 'TreeGifts';
      this.group.add(im);
    };
    mk(box, papers, paperMat);
    mk(band, ribbons, satinMat);
    mk(bow, bows, satinMat);
  }

  /** While the collision map is drawn from above, the grand tree stands as a solid ring. */
  beginCollision() {
    if (this.treeProxy) this.ctx.scene.add(this.treeProxy);
  }

  endCollision() {
    if (this.treeProxy) this.ctx.scene.remove(this.treeProxy);
  }

  // ------------------------------------------------------------------ avenue
  // lamps along the forest trail, alternating sides, so it reads at night
  createTrailLights() {
    const pts = FOREST_TRAIL;
    let along = 0;
    let next = 6;
    let side = 1;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      along += len;
      if (along < next) continue;
      next += 12;
      side = -side;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const x = bx + nx * 1.75 * side;
      const z = bz + nz * 1.75 * side;
      this.ctx.props.lamps.add(m4(x, this.ctx.heightAt(x, z), z, 0, Math.atan2(-nx * side, -nz * side) - P / 2, 0));
      this.ctx.pools.add(x - nx * side * 0.8, z - nz * side * 0.8, 4.2, '#ffb36b', 0.5);
    }
  }

  createAvenue(g, M) {
    const props = this.ctx.props;
    const rng = this.rng;
    // lamps and candy canes lining the avenue
    for (let zz = 18; zz <= 74; zz += 11) {
      const cx = zz > 60 ? -(zz - 60) * 0.2 : 0;
      for (const s of [-1, 1]) {
        const lx = cx + s * (AVENUE.width / 2 + 1.2);
        const y = this.ctx.heightAt(lx, zz);
        props.lamps.add(m4(lx, y, zz, 0, s > 0 ? -P / 2 : P / 2, 0));
        this.ctx.pools.add(lx, zz, 4.2, '#ffb36b', 0.55);
      }
    }
    for (let zz = 15; zz <= 66; zz += 3.6) {
      const cx = zz > 60 ? -(zz - 60) * 0.2 : 0;
      for (const s of [-1, 1]) {
        const lx = cx + s * (AVENUE.width / 2 + 0.55);
        props.candyCanes.add(m4(lx, this.ctx.heightAt(lx, zz), zz, 0, s > 0 ? P : 0, 0, 1.0));
      }
    }
    // glowing arches of light over the avenue
    const ledMat = M.cyanLED;
    for (let i = 0; i < 6; i++) {
      const zz = 21 + i * 5.2;
      const w = AVENUE.width + 1.6;
      const h = 4.1;
      const pts = [];
      for (let k = 0; k <= 32; k++) {
        const t = k / 32;
        const a = P - t * P;
        pts.push(new THREE.Vector3(Math.cos(a) * (w / 2), Math.sin(a) * h, zz));
      }
      const frame = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.07, 6, false);
      g.add(new THREE.Mesh(frame, M.iron));
      const inner = pts.map((p) => new THREE.Vector3(p.x * 0.93, p.y * 0.95, p.z));
      const led = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(inner), 64, 0.04, 6, false);
      const ledMesh = new THREE.Mesh(led, i % 2 ? M.whiteLED : ledMat);
      ledMesh.userData.noShadow = true;
      g.add(ledMesh);
      this.ctx.fairy.addStrand(pts.map((p) => p.clone().setY(p.y + 0.1)), { spacing: 0.24, colors: i % 2 ? ['cyan', 'white'] : ['white', 'warm'], wire: false, intensity: 7 });
      for (const s of [-1, 1]) {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.3, 8), M.iron);
        base.position.set((s * w) / 2, 0.15, zz);
        g.add(base);
      }
      this.ctx.pools.add(0, zz, 3.2, i % 2 ? '#bfe8ff' : '#7fe0ff', 0.35);
    }
    // illuminated star sculptures marking the village entrance
    for (const s of [-1, 1]) {
      const sx = s * 5.2;
      const sz = 58;
      const y = this.ctx.heightAt(sx, sz);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8), M.iron);
      pole.position.set(sx, y + 2.2, sz);
      g.add(pole);
      this.addStar(new THREE.Vector3(sx, y + 5.0, sz), 0.85, 0);
      this.ctx.pools.add(sx, sz, 3.5, '#ffd080', 0.45);
    }
    // a few benches along the avenue
    for (const [bx, bz, r] of [[-4.6, 36, P / 2], [4.6, 47, -P / 2], [-4.6, 52, P / 2]]) {
      props.benches.add(m4(bx, this.ctx.heightAt(bx, bz), bz, 0, r, 0));
    }
  }

  // ------------------------------------------------------------------ snowmen
  createSnowmen(g, M) {
    const spots = [
      [-13.5, 19.5, 0.3, 1.0],
      [33.5, 11.5, -0.9, 0.9],
      [-27, 33, 0.6, 1.1],
      [8.5, 30, -0.4, 0.8],
      [-40, -18, 0.9, 0.95],
    ];
    for (const [x, z, ry, s] of spots) {
      const sm = this.snowman(M);
      sm.position.set(x, this.ctx.heightAt(x, z), z);
      sm.rotation.y = Math.atan2(46 - x, 66 - z) + ry * 0.5;
      sm.scale.setScalar(s);
      g.add(sm);
    }
  }

  /** One snowman, facing +z, standing on y = 0 (the village's, and the sledding hill's). */
  snowman(M = this.ctx.materials) {
    const sm = new THREE.Group();
    const add = (geo, mat, px, py, pz, rx = 0, rry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.rotation.set(rx, rry, rz);
      sm.add(m);
      return m;
    };
    const r1 = 0.72;
    const r2 = 0.52;
    const r3 = 0.37;
    const y1 = r1 * 0.85;
    const y2 = y1 + r1 * 0.75 + r2 * 0.7;
    const y3 = y2 + r2 * 0.75 + r3 * 0.75;
    add(new THREE.SphereGeometry(r1, 24, 16), M.snow, 0, y1, 0).scale.set(1, 0.92, 1);
    add(new THREE.SphereGeometry(r2, 22, 14), M.snow, 0, y2, 0);
    add(new THREE.SphereGeometry(r3, 20, 14), M.snow, 0, y3, 0);
    for (const ex of [-0.12, 0.12]) add(new THREE.SphereGeometry(0.045, 8, 6), M.coal, ex, y3 + 0.08, r3 * 0.92);
    add(new THREE.ConeGeometry(0.06, 0.38, 10), M.carrot, 0, y3 - 0.02, r3 + 0.16, P / 2, 0, 0);
    for (let i = 0; i < 5; i++) {
      const a = -0.5 + i * 0.25;
      add(new THREE.SphereGeometry(0.035, 6, 5), M.coal, Math.sin(a) * 0.22, y3 - 0.16 + Math.abs(a) * -0.05 + (i === 2 ? -0.04 : 0), r3 * 0.85 + Math.cos(a) * 0.04);
    }
    for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(0.05, 8, 6), M.coal, 0, y2 + 0.2 - i * 0.22, r2 * 0.97 - Math.abs(i - 1) * 0.04);
    add(new THREE.TorusGeometry(r3 * 0.88, 0.075, 8, 24), M.scarf, 0, y3 - r3 * 0.62, 0, P / 2, 0, 0);
    add(new THREE.BoxGeometry(0.16, 0.5, 0.05), M.scarf, 0.18, y3 - r3 * 0.85, r3 * 0.72, 0.2, 0, 0.25);
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 20), M.coal, 0, y3 + r3 * 0.82, 0, -0.12, 0, 0);
    add(new THREE.CylinderGeometry(0.24, 0.25, 0.42, 20), M.coal, 0, y3 + r3 * 0.82 + 0.22, -0.03, -0.12, 0, 0);
    add(new THREE.CylinderGeometry(0.255, 0.255, 0.08, 20), M.scarf, 0, y3 + r3 * 0.82 + 0.08, -0.01, -0.12, 0, 0);
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.025, 0.035, 1.0, 6), M.bark, sx * (r2 + 0.32), y2 + 0.2, 0, 0, 0, sx * -1.0);
      add(new THREE.CylinderGeometry(0.015, 0.02, 0.25, 5), M.bark, sx * (r2 + 0.66), y2 + 0.5, 0.02, 0, 0, sx * -0.3);
    }
    return sm;
  }

  // ------------------------------------------------------------------ luminous wire orbs
  createOrbs(M) {
    const spots = [
      [-6.5, 24, 1.0, 'cyan'],
      [6.5, 29, 0.8, 'white'],
      [-7, 41, 1.2, 'white'],
      [7, 45, 0.9, 'cyan'],
      [18, 26, 0.9, 'cyan'],
      [-17, 12.5, 0.8, 'cyan'],
      [10, -20, 0.9, 'white'],
      [-10, -20, 1.0, 'cyan'],
    ];
    const edges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1, 1));
    for (const [x, z, r, kind] of spots) {
      const c = kind === 'cyan' ? new THREE.Color(0.25, 1.5, 2.4) : new THREE.Color(1.9, 1.75, 1.5);
      const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: c }));
      const y = this.ctx.heightAt(x, z) + r * 0.95;
      lines.position.set(x, y, z);
      lines.scale.setScalar(r);
      this.group.add(lines);
      // bulbs on every vertex of the lattice
      const pos = new THREE.IcosahedronGeometry(1, 1).attributes.position;
      const seen = new Set();
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        const key = v.toArray().map((n) => n.toFixed(2)).join();
        if (seen.has(key)) continue;
        seen.add(key);
        this.ctx.fairy.addBulb(v.multiplyScalar(r).add(lines.position), kind === 'cyan' ? 'cyan' : 'white', 0.7, 3.2);
      }
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: radialGlow('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: kind === 'cyan' ? new THREE.Color(0.2, 0.7, 1.0) : new THREE.Color(0.9, 0.8, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.22 })
      );
      glow.position.copy(lines.position);
      glow.scale.setScalar(r * 2.2);
      this.group.add(glow);
      this.ctx.pools.add(x, z, r * 3, kind === 'cyan' ? '#6fd8ff' : '#ffe2b0', 0.4);
      this.orbs.push(lines);
    }
  }

  // ------------------------------------------------------------------ deferred builds
  /**
   * The smaller decorated trees round the village: real firs from the conifer system (two forms,
   * snowed and with a tree well, like the forest), lit with strands of bulbs and hung with baubles
   * at their branch tips, a star on top.
   */
  buildSmallTrees() {
    const M = this.ctx.materials;
    const rng = this.rng;
    const ornColors = ['#c4161c', '#d9a630', '#d9d9e6', '#b8202a', '#e3cfa1'];
    const orn = [];
    this.dressedFirs ??= [buildConifer(DRESSED_FIR), buildConifer({ ...DRESSED_FIR, seed: 812, whorls: 13, radius: 1.55, asym: 0.08 })];
    const mat = treeMaterial();
    this.smallTrees.forEach((t, i) => {
      const F = this.dressedFirs[i % this.dressedFirs.length];
      const s = t.height / F.height;
      const y = this.ctx.heightAt(t.x, t.z) - 0.12;
      const mesh = new THREE.Mesh(F.geometry, mat);
      mesh.position.set(t.x, y, t.z);
      mesh.scale.setScalar(s);
      mesh.rotation.y = i * 1.3;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'DressedFir';
      this.group.add(mesh);
      mesh.updateMatrixWorld();
      const world = (p) => p.clone().applyMatrix4(mesh.matrixWorld);
      const nb = Math.round(70 + t.height * 14);
      for (let k = 0; k < nb; k++) {
        const { p, br } = F.branchPoint(rng, 0.55, 1.0);
        if (br.y > F.height * (t.snug ? 0.97 : 0.92)) continue;
        const w = world(p);
        w.y += 0.04;
        this.ctx.fairy.addBulb(w, rng.pick(t.colors), 0.85, 6.5);
      }
      for (let k = 0; k < Math.round(10 + t.height * 3); k++) {
        const { p, br } = F.branchPoint(rng, 0.75, 1.0);
        if (br.y > F.height * 0.85) continue;
        orn.push({ p: world(p), c: rng.pick(ornColors), s: (0.05 + rng.float(0, 0.03)) * Math.max(1, s * 1.1) });
      }
      // topper
      this.addStar(new THREE.Vector3(t.x, y + t.height * 0.98 + (t.snug ? 0.07 : 0.2), t.z), 0.26 * s * 1.4, rng.float(0, P));
      this.ctx.pools.add(t.x, t.z, t.height * 0.9, '#ffb36b', 0.35);
    });
    if (orn.length) {
      const im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), M.ornament, orn.length);
      orn.forEach((o, i) => {
        im.setMatrixAt(i, m4(o.p.x, o.p.y - 0.05 - o.s, o.p.z, 0, 0, 0, o.s));
        im.setColorAt(i, new THREE.Color(o.c));
      });
      im.computeBoundingSphere();
      this.group.add(im);
    }
  }

  buildStars() {
    if (!this.stars.length) return;
    const M = this.ctx.materials;
    const im = new THREE.InstancedMesh(starGeometry(1, 0.42, 0.25), M.starGlow, this.stars.length);
    this.stars.forEach((s, i) => {
      im.setMatrixAt(i, m4(s.position.x, s.position.y, s.position.z, 0, s.ry, 0, s.size));
    });
    im.computeBoundingSphere();
    this.group.add(im);
    this.starMesh = im;
  }

  update(dt, t) {
    // stars slowly turn so they catch the light
    if (this.starMesh) {
      const m = new THREE.Matrix4();
      this.stars.forEach((s, i) => {
        m.copy(m4(s.position.x, s.position.y + Math.sin(t * 1.2 + i) * 0.05, s.position.z, 0, s.ry + t * 0.4, 0, s.size));
        this.starMesh.setMatrixAt(i, m);
      });
      this.starMesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.orbs.length; i++) this.orbs[i].rotation.y = t * 0.15 * (i % 2 ? 1 : -1);
  }
}
