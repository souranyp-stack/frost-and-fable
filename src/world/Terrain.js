// Snow ground with painted pathways, rolling hills under the forest, and the alpine
// mountains around the valley (src/world/mountains/AlpineRange.js).
import * as THREE from 'three';
import { fbm2, ridged2, smoothstep, RNG } from '../utils/random.js';
import { makeCanvas, canvasTexture } from '../utils/textures.js';
import { RINK, WALKWAY, rinkPoint, BUILDINGS, buildingFacing, FIRE_PLAZA, AVENUE, BIG_TREE, GROUND_SPAN, CLEARING, FOREST_TRAIL } from './layout.js';
import { AlpineRange } from './mountains/AlpineRange.js';
import { bankAt, buildSnowbanks, snowGroundMaterial } from './snow/SnowField.js';
import { withRun, runCover } from './sled/SledRun.js';

export function terrainHeight(x, z) {
  const ex = x / (CLEARING.rx + 6);
  const ez = z / (CLEARING.rz + 6);
  const re = Math.sqrt(ex * ex + ez * ez);
  const rise = smoothstep(1.0, 2.6, re);
  const hills = (fbm2(x * 0.012 + 3, z * 0.012 - 2, 4) * 0.5 + 0.5) * 22 + re * 4;
  const drift = fbm2(x * 0.06, z * 0.06, 3) * 0.35 * smoothstep(0.75, 1.0, re);
  // keep the south avenue gently sloped
  const avenue = Math.exp(-Math.pow(x / 14, 2)) * smoothstep(0.9, 2.4, re) * 0.6;
  // snowbanks in the open snow of the clearing (0 on paths and near anything built; see SnowField)
  const natural = rise * hills * (1 - avenue) + drift + bankAt(x, z);
  // the toboggan run carved down the hillside behind the café (see sled/SledRun)
  return withRun(x, z, natural);
}

export class Terrain {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new THREE.Group();
    this.group.name = 'Terrain';
    ctx.heightAt = terrainHeight;
    this.group.add(this.createGround());
    this.mountains = new AlpineRange(ctx);
    this.group.add(this.mountains.mesh);
    ctx.mountains = this.mountains;
    // the visible surface: the valley's snow, or the mountain land where it rises above it
    ctx.surfaceHeight = (x, z) => {
      const g = terrainHeight(x, z);
      const m = this.mountains.heightAt(x, z);
      return m == null ? g : Math.max(g, m);
    };
    ctx.scene.add(this.group);
  }

  // ------------------------------------------------------------ painted ground
  paintGround() {
    const S = 4096;
    const span = GROUND_SPAN;
    const cv = makeCanvas(S);
    const c = cv.getContext('2d');
    const k = S / span;
    const X = (x) => (x + span / 2) * k;
    const Z = (z) => (z + span / 2) * k;
    const rng = new RNG(404);

    // base snow with soft tonal variation (drifts / wind ripples)
    c.fillStyle = '#e8eefb';
    c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const x = rng.float(0, S);
      const y = rng.float(0, S);
      const r = rng.float(20, 140);
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const tone = rng.chance(0.5) ? '255,255,255' : '190,205,235';
      g.addColorStop(0, `rgba(${tone},${rng.float(0.05, 0.16)})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }

    const pathStyle = (w) => {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      // soft trodden edge
      c.strokeStyle = 'rgba(170,185,215,0.35)';
      c.lineWidth = (w + 1.2) * k;
      c.stroke();
      c.strokeStyle = 'rgba(150,163,195,0.55)';
      c.lineWidth = (w + 0.3) * k;
      c.stroke();
      c.strokeStyle = '#a9b3c9';
      c.lineWidth = (w - 0.6) * k;
      c.stroke();
    };

    // walkway ring around the rink
    const ring = (off) => {
      c.beginPath();
      for (let i = 0; i <= 256; i++) {
        const p = rinkPoint((i / 256) * Math.PI * 2, off);
        if (i === 0) c.moveTo(X(p.x), Z(p.z));
        else c.lineTo(X(p.x), Z(p.z));
      }
    };
    const mid = (WALKWAY.inner + WALKWAY.outer) / 2;
    ring(mid);
    pathStyle(WALKWAY.outer - WALKWAY.inner);

    // avenue to the south
    c.beginPath();
    c.moveTo(X(AVENUE.x), Z(AVENUE.zFrom));
    c.bezierCurveTo(X(0.5), Z(40), X(-3), Z(65), X(-8), Z(AVENUE.zTo));
    pathStyle(AVENUE.width);
    // the forest trail: narrower and softer, trodden through fresh snow
    c.beginPath();
    FOREST_TRAIL.forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z))));
    pathStyle(1.9);

    // paths from the walkway to each door
    for (const b of BUILDINGS) {
      const ang = buildingFacing(b);
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      const depth = b.type === 'stall' ? 2 : b.type === 'house' ? 4.5 : 4.5;
      const door = new THREE.Vector3(b.x + dx * (depth + 1.2), 0, b.z + dz * (depth + 1.2));
      // aim at the rink centre or the fire plaza for the toy stall
      const [tx, tz] = b.faceTo || [0, 0];
      const toward = new THREE.Vector3(tx - door.x, 0, tz - door.z);
      const len = toward.length();
      toward.normalize();
      const end = door.clone().addScaledVector(toward, Math.min(len - 3, b.type === 'house' ? 22 : 12));
      c.beginPath();
      c.moveTo(X(door.x), Z(door.z));
      c.quadraticCurveTo(X((door.x + end.x) / 2 + toward.z * 1.5), Z((door.z + end.z) / 2 - toward.x * 1.5), X(end.x), Z(end.z));
      pathStyle(b.type === 'house' ? 1.6 : 2.6);
    }
    // path from walkway to the fire plaza and the big tree
    c.beginPath();
    c.moveTo(X(17), Z(10));
    c.quadraticCurveTo(X(22), Z(14), X(FIRE_PLAZA.x), Z(FIRE_PLAZA.z));
    pathStyle(3);
    c.beginPath();
    c.arc(X(BIG_TREE.x), Z(BIG_TREE.z), (BIG_TREE.radius + 2.2) * k, 0, Math.PI * 2);
    pathStyle(2.2);
    // out to the Sledding Hill: round behind the café to the hill's entrance arch
    c.beginPath();
    c.moveTo(X(-9.5), Z(-29.5));
    c.quadraticCurveTo(X(-18), Z(-44), X(-29.8), Z(-55.2));
    pathStyle(2.2);

    // cobbles peeking through the packed snow on paths
    const img = c.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < 26000; i++) {
      const x = Math.floor(rng.float(0, S));
      const y = Math.floor(rng.float(0, S));
      const p = (y * S + x) * 4;
      if (d[p] > 190) continue; // only on paths
      c.fillStyle = rng.chance(0.5) ? 'rgba(98,106,128,0.45)' : 'rgba(128,136,160,0.4)';
      c.beginPath();
      c.ellipse(x, y, rng.float(3, 7), rng.float(2.5, 5), rng.float(0, 3), 0, Math.PI * 2);
      c.fill();
    }
    // fresh snow patches over the paths and footprints
    for (let i = 0; i < 9000; i++) {
      const x = Math.floor(rng.float(0, S));
      const y = Math.floor(rng.float(0, S));
      const p = (y * S + x) * 4;
      if (d[p] > 190) continue;
      if (rng.chance(0.6)) {
        c.fillStyle = `rgba(232,238,250,${rng.float(0.25, 0.6)})`;
        c.beginPath();
        c.ellipse(x, y, rng.float(4, 16), rng.float(3, 9), rng.float(0, 3), 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillStyle = 'rgba(120,135,170,0.35)';
        const a = rng.float(0, Math.PI * 2);
        for (let s = 0; s < 2; s++) {
          c.beginPath();
          c.ellipse(x + Math.cos(a + 1.57) * 5 * s, y + Math.sin(a + 1.57) * 5 * s, 4, 2.2, a, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    // where the paths are (read before the shadows below darken the snow near the buildings)
    {
      const px = c.getImageData(0, 0, S, S).data;
      const mask = new Uint8Array(S * S);
      for (let i = 0; i < S * S; i++) mask[i] = px[i * 4] <= 190 ? 1 : 0;
      this.pathMask = mask;
      this.pathMaskSize = S;
    }
    // soft contact shadows where the snow meets the buildings
    const FOOT = { cafe: [12, 10], gift: [12, 10], bakery: [11, 9], cabin: [9.5, 8], house: [9.5, 8.5], stall: [5, 3.6] };
    c.save();
    c.filter = `blur(${Math.round(0.9 * k)}px)`;
    for (const b of BUILDINGS) {
      const [w, d] = FOOT[b.type] || [9, 8];
      c.save();
      c.translate(X(b.x), Z(b.z));
      c.rotate(-buildingFacing(b));
      c.fillStyle = 'rgba(70,86,128,0.3)';
      c.fillRect(((-w / 2 - 0.35) * k), ((-d / 2 - 0.35) * k), (w + 0.7) * k, (d + 0.7) * k);
      c.restore();
    }
    c.restore();
    // soft contact shadow ring under the rink banks
    ring(2.6);
    c.strokeStyle = 'rgba(120,140,185,0.35)';
    c.lineWidth = 2.6 * k;
    c.stroke();

    // fade to plain snow at the canvas edge so clamped sampling is seamless
    const edge = c.createRadialGradient(S / 2, S / 2, S * 0.36, S / 2, S / 2, S * 0.5);
    edge.addColorStop(0, 'rgba(232,238,251,0)');
    edge.addColorStop(1, 'rgba(232,238,251,1)');
    c.fillStyle = edge;
    c.fillRect(0, 0, S, S);
    c.strokeStyle = '#e8eefb';
    c.lineWidth = 16;
    c.strokeRect(0, 0, S, S);

    // the path mask goes into the alpha channel (softened), where the snow shader reads it as
    // "packed": smoother, glossier, compacted snow
    {
      const img = c.getImageData(0, 0, S, S);
      const px = img.data;
      const m = this.pathMask;
      const R = 3;
      // box blur of the mask, rows then columns
      const tmp = new Float32Array(S * S);
      for (let y = 0; y < S; y++) {
        let acc = 0;
        for (let x = -R; x < S + R; x++) {
          if (x + R < S) acc += m[y * S + Math.min(S - 1, x + R)];
          if (x - R - 1 >= 0) acc -= m[y * S + x - R - 1];
          if (x >= 0 && x < S) tmp[y * S + x] = acc / (2 * R + 1);
        }
      }
      for (let x = 0; x < S; x++) {
        let acc = 0;
        for (let y = -R; y < S + R; y++) {
          if (y + R < S) acc += tmp[Math.min(S - 1, y + R) * S + x];
          if (y - R - 1 >= 0) acc -= tmp[(y - R - 1) * S + x];
          if (y >= 0 && y < S) px[(y * S + x) * 4 + 3] = Math.round(255 - 140 * Math.min(1, acc / (2 * R + 1)));
        }
      }
      c.putImageData(img, 0, 0);
    }
    const tex = canvasTexture(cv, { anisotropy: 16 });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  createGround() {
    // paint first: the paths decide where snowbanks may rise
    const map = this.paintGround();
    this.banks = buildSnowbanks(this.pathMask, this.pathMaskSize);
    const size = 900;
    const segs = 300;
    const g = new THREE.PlaneGeometry(size, size, segs, segs).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    const uv1 = new Float32Array(p.count * 2);
    const colors = new Float32Array(p.count * 3);
    const span = GROUND_SPAN;
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      // (under the toboggan run the run's own finer surface is drawn; this tucks in below it)
      p.setY(i, terrainHeight(x, z) - 1.0 * runCover(x, z));
      uv.setXY(i, (x + span / 2) / span, 1 - (z + span / 2) / span);
      uv1[i * 2] = x / 3;
      uv1[i * 2 + 1] = z / 3;
      // subtle blue variation away from the village
      const n = fbm2(x * 0.02, z * 0.02, 3);
      c.setRGB(1, 1, 1).lerp(new THREE.Color('#b9c8ea'), Math.max(0, n) * 0.6);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const snowN = this.ctx.materials.snow.normalMap.clone();
    snowN.channel = 1;
    snowN.needsUpdate = true;
    const mat = snowGroundMaterial(this.ctx, { map, normalMap: snowN });
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.name = 'Ground';
    // the run's surface is drawn with the same material and the same texture mapping
    this.ctx.groundMaterial = mat;
    this.ctx.groundMap = map;
    this.ctx.groundNormal = snowN;
    return mesh;
  }
}
