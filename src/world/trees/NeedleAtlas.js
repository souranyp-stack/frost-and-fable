// The texture every conifer shares: twig cards drawn needle by needle, bark and snow, packed in
// one 2048 x 2048 atlas so that a whole tree (needles, trunk, branches, snow) is one material
// and, instanced, one draw call per variant and level of detail.
//
// Cells are 512 x 1024 (a card is about 0.5 m across, so 1 px is about 1 mm and a spruce needle
// 15-25 px), four across and two down:
//   0 spruce twig        1 spruce twig with snow   2 fir spray          3 fir spray with snow
//   4 spruce, heavy snow 5 hanging spruce strands  6 bark (opaque)      7 snow (opaque)
//
// The atlas is built as pixel data, not a canvas texture: the transparent pixels get their
// neighbours' colour (no dark fringes when filtered), and the mip levels are made here with the
// alpha scaled so the cards keep their coverage at a distance instead of thinning out.
import * as THREE from 'three';
import { RNG } from '../../utils/random.js';

export const ATLAS = { size: 2048, cellW: 512, cellH: 1024, cols: 4 };
export const CELL = { spruce: 0, spruceSnow: 1, fir: 2, firSnow: 3, spruceHeavy: 4, hanging: 5, bark: 6, snow: 7 };

/** UV rectangle of a cell: { u0, u1, v0 (twig base), v1 (twig tip) }. Data row 0 is v = 0. */
export function cellUV(i) {
  const c = i % ATLAS.cols;
  const r = Math.floor(i / ATLAS.cols);
  const S = ATLAS.size;
  const pad = 2;
  return {
    u0: (c * ATLAS.cellW + pad) / S,
    u1: ((c + 1) * ATLAS.cellW - pad) / S,
    v0: ((r + 1) * ATLAS.cellH - pad) / S, // base of the twig: the bottom of the cell as drawn
    v1: (r * ATLAS.cellH + pad) / S, // tip: the top
  };
}

// --- drawing ---------------------------------------------------------------------------------------
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

function needle(x, y, ang, len, w, base, tip, g) {
  const ex = x + Math.cos(ang) * len;
  const ey = y + Math.sin(ang) * len;
  const mx = x + Math.cos(ang) * len * 0.55;
  const my = y + Math.sin(ang) * len * 0.55;
  g.lineWidth = w;
  g.strokeStyle = base;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(mx, my);
  g.stroke();
  g.lineWidth = w * 0.8;
  g.strokeStyle = tip;
  g.beginPath();
  g.moveTo(mx, my);
  g.lineTo(ex, ey);
  g.stroke();
}

/** A twig axis as points from base to tip, gently curved. */
function curve(x0, y0, ang, len, bend, rng, steps = 24) {
  const pts = [];
  let a = ang;
  let x = x0;
  let y = y0;
  const ds = len / steps;
  for (let i = 0; i <= steps; i++) {
    pts.push({ x, y, a });
    a += bend / steps + rng.float(-0.03, 0.03);
    x += Math.cos(a) * ds;
    y += Math.sin(a) * ds;
  }
  return pts;
}

function strokePath(pts, w0, w1, color, g) {
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    g.lineWidth = w0 + (w1 - w0) * t;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(pts[i].x, pts[i].y);
    g.lineTo(pts[i + 1].x, pts[i + 1].y);
    g.stroke();
  }
}

/**
 * Needles along an axis. kind 'spruce': short stiff needles all round (seen from above they
 * splay to both sides and forward); 'fir': longer, flat, two-ranked, nearly at right angles.
 */
function clothe(pts, kind, hue, rng, g, scale = 1) {
  const step = kind === 'fir' ? 2.8 : 2.2;
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    const seg = Math.hypot(q.x - p.x, q.y - p.y);
    const t = i / (pts.length - 1);
    const taper = 1 - t * 0.45; // shorter needles toward the tip of each twig
    for (let d = acc; d < seg; d += step) {
      const k = d / seg;
      const x = p.x + (q.x - p.x) * k;
      const y = p.y + (q.y - p.y) * k;
      const a = p.a;
      const light = rng.float(22, 36) + t * 10;
      const h = hue + rng.float(-6, 6);
      const base = hsl(h, rng.float(36, 50), light * 0.62);
      const tip = hsl(h - 4, rng.float(35, 50), light + rng.float(0, 10));
      if (kind === 'fir') {
        for (const side of [-1, 1]) {
          const ang = a + side * rng.float(1.2, 1.55);
          needle(x, y, ang, rng.float(26, 36) * taper * scale, rng.float(2.8, 3.6) * scale, base, tip, g);
        }
        if (rng.chance(0.25)) needle(x, y, a + rng.float(-0.5, 0.5), rng.float(12, 18) * scale, 2.4 * scale, base, tip, g);
      } else {
        for (const side of [-1, 1]) {
          const ang = a + side * rng.float(0.55, 1.25);
          needle(x, y, ang, rng.float(17, 27) * taper * scale, rng.float(2.4, 3.2) * scale, base, tip, g);
        }
        // needles pointing up and down out of the card read as short dashes
        if (rng.chance(0.7)) needle(x, y, a + rng.float(-0.35, 0.35), rng.float(6, 11) * scale, 2.6 * scale, base, tip, g);
      }
    }
    acc = Math.max(0, acc - seg + Math.ceil((seg - acc) / step) * step);
  }
}

/** A whole twig in a cell (base at the bottom centre, tip at the top). */
function twig(g, ox, oy, { kind = 'spruce', hue = 132, seed = 1, spread = 1 } = {}) {
  const rng = new RNG(seed);
  const W = ATLAS.cellW;
  const H = ATLAS.cellH;
  const stem = curve(ox + W / 2 + rng.float(-10, 10), oy + H - 18, -Math.PI / 2 + rng.float(-0.05, 0.05), H * 0.9, rng.float(-0.25, 0.25), rng, 40);
  const axes = [{ pts: stem, w: [7, 2] }];
  // side shoots, alternating, shorter toward the tip: the spray is a fan, widest at its base
  const n = kind === 'fir' ? 17 : 19;
  for (let i = 0; i < n; i++) {
    const t = 0.04 + (i / n) * 0.86 + rng.float(-0.012, 0.012);
    const p = stem[Math.floor(t * (stem.length - 1))];
    const side = i % 2 ? 1 : -1;
    const len = (kind === 'fir' ? 240 : 235) * spread * (1 - t * 0.68) * rng.float(0.85, 1.08);
    const ang = p.a + side * (kind === 'fir' ? rng.float(1.0, 1.2) : rng.float(0.75, 1.1));
    const sh = curve(p.x, p.y, ang, len, -side * rng.float(0.15, 0.4), rng, 16);
    axes.push({ pts: sh, w: [3.5, 1.2] });
    // second-order shoots fill the fan
    if (len > 60) {
      for (const f of [0.22, 0.46, 0.7]) {
        const q = sh[Math.floor(f * (sh.length - 1))];
        const s2 = rng.chance(0.5) ? 1 : -1;
        axes.push({ pts: curve(q.x, q.y, q.a + s2 * rng.float(0.6, 0.95), len * rng.float(0.3, 0.45) * (1 - f * 0.4), 0, rng, 8), w: [2.2, 1] });
      }
    }
  }
  g.lineCap = 'round';
  // needles under the stems, then the woody stems faintly on top near the base
  for (const ax of axes) clothe(ax.pts, kind, hue, rng, g);
  for (const ax of axes.slice(0, 1)) strokePath(ax.pts.slice(0, 18), ax.w[0], ax.w[1], 'rgba(70,48,32,0.55)', g);
  return axes;
}

/** Snow lying along the stems and in the forks: irregular patches that merge into one soft surface. */
function snowOn(g, axes, ox, oy, rng, amount) {
  const lumps = [];
  axes.forEach((ax, ai) => {
    const pts = ax.pts;
    const main = ai === 0;
    if (!main && ax.w[0] < 3) return; // only the stem and the first-order shoots carry snow
    const along = main ? 0.5 + 0.35 * amount : 0.2 + 0.25 * amount;
    const steps = Math.round((main ? 24 : 5) * (0.6 + amount * 0.5));
    let gap = 0;
    for (let k = 0; k < steps; k++) {
      const t = 0.02 + (k / steps) * along + rng.float(-0.015, 0.015);
      if (gap-- > 0) continue;
      if (rng.chance(main ? 0.1 : 0.25)) gap = rng.int(1, 2);
      const p = pts[Math.floor(Math.min(0.999, t) * (pts.length - 1))];
      const w = (main ? rng.float(24, 44) : rng.float(10, 17)) * (1 - t * 0.5) * (0.7 + amount * 0.4);
      const off = main ? rng.float(-16, 16) : rng.float(-5, 5);
      lumps.push({ x: p.x - Math.sin(p.a) * off, y: p.y + Math.cos(p.a) * off, a: w * rng.float(0.85, 1.3), b: w * rng.float(0.75, 1.1), r: p.a + rng.float(-0.8, 0.8) });
    }
  });
  // the shadow the snow casts on the needles, under everything
  g.fillStyle = 'rgba(90,110,150,0.4)';
  for (const l of lumps) {
    g.beginPath();
    g.ellipse(l.x + 3, l.y + 5, l.a * 1.04, l.b * 1.04, l.r, 0, Math.PI * 2);
    g.fill();
  }
  // then the snow, lit from above, with a soft rim
  for (const l of lumps) {
    const r = Math.max(l.a, l.b);
    const gr = g.createRadialGradient(l.x - l.a * 0.2, l.y - l.b * 0.25, r * 0.05, l.x, l.y, r);
    gr.addColorStop(0, 'rgba(253,254,255,1)');
    gr.addColorStop(0.7, 'rgba(238,243,252,1)');
    gr.addColorStop(0.92, 'rgba(222,231,246,0.95)');
    gr.addColorStop(1, 'rgba(222,231,246,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(l.x, l.y, l.a, l.b, l.r, 0, Math.PI * 2);
    g.fill();
  }
}

function hanging(g, ox, oy, seed) {
  // a few strands of twig hanging from a spruce branch (Norway spruce's curtain)
  const rng = new RNG(seed);
  const W = ATLAS.cellW;
  const H = ATLAS.cellH;
  g.lineCap = 'round';
  const strands = 7;
  for (let s = 0; s < strands; s++) {
    const x = ox + W * (0.14 + (0.72 * s) / (strands - 1)) + rng.float(-16, 16);
    const len = H * rng.float(0.6, 0.93);
    const pts = curve(x, oy + H - 20, -Math.PI / 2 + rng.float(-0.12, 0.12), len, rng.float(-0.2, 0.2), rng, 30);
    clothe(pts, 'spruce', 128, rng, g, 1.05);
    // short side shoots along each strand
    for (let k = 0; k < 6; k++) {
      const q = pts[Math.floor(rng.float(0.15, 0.85) * (pts.length - 1))];
      clothe(curve(q.x, q.y, q.a + (rng.chance(0.5) ? 1 : -1) * rng.float(0.35, 0.6), rng.float(50, 90), 0, rng, 8), 'spruce', 128, rng, g, 0.95);
    }
  }
}

function bark(g, ox, oy) {
  const rng = new RNG(77);
  const W = ATLAS.cellW;
  const H = ATLAS.cellH;
  g.fillStyle = '#4a382c';
  g.fillRect(ox, oy, W, H);
  // scaly plates: overlapping rounded flakes, reddish grey-brown, with dark gaps
  for (let i = 0; i < 1400; i++) {
    const x = ox + rng.float(0, W);
    const y = oy + rng.float(0, H);
    const w = rng.float(14, 40);
    const h = w * rng.float(0.45, 0.8);
    const l = rng.float(22, 40);
    g.fillStyle = hsl(rng.float(14, 28), rng.float(14, 26), l);
    g.beginPath();
    g.ellipse(x, y, w, h, rng.float(-0.25, 0.25), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(25,16,10,0.55)';
    g.lineWidth = 2;
    g.stroke();
  }
  // faint lichen
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(150,170,140,${rng.float(0.1, 0.25)})`;
    g.beginPath();
    g.arc(ox + rng.float(0, W), oy + rng.float(0, H), rng.float(3, 12), 0, Math.PI * 2);
    g.fill();
  }
}

function snowCell(g, ox, oy) {
  const rng = new RNG(5);
  const W = ATLAS.cellW;
  const H = ATLAS.cellH;
  g.fillStyle = '#e9eef8';
  g.fillRect(ox, oy, W, H);
  for (let i = 0; i < 2600; i++) {
    const v = rng.float(-1, 1);
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v * 0.5})` : `rgba(170,188,220,${-v * 0.35})`;
    g.beginPath();
    g.arc(ox + rng.float(0, W), oy + rng.float(0, H), rng.float(2, 9), 0, Math.PI * 2);
    g.fill();
  }
}

// --- pixels: fill transparent colour, make coverage-keeping mips ----------------------------------
function bleed(data, w, h, passes = 6) {
  // copy colour from opaque neighbours into transparent pixels (alpha stays 0)
  const filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) filled[i] = data[i * 4 + 3] > 8 ? 1 : 0;
  for (let p = 0; p < passes; p++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (filled[i]) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const j = yy * w + xx;
            if (!filled[j]) continue;
            r += data[j * 4];
            g += data[j * 4 + 1];
            b += data[j * 4 + 2];
            n++;
          }
        }
        if (n) {
          data[i * 4] = r / n;
          data[i * 4 + 1] = g / n;
          data[i * 4 + 2] = b / n;
          next[i] = 1;
        }
      }
    }
    filled.set(next);
  }
  // anything still unfilled: a dark needle green
  for (let i = 0; i < w * h; i++) {
    if (!filled[i]) {
      data[i * 4] = 22;
      data[i * 4 + 1] = 42;
      data[i * 4 + 2] = 28;
    }
  }
}

function coverage(data, threshold) {
  let n = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] >= threshold) n++;
  return n / (data.length / 4);
}

function downsample(src, w, h) {
  const w2 = Math.max(1, w >> 1);
  const h2 = Math.max(1, h >> 1);
  const out = new Uint8Array(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let wsum = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = Math.min(w - 1, x * 2 + dx);
          const sy = Math.min(h - 1, y * 2 + dy);
          const j = (sy * w + sx) * 4;
          const al = src[j + 3];
          const wt = al + 1; // alpha-weighted colour, so needles don't mix with the filler
          r += src[j] * wt;
          g += src[j + 1] * wt;
          b += src[j + 2] * wt;
          wsum += wt;
          a += al;
        }
      }
      const o = (y * w2 + x) * 4;
      out[o] = r / wsum;
      out[o + 1] = g / wsum;
      out[o + 2] = b / wsum;
      out[o + 3] = a / 4;
    }
  }
  return { data: out, width: w2, height: h2 };
}

/** Scale alpha so the share of pixels passing the alpha test matches the full-size image. */
function keepCoverage(level, target, threshold) {
  const { data } = level;
  let lo = 1;
  let hi = 6;
  const test = (s) => {
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] * s >= threshold) n++;
    return n / (data.length / 4);
  };
  for (let it = 0; it < 10; it++) {
    const mid = (lo + hi) / 2;
    if (test(mid) < target) lo = mid;
    else hi = mid;
  }
  const s = (lo + hi) / 2;
  for (let i = 3; i < data.length; i += 4) data[i] = Math.min(255, data[i] * s);
}

let cached = null;

/** Build (once) and return { texture }. */
export function needleAtlas() {
  if (cached) return cached;
  const S = ATLAS.size;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.clearRect(0, 0, S, S);
  const at = (i) => [(i % ATLAS.cols) * ATLAS.cellW, Math.floor(i / ATLAS.cols) * ATLAS.cellH];
  const clip = (i, fn) => {
    const [x, y] = at(i);
    g.save();
    g.beginPath();
    g.rect(x, y, ATLAS.cellW, ATLAS.cellH);
    g.clip();
    fn(x, y);
    g.restore();
  };
  clip(CELL.spruce, (x, y) => twig(g, x, y, { kind: 'spruce', hue: 134, seed: 11 }));
  clip(CELL.spruceSnow, (x, y) => snowOn(g, twig(g, x, y, { kind: 'spruce', hue: 134, seed: 12 }), x, y, new RNG(3), 0.7));
  clip(CELL.fir, (x, y) => twig(g, x, y, { kind: 'fir', hue: 150, seed: 21, spread: 1.05 }));
  clip(CELL.firSnow, (x, y) => snowOn(g, twig(g, x, y, { kind: 'fir', hue: 150, seed: 22, spread: 1.05 }), x, y, new RNG(4), 0.8));
  clip(CELL.spruceHeavy, (x, y) => snowOn(g, twig(g, x, y, { kind: 'spruce', hue: 130, seed: 13 }), x, y, new RNG(5), 1.35));
  clip(CELL.hanging, (x, y) => hanging(g, x, y, 31));
  clip(CELL.bark, (x, y) => bark(g, x, y));
  clip(CELL.snow, (x, y) => snowCell(g, x, y));

  const img = g.getImageData(0, 0, S, S);
  const data = new Uint8Array(img.data.buffer);
  bleed(data, S, S);
  const threshold = 128;
  const target = coverage(data, threshold);
  const mips = [{ data, width: S, height: S }];
  let lvl = mips[0];
  while (lvl.width > 1 || lvl.height > 1) {
    lvl = downsample(lvl.data, lvl.width, lvl.height);
    if (lvl.width >= 8) keepCoverage(lvl, target, threshold);
    mips.push(lvl);
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.mipmaps = mips;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cached = { texture: tex, canvas };
  return cached;
}
