// Alpine village architecture built from procedural parts: stone foundations, timber or
// log walls, snow-loaded gable roofs with icicles, framed glowing windows, doors with
// porches, signs, awnings and chimneys. Every building is batched by material afterwards
// so a detailed chalet costs only a dozen draw calls.
import * as THREE from 'three';
import { RNG, noise2, smoothstep } from '../utils/random.js';
import { box, roundedBox, scaleUV, batchByMaterial, m4, PropInstancer, mergeParts, sagCurve } from '../utils/geometry.js';
import { signTexture, displayWindow, makeCanvas, canvasTexture, windowGlow } from '../utils/textures.js';
import { BUILDINGS, buildingFacing } from './layout.js';
import { addPresentPile } from './Props.js';
import { MULTI } from '../systems/FairyLights.js';

const P = Math.PI;
const FH = 0.55; // foundation height
export const SKIN = 0.1; // wall thickness of the shops you can walk into
// their front doors: centre along the wall, width and height (the interiors use the same numbers)
export const SHOP_DOORS = {
  cafe: { u: 0, w: 1.5, h: 2.35, double: true },
  gift: { u: 0, w: 1.7, h: 2.45, double: true },
  bakery: { u: 1.6, w: 1.25, h: 2.3, double: false },
};

function stripeTexture(c1, c2, stripes = 8) {
  const cv = makeCanvas(256, 64);
  const c = cv.getContext('2d');
  for (let i = 0; i < stripes; i++) {
    c.fillStyle = i % 2 ? c2 : c1;
    c.fillRect((i * 256) / stripes, 0, 256 / stripes + 1, 64);
  }
  return canvasTexture(cv);
}

// ----------------------------------------------------------------------------
class Building {
  constructor(ctx, def, rng) {
    this.ctx = ctx;
    this.M = ctx.materials;
    this.def = def;
    this.rng = rng;
    this.root = new THREE.Group();
    this.root.name = def.id;
    this.ry = buildingFacing(def);
    this.matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(def.x, 0, def.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.ry),
      new THREE.Vector3(1, 1, 1)
    );
    this.frames = {};
  }

  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = this.root) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  // building-local -> world
  world(x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.matrix);
  }
  worldM(local) {
    return this.matrix.clone().multiply(local);
  }

  // A frame on one wall: u runs along the wall, y up, z out of the wall.
  frame(face) {
    const { w, d } = this;
    const key = face;
    if (this.frames[key]) return this.frames[key];
    const g = new THREE.Group();
    if (face === 'front') g.position.set(0, 0, d / 2);
    if (face === 'back') {
      g.position.set(0, 0, -d / 2);
      g.rotation.y = P;
    }
    if (face === 'left') {
      g.position.set(-w / 2, 0, 0);
      g.rotation.y = -P / 2;
    }
    if (face === 'right') {
      g.position.set(w / 2, 0, 0);
      g.rotation.y = P / 2;
    }
    this.root.add(g);
    g.updateMatrix();
    const f = {
      group: g,
      toWorld: (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(g.matrix).applyMatrix4(this.matrix),
      worldM: (local) => this.matrix.clone().multiply(g.matrix).multiply(local),
      add: (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => this.add(geo, mat, x, y, z, rx, ry, rz, g),
    };
    this.frames[key] = f;
    return f;
  }

  /** Like frame(), on a separate root: for the porch of a walk-in shop (its steps, door frame,
   *  reveals and canopy), which stays drawn while the camera is inside the shop and the rest of
   *  the building is hidden, so the doorway looks out onto them. */
  porchFrame(face) {
    this.porchRoot ??= new THREE.Group();
    this.porchFrames ??= {};
    if (this.porchFrames[face]) return this.porchFrames[face];
    const f = this.frame(face);
    const g = new THREE.Group();
    g.matrix.copy(f.group.matrix);
    g.matrix.decompose(g.position, g.quaternion, g.scale);
    this.porchRoot.add(g);
    const pf = { ...f, group: g, add: (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => this.add(geo, mat, x, y, z, rx, ry, rz, g) };
    this.porchFrames[face] = pf;
    return pf;
  }

  // ------------------------------------------------------------------ shell
  /** opening: a real doorway in the front wall ({ u, w, h }), for the shops you can walk into. Their
   *  walls are then a skin SKIN thick instead of a solid block, so the room inside (its own walls
   *  2 cm further in) shows through the open door. */
  shell({ w, d, H, wallMat, cornerMat = this.M.timber, bandMat = this.M.timber, floors = 1, opening = null }) {
    Object.assign(this, { w, d, H });
    const M = this.M;
    this.add(box(w + 0.34, FH, d + 0.34, 1.5), M.stone, 0, FH / 2, 0);
    if (!opening) this.add(box(w, H, d, 2.2), wallMat, 0, FH + H / 2, 0);
    else {
      const T = SKIN;
      this.add(box(T, H, d, 2.2), wallMat, -w / 2 + T / 2, FH + H / 2, 0);
      this.add(box(T, H, d, 2.2), wallMat, w / 2 - T / 2, FH + H / 2, 0);
      this.add(box(w, H, T, 2.2), wallMat, 0, FH + H / 2, -d / 2 + T / 2);
      // the front in three pieces round the doorway, the logs running on across them
      const { u, w: ow, h: oh } = opening;
      for (const [x0, x1, y0, y1] of [
        [-w / 2, u - ow / 2, FH, FH + H],
        [u + ow / 2, w / 2, FH, FH + H],
        [u - ow / 2, u + ow / 2, FH + oh, FH + H],
      ]) {
        const g = box(x1 - x0, y1 - y0, T, 2.2);
        g.translate((x0 + x1) / 2, (y0 + y1) / 2, d / 2 - T / 2);
        const pos = g.attributes.position;
        const nrm = g.attributes.normal;
        const uv = g.attributes.uv;
        for (let i = 0; i < pos.count; i++) if (nrm.getZ(i) > 0.5) uv.setXY(i, (pos.getX(i) + w / 2) / 2.2, (pos.getY(i) - FH) / 2.2);
        this.add(g, wallMat);
      }
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) this.add(box(0.3, H + 0.1, 0.3, 1), cornerMat, (sx * w) / 2, FH + H / 2, (sz * d) / 2);
    const bands = [FH + 0.08, FH + H - 0.06];
    for (let f = 1; f < floors; f++) bands.push(FH + (H * f) / floors);
    for (const y of bands) {
      for (const sz of [-1, 1]) this.add(box(w + 0.36, 0.2, 0.12, 1), bandMat, 0, y, (sz * (d + 0.06)) / 2);
      for (const sx of [-1, 1]) this.add(box(0.12, 0.2, d + 0.36, 1), bandMat, (sx * (w + 0.06)) / 2, y, 0);
    }
    // (snow drifts against the walls are added in finish(), once the doors are known)
  }

  /**
   * Snow banked against the walls: one continuous drift per wall, deepest against the timber and
   * running out over a metre or so, rising and falling along its length, tapering round the
   * corners, with a gap at every door. Fronts only on the houses (the shops and stalls have
   * terraces, counters and displays there).
   */
  drifts() {
    const { w, d, M } = this;
    if (!w || !d) return;
    const faces = ['left', 'right', 'back'];
    if (this.def.type === 'house') faces.push('front');
    // a concave bank: steep against the wall, easing out into the snow
    const zs = [-0.06, 0.16, 0.42, 0.78, 1.2, 1.7];
    const hs = [1.0, 0.8, 0.5, 0.22, 0.06, -0.05];
    for (const face of faces) {
      const f = this.frame(face);
      const len = face === 'front' || face === 'back' ? w : d;
      const gaps = (this.doorSpans || []).filter((s) => s.face === face);
      const base = this.rng.float(0.36, 0.58);
      const seed = this.rng.float(0, 100);
      const out = this.rng.float(0.85, 1.25);
      const n = Math.max(4, Math.round((len + 0.5) / 0.3));
      const pos = [];
      const uvs = [];
      const idx = [];
      for (let i = 0; i <= n; i++) {
        const u = -len / 2 - 0.25 + ((len + 0.5) * i) / n;
        let H = base * (0.65 + 0.7 * (noise2(u * 0.45 + seed, seed * 0.3) * 0.5 + 0.5));
        // taper round the corners, open at the doors
        H *= smoothstep(len / 2 + 0.25, len / 2 - 0.45, Math.abs(u));
        for (const g of gaps) H *= smoothstep(g.half, g.half + 0.7, Math.abs(u - g.u));
        for (let j = 0; j < zs.length; j++) {
          const wob = noise2(u * 1.3 + j, seed + j * 0.7) * 0.06;
          pos.push(u, Math.max(-0.05, H * hs[j] + (j > 0 && j < 5 ? wob : 0)), zs[j] * out * (0.8 + H));
          uvs.push(u * 0.5, zs[j]);
        }
      }
      const J = zs.length;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < J - 1; j++) {
          const a = i * J + j;
          // counter-clockwise seen from above (out of the wall x along it = up)
          idx.push(a, a + 1, a + J, a + 1, a + J + 1, a + J);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = f.add(g, M.snow, 0, 0, 0);
      m.receiveShadow = true;
    }
  }

  // ------------------------------------------------------------------ roof
  roof({ pitch = 0.68, overhang = 0.75, overZ = 0.65, trim = this.M.trimCream, gableMat = this.M.woodVertical, snowDepth = 0.34, lights = true, lightColors = ['warm'], horns = true, chimney = null }) {
    const { w, d, H, M } = this;
    const y0 = FH + H;
    const R = (w / 2) * Math.tan(pitch);
    this.ridgeY = y0 + R;
    this.gableR = R;
    // gable fill
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, R)]);
    const gg = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    gg.translate(0, 0, -d / 2);
    scaleUV(gg, 0.45);
    this.add(gg, gableMat, 0, y0, 0);

    const t = 0.22;
    const D = d + overZ * 2;
    const slopeLen = (w / 2 + overhang) / Math.cos(pitch);
    const ridge = new THREE.Vector3(0, this.ridgeY, 0);
    for (const s of [-1, 1]) {
      const dir = new THREE.Vector3(s * Math.cos(pitch), -Math.sin(pitch), 0);
      const nrm = new THREE.Vector3(s * Math.sin(pitch), Math.cos(pitch), 0);
      const rz = -s * pitch;
      const at = (along, out) => ridge.clone().addScaledVector(dir, along).addScaledVector(nrm, out);
      let p = at(slopeLen / 2, t / 2);
      this.add(box(slopeLen, t, D, 2), M.roofUnder, p.x, p.y, p.z, 0, 0, rz);
      p = at(slopeLen / 2 + 0.05, t + snowDepth / 2 - 0.06);
      this.add(roundedBox(slopeLen + 0.12, snowDepth, D + 0.16, 0.13, 3), M.snowRoof, p.x, p.y, p.z, 0, 0, rz);
      // soft rounded snow lip curling over the eave
      p = at(slopeLen + 0.04, t + snowDepth * 0.3);
      const lip = this.add(new THREE.CylinderGeometry(snowDepth * 0.55, snowDepth * 0.55, D + 0.12, 14), M.snowRoof, p.x, p.y, p.z, P / 2, 0, 0);
      lip.scale.set(1, 1, 0.75);
      // barge boards on the gable ends
      for (const sz of [-1, 1]) {
        p = at(slopeLen / 2, t / 2 - 0.1);
        this.add(box(slopeLen + 0.04, 0.34, 0.08, 1), trim, p.x, p.y, (sz * (D + 0.08)) / 2, 0, 0, rz);
      }
      // icicles along the eave
      const eave = at(slopeLen, -0.02);
      let z = -D / 2 + 0.15;
      while (z < D / 2 - 0.1) {
        const len = this.rng.chance(0.15) ? this.rng.float(0.55, 0.95) : this.rng.float(0.12, 0.45);
        this.ctx.props.icicles.add(this.worldM(m4(eave.x, eave.y, z, 0, 0, 0, this.rng.float(0.7, 1.3), len, this.rng.float(0.7, 1.3))));
        z += this.rng.float(0.16, 0.42);
      }
      this.eave = this.eave || {};
      this.eave[s] = at(slopeLen, t);
    }
    // ridge snow
    const rc = this.add(new THREE.CylinderGeometry(0.3, 0.3, D + 0.16, 14), M.snowRoof, 0, this.ridgeY + t / Math.cos(pitch) + snowDepth * 0.45, 0, P / 2, 0, 0);
    rc.scale.set(1.2, 1, 0.7);
    // alpine crossed gable boards
    if (horns) {
      for (const s of [-1, 1]) {
        this.add(box(1.15, 0.13, 0.08, 1), trim, s * 0.3 * Math.cos(pitch), this.ridgeY + 0.3 * Math.sin(pitch) + 0.3, (D + 0.2) / 2, 0, 0, s * pitch);
      }
    }
    // fairy lights along the front barge boards
    if (lights) {
      const zF = D / 2 + 0.16;
      const l = this.eave[-1];
      const r = this.eave[1];
      const top = new THREE.Vector3(0, this.ridgeY + 0.12, zF);
      const pts = [
        ...sagCurve(this.world(l.x - 0.05, l.y - 0.1, zF), this.world(top.x, top.y, top.z), 0.12, 12),
        ...sagCurve(this.world(top.x, top.y, top.z), this.world(r.x + 0.05, r.y - 0.1, zF), 0.12, 12).slice(1),
      ];
      this.ctx.fairy.addStrand(pts, { spacing: 0.32, colors: lightColors });
    }
    if (chimney) this.chimney(chimney.x, chimney.z, pitch, chimney.size || 0.85);
  }

  chimney(x, z, pitch, size = 0.85) {
    const M = this.M;
    const roofY = this.ridgeY - Math.abs(x) * Math.tan(pitch);
    const top = this.ridgeY + 1.3;
    const bottom = roofY - 0.8;
    const h = top - bottom;
    this.add(box(size, h, size, 1.2), M.stone, x, bottom + h / 2, z);
    this.add(box(size + 0.22, 0.14, size + 0.22, 1), M.stone, x, top + 0.07, z);
    this.add(roundedBox(size + 0.1, 0.2, size + 0.1, 0.08), M.snowRoof, x, top + 0.2, z);
    this.add(box(size * 0.5, 0.06, size * 0.5, 1), M.charcoal, x, top + 0.31, z);
    this.ctx.particles.addSmoke(this.world(x, top + 0.4, z), { size: 1.3 + size * 0.6 });
  }

  // ------------------------------------------------------------------ openings
  window(face, u, y, ww, wh, { variant = null, trim = this.M.trimCream, shutters = null, flowers = false, mullions = true, pool = true } = {}) {
    const M = this.M;
    const f = this.frame(face);
    const mat = M.windows[variant ?? this.rng.int(0, M.windows.length - 1)];
    f.add(new THREE.PlaneGeometry(ww, wh), mat, u, y, 0.014);
    const ft = 0.1;
    f.add(box(ww + ft * 2, ft, 0.13, 1), trim, u, y + wh / 2 + ft / 2, 0.065);
    f.add(box(ww + ft * 2, ft, 0.13, 1), trim, u, y - wh / 2 - ft / 2, 0.065);
    f.add(box(ft, wh, 0.13, 1), trim, u - ww / 2 - ft / 2, y, 0.065);
    f.add(box(ft, wh, 0.13, 1), trim, u + ww / 2 + ft / 2, y, 0.065);
    if (mullions) {
      f.add(box(0.05, wh, 0.05, 1), trim, u, y, 0.04);
      f.add(box(ww, 0.05, 0.05, 1), trim, u, y + wh * 0.12, 0.04);
    }
    // sill + snow
    f.add(box(ww + 0.36, 0.08, 0.28, 1), trim, u, y - wh / 2 - 0.12, 0.13);
    f.add(roundedBox(ww + 0.3, 0.1, 0.25, 0.045), M.snow, u, y - wh / 2 - 0.04, 0.14);
    // lintel + snow
    f.add(box(ww + 0.44, 0.16, 0.17, 1), M.timber, u, y + wh / 2 + 0.17, 0.085);
    f.add(roundedBox(ww + 0.38, 0.09, 0.17, 0.04), M.snow, u, y + wh / 2 + 0.29, 0.09);
    if (shutters) {
      for (const s of [-1, 1]) {
        f.add(box(ww * 0.5, wh + 0.08, 0.05, 1), shutters, u + s * (ww * 0.75 + 0.14), y, 0.03);
      }
    }
    if (flowers) {
      f.add(box(ww + 0.12, 0.24, 0.26, 1), M.woodDark, u, y - wh / 2 - 0.3, 0.16);
      for (let i = 0; i < 5; i++) {
        const gx = u - ww / 2 + ((i + 0.5) / 5) * ww;
        f.add(new THREE.ConeGeometry(0.13, 0.32, 6), M.needles, gx, y - wh / 2 - 0.05, 0.16 + this.rng.float(-0.04, 0.04));
      }
      f.add(roundedBox(ww + 0.05, 0.07, 0.2, 0.03), M.snow, u, y - wh / 2 + 0.02, 0.2);
      // berries poking through
      for (let i = 0; i < 6; i++) this.ctx.fairy.addBulb(f.toWorld(u + this.rng.float(-ww / 2, ww / 2), y - wh / 2 + 0.02, 0.22), 'red', 0.5, 1.5);
    }
    if (pool && y < 3.2) {
      const p = f.toWorld(u, 0, 1.6);
      this.ctx.pools.add(p.x, p.z, Math.max(1.8, ww * 1.5), '#ff9a45', 0.32);
    }
  }

  displayWindow(face, u, y, ww, wh, kind, frameMat) {
    const M = this.M;
    const f = this.frame(face);
    const tex = displayWindow(kind);
    const mat = new THREE.MeshStandardMaterial({ color: '#1a0f08', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.25, roughness: 0.1, metalness: 0.2 });
    f.add(new THREE.PlaneGeometry(ww, wh), mat, u, y, 0.016);
    const ft = 0.16;
    f.add(box(ww + ft * 2, ft, 0.2, 1), frameMat, u, y + wh / 2 + ft / 2, 0.1);
    f.add(box(ww + ft * 2, ft, 0.2, 1), frameMat, u, y - wh / 2 - ft / 2, 0.1);
    f.add(box(ft, wh, 0.2, 1), frameMat, u - ww / 2 - ft / 2, y, 0.1);
    f.add(box(ft, wh, 0.2, 1), frameMat, u + ww / 2 + ft / 2, y, 0.1);
    f.add(box(0.06, wh, 0.06, 1), frameMat, u - ww / 6, y, 0.05);
    f.add(box(0.06, wh, 0.06, 1), frameMat, u + ww / 6, y, 0.05);
    f.add(box(ww, 0.06, 0.06, 1), frameMat, u, y + wh * 0.3, 0.05);
    // pediment cap and deep sill
    f.add(box(ww + 0.6, 0.2, 0.36, 1), frameMat, u, y + wh / 2 + 0.26, 0.18);
    f.add(box(ww + 0.4, 0.06, 0.28, 1), M.trimGold, u, y + wh / 2 + 0.13, 0.17);
    f.add(roundedBox(ww + 0.55, 0.12, 0.34, 0.05), M.snow, u, y + wh / 2 + 0.41, 0.19);
    f.add(box(ww + 0.4, 0.12, 0.4, 1), frameMat, u, y - wh / 2 - 0.2, 0.2);
    f.add(roundedBox(ww + 0.35, 0.1, 0.36, 0.045), M.snow, u, y - wh / 2 - 0.1, 0.21);
    f.add(box(ww + 0.3, y - wh / 2 - FH - 0.25, 0.1, 1), M.woodDark, u, (y - wh / 2 - 0.25 + FH) / 2, 0.06);
    const p = f.toWorld(u, 0, 2);
    this.ctx.pools.add(p.x, p.z, ww * 1.3, '#ffa24d', 0.45);
    // garland swag with lights over the window
    this.garland(f, u - ww / 2 - 0.2, u + ww / 2 + 0.2, y + wh / 2 + 0.05, 0.42, 0.28);
  }

  garland(f, u0, u1, y, sag, z = 0.25, colors = MULTI) {
    const pts = sagCurve(new THREE.Vector3(u0, y, z), new THREE.Vector3(u1, y, z), sag, 14);
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.09, 6, false);
    scaleUV(tube, 6, 1);
    f.add(tube, this.M.needles, 0, 0, 0);
    this.ctx.fairy.addStrand(
      pts.map((p) => f.toWorld(p.x, p.y + 0.06, p.z + 0.05)),
      { spacing: 0.3, colors, wire: false, intensity: 6 }
    );
    // bows at the ends
    for (const u of [u0, u1]) {
      f.add(new THREE.SphereGeometry(0.09, 8, 6), this.M.ribbon, u, y, z + 0.05);
    }
  }

  door(face, u, { dw = 1.25, dh = 2.3, mat = this.M.woodRed, trim = this.M.trimCream, canopy = true, wreathAbove = !canopy, lanterns = true, double = false, walkIn = false } = {}) {
    const M = this.M;
    const f = this.frame(face);
    const pf = walkIn ? this.porchFrame(face) : f; // steps, frame and canopy
    const yb = FH;
    (this.doorSpans ||= []).push({ face, u, half: dw / 2 + 0.9 });
    // steps
    pf.add(box(dw + 1.0, FH, 0.95, 1), M.stone, u, FH / 2, 0.47);
    pf.add(roundedBox(0.38, 0.12, 0.9, 0.05), M.snow, u - dw / 2 - 0.36, FH + 0.04, 0.47);
    pf.add(roundedBox(0.32, 0.1, 0.9, 0.04), M.snow, u + dw / 2 + 0.38, FH + 0.03, 0.47);
    // frame
    pf.add(box(0.16, dh + 0.16, 0.18, 1), trim, u - dw / 2 - 0.08, yb + dh / 2, 0.09);
    pf.add(box(0.16, dh + 0.16, 0.18, 1), trim, u + dw / 2 + 0.08, yb + dh / 2, 0.09);
    pf.add(box(dw + 0.5, 0.2, 0.2, 1), trim, u, yb + dh + 0.1, 0.1);
    if (walkIn) {
      // a real doorway (see shell's opening): its sides and head lined with boards through the
      // depth of the wall, an oak threshold; the leaves themselves are ShopDoorController's
      for (const s of [-1, 1]) pf.add(box(0.03, dh, SKIN + 0.04, 1), trim, u + s * (dw / 2 - 0.015), yb + dh / 2, -SKIN / 2 + 0.02);
      pf.add(box(dw, 0.03, SKIN + 0.04, 1), trim, u, yb + dh - 0.015, -SKIN / 2 + 0.02);
      pf.add(box(dw + 0.1, 0.035, SKIN + 0.18, 1), M.timber, u, yb + 0.0175, -SKIN / 2 + 0.09);
    } else {
      // door leaf (or two)
      const leaves = double ? 2 : 1;
      for (let i = 0; i < leaves; i++) {
        const lw = dw / leaves;
        const lu = u - dw / 2 + lw * (i + 0.5);
        f.add(box(lw - 0.02, dh, 0.07, 1), mat, lu, yb + dh / 2, 0.035);
        f.add(new THREE.PlaneGeometry(lw * 0.5, 0.5), M.windows[1], lu, yb + dh * 0.76, 0.075);
        f.add(box(lw * 0.5 + 0.08, 0.06, 0.04, 1), trim, lu, yb + dh * 0.76 - 0.27, 0.08);
        f.add(new THREE.SphereGeometry(0.05, 8, 6), M.brass, lu + (i === 0 ? 1 : -1) * lw * 0.34, yb + 1.05, 0.1);
      }
    }
    if (canopy) {
      const cw = dw + 1.5;
      const cp = 0.52;
      const cy = yb + dh + 0.45;
      const depth = 1.35;
      const sl = (cw / 2) / Math.cos(cp);
      const rise = (cw / 2) * Math.tan(cp);
      for (const s of [-1, 1]) {
        const cx = s * (cw / 4);
        pf.add(box(sl, 0.1, depth, 1), M.roofUnder, u + cx, cy + rise / 2, depth / 2, 0, 0, -s * cp);
        pf.add(roundedBox(sl + 0.08, 0.2, depth + 0.1, 0.08), M.snowRoof, u + cx + s * Math.sin(cp) * 0.13, cy + rise / 2 + Math.cos(cp) * 0.14, depth / 2, 0, 0, -s * cp);
        pf.add(box(0.12, 0.12, depth * 1.05, 1), M.timber, u + s * (cw / 2 - 0.25), cy - 0.15, depth * 0.48, 0, 0, 0);
        // diagonal bracket
        pf.add(box(0.1, 0.9, 0.1, 1), M.timber, u + s * (cw / 2 - 0.25), cy - 0.5, 0.36, 0.7, 0, 0);
        // icicles under the canopy edge
        for (let k = 0; k < 4; k++) {
          const ex = u + s * (cw / 2 + 0.02) - s * this.rng.float(0, 0.15);
          this.ctx.props.icicles.add(f.worldM(m4(ex, cy - 0.02, 0.15 + (k / 3) * (depth - 0.2), 0, 0, 0, 0.8, this.rng.float(0.1, 0.35), 0.8)));
        }
      }
      // gable infill on the canopy front with a wreath
      const tri = new THREE.Shape([new THREE.Vector2(-cw / 2 + 0.1, 0), new THREE.Vector2(cw / 2 - 0.1, 0), new THREE.Vector2(0, rise - 0.05)]);
      const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: false });
      scaleUV(tg, 0.5);
      pf.add(tg, M.woodVertical, u, cy, depth - 0.06);
      this.ctx.props.wreaths.add(f.worldM(m4(u, cy + rise * 0.38, depth + 0.02, 0, 0, 0, 0.55)));
      this.ctx.fairy.addStrand(
        [f.toWorld(u - cw / 2, cy - 0.02, depth + 0.05), f.toWorld(u, cy + rise + 0.05, depth + 0.05), f.toWorld(u + cw / 2, cy - 0.02, depth + 0.05)],
        { spacing: 0.22, colors: ['warm', 'white'] }
      );
    }
    if (wreathAbove) {
      this.ctx.props.wreaths.add(f.worldM(m4(u, yb + dh + 0.75, 0.16, 0, 0, 0, 1.0)));
    }
    if (lanterns) {
      for (const s of [-1, 1]) {
        const lu = u + s * (dw / 2 + 0.55);
        pf.add(box(0.06, 0.06, 0.32, 1), M.iron, lu, yb + dh - 0.05, 0.16);
        this.ctx.props.lanterns.add(f.worldM(m4(lu, yb + dh - 0.42, 0.33, 0, 0, 0, 0.85)));
      }
    }
    const p = f.toWorld(u, 0, 2.4);
    this.ctx.pools.add(p.x, p.z, 3.4, '#ffa04a', 0.55);
    this.doorWorld = f.toWorld(u, 0, 2.5);
  }

  sign(face, u, y, sw, sh, tex, { z = 0.05, lights = true, frameMat = this.M.timber } = {}) {
    const f = this.frame(face);
    f.add(box(sw + 0.2, sh + 0.2, 0.1, 1), frameMat, u, y, z);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.75, roughness: 0.55 });
    f.add(new THREE.PlaneGeometry(sw, sh), mat, u, y, z + 0.056);
    f.add(roundedBox(sw + 0.24, 0.1, 0.16, 0.04), this.M.snow, u, y + sh / 2 + 0.14, z);
    if (lights) {
      const pts = [];
      const hw = sw / 2 + 0.1;
      const hh = sh / 2 + 0.1;
      const zz = z + 0.08;
      pts.push(f.toWorld(u - hw, y - hh, zz), f.toWorld(u - hw, y + hh, zz), f.toWorld(u + hw, y + hh, zz), f.toWorld(u + hw, y - hh, zz), f.toWorld(u - hw, y - hh, zz));
      this.ctx.fairy.addStrand(pts, { spacing: 0.2, colors: ['white'], wire: false, intensity: 5, size: 0.7 });
    }
  }

  hangingSign(face, u, y, tex) {
    const M = this.M;
    const f = this.frame(face);
    const out = 1.5;
    f.add(box(0.07, 0.07, out, 1), M.iron, u, y, out / 2);
    f.add(new THREE.TorusGeometry(0.25, 0.025, 6, 16, P), M.iron, u, y - 0.02, 0.35, 0, P / 2, P);
    f.add(box(0.06, 0.6, 0.06, 1), M.iron, u, y - 0.3, 0.06);
    // the board hangs perpendicular to the wall
    const bw = 1.25;
    const bh = 0.95;
    const by = y - 0.15 - bh / 2;
    const bz = 0.25 + bw / 2;
    for (const zz of [0.45, out - 0.15]) f.add(box(0.02, 0.15, 0.02, 1), M.iron, u, y - 0.09, zz);
    f.add(box(0.06, bh, bw, 1), M.timber, u, by, bz);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.7, roughness: 0.55 });
    f.add(new THREE.PlaneGeometry(bw - 0.1, bh - 0.1), mat, u + 0.032, by, bz, 0, P / 2, 0);
    f.add(new THREE.PlaneGeometry(bw - 0.1, bh - 0.1), mat, u - 0.032, by, bz, 0, -P / 2, 0);
    f.add(roundedBox(0.12, 0.07, bw + 0.05, 0.03), M.snow, u, by + bh / 2 + 0.04, bz);
  }

  awning(face, u, y, aw, depth, tex) {
    const f = this.frame(face);
    const tilt = 0.38;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide });
    const cz = (depth / 2) * Math.cos(tilt);
    const cy = y - (depth / 2) * Math.sin(tilt);
    const a = new THREE.BoxGeometry(aw, 0.04, depth);
    scaleUV(a, aw / 2.4, 1);
    f.add(a, mat, u, cy, cz, tilt, 0, 0);
    const val = new THREE.BoxGeometry(aw, 0.3, 0.03);
    scaleUV(val, aw / 2.4, 1);
    const fy = y - depth * Math.sin(tilt);
    const fz = depth * Math.cos(tilt);
    f.add(val, mat, u, fy - 0.14, fz, 0, 0, 0);
    f.add(roundedBox(aw - 0.15, 0.09, depth - 0.12, 0.04), this.M.snow, u, cy + 0.06, cz - 0.02, tilt, 0, 0);
    for (const s of [-1, 1]) f.add(box(0.04, 0.04, depth * 1.05, 1), this.M.iron, u + s * (aw / 2 - 0.1), cy - 0.25, cz * 0.9, tilt + 0.5, 0, 0);
    this.ctx.fairy.addSwag(f.toWorld(u - aw / 2, fy - 0.3, fz + 0.04), f.toWorld(u + aw / 2, fy - 0.3, fz + 0.04), 0.12, { spacing: 0.25, colors: ['warm'] });
  }

  woodpile(face, u, z = 0.6) {
    const M = this.M;
    const f = this.frame(face);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 5 - row; i++) {
        const g = new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8);
        f.add(g, M.bark, u - 0.62 + i * 0.3 + row * 0.15, FH * 0 + 0.14 + row * 0.25, z, P / 2, 0, 0);
      }
    }
    f.add(roundedBox(1.3, 0.14, 1.1, 0.06), M.snow, u, 0.82, z);
  }

  finish() {
    this.drifts();
    this.root.applyMatrix4(this.matrix);
    if (this.porchRoot) {
      this.porchRoot.applyMatrix4(this.matrix);
      this.porch = batchByMaterial(this.porchRoot);
    }
    return batchByMaterial(this.root);
  }
}

// ----------------------------------------------------------------------------
export class VillageBuildings {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'VillageBuildings';
    const M = ctx.materials;
    this.rng = new RNG(2024);
    this.furniture = this.createFurniture(M);
    this.byId = {}; // id -> { group, w, d, H, ry, matrix }: the shop interiors fit themselves to these
    for (const def of BUILDINGS) {
      const b = new Building(ctx, def, new RNG(def.seed ? def.seed * 97 : def.id.length * 131));
      this[def.type](b, def);
      const g = b.finish();
      g.name = `Building_${def.id}`;
      this.group.add(g);
      if (b.porch) {
        b.porch.name = `Porch_${def.id}`;
        this.group.add(b.porch);
      }
      this.byId[def.id] = { group: g, porch: b.porch ?? null, w: b.w, d: b.d, H: b.H, ry: b.ry, matrix: b.matrix.clone() };
    }
    for (const inst of Object.values(this.furniture)) this.group.add(inst.build());
    ctx.scene.add(this.group);
  }

  createFurniture(M) {
    const table = mergeParts([
      { geometry: new THREE.CylinderGeometry(0.42, 0.42, 0.05, 20), matrix: m4(0, 0.76, 0) },
      { geometry: new THREE.CylinderGeometry(0.04, 0.05, 0.74, 8), matrix: m4(0, 0.38, 0) },
      { geometry: new THREE.CylinderGeometry(0.25, 0.28, 0.04, 16), matrix: m4(0, 0.02, 0) },
    ]);
    const tableSnow = mergeParts([{ geometry: new THREE.CylinderGeometry(0.38, 0.4, 0.05, 20), matrix: m4(0, 0.81, 0) }]);
    const mug = mergeParts([
      { geometry: new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), matrix: m4(0.12, 0.89, 0.05) },
      { geometry: new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), matrix: m4(-0.1, 0.89, -0.08) },
    ]);
    const chair = mergeParts([
      { geometry: box(0.42, 0.05, 0.42, 1), matrix: m4(0, 0.46, 0) },
      { geometry: box(0.42, 0.45, 0.04, 1), matrix: m4(0, 0.72, -0.2, -0.1) },
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ geometry: new THREE.BoxGeometry(0.035, 0.46, 0.035), matrix: m4(sx * 0.18, 0.23, sz * 0.18) }))),
    ]);
    const heater = mergeParts([
      { geometry: new THREE.CylinderGeometry(0.25, 0.3, 0.1, 16), matrix: m4(0, 0.05, 0) },
      { geometry: new THREE.CylinderGeometry(0.05, 0.05, 2.1, 8), matrix: m4(0, 1.1, 0) },
      { geometry: new THREE.ConeGeometry(0.45, 0.25, 16, 1, true), matrix: m4(0, 2.45, 0) },
    ]);
    const heaterGlow = mergeParts([{ geometry: new THREE.CylinderGeometry(0.1, 0.12, 0.3, 12), matrix: m4(0, 2.2, 0) }]);
    const heaterMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 1.8, 0.4) });
    return {
      tables: new PropInstancer('CafeTables', [
        { geometry: table, material: M.iron },
        { geometry: tableSnow, material: M.snow },
        { geometry: mug, material: M.ceramic },
      ]),
      chairs: new PropInstancer('CafeChairs', [{ geometry: chair, material: M.woodHoney }]),
      heaters: new PropInstancer('PatioHeaters', [
        { geometry: heater, material: M.iron },
        { geometry: heaterGlow, material: heaterMat, castShadow: false },
      ]),
      barrels: new PropInstancer('Barrels', [
        { geometry: new THREE.CylinderGeometry(0.34, 0.34, 0.85, 14).translate(0, 0.425, 0), material: M.woodWarm },
        {
          geometry: mergeParts([
            { geometry: new THREE.TorusGeometry(0.345, 0.02, 4, 18), matrix: m4(0, 0.18, 0, P / 2) },
            { geometry: new THREE.TorusGeometry(0.345, 0.02, 4, 18), matrix: m4(0, 0.67, 0, P / 2) },
          ]),
          material: M.iron,
        },
        { geometry: new THREE.SphereGeometry(0.33, 12, 6).scale(1, 0.25, 1).translate(0, 0.86, 0), material: M.snow },
      ]),
    };
  }

  // seating group in front of a facade
  seating(b, face, us, z) {
    const f = b.frame(face);
    for (const u of us) {
      const wm = f.worldM(m4(u, 0, z));
      this.furniture.tables.add(wm);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * P * 2 + 0.4;
        this.furniture.chairs.add(f.worldM(m4(u + Math.cos(a) * 0.68, 0, z + Math.sin(a) * 0.68, 0, -a - P / 2, 0)));
      }
      const p = f.toWorld(u, 0.95, z);
      this.ctx.fairy.addBulb(p, 'warm', 0.8, 5);
    }
  }

  // ------------------------------------------------------------------ café
  cafe(b) {
    const M = this.ctx.materials;
    const w = 11.5;
    const d = 8.5;
    const H = 6.2;
    const door = SHOP_DOORS.cafe;
    b.shell({ w, d, H, wallMat: M.logs, floors: 2, opening: door });
    b.roof({ pitch: 0.66, trim: M.trimCream, gableMat: M.woodVertical, chimney: { x: -2.6, z: -1.6, size: 0.95 }, lightColors: ['warm', 'white'] });
    const y1 = FH + 1.55;
    const y2 = FH + H * 0.5 + 1.45;
    b.door('front', door.u, { dw: door.w, dh: door.h, mat: M.woodGreen, double: true, walkIn: true });
    for (const u of [-4.15, -2.45, 2.45, 4.15]) b.window('front', u, y1, 1.35, 1.65, { variant: [0, 4, 2, 0][Math.abs(Math.round(u)) % 4] });
    const stripes = stripeTexture('#b8222a', '#f1e6cf', 10);
    b.awning('front', -3.3, FH + 2.75, 3.2, 1.35, stripes);
    b.awning('front', 3.3, FH + 2.75, 3.2, 1.35, stripes);
    for (const u of [-3.6, 0, 3.6]) b.window('front', u, y2, 1.2, 1.45, { shutters: M.woodGreen, flowers: true });
    b.sign('front', 0, FH + H + 1.15, 4.6, 1.15, signTexture('Hot Chocolate', { sub: 'café · est. 1887', icon: 'mug' }));
    b.window('front', 0, FH + H + 2.75, 0.8, 0.85, { variant: 1, mullions: true, pool: false });
    for (const face of ['left', 'right']) {
      for (const u of [-2.2, 1.8]) b.window(face, u, y1, 1.2, 1.5, { shutters: M.woodGreen });
      for (const u of [-2.2, 1.8]) b.window(face, u, y2, 1.1, 1.35, { shutters: M.woodGreen });
    }
    b.window('back', -2.5, y1, 1.2, 1.4);
    b.window('back', 2.5, y2, 1.1, 1.3);
    this.seating(b, 'front', [-4.3, -2.0], 3.8);
    this.seating(b, 'front', [2.3, 4.5], 3.8);
    this.seating(b, 'front', [-3.2, 3.3], 5.9);
    const f = b.frame('front');
    this.furniture.heaters.add(f.worldM(m4(-5.8, 0, 4.6)));
    this.furniture.heaters.add(f.worldM(m4(5.8, 0, 4.6)));
    for (const s of [-1, 1]) {
      const hp = f.toWorld(s * 5.8, 0, 4.6);
      this.ctx.pools.add(hp.x, hp.z, 3.2, '#ff7a2a', 0.5);
    }
    b.woodpile('left', 2.5);
    this.ctx.lighting.addPoint({ color: '#ffad5c', intensity: 38, distance: 22, position: f.toWorld(0, 3.6, 3.5) });
  }

  // ------------------------------------------------------------------ gift shop
  gift(b) {
    const M = this.ctx.materials;
    const w = 10.5;
    const d = 8;
    const H = 4.6;
    const door = SHOP_DOORS.gift;
    b.shell({ w, d, H, wallMat: M.woodRed, cornerMat: M.trimCream, bandMat: M.trimCream, opening: door });
    b.roof({ pitch: 0.72, trim: M.trimCream, gableMat: M.woodRed, chimney: { x: 2.4, z: -1.8 }, lightColors: MULTI });
    b.door('front', door.u, { dw: door.w, dh: door.h, mat: M.woodGreen, trim: M.trimCream, double: true, walkIn: true });
    b.displayWindow('front', -3.25, FH + 1.85, 2.6, 2.05, 'gifts', M.trimCream);
    b.displayWindow('front', 3.25, FH + 1.85, 2.6, 2.05, 'gifts', M.trimCream);
    b.sign('front', 0, FH + H + 1.05, 4.2, 1.1, signTexture('Gift Shop', { sub: 'gifts & wonders', icon: 'gift', bg: '#1f3d2b', border: '#d9b45a' }));
    b.window('front', 0, FH + H + 2.7, 0.8, 0.8, { variant: 3, pool: false });
    for (const face of ['left', 'right']) {
      for (const u of [-1.8, 1.8]) b.window(face, u, FH + 1.8, 1.2, 1.5, { shutters: M.woodGreen, trim: M.trimCream, flowers: true });
    }
    b.window('back', 0, FH + 1.8, 1.4, 1.4, { trim: M.trimCream });
    const f = b.frame('front');
    const rng = b.rng;
    for (const s of [-1, 1]) {
      const p = f.toWorld(s * 3.4, 0, 1.6);
      addPresentPile(this.ctx.props, rng, p.x, 0, p.z, { count: 7, spread: 1.0, scale: 1.0 });
    }
    const tp = f.toWorld(-6.6, 0, 1.4);
    this.ctx.decor.addSmallTree(tp.x, tp.z, 4.2, { colors: MULTI });
    const tp2 = f.toWorld(6.6, 0, 1.4);
    this.ctx.decor.addSmallTree(tp2.x, tp2.z, 3.4, { colors: ['gold', 'warm'] });
    this.ctx.lighting.addPoint({ color: '#ffb066', intensity: 34, distance: 20, position: f.toWorld(0, 3.4, 3.4) });
  }

  // ------------------------------------------------------------------ bakery
  bakery(b) {
    const M = this.ctx.materials;
    const w = 9.6;
    const d = 7.6;
    const H = 4.0;
    const door = SHOP_DOORS.bakery;
    b.shell({ w, d, H, wallMat: M.woodHoney, cornerMat: M.timber, opening: door });
    b.roof({ pitch: 0.75, trim: M.trimGreen, gableMat: M.woodVerticalLight, chimney: { x: -2.2, z: 1.2, size: 1.1 }, lightColors: ['warm'] });
    b.door('front', door.u, { dw: door.w, dh: door.h, mat: M.woodGreen, trim: M.trimGreen, walkIn: true });
    b.displayWindow('front', -2.1, FH + 1.7, 2.7, 1.75, 'bakery', M.trimGreen);
    b.window('front', 3.75, FH + 1.7, 1.0, 1.4, { trim: M.trimGreen, flowers: true });
    b.hangingSign('front', -4.45, FH + 3.25, signTexture('Bakery', { icon: 'pretzel', bg: '#2a3f2c', w: 512, h: 400 }));
    b.sign('front', 0, FH + H + 1.25, 4.4, 1.15, signTexture('Winter Bakery', { sub: 'stollen · gingerbread', bg: '#3b2416' }));
    b.window('front', 0, FH + H + 2.95, 0.75, 0.75, { variant: 4, pool: false });
    for (const face of ['left', 'right']) {
      for (const u of [-1.8, 1.8]) b.window(face, u, FH + 1.7, 1.1, 1.4, { shutters: M.woodGreen, trim: M.trimGreen });
    }
    b.window('back', 1.5, FH + 1.7, 1.1, 1.3, { trim: M.trimGreen });
    const f = b.frame('front');
    // chalkboard easel
    const e = new THREE.Group();
    const cb = signTexture('Fresh today', { sub: 'stollen · lebkuchen · cocoa', bg: '#1d211e', fg: '#f2f2ea', border: '#8a6a40', w: 512, h: 512 });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9), new THREE.MeshStandardMaterial({ map: cb, roughness: 0.9, emissive: '#ffffff', emissiveMap: cb, emissiveIntensity: 0.2 }));
    board.position.set(0, 0.85, 0.12);
    board.rotation.x = -0.25;
    const frameG = mergeParts([
      { geometry: box(0.06, 1.35, 0.05, 1), matrix: m4(-0.4, 0.66, 0.0, -0.25) },
      { geometry: box(0.06, 1.35, 0.05, 1), matrix: m4(0.4, 0.66, 0.0, -0.25) },
      { geometry: box(0.06, 1.35, 0.05, 1), matrix: m4(-0.4, 0.66, -0.3, 0.25) },
      { geometry: box(0.06, 1.35, 0.05, 1), matrix: m4(0.4, 0.66, -0.3, 0.25) },
      { geometry: box(0.86, 0.08, 0.06, 1), matrix: m4(0, 1.3, -0.15) },
    ]);
    e.add(board, new THREE.Mesh(frameG, M.woodDark));
    const eM = f.worldM(m4(-0.4, 0, 2.3, 0, 0.5, 0));
    e.applyMatrix4(eM);
    e.traverse((o) => (o.castShadow = true));
    this.group.add(e);
    for (const [u, z] of [[-4.2, 1.0], [-3.5, 0.7]]) this.furniture.barrels.add(f.worldM(m4(u, 0, z)));
    this.ctx.lighting.addPoint({ color: '#ffa857', intensity: 30, distance: 20, position: f.toWorld(0, 3.2, 3.2) });
  }

  // ------------------------------------------------------------------ ornaments cabin
  cabin(b, def) {
    const M = this.ctx.materials;
    const w = 8.4;
    const d = 6.8;
    const H = 3.6;
    b.shell({ w, d, H, wallMat: M.logsDark });
    b.roof({ pitch: 0.72, trim: M.trimRed, gableMat: M.woodVertical, chimney: { x: 1.8, z: -1.2 }, lightColors: MULTI });
    b.door('front', -1.4, { mat: M.woodRed, trim: M.trimRed });
    b.window('front', 1.9, FH + 1.6, 1.6, 1.4, { trim: M.trimRed, shutters: M.woodRed, flowers: true });
    b.window('front', -3.4, FH + 1.6, 0.9, 1.3, { trim: M.trimRed });
    b.sign('front', 0, FH + H + 1.05, 3.8, 1.0, signTexture(def.sign, { sub: def.sub, icon: def.icon, bg: '#5a1d1a', border: '#e3c07a' }));
    b.window('front', 0, FH + H + 2.55, 0.7, 0.7, { variant: 2, pool: false });
    for (const face of ['left', 'right']) b.window(face, 0, FH + 1.6, 1.2, 1.3, { trim: M.trimRed, shutters: M.woodRed });
    // the back faces the forest path: give it windows too, so it isn't a blank wall up close
    for (const u of [-2.3, 2.3]) b.window('back', u, FH + 1.6, 1.1, 1.2, { trim: M.trimRed, shutters: M.woodRed, pool: false });
    const f = b.frame('front');
    const tp = f.toWorld(5.4, 0, 1.2);
    this.ctx.decor.addSmallTree(tp.x, tp.z, 3.8, { colors: ['gold', 'red', 'warm'] });
    const pp = f.toWorld(-3.6, 0, 1.4);
    addPresentPile(this.ctx.props, b.rng, pp.x, 0, pp.z, { count: 5, spread: 0.8 });
    this.ctx.lighting.addPoint({ color: '#ffb066', intensity: 28, distance: 18, position: f.toWorld(0, 3.2, 3.2) });
  }

  // ------------------------------------------------------------------ market stall
  stall(b, def) {
    const M = this.ctx.materials;
    const w = 5.0;
    const d = 3.6;
    const H = 2.9;
    const wall = { '#7a2a20': M.woodRed, '#2d4f3a': M.woodGreen, '#2c3f6b': M.woodNavy }[def.color] || M.woodVertical;
    b.shell({ w, d, H, wallMat: wall, cornerMat: M.trimCream, bandMat: M.timber });
    b.roof({ pitch: 0.62, overhang: 0.6, overZ: 0.9, trim: M.trimCream, gableMat: wall, lightColors: MULTI, horns: false });
    const f = b.frame('front');
    // serving hatch: glowing opening, counter and a propped shutter
    const hy0 = FH + 1.05;
    const hh = 1.35;
    const hw = 3.6;
    this.hatchMat ||= new THREE.MeshStandardMaterial({ color: '#120904', emissive: '#ffffff', emissiveMap: windowGlow(3), emissiveIntensity: 0.95, roughness: 0.3 });
    f.add(new THREE.PlaneGeometry(hw, hh), this.hatchMat, 0, hy0 + hh / 2, 0.012);
    f.add(box(hw + 0.3, 0.14, 0.16, 1), M.trimCream, 0, hy0 + hh + 0.07, 0.08);
    for (const s of [-1, 1]) f.add(box(0.14, hh, 0.16, 1), M.trimCream, s * (hw / 2 + 0.07), hy0 + hh / 2, 0.08);
    f.add(box(hw + 0.5, 0.09, 0.62, 1), M.woodHoney, 0, hy0, 0.3);
    f.add(roundedBox(hw + 0.4, 0.05, 0.12, 0.02), M.snow, 0, hy0 + 0.06, 0.56);
    const tilt = 0.42;
    const sl = 1.25;
    f.add(box(hw + 0.4, 0.07, sl, 1), wall, 0, hy0 + hh + 0.12 + Math.sin(tilt) * sl * 0.5, Math.cos(tilt) * sl * 0.5, -tilt, 0, 0);
    f.add(roundedBox(hw + 0.3, 0.12, sl - 0.05, 0.05), M.snow, 0, hy0 + hh + 0.22 + Math.sin(tilt) * sl * 0.5, Math.cos(tilt) * sl * 0.5 - 0.03, -tilt, 0, 0);
    for (const s of [-1, 1]) f.add(box(0.04, 1.0, 0.04, 1), M.iron, s * (hw / 2), hy0 + hh + 0.15, 0.75, -0.75, 0, 0);
    const edgeY = hy0 + hh + 0.12 + Math.sin(tilt) * sl;
    const edgeZ = Math.cos(tilt) * sl;
    this.ctx.fairy.addSwag(f.toWorld(-hw / 2 - 0.2, edgeY - 0.05, edgeZ + 0.03), f.toWorld(hw / 2 + 0.2, edgeY - 0.05, edgeZ + 0.03), 0.15, { spacing: 0.22, colors: ['warm', 'white'] });
    // goods on the counter
    const rng = b.rng;
    for (let i = 0; i < 7; i++) {
      const u = -hw / 2 + 0.3 + i * (hw - 0.6) / 6;
      if (def.icon === 'mug') {
        f.add(new THREE.CylinderGeometry(0.07, 0.06, 0.15, 10), M.ceramic, u, hy0 + 0.12, 0.3 + rng.float(-0.1, 0.1));
      } else if (def.icon === 'gift') {
        f.add(box(0.22, 0.22, 0.22, 1), rng.pick([M.trimRed, M.trimGreen, M.trimGold]), u, hy0 + 0.15, 0.3, 0, rng.float(0, 1), 0);
      } else {
        f.add(new THREE.CylinderGeometry(0.18, 0.12, 0.12, 12), M.iron, u, hy0 + 0.1, 0.3);
      }
    }
    // lower panel under the counter
    f.add(box(hw + 0.3, hy0 - FH - 0.05, 0.08, 1), M.woodDark, 0, (hy0 + FH) / 2, 0.05);
    b.sign('front', 0, FH + H + 0.5, 2.4, 0.66, signTexture(def.sign, { icon: def.icon, bg: '#2a1a10' }), { z: 0.05 });
    b.window('left', 0, FH + 1.6, 0.9, 1.0, { pool: false });
    b.window('right', 0, FH + 1.6, 0.9, 1.0, { pool: false });
    // the back: a small lit window and stacked crates, so walking round it there's something to see
    b.window('back', 1.1, FH + 1.6, 0.8, 0.8, { pool: false });
    const back = b.frame('back');
    for (const [u, y, s] of [[-1.3, 0.22, 0.44], [-0.8, 0.2, 0.4], [-1.05, 0.62, 0.38]]) back.add(box(s, s, s, 1), M.woodHoney, u, FH + y, 0.32, 0, (u * 7) % 0.3, 0);
    const p = f.toWorld(0, 0, 2.4);
    this.ctx.pools.add(p.x, p.z, 3.6, '#ffa04a', 0.6);
    if (def.icon === 'flake') this.ctx.particles.addSmoke(f.toWorld(1.2, hy0 + 0.4, 0.35), { count: 14, size: 0.8, rate: 0.25 });
    for (let i = 0; i < 2; i++) this.furniture.barrels.add(f.worldM(m4(-hw / 2 - 0.6 - i * 0.75, 0, 0.6 + i * 0.3)));
    if (def.id === 'cider' || def.id === 'toys') {
      this.ctx.lighting.addPoint({ color: '#ffa850', intensity: 24, distance: 16, position: f.toWorld(0, 2.6, 2.6) });
    }
  }

  // ------------------------------------------------------------------ homes
  house(b, def) {
    const M = this.ctx.materials;
    const rng = b.rng;
    const two = rng.chance(0.55);
    const w = rng.float(7.5, 10);
    const d = rng.float(6.5, 8.5);
    const H = two ? rng.float(5.6, 6.3) : rng.float(3.4, 3.9);
    const walls = [M.logs, M.logsDark, M.woodWarm, M.woodHoney, M.woodRed][def.seed % 5];
    const trims = [M.trimCream, M.trimRed, M.trimGreen, M.trimCream, M.trimCream][def.seed % 5];
    b.shell({ w, d, H, wallMat: walls, floors: two ? 2 : 1 });
    b.roof({
      pitch: rng.float(0.62, 0.8),
      trim: trims,
      gableMat: rng.chance(0.5) ? M.woodVertical : M.woodVerticalLight,
      chimney: { x: rng.pick([-1, 1]) * w * 0.22, z: rng.float(-1.5, 1.5) },
      lights: rng.chance(0.75),
      lightColors: rng.chance(0.5) ? ['warm'] : MULTI,
    });
    const doorU = rng.pick([-1, 1]) * w * 0.18;
    b.door('front', doorU, { mat: rng.pick([M.woodRed, M.woodGreen, M.woodDark]), trim: trims, lanterns: rng.chance(0.6) });
    const y1 = FH + 1.6;
    const shutters = rng.chance(0.6) ? rng.pick([M.woodGreen, M.woodRed]) : null;
    for (const u of [-w * 0.32, w * 0.32]) if (Math.abs(u - doorU) > 1.6) b.window('front', u, y1, 1.2, 1.4, { shutters, trim: trims, flowers: rng.chance(0.5) });
    if (two) for (const u of [-w * 0.28, 0, w * 0.28]) b.window('front', u, FH + H * 0.5 + 1.4, 1.05, 1.25, { shutters, trim: trims });
    b.window('front', 0, FH + H + b.gableR * 0.42, 0.75, 0.8, { pool: false, trim: trims });
    for (const face of ['left', 'right']) {
      b.window(face, rng.float(-1.5, 1.5), y1, 1.1, 1.3, { trim: trims });
      if (two) b.window(face, rng.float(-1.5, 1.5), FH + H * 0.5 + 1.4, 1.0, 1.2, { trim: trims });
    }
    if (rng.chance(0.6)) b.woodpile(rng.pick(['left', 'right']), rng.float(-1.5, 1.5));
  }
}
