// Bakes one colour texture per secondary skater from the main skater's texture.
// Open /tools/outfits/bake.html on the dev server. Results land in window.bakeResult as
// WebP data URLs; tools/outfits/bake.mjs drives this page headless and writes them to
// public/assets/characters/outfits/.
//
// 1. Label every texel with the body region of the triangle that covers it (from the bone
//    with the largest skin weight), so a blue texel on the head (helmet) and a blue texel on
//    a hand (glove) can be recoloured differently.
// 2. Classify each texel's colour (red suit, orange panel, blue, slate boot, brown hair).
// 3. Replace the colours the variant names, keeping each texel's shading.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BONE_REGIONS, VARIANTS } from '../../src/character/variants.js';

const REGIONS = ['none', 'head', 'pony', 'torso', 'arm', 'hand', 'leg', 'foot', 'neck'];
const CLASSES = ['other', 'red', 'orange', 'blue', 'slate', 'brown', 'skin', 'white', 'grey', 'black'];

const gltf = await new GLTFLoader().loadAsync('/assets/characters/main-skater.glb');
let mesh = null;
gltf.scene.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
const img = mesh.material.map.image;
const W = img.width;
const H = img.height;
const src = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
src.drawImage(img, 0, 0);
const base = src.getImageData(0, 0, W, H).data;

// --- 1. region per texel -------------------------------------------------------------
const g = mesh.geometry;
const uv = g.attributes.uv;
const si = g.attributes.skinIndex;
const sw = g.attributes.skinWeight;
const boneRegion = mesh.skeleton.bones.map((b) => REGIONS.indexOf(BONE_REGIONS[b.name] || 'torso'));
const vRegion = new Uint8Array(uv.count);
for (let i = 0; i < uv.count; i++) {
  let best = 0;
  let w = -1;
  for (let k = 0; k < 4; k++) {
    const wk = sw.getComponent(i, k);
    if (wk > w) { w = wk; best = si.getComponent(i, k); }
  }
  vRegion[i] = boneRegion[best];
}
const label = new Uint8Array(W * H);
const index = g.index.array;
for (let t = 0; t < index.length; t += 3) {
  const ia = index[t], ib = index[t + 1], ic = index[t + 2];
  // majority vote, ties go to the first vertex
  const ra = vRegion[ia], rb = vRegion[ib], rc = vRegion[ic];
  const region = rb === rc ? rb : ra;
  const ax = uv.getX(ia) * W, ay = uv.getY(ia) * H;
  const bx = uv.getX(ib) * W, by = uv.getY(ib) * H;
  const cx = uv.getX(ic) * W, cy = uv.getY(ic) * H;
  const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) continue;
  const eps = 0.6 * Math.abs(area) / Math.max(1, Math.hypot(bx - ax, by - ay), Math.hypot(cx - bx, cy - by), Math.hypot(ax - cx, ay - cy)); // ~half a texel of slack
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5;
      let w0 = (bx - px) * (cy - py) - (cx - px) * (by - py);
      let w1 = (cx - px) * (ay - py) - (ax - px) * (cy - py);
      let w2 = (ax - px) * (by - py) - (bx - px) * (ay - py);
      if (area < 0) { w0 = -w0; w1 = -w1; w2 = -w2; }
      if (w0 >= -eps && w1 >= -eps && w2 >= -eps) label[y * W + x] = region;
    }
  }
}
// grow labels into the padding between UV islands, so filtering at island edges matches
for (let pass = 0; pass < 0; pass++) {
  const prev = label.slice();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (prev[i]) continue;
      const n = (x > 0 && prev[i - 1]) || (x < W - 1 && prev[i + 1]) || (y > 0 && prev[i - W]) || (y < H - 1 && prev[i + W]);
      if (n) label[i] = n;
    }
  }
}

// --- 2. colour class per texel ----------------------------------------------------------
function classify(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const v = max / 255;
  const s = max ? (max - min) / max : 0;
  if (v < 0.14) return 9;
  if (s < 0.2) return v > 0.8 ? 7 : v < 0.3 ? 9 : 8;
  let h;
  const d = max - min;
  if (max === r) h = ((g - b) / d + 6) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h >= 195 && h <= 265) return s > 0.55 ? 3 : 4; // saturated blue / slate-blue boots
  if (h < 8 || h > 335) return 1;
  if (h >= 8 && h < 52) {
    if (v < 0.5 && s > 0.5) return 5;
    if (s > 0.78 && v > 0.7) return 2;
    return h < 15 && s > 0.6 ? 1 : 6;
  }
  if (h > 265 && h <= 335) return 4;
  return 0;
}
const cls = new Uint8Array(W * H);
const lum = new Float32Array(W * H);
const sum = new Float64Array(REGIONS.length * CLASSES.length);
const cnt = new Float64Array(REGIONS.length * CLASSES.length);
for (let i = 0, p = 0; i < W * H; i++, p += 4) {
  const r = base[p], gg = base[p + 1], b = base[p + 2];
  cls[i] = classify(r, gg, b);
  lum[i] = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
  const k = label[i] * CLASSES.length + cls[i];
  sum[k] += lum[i];
  cnt[k]++;
}
// typical brightness of each class in each region: texels brighter or darker than this keep
// that difference after recolouring (highlights, folds, ambient occlusion)
const ref = Array.from(sum, (s, k) => (cnt[k] ? s / cnt[k] : 128));

// --- 3. recolour per variant -------------------------------------------------------------
const hex = (h) => [1, 3, 5].map((o) => parseInt(h.slice(o, o + 2), 16));
const result = {};
const out = document.getElementById('out');
for (const variant of VARIANTS) {
  const table = new Array(REGIONS.length * CLASSES.length).fill(null);
  for (const [key, color] of Object.entries(variant.recolor)) {
    const [region, c] = key.split('.');
    const ci = CLASSES.indexOf(c);
    for (let ri = 1; ri < REGIONS.length; ri++) {
      if (region === '*' || REGIONS[ri] === region) table[ri * CLASSES.length + ci] = hex(color);
    }
  }
  const data = new ImageData(W, H);
  const o = data.data;
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    const k = label[i] * CLASSES.length + cls[i];
    const target = table[k];
    if (!target) {
      o[p] = base[p]; o[p + 1] = base[p + 1]; o[p + 2] = base[p + 2]; o[p + 3] = 255;
      continue;
    }
    const f = Math.min(1.3, Math.max(0.3, lum[i] / ref[k]));
    o[p] = Math.min(255, target[0] * f);
    o[p + 1] = Math.min(255, target[1] * f);
    o[p + 2] = Math.min(255, target[2] * f);
    o[p + 3] = 255;
  }
  // bleed island colours into the padding between UV islands, so mipmaps at a distance
  // don't pull the original red and blue in around the seams
  let filled = label.slice();
  for (let pass = 0; pass < 64; pass++) {
    const prev = filled.slice();
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (prev[i]) continue;
        const j = prev[i - 1] ? i - 1 : prev[i + 1] ? i + 1 : prev[i - W] ? i - W : prev[i + W] ? i + W : -1;
        if (j < 0) continue;
        o[i * 4] = o[j * 4]; o[i * 4 + 1] = o[j * 4 + 1]; o[i * 4 + 2] = o[j * 4 + 2];
        filled[i] = 1;
      }
    }
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  c.getContext('2d').putImageData(data, 0, 0);
  result[variant.texture] = c.toDataURL('image/webp', 0.9);
  c.style.width = '480px';
  out.append(c);
}
// debug: region map
const dbg = document.createElement('canvas');
dbg.width = W;
dbg.height = H;
const dd = new ImageData(W, H);
const pal = [[0, 0, 0], [255, 220, 0], [255, 120, 0], [220, 30, 30], [40, 160, 255], [40, 255, 120], [160, 60, 255], [255, 255, 255], [255, 80, 200]];
for (let i = 0; i < W * H; i++) { const c = pal[label[i]]; dd.data.set([c[0], c[1], c[2], 255], i * 4); }
dbg.getContext('2d').putImageData(dd, 0, 0);
result['_regions.png'] = dbg.toDataURL('image/png');
dbg.style.width = '480px';
out.append(dbg);
const counts = {};
CLASSES.forEach((c, ci) => { counts[c] = 0; for (let r = 0; r < REGIONS.length; r++) counts[c] += cnt[r * CLASSES.length + ci]; });
window.bakeResult = { size: [W, H], counts, files: result };
document.getElementById('status').textContent = `Baked ${VARIANTS.length} outfits at ${W}×${H}`;
