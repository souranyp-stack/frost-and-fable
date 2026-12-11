// Shared building blocks for the shop interiors: materials and canvas textures (made once and
// shared by all three shops), a room shell whose walls have real openings exactly where the
// building's outside windows and door are, furniture, decorations and small animated effects
// (fire, steam, candle flicker, string-light bulbs).
//
// Coordinates are the building's own: origin at the centre of its footprint on the ground,
// +z out of the front (door) wall, floor on top of the stone foundation at y = FH.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FLAME_VERT, FLAME_FRAG } from '../world/Fireplace.js';
import { radialGlow } from '../utils/textures.js';

import { propLibrary } from './props/PropLibrary.js';
import * as PT from './props/PropTextures.js';
import { buildConifer, DRESSED_FIR } from '../world/trees/SpruceBuilder.js';
import { treeMaterial } from '../world/trees/TreeLibrary.js';
import { RNG } from '../utils/random.js';

export const FH = 0.55; // foundation height, as in VillageBuildings
const P = Math.PI;

// --- canvas textures ---------------------------------------------------------------------------------
function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const rnd = (() => {
  let s = 12345;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
})();

/** A tangent-space normal map from a height canvas (white high, black low), for relief that the
 *  colour map alone only paints: board seams, mortar joints. */
function normalFromHeight(hc, strength = 4) {
  const w = hc.width;
  const h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const H = (i, j) => src[(((j + h) % h) * w + ((i + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      // canvas rows run down, v runs up (the texture is flipped on upload)
      const du = (H(i + 1, j) - H(i - 1, j)) * 0.5 * strength;
      const dv = -(H(i, j + 1) - H(i, j - 1)) * 0.5 * strength;
      const l = Math.hypot(du, dv, 1);
      const k = (j * w + i) * 4;
      img.data[k] = (-du / l) * 127.5 + 127.5;
      img.data[k + 1] = (-dv / l) * 127.5 + 127.5;
      img.data[k + 2] = (1 / l) * 127.5 + 127.5;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Planks: the colour map and a matching normal map (sunk seams, a faint grain, a slight cup to
 *  each board), so walls, floors and counters read as boards up close rather than paint. */
function boards(base, dark, light, count, vertical) {
  const n = count;
  const L = 512;
  const layout = [];
  for (let i = 0; i < n; i++) {
    const a = (i * L) / n;
    const b = ((i + 1) * L) / n;
    const tone = `rgba(${rnd() < 0.5 ? '255,220,170' : '60,30,10'},${0.04 + rnd() * 0.08})`;
    const grain = [];
    for (let g = 0; g < 9; g++) grain.push([a + rnd() * (b - a), rnd() * 6 - 3, rnd() * 6 - 3, 1 + rnd() * 1.5]);
    layout.push({ a, b, tone, grain, joint: rnd() * L });
  }
  const along = (x, i, o, t) => (vertical ? x.moveTo(o, 0) : x.moveTo(0, o));
  const map = canvas(L, L, (x, w, h) => {
    x.fillStyle = base;
    x.fillRect(0, 0, w, h);
    for (const { a, b, tone, grain, joint } of layout) {
      // each board a slightly different tone
      x.fillStyle = tone;
      if (vertical) x.fillRect(a, 0, b - a, h);
      else x.fillRect(0, a, w, b - a);
      // grain
      x.strokeStyle = dark;
      x.globalAlpha = 0.18;
      for (const [o, c1, c2, lw] of grain) {
        x.beginPath();
        along(x, 0, o);
        if (vertical) x.bezierCurveTo(o + c1, h * 0.3, o + c2, h * 0.7, o, h);
        else x.bezierCurveTo(w * 0.3, o + c1, w * 0.7, o + c2, w, o);
        x.lineWidth = lw;
        x.stroke();
      }
      x.globalAlpha = 1;
      // seam with a highlight
      x.fillStyle = dark;
      if (vertical) x.fillRect(a, 0, 3, h);
      else x.fillRect(0, a, w, 3);
      x.fillStyle = light;
      if (vertical) x.fillRect(a + 3, 0, 1, h);
      else x.fillRect(0, a + 3, w, 1);
      // butt joints on floorboards
      if (!vertical) {
        x.fillStyle = dark;
        x.fillRect(joint, a, 3, b - a);
      }
    }
  });
  const hc = document.createElement('canvas');
  hc.width = hc.height = L;
  const x = hc.getContext('2d');
  for (const { a, b, grain, joint } of layout) {
    // each board cupped a little: high in the middle, easing down to its edges
    const g = vertical ? x.createLinearGradient(a, 0, b, 0) : x.createLinearGradient(0, a, 0, b);
    g.addColorStop(0, '#9a9a9a');
    g.addColorStop(0.5, '#c8c8c8');
    g.addColorStop(1, '#9a9a9a');
    x.fillStyle = g;
    if (vertical) x.fillRect(a, 0, b - a, L);
    else x.fillRect(0, a, L, b - a);
    x.strokeStyle = 'rgba(0,0,0,0.22)';
    for (const [o, c1, c2, lw] of grain) {
      x.beginPath();
      along(x, 0, o);
      if (vertical) x.bezierCurveTo(o + c1, L * 0.3, o + c2, L * 0.7, o, L);
      else x.bezierCurveTo(L * 0.3, o + c1, L * 0.7, o + c2, L, o);
      x.lineWidth = lw;
      x.stroke();
    }
    // the seam: a groove between boards
    x.fillStyle = '#000';
    if (vertical) x.fillRect(a - 1, 0, 4, L);
    else x.fillRect(0, a - 1, L, 4);
    if (!vertical) x.fillRect(joint - 1, a, 4, b - a);
  }
  map.userData.normal = normalFromHeight(hc, 5);
  return map;
}

function bricks(base = '#9a5a3c', mortar = '#d9c7ad') {
  const rows = 12;
  const L = 512;
  const bh = L / rows;
  const tones = [];
  for (let r = 0; r < rows; r++) for (let c = -1; c < 9; c++) tones.push(0.75 + rnd() * 0.35);
  const map = canvas(L, L, (x, w, h) => {
    x.fillStyle = mortar;
    x.fillRect(0, 0, w, h);
    let k = 0;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? 0 : 32;
      for (let c = -1; c < 9; c++) {
        const col = new THREE.Color(base).multiplyScalar(tones[k++]);
        x.fillStyle = `#${col.getHexString()}`;
        x.fillRect(c * 64 + off + 3, r * bh + 3, 58, bh - 6);
        x.fillStyle = 'rgba(0,0,0,0.12)';
        x.fillRect(c * 64 + off + 3, r * bh + bh - 9, 58, 6);
      }
    }
  });
  // relief: bricks standing proud of recessed mortar, with softened edges and a pitted face
  const hc = document.createElement('canvas');
  hc.width = hc.height = L;
  const x = hc.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, L, L);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? 0 : 32;
    for (let c = -1; c < 9; c++) {
      for (const [inset, v] of [[2, 90], [3, 160], [4, 205], [5, 230]]) {
        x.fillStyle = `rgb(${v},${v},${v})`;
        x.fillRect(c * 64 + off + inset, r * bh + inset, 64 - 2 * inset, bh - 2 * inset);
      }
    }
  }
  // a faintly uneven, weathered face (soft, shallow, never pock-marked)
  for (let i = 0; i < 700; i++) {
    const v = Math.round(185 + rnd() * 50);
    x.fillStyle = `rgba(${v},${v},${v},0.22)`;
    x.beginPath();
    x.ellipse(rnd() * L, rnd() * L, 2 + rnd() * 5, 1.5 + rnd() * 3, rnd() * P, 0, P * 2);
    x.fill();
  }
  map.userData.normal = normalFromHeight(hc, 4.5);
  return map;
}

/** A chalkboard menu: title and a few lines, hand-lettered look. */
export function chalkboard(title, lines, { bg = '#1d2a22', frame = false } = {}) {
  const t = canvas(512, 384, (x, w, h) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
    // chalk dust smudges
    for (let i = 0; i < 40; i++) {
      x.fillStyle = `rgba(255,255,255,${rnd() * 0.04})`;
      x.beginPath();
      x.ellipse(rnd() * w, rnd() * h, 20 + rnd() * 60, 8 + rnd() * 20, rnd() * 3, 0, P * 2);
      x.fill();
    }
    x.fillStyle = '#f6efe0';
    x.textAlign = 'center';
    x.font = 'italic 600 54px "Cormorant Garamond", Georgia, serif';
    x.fillText(title, w / 2, 70);
    x.strokeStyle = 'rgba(246,239,224,0.6)';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(110, 92);
    x.lineTo(w - 110, 92);
    x.stroke();
    x.font = '500 28px "Cormorant Garamond", Georgia, serif';
    lines.forEach(([name, price], i) => {
      x.textAlign = 'left';
      x.fillStyle = '#f6efe0';
      x.fillText(name, 56, 145 + i * 46);
      x.textAlign = 'right';
      x.fillStyle = '#ffd38a';
      x.fillText(price, w - 56, 145 + i * 46);
    });
    if (frame) {
      x.strokeStyle = '#8a5a30';
      x.lineWidth = 16;
      x.strokeRect(0, 0, w, h);
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Frost creeping in from the corners of a pane; clear in the middle. */
function frostTexture() {
  const t = canvas(256, 256, (x, w, h) => {
    const img = x.createImageData(w, h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const u = Math.abs(i / w - 0.5) * 2;
        const v = Math.abs(j / h - 0.5) * 2;
        // strongest in the corners, a little along the bottom edge
        const corner = Math.pow(Math.min(1, Math.hypot(u, v) / 1.35), 5);
        const bottom = Math.pow(Math.max(0, j / h - 0.78) / 0.22, 2) * 0.6;
        const n = 0.55 + 0.45 * Math.sin(i * 0.9 + Math.sin(j * 0.31) * 3) * Math.sin(j * 0.7 + i * 0.13);
        const a = Math.min(1, (corner + bottom) * n * 1.3);
        const k = (j * w + i) * 4;
        img.data[k] = 235;
        img.data[k + 1] = 244;
        img.data[k + 2] = 255;
        img.data[k + 3] = a * 200;
      }
    }
    x.putImageData(img, 0, 0);
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function rugTexture(a = '#8e1f22', b = '#1f4a33', c = '#e9d2a2') {
  const t = canvas(512, 512, (x, w, h) => {
    x.fillStyle = a;
    x.fillRect(0, 0, w, h);
    x.strokeStyle = c;
    for (let i = 0; i < 4; i++) {
      x.lineWidth = 10 - i * 2;
      x.strokeRect(24 + i * 26, 24 + i * 26, w - 48 - i * 52, h - 48 - i * 52);
    }
    x.fillStyle = b;
    x.beginPath();
    x.ellipse(w / 2, h / 2, w * 0.26, h * 0.26, 0, 0, P * 2);
    x.fill();
    x.fillStyle = c;
    for (let i = 0; i < 8; i++) {
      const an = (i / 8) * P * 2;
      x.beginPath();
      x.ellipse(w / 2 + Math.cos(an) * 80, h / 2 + Math.sin(an) * 80, 16, 8, an, 0, P * 2);
      x.fill();
    }
    for (let i = 0; i < 3000; i++) {
      x.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`;
      x.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** The sock of a stocking: a path from the top (y 0) down to the heel and along to the toe (+x),
 *  swept with a flattened, tapering cross-section; the toe and the back of the heel are group 1. */
function stockingGeometry() {
  const path = new THREE.CatmullRomCurve3(
    [[0, 0], [0, -0.14], [0.006, -0.25], [0.04, -0.318], [0.1, -0.345], [0.155, -0.333]].map(([x, y]) => new THREE.Vector3(x, y, 0))
  );
  const N = 44;
  const R = 18;
  const pos = [];
  const uv = [];
  const ts = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = path.getPointAt(t);
    const T = path.getTangentAt(t);
    const nx = -T.y;
    const ny = T.x;
    let rx = 0.06 - 0.006 * Math.sin(Math.min(1, t / 0.7) * P) + 0.004 * THREE.MathUtils.smoothstep(t, 0.6, 0.8);
    if (t > 0.86) rx *= Math.sqrt(Math.max(0, 1 - ((t - 0.86) / 0.14) ** 2));
    const rz = rx * 0.56;
    for (let j = 0; j <= R; j++) {
      const a = (j / R) * P * 2;
      pos.push(p.x + nx * rx * Math.cos(a), p.y + ny * rx * Math.cos(a), rz * Math.sin(a));
      uv.push(j / R * 2, t * 3);
    }
    ts.push(t);
  }
  const body = [];
  const accent = [];
  for (let i = 0; i < N; i++) {
    const tm = (ts[i] + ts[i + 1]) / 2;
    for (let j = 0; j < R; j++) {
      const a = ((j + 0.5) / R) * P * 2;
      const A = i * (R + 1) + j;
      const B = A + R + 1;
      // the toe, and a patch at the back of the heel (the outside of the bend)
      const toe = tm > 0.84;
      const heel = tm > 0.56 && tm < 0.74 && Math.cos(a) < -0.35;
      (toe || heel ? accent : body).push(A, B, A + 1, B, B + 1, A + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex([...body, ...accent]);
  geo.addGroup(0, body.length, 0);
  geo.addGroup(body.length, accent.length, 1);
  geo.computeVertexNormals();
  return geo;
}

// --- the kit ---------------------------------------------------------------------------------------------
export class InteriorKit {
  constructor(ctx) {
    this.ctx = ctx;
    this.M = ctx.materials;
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, envMapIntensity: 0.35, ...o });
    // wood gets a faint warm self-light: the cosy bounce light of a lamp-lit room
    const warm = (o) => std({ emissive: new THREE.Color('#2a1306'), emissiveIntensity: 0.6, ...o });
    const floorTex = boards('#8a5530', 'rgba(40,18,6,0.9)', 'rgba(255,210,150,0.25)', 8, false);
    floorTex.repeat.set(2.5, 2.5);
    const wallTex = boards('#a06a3c', 'rgba(50,22,8,0.85)', 'rgba(255,220,170,0.2)', 7, true);
    wallTex.repeat.set(3, 1);
    const darkWallTex = boards('#5c3a22', 'rgba(20,10,4,0.9)', 'rgba(255,210,150,0.12)', 7, true);
    darkWallTex.repeat.set(3, 1);
    const brickTex = bricks();
    const withNormal = (map, strength = 0.7) => {
      const n = map.userData.normal;
      n.repeat.copy(map.repeat);
      return { map, normalMap: n, normalScale: new THREE.Vector2(strength, strength) };
    };
    this.mat = {
      floor: warm({ ...withNormal(floorTex, 0.8), roughness: 0.55 }),
      wall: warm({ ...withNormal(wallTex, 0.7) }),
      wallDark: warm({ ...withNormal(darkWallTex, 0.7) }),
      wallGreen: warm({ color: '#3f6b4f', ...withNormal(darkWallTex, 0.7), emissive: new THREE.Color('#0d1a10') }),
      // lime plaster: a soft, uneven finish rather than flat paint
      wallCream: warm({ ...PT.plaster('#efe2c6'), emissive: new THREE.Color('#2a1e10'), emissiveIntensity: 0.5 }),
      ceiling: warm({ ...withNormal(wallTex, 0.6), color: '#c89a6a' }),
      beam: warm({ color: '#5a3518', map: darkWallTex, roughness: 0.85 }),
      wood: warm({ color: '#9a6232', map: wallTex }),
      woodDark: warm({ ...PT.woodGrain('#5a3620', { seed: 41 }), normalScale: new THREE.Vector2(0.6, 0.6) }),
      counterTop: warm({ color: '#c08a52', map: floorTex, roughness: 0.35 }),
      brick: warm({ ...withNormal(brickTex, 0.9), roughness: 0.9 }),
      stone: warm({ ...PT.stoneTex('#b9a891'), roughness: 0.95 }),
      iron: std({ color: '#2a2a2e', metalness: 0.6, roughness: 0.45 }),
      brass: std({ color: '#c9a25a', metalness: 0.85, roughness: 0.3, envMapIntensity: 1 }),
      chrome: std({ color: '#d9dde3', metalness: 0.95, roughness: 0.18, envMapIntensity: 1.2 }),
      ceramic: std({ ...PT.glaze('#f4efe6', { rim: '#e8dcc6', speckle: 0.12 }), roughness: 0.25 }),
      ceramicRed: std({ ...PT.glaze('#b3282d', { rim: '#f3e9da' }), roughness: 0.25 }),
      ceramicGreen: std({ ...PT.glaze('#2f6b47', { rim: '#efe6d4' }), roughness: 0.25 }),
      cocoa: std({ color: '#4a2412', roughness: 0.25 }),
      cream: std({ color: '#fff7ea', roughness: 0.6 }),
      cushionRed: std({ ...PT.weave('#a32025'), roughness: 0.95 }),
      cushionGreen: std({ ...PT.weave('#2d5a3f'), roughness: 0.95 }),
      // felt and painted cloth (stockings, bunting, wrapping): a woven texture, not flat colour
      red: std({ ...PT.weave('#c0262b', { seed: 6 }), roughness: 0.8 }),
      green: std({ ...PT.weave('#2b6a40', { seed: 7 }), roughness: 0.85 }),
      gold: std({ color: '#d8a64a', metalness: 0.8, roughness: 0.3, envMapIntensity: 1 }),
      white: std({ ...PT.weave('#f7f3ea', { seed: 8 }), roughness: 0.9 }),
      pine: std({ color: '#24563a', roughness: 0.8, emissive: new THREE.Color('#06140b') }),
      glass: new THREE.MeshPhysicalMaterial({ color: '#cfe4ff', roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.2 }),
      frost: new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, depthWrite: false, color: new THREE.Color(0.9, 0.95, 1.05) }),
      rug: std({ map: rugTexture(), roughness: 1 }),
      flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.2, 0.7) }),
      bulbWarm: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 1.0) }),
      glowPane: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.9, 0.35) }),
    };
    this.glowTex = radialGlow('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 128);
    this.uTime = { value: 0 };
  }

  // --- small geometry helpers ---------------------------------------------------------------------------
  box(g, w, h, d, mat, x, y, z, ry = 0, { cast = true, recv = true, rounded = 0 } = {}) {
    const geo = rounded ? new RoundedBoxGeometry(w, h, d, 2, rounded) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = cast;
    m.receiveShadow = recv;
    g.add(m);
    return m;
  }

  cyl(g, rt, rb, h, mat, x, y, z, seg = 16) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  }

  /** A wall frame like the exterior builder's: u along the wall, z out of the wall. */
  frame(face, w, d) {
    const f = new THREE.Object3D();
    if (face === 'front') f.position.set(0, 0, d / 2);
    if (face === 'back') {
      f.position.set(0, 0, -d / 2);
      f.rotation.y = P;
    }
    if (face === 'left') {
      f.position.set(-w / 2, 0, 0);
      f.rotation.y = -P / 2;
    }
    if (face === 'right') {
      f.position.set(w / 2, 0, 0);
      f.rotation.y = P / 2;
    }
    f.updateMatrix();
    return f;
  }

  // --- the room ---------------------------------------------------------------------------------------------
  /**
   * Floor, ceiling and four walls just inside the building's outer walls, with openings where the
   * outside has windows and a door. spec: { w, d, height, wallMat, faces: { front: [openings] ... } }
   * opening: { kind: 'window' | 'door', u, y (centre; door: bottom), w, h }
   */
  room(g, { w, d, height, wallMat = this.mat.wall, lowerMat = null, faces }) {
    const t = 0.14; // panel thickness, inside the outer wall
    const top = FH + height;
    let frontWall = null;
    this.box(g, w, 0.04, d, this.mat.floor, 0, FH + 0.01, 0, 0, { cast: false });
    const ceil = this.box(g, w, 0.12, d, this.mat.ceiling, 0, top + 0.06, 0);
    ceil.castShadow = true;
    for (const face of ['front', 'back', 'left', 'right']) {
      const f = this.frame(face, w, d);
      const L = face === 'front' || face === 'back' ? w : d;
      const wallG = new THREE.Group();
      wallG.applyMatrix4(f.matrix);
      g.add(wallG);
      const openings = (faces[face] || []).map((o) => {
        const y0 = o.kind === 'door' ? FH : o.y - o.h / 2;
        return { ...o, u0: o.u - o.w / 2, u1: o.u + o.w / 2, y0, y1: y0 + o.h };
      });
      // split the wall into columns at opening edges; fill around each opening
      const cuts = [-L / 2, L / 2, ...openings.flatMap((o) => [o.u0, o.u1])].sort((a, b) => a - b);
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i];
        const b = cuts[i + 1];
        if (b - a < 1e-3) continue;
        const mid = (a + b) / 2;
        const hole = openings.find((o) => mid > o.u0 && mid < o.u1);
        const spans = hole ? [[FH, hole.y0], [hole.y1, top]] : [[FH, top]];
        for (const [y0, y1] of spans) {
          if (y1 - y0 < 1e-3) continue;
          // wainscot: a darker lower band
          const split = lowerMat ? Math.min(Math.max(FH + 1.0, y0), y1) : y0;
          // the panel's outer face sits 2 cm inside the building's own wall skin (SKIN thick), so
          // seen through an open door from outside neither surface flickers through the other
          if (lowerMat && split > y0) this.box(wallG, b - a, split - y0, t - 0.02, lowerMat, mid, (y0 + split) / 2, -(t + 0.02) / 2, 0, { cast: true });
          if (y1 > split) this.box(wallG, b - a, y1 - split, t - 0.02, wallMat, mid, (split + y1) / 2, -(t + 0.02) / 2, 0, { cast: true });
        }
      }
      // skirting board and a chair rail
      this.box(wallG, L - 0.02, 0.12, 0.03, this.mat.woodDark, 0, FH + 0.06, -t - 0.015, 0, { cast: false });
      for (const o of openings) {
        if (o.kind === 'window') this.windowInsert(wallG, o, t);
        else this.doorFrame(wallG, o, t);
      }
      if (face === 'front') frontWall = wallG;
    }
    // frontWall: drawn only while the camera is in the room (from outside, the building's own
    // front wall and door reveals stand in for it)
    return { x0: -w / 2 + t, x1: w / 2 - t, z0: -d / 2 + t, z1: d / 2 - t, floor: FH + 0.03, top, frontWall };
  }

  windowInsert(g, o, t) {
    const M = this.mat;
    const fw = 0.07;
    const z = -t / 2;
    // frame and mullions
    this.box(g, o.w + 0.16, fw, t + 0.06, M.wood, o.u, o.y0 - fw / 2, z - 0.03, 0, { cast: false });
    this.box(g, o.w + 0.16, fw, t + 0.04, M.wood, o.u, o.y1 + fw / 2, z, 0, { cast: false });
    for (const s of [-1, 1]) this.box(g, fw, o.h + 0.14, t + 0.04, M.wood, o.u + s * (o.w / 2 + fw / 2), (o.y0 + o.y1) / 2, z, 0, { cast: false });
    this.box(g, 0.04, o.h, 0.05, M.wood, o.u, (o.y0 + o.y1) / 2, z, 0, { cast: false });
    this.box(g, o.w, 0.04, 0.05, M.wood, o.u, o.y0 + o.h * 0.62, z, 0, { cast: false });
    // deep sill
    this.box(g, o.w + 0.3, 0.05, 0.26, M.wood, o.u, o.y0 - 0.02, -t - 0.08, 0, { cast: false });
    // glass, frosted at the edges
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), M.glass);
    glass.position.set(o.u, (o.y0 + o.y1) / 2, z);
    glass.renderOrder = 4;
    g.add(glass);
    const frost = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), M.frost);
    frost.position.set(o.u, (o.y0 + o.y1) / 2, z - 0.005);
    frost.rotation.y = P; // seen from inside
    frost.renderOrder = 5;
    g.add(frost);
    o.sill = { u: o.u, y: o.y0 + 0.01, z: -t - 0.08 };
  }

  doorFrame(g, o, t) {
    const M = this.mat;
    // jambs whose inner faces line up with the building's door reveals (3 cm inside the opening),
    // where the leaves hang
    // (5 mm proud of the reveals, which stay drawn with the porch from inside)
    for (const s of [-1, 1]) this.box(g, 0.12, o.h + 0.1, t + 0.08, M.woodDark, o.u + s * (o.w / 2 + 0.025), FH + o.h / 2, -t / 2, 0, { cast: false });
    this.box(g, o.w + 0.3, 0.14, t + 0.08, M.woodDark, o.u, FH + o.h + 0.035, -t / 2, 0, { cast: false });
    // a doormat just inside
    this.box(g, o.w + 0.1, 0.015, 0.7, this.mat.cushionRed, o.u, FH + 0.04, -t - 0.45, 0, { cast: false });
  }

  /** Ceiling beams across the room, every `step` metres. */
  beams(g, room, { step = 1.6, along = 'x', depth = 0.22 } = {}) {
    const y = room.top - depth / 2;
    if (along === 'x') {
      for (let z = room.z0 + step * 0.6; z < room.z1; z += step) this.box(g, room.x1 - room.x0, depth, 0.2, this.mat.beam, 0, y, z, 0, { cast: false });
    } else {
      for (let x = room.x0 + step * 0.6; x < room.x1; x += step) this.box(g, 0.2, depth, room.z1 - room.z0, this.mat.beam, x, y, 0, 0, { cast: false });
    }
  }

  // --- furniture ------------------------------------------------------------------------------------------
  roundTable(g, x, z, { r = 0.42, h = 0.74 } = {}) {
    const t = new THREE.Group();
    t.position.set(x, FH, z);
    this.cyl(t, r, r, 0.05, this.mat.counterTop, 0, h, 0, 24);
    this.cyl(t, 0.05, 0.06, h, this.mat.iron, 0, h / 2, 0, 10);
    this.cyl(t, 0.24, 0.28, 0.04, this.mat.iron, 0, 0.02, 0, 16);
    g.add(t);
    return t;
  }

  chair(g, x, z, ry, { cushion = this.mat.cushionRed } = {}) {
    const c = new THREE.Group();
    c.position.set(x, FH, z);
    c.rotation.y = ry;
    const M = this.mat;
    this.box(c, 0.42, 0.05, 0.42, M.wood, 0, 0.46, 0, 0, { rounded: 0.015 });
    this.box(c, 0.38, 0.05, 0.36, cushion, 0, 0.5, 0.01, 0, { rounded: 0.02 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(c, 0.04, 0.46, 0.04, M.wood, sx * 0.18, 0.23, sz * 0.18);
    // spindle back
    for (const sx of [-0.15, -0.05, 0.05, 0.15]) this.box(c, 0.025, 0.42, 0.025, M.wood, sx, 0.7, -0.19);
    this.box(c, 0.42, 0.06, 0.04, M.wood, 0, 0.93, -0.19, 0, { rounded: 0.015 });
    g.add(c);
    return c;
  }

  shelf(g, x, y, z, w, ry = 0, { depth = 0.3, mat = this.mat.wood } = {}) {
    const s = new THREE.Group();
    s.position.set(x, y, z);
    s.rotation.y = ry;
    this.box(s, w, 0.04, depth, mat, 0, 0, 0);
    for (const sx of [-1, 1]) this.box(s, 0.04, 0.16, 0.04, this.mat.iron, sx * (w / 2 - 0.15), -0.09, -depth / 2 + 0.03);
    g.add(s);
    return s;
  }

  /** A glazed mug with a looped handle (the prop library's), full of cocoa and cream unless told not. */
  mug(g, x, y, z, mat = this.mat.ceramicRed, { cocoa = true, cream = true } = {}) {
    const L = propLibrary();
    const glaze = mat === this.mat.ceramicGreen ? L.m.mugGreen : mat === this.mat.ceramic ? L.m.mugCream : mat === this.mat.ceramicRed ? L.m.mugRed : L.m.mugBlue;
    return L.mug(g, x, y, z, { mat: glaze, full: cocoa || cream, ry: (x * 7.3 + z * 3.1) % (Math.PI * 2) });
  }

  candle(g, x, y, z, { jar = true } = {}) {
    const c = new THREE.Group();
    c.position.set(x, y, z);
    this.cyl(c, 0.025, 0.025, 0.06, this.mat.cream, 0, 0.03, 0, 10);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), this.mat.flame);
    f.scale.y = 1.8;
    f.position.y = 0.075;
    c.add(f);
    if (jar) {
      const j = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 14, 1, true), this.mat.glass);
      j.position.y = 0.05;
      c.add(j);
    }
    this.glow(c, 0, 0.08, 0, 0.35, '#ffb766', 0.55);
    this.flickers.push(f);
    g.add(c);
    return c;
  }

  /** a soft additive halo (fake light in the air around a lamp or flame) */
  glow(g, x, y, z, size, color, opacity = 0.6) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size);
    s.position.set(x, y, z);
    s.renderOrder = 7;
    g.add(s);
    return s;
  }

  pendant(g, x, y, z, { drop = 0.7 } = {}) {
    const l = new THREE.Group();
    l.position.set(x, y, z);
    this.cyl(l, 0.006, 0.006, drop, this.mat.iron, 0, -drop / 2, 0, 6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.18, 20, 1, true), this.mat.brass);
    shade.position.y = -drop - 0.05;
    shade.material.side = THREE.DoubleSide;
    l.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), this.mat.bulbWarm);
    bulb.position.y = -drop - 0.12;
    l.add(bulb);
    this.glow(l, 0, -drop - 0.15, 0, 0.9, '#ffc47a', 0.5);
    g.add(l);
    return l;
  }

  /** a garland of pine with warm bulbs, drooping between two points */
  garland(g, a, b, { sag = 0.25, bulbs = 10 } = {}) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -Math.sin(t * P) * sag, 0)));
    }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.05, 6), this.mat.pine);
    g.add(tube);
    for (let i = 0; i < bulbs; i++) {
      const t = (i + 0.5) / bulbs;
      const p = new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -Math.sin(t * P) * sag - 0.05, 0));
      this.bulbs.push(p);
    }
    // a few red berries and gold baubles
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.3) / 6;
      const p = new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -Math.sin(t * P) * sag - 0.06, 0.03));
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), i % 2 ? this.mat.red : this.mat.gold);
      s.position.copy(p);
      g.add(s);
    }
  }

  /**
   * A felt Christmas stocking hanging by a loop: a flattened tube swept from under its plush cuff
   * down to the heel and along to a rounded toe (pointing +x), with a contrasting toe and heel
   * patch. Its face looks +z (ry turns it); y is the top of the cuff.
   */
  stocking(g, x, y, z, ry, mat, accent = this.mat.white, { scale = 1, tilt = 0 } = {}) {
    const st = new THREE.Group();
    st.position.set(x, y, z);
    st.rotation.set(0, ry, tilt);
    st.scale.setScalar(scale);
    this._stockingGeo ??= stockingGeometry();
    const sock = new THREE.Mesh(this._stockingGeo, [mat, accent]);
    sock.position.y = -0.06;
    sock.castShadow = true;
    sock.receiveShadow = true;
    st.add(sock);
    // the cuff: a soft rolled band round the top, its opening shadowed
    this._cuffGeo ??= new THREE.LatheGeometry(
      [[0.058, -0.05], [0.07, -0.046], [0.078, -0.03], [0.08, 0], [0.077, 0.024], [0.068, 0.04], [0.056, 0.044]].map(([r, h]) => new THREE.Vector2(r, h)),
      24
    ).scale(1, 1, 0.62);
    const cuff = new THREE.Mesh(this._cuffGeo, this.mat.white);
    cuff.position.y = -0.045;
    cuff.castShadow = true;
    st.add(cuff);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.057, 20).scale(1, 0.62, 1).rotateX(-P / 2), this.mat.beam);
    mouth.position.y = -0.006;
    st.add(mouth);
    // the hanging loop
    this._loopGeo ??= new THREE.TorusGeometry(0.02, 0.0045, 6, 16);
    const loop = new THREE.Mesh(this._loopGeo, accent);
    loop.position.set(-0.05, 0.012, 0);
    st.add(loop);
    g.add(st);
    return st;
  }

  /**
   * A chalkboard mounted on a wall: the slate (the menu on its face) set into a moulded frame
   * that stands 5 cm proud of the wall, a ledge underneath with two sticks of chalk and a felt
   * eraser. Its back is at z (against the wall), its face looks +z.
   */
  chalkboardFrame(g, tex, x, y, z, { w = 1.4, h = 1.05, ry = 0 } = {}) {
    const M = this.mat;
    const b = new THREE.Group();
    b.position.set(x, y, z);
    b.rotation.y = ry;
    const slateMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, emissive: new THREE.Color('#ffffff'), emissiveMap: tex, emissiveIntensity: 0.14 });
    const slate = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.018), [M.beam, M.beam, M.beam, M.beam, slateMat, M.beam]);
    slate.position.z = 0.02;
    b.add(slate);
    this.box(b, w + 0.12, h + 0.12, 0.012, M.beam, 0, 0, 0.006, 0, { cast: false });
    // the frame: four rounded rails, a fine gilt lip inside them
    const fw = 0.075;
    for (const s of [-1, 1]) {
      this.box(b, w + 2 * fw, fw, 0.05, M.woodDark, 0, s * (h / 2 + fw / 2), 0.025, 0, { rounded: 0.012 });
      this.box(b, fw, h, 0.05, M.woodDark, s * (w / 2 + fw / 2), 0, 0.025, 0, { rounded: 0.012 });
      this.box(b, w + 0.012, 0.012, 0.012, M.gold, 0, s * (h / 2 - 0.004), 0.034, 0, { cast: false });
      this.box(b, 0.012, h + 0.012, 0.012, M.gold, s * (w / 2 - 0.004), 0, 0.034, 0, { cast: false });
    }
    // the ledge, chalk and the eraser
    const ly = -h / 2 - fw - 0.012;
    this.box(b, w * 0.86, 0.024, 0.075, M.woodDark, 0, ly, 0.04, 0, { rounded: 0.008 });
    for (const [cx, col] of [[-w * 0.26, M.white], [-w * 0.18, M.cream]]) {
      const chalk = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.075, 8), col);
      chalk.rotation.set(0, 0.25, P / 2);
      chalk.position.set(cx, ly + 0.018, 0.045);
      b.add(chalk);
    }
    this.box(b, 0.11, 0.022, 0.04, M.wood, w * 0.22, ly + 0.023, 0.042, 0, { rounded: 0.006 });
    this.box(b, 0.11, 0.012, 0.038, M.cushionGreen, w * 0.22, ly + 0.006 + 0.0125, 0.042, 0, { cast: false });
    g.add(b);
    return b;
  }

  wreath(g, x, y, z, ry = 0, r = 0.28) {
    const w = new THREE.Group();
    w.position.set(x, y, z);
    w.rotation.y = ry;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.3, 10, 28), this.mat.pine);
    w.add(ring);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * P * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), i % 3 ? this.mat.red : this.mat.gold);
      b.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.08);
      w.add(b);
    }
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.025, 6, 12), this.mat.red);
    bow.position.set(0, -r, 0.08);
    bow.scale.set(1.6, 0.8, 1);
    w.add(bow);
    g.add(w);
    return w;
  }

  /** a small decorated tree with warm bulbs */
  /**
   * A small indoor Christmas fir (the conifer system's, no snow) in a wooden tub, dressed with
   * baubles and lights on its branch tips. One tree is built and shared, scaled to each height.
   */
  tree(g, x, z, h = 2.0, { y = FH } = {}) {
    if (!this.fir) {
      this.fir = buildConifer({ ...DRESSED_FIR, seed: 919, snow: 0, noWell: true, crownBase: 0.12, tint: [0.84, 1.0, 0.88] });
      this.firMat = treeMaterial();
    }
    const F = this.fir;
    const s = h / F.height;
    const t = new THREE.Group();
    t.position.set(x, y, z);
    const crown = new THREE.Group();
    crown.position.y = 0.16 * s * 4;
    crown.scale.setScalar(s);
    const m = new THREE.Mesh(F.geometry, this.firMat);
    m.castShadow = true;
    m.receiveShadow = true;
    crown.add(m);
    t.add(crown);
    // the tub
    const L = propLibrary();
    L.mesh(t, L.g('treeTub', () => new THREE.CylinderGeometry(0.22, 0.17, 0.28, 20).translate(0, 0.14, 0)), L.m.woodRed, 0, 0, 0, 0, 0, 0, Math.max(0.6, s * 2.2));
    L.mesh(t, L.g('treeTubBand', () => new THREE.TorusGeometry(0.205, 0.012, 6, 24).rotateX(Math.PI / 2)), L.m.brass, 0, 0.22 * Math.max(0.6, s * 2.2), 0, 0, 0, 0, Math.max(0.6, s * 2.2));
    // baubles hanging from the branch tips, lights along them, a star
    const rng = new RNG(Math.round(x * 131 + z * 71));
    const mats = [L.m.tinted('#b3121d', { metalness: 0.55, roughness: 0.18, clearcoat: 1 }), L.m.tinted('#c9a23a', { metalness: 0.6, roughness: 0.2, clearcoat: 1 }), L.m.tinted('#e3cfa1', { metalness: 0.5, roughness: 0.2, clearcoat: 1 })];
    const ball = L.g('treeBall', () => new THREE.SphereGeometry(1, 14, 10));
    const base = crown.position.y;
    for (let i = 0; i < 28; i++) {
      const { p, br } = F.branchPoint(rng, 0.7, 1.0);
      if (br.y > F.height * 0.88) continue;
      const r = (0.03 + rng.float(0, 0.02)) * Math.min(1, h / 1.6);
      L.mesh(t, ball, mats[i % 3], p.x * s, base + p.y * s - r - 0.02, p.z * s, 0, 0, 0, r);
    }
    for (let i = 0; i < Math.round(26 + h * 14); i++) {
      const { p } = F.branchPoint(rng, 0.45, 1.0);
      this.bulbs.push(new THREE.Vector3(x + p.x * s, y + base + p.y * s + 0.02, z + p.z * s));
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.08 * Math.min(1.2, h / 1.6)), this.mat.gold);
    star.position.y = base + F.height * s * 0.97;
    t.add(star);
    g.add(t);
    return t;
  }

  present(g, x, y, z, s, wrap, ribbon, ry = 0) {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    p.rotation.y = ry;
    const body = this.box(p, s, s * 0.8, s, wrap, 0, s * 0.4, 0, 0, { rounded: 0.01 });
    const lid = this.box(p, s * 1.06, s * 0.16, s * 1.06, wrap, 0, s * 0.84, 0, 0, { rounded: 0.01 });
    this.box(p, s * 1.01, s * 0.8, s * 0.16, ribbon, 0, s * 0.4, 0);
    this.box(p, s * 0.16, s * 0.8, s * 1.01, ribbon, 0, s * 0.4, 0);
    const bowL = new THREE.Mesh(new THREE.TorusGeometry(s * 0.14, s * 0.05, 6, 12), ribbon);
    bowL.position.set(-s * 0.12, s * 0.98, 0);
    bowL.rotation.y = P / 2;
    const bowR = bowL.clone();
    bowR.position.x = s * 0.12;
    p.add(bowL, bowR);
    g.add(p);
    return { group: p, body, lid, bows: [bowL, bowR] };
  }

  // --- effects --------------------------------------------------------------------------------------------
  /** Animated flames (the village fire shader) in a hearth or oven, facing the camera. */
  fire(g, x, y, z, scale = 0.5) {
    const f = new THREE.Group();
    f.position.set(x, y, z);
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    for (const [sx, sy, ox, seed, i] of [[1.3, 1.6, 0, 0.12, 1.5], [0.9, 1.2, 0.22, 0.5, 1.35], [0.9, 1.1, -0.22, 0.83, 1.35], [0.6, 0.8, 0.05, 0.31, 2]]) {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { uTime: this.uTime, uSeed: { value: seed }, uIntensity: { value: i } }, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.scale.set(sx * scale, sy * scale, 1);
      m.position.x = ox * scale;
      m.renderOrder = 6;
      f.add(m);
    }
    // logs and a bed of embers
    for (const a of [-0.4, 0.4]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * scale * 2, 0.07 * scale * 2, 0.9 * scale * 2, 8), this.mat.woodDark);
      log.rotation.set(0, a, P / 2);
      log.position.y = 0.05;
      f.add(log);
    }
    const embers = new THREE.Mesh(new THREE.CircleGeometry(0.42 * scale * 2, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.7, 0.12) }));
    embers.rotation.x = -P / 2;
    embers.position.y = 0.012;
    f.add(embers);
    this.glow(f, 0, 0.35 * scale * 2, 0, 2.2 * scale * 2, '#ff8a30', 0.55);
    g.add(f);
    this.fires.push({ group: f, embers });
    return f;
  }

  /** Steam: a shared pool of soft puffs; `steam.add(worldPosition, rate)` makes an emitter. */
  createSteam(g) {
    const N = 220;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3);
    const alpha = new Float32Array(N);
    const size = new Float32Array(N);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    const pts = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { uScale: { value: 600 } },
        vertexShader: /* glsl */ `
          attribute float aAlpha; attribute float aSize; uniform float uScale; varying float vA;
          void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / -mv.z; vA = aAlpha; }`,
        fragmentShader: /* glsl */ `
          varying float vA;
          void main() { float d = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.0, 0.5, d)) * vA; if (a < 0.005) discard; gl_FragColor = vec4(1.0, 0.97, 0.92, a); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    pts.frustumCulled = false;
    pts.renderOrder = 8;
    g.add(pts);
    const life = new Float32Array(N);
    const vel = new Float32Array(N * 3);
    let next = 0;
    const emitters = [];
    const steam = {
      points: pts,
      add(p, rate = 6, spread = 0.02, strength = 1) {
        const e = { p: p.clone(), rate, spread, strength, acc: 0, on: true };
        emitters.push(e);
        return e;
      },
      update(dt, camera, renderer) {
        const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
        pts.material.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
        for (const e of emitters) {
          if (!e.on) continue;
          e.acc += e.rate * dt;
          while (e.acc >= 1) {
            e.acc -= 1;
            const i = next;
            next = (next + 1) % N;
            pos.set([e.p.x + (Math.random() - 0.5) * e.spread, e.p.y, e.p.z + (Math.random() - 0.5) * e.spread], i * 3);
            vel.set([(Math.random() - 0.5) * 0.04, 0.12 + Math.random() * 0.1 * e.strength, (Math.random() - 0.5) * 0.04], i * 3);
            life[i] = 1;
            size[i] = 0.03 * e.strength;
          }
        }
        for (let i = 0; i < N; i++) {
          if (life[i] <= 0) {
            alpha[i] = 0;
            continue;
          }
          life[i] -= dt / 1.8;
          const j = i * 3;
          pos[j] += vel[j] * dt + Math.sin((1 - life[i]) * 6 + i) * 0.02 * dt;
          pos[j + 1] += vel[j + 1] * dt;
          pos[j + 2] += vel[j + 2] * dt;
          size[i] += dt * 0.06;
          const k = 1 - life[i];
          alpha[i] = Math.sin(Math.PI * Math.min(1, k * 1.1)) * 0.22;
        }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.aAlpha.needsUpdate = true;
        geo.attributes.aSize.needsUpdate = true;
      },
    };
    return steam;
  }

  /** Start collecting bulbs and flickers for one interior. */
  begin() {
    this.bulbs = [];
    this.flickers = [];
    this.fires = [];
  }

  /** Build the collected bulbs as one instanced mesh. */
  finishBulbs(g, world = null) {
    if (!this.bulbs.length) return null;
    const geo = new THREE.SphereGeometry(0.022, 8, 6);
    const im = new THREE.InstancedMesh(geo, this.mat.bulbWarm, this.bulbs.length);
    const m = new THREE.Matrix4();
    const inv = world ? world.clone().invert() : null;
    this.bulbs.forEach((p, i) => {
      const q = inv && p.isWorld ? p.clone().applyMatrix4(inv) : p;
      im.setMatrixAt(i, m.makeTranslation(q.x, q.y, q.z));
    });
    g.add(im);
    return im;
  }
}
