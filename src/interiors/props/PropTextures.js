// Textures for the shop props, painted on canvases at load: wood grain, glazes, fabrics, burlap,
// wicker, bread crust, icing, wrapping papers, labels, brushed metal. Each can come with a normal
// map derived from its own height (bright = raised), so surfaces catch the light like the real
// material: weave, grain, crust and stitching all show under the lamps.
import * as THREE from 'three';
import { RNG } from '../../utils/random.js';

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, { repeat = [1, 1], srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A tangent-space normal map from a height canvas (luminance = height). */
function normalFrom(hc, strength = 2) {
  const w = hc.width;
  const h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  const out = canvas(w, h);
  const g = out.getContext('2d');
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = tex(out, { srgb: false });
  return t;
}

function memo(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

/** Paint colour and height together: draw(gc, hc) gets both contexts. */
function painted(key, w, h, draw, strength = 2) {
  return memo(key, () => {
    const c = canvas(w, h);
    const hc = canvas(w, h);
    const g = c.getContext('2d');
    const hg = hc.getContext('2d', { willReadFrequently: true });
    hg.fillStyle = '#808080';
    hg.fillRect(0, 0, w, h);
    draw(g, hg, w, h);
    return { map: tex(c), normalMap: normalFrom(hc, strength) };
  });
}

// --- wood -------------------------------------------------------------------------------------------------
/** Long-grain wood with growth rings, a few knots and slight plank variation. */
export function woodGrain(base = '#8a5a34', { seed = 1, dark = 0.55, light = 1.18 } = {}) {
  return painted(`wood-${base}-${seed}`, 256, 512, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const c = new THREE.Color(base);
    for (let i = 0; i < 140; i++) {
      const x = rng.float(0, w);
      const k = rng.chance(0.5) ? dark : light;
      const col = c.clone().multiplyScalar(k * rng.float(0.9, 1.1));
      g.strokeStyle = `rgba(${col.r * 255 | 0},${col.g * 255 | 0},${col.b * 255 | 0},${rng.float(0.15, 0.45)})`;
      g.lineWidth = rng.float(0.6, 3);
      g.beginPath();
      let xx = x;
      g.moveTo(xx, 0);
      for (let y = 0; y <= h; y += 16) {
        xx += rng.float(-1.6, 1.6) + Math.sin(y * 0.02 + i) * 0.6;
        g.lineTo(xx, y);
      }
      g.stroke();
      hg.strokeStyle = `rgba(${k < 1 ? 90 : 160},${k < 1 ? 90 : 160},${k < 1 ? 90 : 160},0.35)`;
      hg.lineWidth = g.lineWidth;
      hg.stroke(new Path2D()); // (height follows the darker grain lines below)
    }
    // knots
    for (let i = 0; i < 3; i++) {
      const x = rng.float(20, w - 20);
      const y = rng.float(30, h - 30);
      for (let r = 14; r > 2; r -= 2.5) {
        g.strokeStyle = `rgba(40,20,8,${0.12 + (14 - r) * 0.02})`;
        g.lineWidth = 1.2;
        g.beginPath();
        g.ellipse(x, y, r * 0.7, r * 1.6, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    // height: grain grooves follow the colour's dark lines
    const img = g.getImageData(0, 0, w, h).data;
    const hd = hg.getImageData(0, 0, w, h);
    for (let i = 0; i < w * h; i++) {
      const l = (img[i * 4] + img[i * 4 + 1] + img[i * 4 + 2]) / 3;
      const v = 128 + (l - c.r * 255 * 0.9) * 0.6;
      hd.data[i * 4] = hd.data[i * 4 + 1] = hd.data[i * 4 + 2] = Math.max(0, Math.min(255, v));
    }
    hg.putImageData(hd, 0, 0);
  }, 1.4);
}

// --- ceramics ----------------------------------------------------------------------------------------------
/** A glaze: colour with soft pooling, fine speckle and a pale rim band at the top (v = 1). */
export function glaze(base = '#b3282d', { rim = '#f3e9da', speckle = 0.25, seed = 3 } = {}) {
  return memo(`glaze-${base}-${rim}`, () => {
    const w = 256;
    const h = 256;
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const rng = new RNG(seed);
    const grad = g.createLinearGradient(0, 0, 0, h);
    const col = new THREE.Color(base);
    grad.addColorStop(0, rim);
    grad.addColorStop(0.07, rim);
    grad.addColorStop(0.1, base);
    grad.addColorStop(0.75, base);
    grad.addColorStop(1, `#${col.clone().multiplyScalar(0.72).getHexString()}`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rng.chance(0.5) ? `rgba(255,255,255,${speckle * rng.float(0.1, 0.5)})` : `rgba(30,15,5,${speckle * rng.float(0.1, 0.5)})`;
      g.fillRect(rng.float(0, w), rng.float(h * 0.1, h), rng.float(0.8, 2), rng.float(0.8, 2));
    }
    // drips of glaze running down from the rim
    for (let i = 0; i < 18; i++) {
      const x = rng.float(0, w);
      const l = rng.float(10, 40);
      const dg = g.createLinearGradient(0, h * 0.08, 0, h * 0.08 + l);
      dg.addColorStop(0, rim);
      dg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = dg;
      g.fillRect(x, h * 0.08, rng.float(3, 7), l);
    }
    return { map: tex(c) };
  });
}

// --- fabrics ----------------------------------------------------------------------------------------------
/** Woven fabric (cushions, upholstery): a twill with slight colour variation. */
export function weave(base = '#a32025', { seed = 5, check = null } = {}) {
  return painted(`weave-${base}-${check}`, 128, 128, (g, hg, w, h) => {
    const rng = new RNG(seed);
    const c = new THREE.Color(base);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    if (check) {
      // a tartan: broad and narrow stripes both ways
      g.globalAlpha = 0.35;
      g.fillStyle = check;
      for (const [o, s] of [[8, 22], [52, 8], [80, 22], [112, 6]]) {
        g.fillRect(o, 0, s, h);
        g.fillRect(0, o, w, s);
      }
      g.globalAlpha = 1;
    }
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const up = ((x >> 1) + (y >> 1)) % 4 < 2;
        const k = up ? 1.08 : 0.9;
        const v = rng.float(0.95, 1.05);
        g.fillStyle = `rgba(${Math.min(255, c.r * 255 * k * v)},${Math.min(255, c.g * 255 * k * v)},${Math.min(255, c.b * 255 * k * v)},0.55)`;
        g.fillRect(x, y, 2, 2);
        hg.fillStyle = up ? '#a0a0a0' : '#606060';
        hg.fillRect(x, y, 2, 2);
      }
    }
  }, 2.5);
}

/** Plush fur for the teddy bears: soft clumps and swirls. */
export function plush(base = '#9a6236', seed = 7) {
  return painted(`plush-${base}`, 128, 128, (g, hg, w, h) => {
    const rng = new RNG(seed);
    const c = new THREE.Color(base);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) {
      const x = rng.float(0, w);
      const y = rng.float(0, h);
      const a = rng.float(0, Math.PI * 2);
      const l = rng.float(2, 5);
      const k = rng.float(0.75, 1.25);
      g.strokeStyle = `rgba(${Math.min(255, c.r * 255 * k)},${Math.min(255, c.g * 255 * k)},${Math.min(255, c.b * 255 * k)},0.6)`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
      hg.strokeStyle = k > 1 ? 'rgba(200,200,200,0.5)' : 'rgba(60,60,60,0.5)';
      hg.beginPath();
      hg.moveTo(x, y);
      hg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      hg.stroke();
    }
  }, 2);
}

/** Burlap for the flour sacks, with a printed miller's mark. */
export function burlap(label = 'FLOUR', seed = 9) {
  return painted(`burlap-${label}`, 256, 256, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = '#c9ad7e';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      for (let x = 0; x < w; x += 3) {
        const up = ((x / 3) + (y / 3)) % 2 < 1;
        const v = rng.float(0.85, 1.1) * (up ? 1.05 : 0.88);
        g.fillStyle = `rgb(${201 * v | 0},${173 * v | 0},${126 * v | 0})`;
        g.fillRect(x, y, 3, 3);
        hg.fillStyle = up ? '#b0b0b0' : '#505050';
        hg.fillRect(x, y, 3, 3);
      }
    }
    // printed mark, a little faded and uneven
    g.globalAlpha = 0.78;
    g.strokeStyle = '#7a2a1e';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(w / 2, h / 2, 82, 56, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#7a2a1e';
    g.font = 'bold 40px Georgia, serif';
    g.textAlign = 'center';
    g.fillText(label, w / 2, h / 2 + 8);
    g.font = 'italic 18px Georgia, serif';
    g.fillText('Alpine Mill · Est. 1891', w / 2, h / 2 + 34);
    g.globalAlpha = 1;
  }, 3);
}

/** Wicker for baskets: an over-under weave of willow. */
export function wicker(seed = 11) {
  return painted('wicker', 128, 128, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = '#6b4520';
    g.fillRect(0, 0, w, h);
    const rowH = 8;
    for (let y = 0; y < h; y += rowH) {
      for (let x = 0; x < w; x += 16) {
        const off = ((y / rowH) % 2) * 8;
        const gr = g.createLinearGradient(0, y, 0, y + rowH);
        const k = rng.float(0.9, 1.1);
        gr.addColorStop(0, `rgb(${120 * k | 0},${82 * k | 0},${40 * k | 0})`);
        gr.addColorStop(0.5, `rgb(${196 * k | 0},${150 * k | 0},${88 * k | 0})`);
        gr.addColorStop(1, `rgb(${110 * k | 0},${74 * k | 0},${36 * k | 0})`);
        g.fillStyle = gr;
        g.beginPath();
        g.ellipse(x + off + 6, y + rowH / 2, 7, rowH / 2 - 0.5, 0, 0, Math.PI * 2);
        g.fill();
        const hgr = hg.createLinearGradient(0, y, 0, y + rowH);
        hgr.addColorStop(0, '#404040');
        hgr.addColorStop(0.5, '#e0e0e0');
        hgr.addColorStop(1, '#404040');
        hg.fillStyle = hgr;
        hg.beginPath();
        hg.ellipse(x + off + 6, y + rowH / 2, 7, rowH / 2 - 0.5, 0, 0, Math.PI * 2);
        hg.fill();
      }
    }
  }, 3);
}

// --- baking ----------------------------------------------------------------------------------------------
/** Golden crust: browned, glazed, with flaky streaks (croissants) or flour dust (bread). */
export function crust({ base = '#c57a2e', streaks = true, flour = 0, seed = 13 } = {}) {
  return painted(`crust-${base}-${streaks}-${flour}`, 128, 128, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const c = new THREE.Color(base);
    for (let i = 0; i < 400; i++) {
      const k = rng.float(0.65, 1.3);
      const x = rng.float(0, w);
      const y = rng.float(0, h);
      g.fillStyle = `rgba(${Math.min(255, c.r * 255 * k)},${Math.min(255, c.g * 255 * k)},${Math.min(255, c.b * 255 * k)},0.5)`;
      g.beginPath();
      g.ellipse(x, y, rng.float(2, 7), rng.float(1, 3), streaks ? 0 : rng.float(0, 3), 0, Math.PI * 2);
      g.fill();
      hg.fillStyle = k > 1 ? 'rgba(200,200,200,0.5)' : 'rgba(70,70,70,0.5)';
      hg.beginPath();
      hg.ellipse(x, y, rng.float(2, 7), rng.float(1, 3), 0, 0, Math.PI * 2);
      hg.fill();
    }
    if (streaks) {
      for (let y = 0; y < h; y += rng.float(4, 9)) {
        g.strokeStyle = 'rgba(90,40,10,0.35)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + rng.float(-3, 3), w * 0.7, y + rng.float(-3, 3), w, y);
        g.stroke();
        hg.strokeStyle = 'rgba(40,40,40,0.7)';
        hg.stroke();
      }
    }
    for (let i = 0; i < flour * 600; i++) {
      g.fillStyle = `rgba(250,245,235,${rng.float(0.2, 0.7)})`;
      g.fillRect(rng.float(0, w), rng.float(0, h), rng.float(1, 3), rng.float(1, 3));
    }
  }, 2.2);
}

/** Gingerbread with piped royal icing (outline and a zig-zag). */
export function gingerbread(seed = 15) {
  return painted('gingerbread', 128, 128, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = '#8f4f22';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = `rgba(${rng.chance(0.5) ? '60,28,10' : '170,100,50'},${rng.float(0.15, 0.35)})`;
      g.fillRect(rng.float(0, w), rng.float(0, h), 2, 2);
    }
  }, 1.5);
}

// --- paper and labels --------------------------------------------------------------------------------------
/** Wrapping paper: stripes, dots, stars or snowflakes on a base colour. */
export function wrapping(base, ink, pattern = 'dots', seed = 17) {
  return memo(`wrap-${base}-${ink}-${pattern}`, () => {
    const w = 256;
    const c = canvas(w, w);
    const g = c.getContext('2d');
    const rng = new RNG(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, w);
    g.fillStyle = ink;
    g.strokeStyle = ink;
    if (pattern === 'stripes') {
      g.save();
      g.translate(w / 2, w / 2);
      g.rotate(Math.PI / 4);
      for (let x = -w; x < w; x += 36) g.fillRect(x, -w, 12, w * 2);
      g.restore();
    } else if (pattern === 'dots') {
      for (let y = 0; y < w; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < w; x += 32) {
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fill();
      }
    } else if (pattern === 'stars') {
      for (let i = 0; i < 26; i++) {
        const x = rng.float(0, w);
        const y = rng.float(0, w);
        const r = rng.float(7, 13);
        g.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
          const rr = k % 2 ? r * 0.42 : r;
          g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        g.fill();
      }
    } else {
      // snowflakes
      g.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const x = rng.float(0, w);
        const y = rng.float(0, w);
        const r = rng.float(8, 15);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
          g.stroke();
        }
      }
    }
    return { map: tex(c) };
  });
}

/** A paper label for a jar or tin: a name in serif on cream, with a border. */
export function label(text, { bg = '#efe4cc', ink = '#5a2a14', w = 256, h = 128 } = {}) {
  return memo(`label-${text}-${bg}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = ink;
    g.lineWidth = 3;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = ink;
    g.font = `italic bold ${Math.round(h * 0.3)}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2);
    const t = tex(c);
    t.wrapS = THREE.ClampToEdgeWrapping;
    return { map: t };
  });
}

/** Brushed metal (the espresso machine): fine horizontal scratches. */
export function brushed(seed = 19) {
  return painted('brushed', 256, 64, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = '#c8ccd2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      const y = rng.float(0, h);
      const v = rng.float(0.8, 1.15);
      g.strokeStyle = `rgba(${200 * v | 0},${204 * v | 0},${210 * v | 0},0.5)`;
      g.lineWidth = 0.6;
      g.beginPath();
      const x = rng.float(-40, w);
      g.moveTo(x, y);
      g.lineTo(x + rng.float(30, 160), y);
      g.stroke();
      hg.strokeStyle = v > 1 ? 'rgba(180,180,180,0.5)' : 'rgba(80,80,80,0.5)';
      hg.beginPath();
      hg.moveTo(x, y);
      hg.lineTo(x + rng.float(30, 160), y);
      hg.stroke();
    }
  }, 0.8);
}

/** Lime plaster: soft mottling and trowel marks, low contrast. */
export function plaster(base = '#efe2c6', seed = 23) {
  return painted(`plaster-${base}`, 256, 256, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rng.float(0, w);
      const y = rng.float(0, h);
      const r = rng.float(10, 40);
      const k = rng.chance(0.5);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, k ? 'rgba(255,250,235,0.18)' : 'rgba(150,120,80,0.1)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
      const hr = hg.createRadialGradient(x, y, 0, x, y, r);
      hr.addColorStop(0, k ? 'rgba(170,170,170,0.5)' : 'rgba(90,90,90,0.5)');
      hr.addColorStop(1, 'rgba(128,128,128,0)');
      hg.fillStyle = hr;
      hg.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // trowel arcs
    for (let i = 0; i < 40; i++) {
      hg.strokeStyle = 'rgba(150,150,150,0.4)';
      hg.lineWidth = rng.float(2, 5);
      hg.beginPath();
      hg.arc(rng.float(0, w), rng.float(0, h), rng.float(20, 60), rng.float(0, 3), rng.float(3, 5));
      hg.stroke();
    }
  }, 1.2);
}

/** Small stone (hearths, floors of ovens): speckled granite-like stone. */
export function stoneTex(base = '#b9a891', seed = 21) {
  return painted(`stone-${base}`, 256, 256, (g, hg, w, h) => {
    const rng = new RNG(seed);
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const c = new THREE.Color(base);
    for (let i = 0; i < 1400; i++) {
      const k = rng.float(0.7, 1.25);
      const x = rng.float(0, w);
      const y = rng.float(0, h);
      const r = rng.float(1, 6);
      g.fillStyle = `rgba(${Math.min(255, c.r * 255 * k)},${Math.min(255, c.g * 255 * k)},${Math.min(255, c.b * 255 * k)},0.45)`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      hg.fillStyle = k > 1 ? 'rgba(190,190,190,0.4)' : 'rgba(70,70,70,0.4)';
      hg.beginPath();
      hg.arc(x, y, r, 0, Math.PI * 2);
      hg.fill();
    }
  }, 2);
}
