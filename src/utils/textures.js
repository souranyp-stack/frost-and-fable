// Procedural canvas textures: wood, stone, snow, signs, glowing windows and more.
// Everything is generated at load time, so the project has no binary assets.
import * as THREE from 'three';
import { RNG, fbm2 } from './random.js';

const cache = new Map();

export function makeCanvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(canvas, { repeat = [1, 1], srgb = true, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function memo(key, fn) {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

// Convert a greyscale height canvas into a tangent-space normal map.
export function heightToNormal(heightCanvas, strength = 2) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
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
  ctx.putImageData(img, 0, 0);
  return out;
}

const hex = (c) => `#${new THREE.Color(c).getHexString()}`;
function shade(color, amt) {
  const c = new THREE.Color(color);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return `#${c.getHexString()}`;
}

// ---------------------------------------------------------------- Wood planks
// Horizontal planks by default; the texture spans 2m x 2m of wall.
export function woodPlanks({ base = '#7a4a2a', planks = 8, vertical = false, seed = 3, weathered = 0.25 } = {}) {
  const key = `wood-${base}-${planks}-${vertical}-${seed}`;
  return memo(key, () => {
    const S = 512;
    const color = makeCanvas(S);
    const height = makeCanvas(S);
    const c = color.getContext('2d');
    const hc = height.getContext('2d');
    const rng = new RNG(seed);
    const ph = S / planks;
    hc.fillStyle = '#808080';
    hc.fillRect(0, 0, S, S);
    for (let i = 0; i < planks; i++) {
      const tint = shade(base, rng.float(-0.06, 0.05));
      c.fillStyle = tint;
      c.fillRect(0, i * ph, S, ph);
      // grain streaks
      for (let g = 0; g < 70; g++) {
        const y = i * ph + rng.float(2, ph - 2);
        const len = rng.float(40, 260);
        const x = rng.float(-40, S);
        c.strokeStyle = rng.chance(0.5) ? shade(base, -0.12) : shade(base, 0.07);
        c.globalAlpha = rng.float(0.08, 0.3);
        c.lineWidth = rng.float(0.6, 1.8);
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + len * 0.3, y + rng.float(-2, 2), x + len * 0.7, y + rng.float(-2, 2), x + len, y + rng.float(-1.5, 1.5));
        c.stroke();
      }
      // knots
      for (let k = 0; k < 2; k++) {
        if (!rng.chance(0.45)) continue;
        const kx = rng.float(20, S - 20);
        const ky = i * ph + rng.float(ph * 0.3, ph * 0.7);
        c.globalAlpha = 0.5;
        c.fillStyle = shade(base, -0.18);
        c.beginPath();
        c.ellipse(kx, ky, rng.float(4, 9), rng.float(2, 4), 0, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
      // butt joints
      const jx = rng.float(0, S);
      c.fillStyle = shade(base, -0.25);
      c.fillRect(jx, i * ph, 2, ph);
      hc.fillStyle = '#404040';
      hc.fillRect(jx, i * ph, 2, ph);
      // plank gaps
      c.fillStyle = shade(base, -0.3);
      c.fillRect(0, i * ph, S, 3);
      const grd = hc.createLinearGradient(0, i * ph, 0, i * ph + ph);
      grd.addColorStop(0, '#202020');
      grd.addColorStop(0.06, '#9a9a9a');
      grd.addColorStop(0.5, '#a8a8a8');
      grd.addColorStop(0.94, '#8c8c8c');
      grd.addColorStop(1, '#303030');
      hc.fillStyle = grd;
      hc.fillRect(0, i * ph, S, ph);
    }
    // weathering / snow dust near the bottom of each tile
    if (weathered > 0) {
      for (let n = 0; n < 900; n++) {
        c.globalAlpha = rng.float(0.02, 0.07) * weathered * 4;
        c.fillStyle = rng.chance(0.5) ? '#000' : '#fff';
        c.fillRect(rng.float(0, S), rng.float(0, S), rng.float(1, 3), rng.float(1, 3));
      }
      c.globalAlpha = 1;
    }
    let colCanvas = color;
    let hCanvas = height;
    if (vertical) {
      colCanvas = rotateCanvas(color);
      hCanvas = rotateCanvas(height);
    }
    return {
      map: canvasTexture(colCanvas),
      normalMap: canvasTexture(heightToNormal(hCanvas, 3), { srgb: false }),
    };
  });
}

function rotateCanvas(src) {
  const out = makeCanvas(src.height, src.width);
  const c = out.getContext('2d');
  c.translate(out.width / 2, out.height / 2);
  c.rotate(Math.PI / 2);
  c.drawImage(src, -src.width / 2, -src.height / 2);
  return out;
}

// ---------------------------------------------------------------- Log cabin
export function logWall({ base = '#6b4126', seed = 5 } = {}) {
  return memo(`log-${base}-${seed}`, () => {
    const S = 512;
    const color = makeCanvas(S);
    const height = makeCanvas(S);
    const c = color.getContext('2d');
    const hc = height.getContext('2d');
    const rng = new RNG(seed);
    const logs = 7;
    const lh = S / logs;
    for (let i = 0; i < logs; i++) {
      const y0 = i * lh;
      const g = c.createLinearGradient(0, y0, 0, y0 + lh);
      g.addColorStop(0, shade(base, -0.2));
      g.addColorStop(0.25, shade(base, 0.04));
      g.addColorStop(0.55, shade(base, 0.08));
      g.addColorStop(0.85, shade(base, -0.06));
      g.addColorStop(1, shade(base, -0.28));
      c.fillStyle = g;
      c.fillRect(0, y0, S, lh);
      const hg = hc.createLinearGradient(0, y0, 0, y0 + lh);
      hg.addColorStop(0, '#000');
      hg.addColorStop(0.5, '#fff');
      hg.addColorStop(1, '#000');
      hc.fillStyle = hg;
      hc.fillRect(0, y0, S, lh);
      for (let s = 0; s < 50; s++) {
        c.globalAlpha = rng.float(0.08, 0.25);
        c.strokeStyle = shade(base, rng.float(-0.18, 0.1));
        c.lineWidth = rng.float(0.5, 1.5);
        const y = y0 + rng.float(6, lh - 6);
        const x = rng.float(-50, S);
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + rng.float(50, 200), y + rng.float(-2, 2));
        c.stroke();
      }
      c.globalAlpha = 1;
      // chinking (mortar) between logs, light with a bit of snow dust
      c.fillStyle = '#c9c2b5';
      c.globalAlpha = 0.55;
      c.fillRect(0, y0 + lh - 3, S, 4);
      c.globalAlpha = 1;
    }
    return {
      map: canvasTexture(color),
      normalMap: canvasTexture(heightToNormal(height, 4), { srgb: false }),
    };
  });
}

// ---------------------------------------------------------------- Stone
export function stoneWall({ base = '#6d6f78', seed = 9, snow = 0.15 } = {}) {
  return memo(`stone-${base}-${seed}`, () => {
    const S = 512;
    const color = makeCanvas(S);
    const height = makeCanvas(S);
    const c = color.getContext('2d');
    const hc = height.getContext('2d');
    const rng = new RNG(seed);
    c.fillStyle = shade(base, -0.25);
    c.fillRect(0, 0, S, S);
    hc.fillStyle = '#000';
    hc.fillRect(0, 0, S, S);
    const rows = 6;
    const rh = S / rows;
    for (let r = 0; r < rows; r++) {
      let x = r % 2 ? -rng.float(20, 60) : 0;
      while (x < S) {
        const w = rng.float(55, 120);
        const pad = 4;
        const tone = shade(base, rng.float(-0.1, 0.1));
        drawStone(c, x + pad, r * rh + pad, w - pad * 2, rh - pad * 2, tone, rng);
        const hg = hc.createRadialGradient(x + w / 2, r * rh + rh / 2, 2, x + w / 2, r * rh + rh / 2, w * 0.6);
        hg.addColorStop(0, '#fff');
        hg.addColorStop(1, '#555');
        hc.fillStyle = hg;
        roundRect(hc, x + pad, r * rh + pad, w - pad * 2, rh - pad * 2, 12);
        hc.fill();
        // wrap around horizontally
        if (x + w > S) {
          drawStone(c, x - S + pad, r * rh + pad, w - pad * 2, rh - pad * 2, tone, rng);
        }
        x += w;
      }
    }
    if (snow > 0) {
      for (let n = 0; n < 400; n++) {
        c.globalAlpha = rng.float(0.1, 0.4) * snow * 3;
        c.fillStyle = '#e8f0ff';
        c.fillRect(rng.float(0, S), rng.float(0, S), rng.float(2, 6), rng.float(1, 2));
      }
      c.globalAlpha = 1;
    }
    return {
      map: canvasTexture(color),
      normalMap: canvasTexture(heightToNormal(height, 5), { srgb: false }),
    };
  });
}

function drawStone(c, x, y, w, h, tone, rng) {
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, shade(tone, 0.08));
  g.addColorStop(1, shade(tone, -0.08));
  c.fillStyle = g;
  roundRect(c, x, y, w, h, 10 + rng.float(0, 8));
  c.fill();
  for (let i = 0; i < 25; i++) {
    c.globalAlpha = 0.12;
    c.fillStyle = rng.chance(0.5) ? '#000' : '#fff';
    c.beginPath();
    c.arc(x + rng.float(0, w), y + rng.float(0, h), rng.float(1, 4), 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

export function roundRect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// ---------------------------------------------------------------- Snow surface
export function snowSurface({ seed = 11 } = {}) {
  return memo(`snow-${seed}`, () => {
    const S = 256;
    const height = makeCanvas(S);
    const hc = height.getContext('2d');
    const img = hc.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        // tileable by sampling a torus-ish domain
        const n = fbm2(Math.cos((x / S) * Math.PI * 2) * 3 + seed, Math.sin((x / S) * Math.PI * 2) * 3 + (y / S) * 8, 4);
        const v = 128 + n * 90;
        const i = (y * S + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    hc.putImageData(img, 0, 0);
    return { normalMap: canvasTexture(heightToNormal(height, 1.2), { srgb: false }) };
  });
}

// ---------------------------------------------------------------- Bark
export function bark({ base = '#4a3121' } = {}) {
  return memo(`bark-${base}`, () => {
    const W = 256;
    const H = 512;
    const color = makeCanvas(W, H);
    const c = color.getContext('2d');
    const rng = new RNG(21);
    c.fillStyle = base;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 160; i++) {
      c.strokeStyle = shade(base, rng.float(-0.15, 0.08));
      c.globalAlpha = rng.float(0.3, 0.7);
      c.lineWidth = rng.float(1, 4);
      const x = rng.float(0, W);
      c.beginPath();
      c.moveTo(x, 0);
      for (let y = 0; y <= H; y += 32) c.lineTo(x + rng.float(-5, 5), y);
      c.stroke();
    }
    c.globalAlpha = 1;
    return { map: canvasTexture(color) };
  });
}

// ---------------------------------------------------------------- Glowing window interiors
// Window "light" textures that suggest cosy interiors without building them.
export function windowGlow(variant = 0) {
  return memo(`window-${variant}`, () => {
    const W = 128;
    const H = 192;
    const cv = makeCanvas(W, H);
    const c = cv.getContext('2d');
    const rng = new RNG(100 + variant);
    const g = c.createRadialGradient(W / 2, H * 0.75, 10, W / 2, H * 0.6, H * 0.8);
    g.addColorStop(0, '#fff1c8');
    g.addColorStop(0.35, '#ffc56b');
    g.addColorStop(0.75, '#e2802d');
    g.addColorStop(1, '#7a3412');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // interior hints (shelves, lamps, curtains)
    c.globalAlpha = 0.35;
    c.fillStyle = '#5a2a10';
    if (variant % 3 === 0) {
      for (let s = 0; s < 3; s++) c.fillRect(8, 40 + s * 40, W - 16, 5);
      for (let s = 0; s < 14; s++) c.fillRect(rng.float(10, W - 20), 22 + rng.int(0, 2) * 40, rng.float(6, 12), rng.float(10, 18));
    } else if (variant % 3 === 1) {
      c.beginPath();
      c.ellipse(W * 0.5, H * 0.95, W * 0.4, 30, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 0.9;
      const lamp = c.createRadialGradient(W * 0.5, H * 0.3, 2, W * 0.5, H * 0.3, 28);
      lamp.addColorStop(0, '#ffffff');
      lamp.addColorStop(1, 'rgba(255,220,150,0)');
      c.fillStyle = lamp;
      c.fillRect(0, 0, W, H);
    } else {
      c.fillRect(0, 0, 18, H);
      c.fillRect(W - 18, 0, 18, H);
      c.globalAlpha = 0.25;
      c.fillRect(30, H * 0.55, W - 60, 6);
    }
    c.globalAlpha = 1;
    // curtains on many windows
    if (variant % 2 === 0) {
      const cg = c.createLinearGradient(0, 0, 24, 0);
      cg.addColorStop(0, 'rgba(150,30,25,0.85)');
      cg.addColorStop(1, 'rgba(150,30,25,0)');
      c.fillStyle = cg;
      c.fillRect(0, 0, 24, H);
      c.save();
      c.translate(W, 0);
      c.scale(-1, 1);
      c.fillRect(0, 0, 24, H);
      c.restore();
    }
    return canvasTexture(cv, { repeat: [1, 1] });
  });
}

// ---------------------------------------------------------------- Display window (gift shop)
export function displayWindow(kind = 'gifts') {
  return memo(`display-${kind}`, () => {
    const W = 512;
    const H = 384;
    const cv = makeCanvas(W, H);
    const c = cv.getContext('2d');
    const rng = new RNG(kind.length * 31);
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#ffcf86');
    g.addColorStop(0.6, '#ffb45a');
    g.addColorStop(1, '#c9622a');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    if (kind === 'gifts') {
      // a little decorated tree and piles of presents
      c.fillStyle = '#1d5a35';
      c.beginPath();
      c.moveTo(W * 0.5, 40);
      c.lineTo(W * 0.66, H * 0.78);
      c.lineTo(W * 0.34, H * 0.78);
      c.closePath();
      c.fill();
      for (let i = 0; i < 22; i++) {
        c.fillStyle = rng.pick(['#fff3b0', '#ff5a4a', '#ffd84a', '#ffffff']);
        c.beginPath();
        const t = rng.float(0.15, 1);
        c.arc(W * 0.5 + rng.float(-0.15, 0.15) * W * t, 40 + t * (H * 0.72 - 40), 4, 0, Math.PI * 2);
        c.fill();
      }
      const cols = ['#c6283a', '#2c6e4c', '#e0b33c', '#2f4f9a', '#f2f2f2', '#8c2a6e'];
      for (let i = 0; i < 14; i++) {
        const w = rng.float(40, 90);
        const h = rng.float(30, 70);
        const x = rng.float(10, W - w - 10);
        const y = H - h - rng.float(0, 30);
        c.fillStyle = rng.pick(cols);
        c.fillRect(x, y, w, h);
        c.fillStyle = rng.pick(['#ffd84a', '#ffffff', '#c6283a']);
        c.fillRect(x + w / 2 - 4, y, 8, h);
        c.fillRect(x, y + h / 2 - 4, w, 8);
      }
    } else if (kind === 'bakery') {
      for (let s = 0; s < 3; s++) {
        c.fillStyle = '#6a3518';
        c.fillRect(20, 110 + s * 95, W - 40, 10);
        for (let i = 0; i < 9; i++) {
          c.fillStyle = rng.pick(['#c07a35', '#d89a4a', '#a8602a', '#e8c07a']);
          c.beginPath();
          c.ellipse(50 + i * 52 + rng.float(-6, 6), 92 + s * 95, rng.float(18, 24), rng.float(11, 17), 0, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = 'rgba(255,240,200,0.6)';
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(38 + i * 52, 90 + s * 95);
          c.lineTo(62 + i * 52, 88 + s * 95);
          c.stroke();
        }
      }
    }
    // glass reflection streak
    const rg = c.createLinearGradient(0, 0, W, H);
    rg.addColorStop(0.2, 'rgba(255,255,255,0)');
    rg.addColorStop(0.32, 'rgba(255,255,255,0.18)');
    rg.addColorStop(0.4, 'rgba(255,255,255,0)');
    c.fillStyle = rg;
    c.fillRect(0, 0, W, H);
    return canvasTexture(cv);
  });
}

// ---------------------------------------------------------------- Signs
export function signTexture(text, { sub = '', icon = null, bg = '#3b2416', fg = '#ffe3a3', border = '#c99a4a', w = 1024, h = 256, font = 'Georgia' } = {}) {
  return memo(`sign-${text}-${sub}-${icon}-${bg}`, () => {
    const cv = makeCanvas(w, h);
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, shade(bg, 0.06));
    g.addColorStop(1, shade(bg, -0.06));
    c.fillStyle = g;
    roundRect(c, 0, 0, w, h, h * 0.18);
    c.fill();
    // wood grain on the board
    const rng = new RNG(text.length * 7);
    for (let i = 0; i < 80; i++) {
      c.globalAlpha = 0.1;
      c.strokeStyle = '#000';
      c.lineWidth = 1;
      const y = rng.float(0, h);
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y + rng.float(-6, 6));
      c.stroke();
    }
    c.globalAlpha = 1;
    c.strokeStyle = border;
    c.lineWidth = h * 0.045;
    roundRect(c, h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12, h * 0.13);
    c.stroke();
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const iconSpace = icon ? h * 0.75 : 0;
    const fontSize = sub ? h * 0.36 : h * 0.44;
    c.font = `italic bold ${fontSize}px ${font}, 'Times New Roman', serif`;
    c.shadowColor = 'rgba(255,180,80,0.6)';
    c.shadowBlur = 12;
    const cx = w / 2 + iconSpace / 2;
    c.fillText(text, cx, sub ? h * 0.42 : h * 0.53, w - iconSpace - h * 0.4);
    if (sub) {
      c.font = `${h * 0.15}px ${font}, serif`;
      c.letterSpacing = '6px';
      c.fillText(sub.toUpperCase(), cx, h * 0.76, w - iconSpace - h * 0.4);
    }
    c.shadowBlur = 0;
    if (icon) drawIcon(c, icon, h * 0.52, h * 0.5, h * 0.3, fg);
    return canvasTexture(cv, { anisotropy: 16 });
  });
}

function drawIcon(c, icon, x, y, r, color) {
  c.save();
  c.translate(x, y);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = r * 0.14;
  c.lineCap = 'round';
  if (icon === 'mug') {
    c.beginPath();
    c.moveTo(-r * 0.6, -r * 0.2);
    c.lineTo(-r * 0.5, r * 0.8);
    c.lineTo(r * 0.4, r * 0.8);
    c.lineTo(r * 0.5, -r * 0.2);
    c.closePath();
    c.fill();
    c.beginPath();
    c.arc(r * 0.62, r * 0.25, r * 0.28, -Math.PI / 2, Math.PI / 2);
    c.stroke();
    for (let i = -1; i <= 1; i++) {
      c.beginPath();
      c.moveTo(i * r * 0.3, -r * 0.4);
      c.bezierCurveTo(i * r * 0.3 + r * 0.2, -r * 0.6, i * r * 0.3 - r * 0.2, -r * 0.8, i * r * 0.3, -r);
      c.stroke();
    }
  } else if (icon === 'gift') {
    c.fillRect(-r * 0.7, -r * 0.2, r * 1.4, r);
    c.fillRect(-r * 0.8, -r * 0.45, r * 1.6, r * 0.3);
    c.clearRect(-r * 0.08, -r * 0.45, r * 0.16, r * 1.25);
    c.beginPath();
    c.ellipse(-r * 0.3, -r * 0.65, r * 0.3, r * 0.17, 0.4, 0, Math.PI * 2);
    c.ellipse(r * 0.3, -r * 0.65, r * 0.3, r * 0.17, -0.4, 0, Math.PI * 2);
    c.stroke();
  } else if (icon === 'pretzel') {
    c.lineWidth = r * 0.22;
    c.beginPath();
    c.moveTo(-r * 0.2, r * 0.8);
    c.bezierCurveTo(-r * 1.4, -r * 0.2, -r * 0.6, -r * 1.2, 0, -r * 0.3);
    c.bezierCurveTo(r * 0.6, -r * 1.2, r * 1.4, -r * 0.2, r * 0.2, r * 0.8);
    c.moveTo(-r * 0.7, r * 0.1);
    c.lineTo(r * 0.5, r * 0.75);
    c.moveTo(r * 0.7, r * 0.1);
    c.lineTo(-r * 0.5, r * 0.75);
    c.stroke();
  } else if (icon === 'star') {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 ? r * 0.42 : r;
      c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
  } else if (icon === 'candle') {
    c.fillRect(-r * 0.25, -r * 0.1, r * 0.5, r);
    c.beginPath();
    c.ellipse(0, -r * 0.45, r * 0.16, r * 0.32, 0, 0, Math.PI * 2);
    c.fill();
  } else if (icon === 'flake') {
    for (let i = 0; i < 6; i++) {
      c.rotate(Math.PI / 3);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -r);
      c.moveTo(0, -r * 0.55);
      c.lineTo(-r * 0.22, -r * 0.75);
      c.moveTo(0, -r * 0.55);
      c.lineTo(r * 0.22, -r * 0.75);
      c.stroke();
    }
  }
  c.restore();
}

// ---------------------------------------------------------------- Misc
export function radialGlow(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  return memo(`glow-${inner}-${outer}-${size}`, () => {
    const cv = makeCanvas(size);
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.25, inner.replace(/[\d.]+\)$/, '0.55)'));
    g.addColorStop(0.6, inner.replace(/[\d.]+\)$/, '0.15)'));
    g.addColorStop(1, outer);
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    const t = canvasTexture(cv);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

export function softDot(size = 64) {
  return memo(`dot-${size}`, () => {
    const cv = makeCanvas(size);
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    const t = canvasTexture(cv, { srgb: false });
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
}

export function candyStripe() {
  return memo('candy', () => {
    const cv = makeCanvas(128, 128);
    const c = cv.getContext('2d');
    c.fillStyle = '#fbf7f2';
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#d0202e';
    for (let i = -2; i < 6; i++) {
      c.beginPath();
      c.moveTo(i * 32, 0);
      c.lineTo(i * 32 + 16, 0);
      c.lineTo(i * 32 + 16 + 128, 128);
      c.lineTo(i * 32 + 128, 128);
      c.closePath();
      c.fill();
    }
    c.fillStyle = '#2b8a4c';
    for (let i = -2; i < 6; i++) {
      c.beginPath();
      c.moveTo(i * 32 + 20, 0);
      c.lineTo(i * 32 + 24, 0);
      c.lineTo(i * 32 + 24 + 128, 128);
      c.lineTo(i * 32 + 20 + 128, 128);
      c.closePath();
      c.fill();
    }
    return canvasTexture(cv, { repeat: [1, 6] });
  });
}

export function pineNeedles() {
  return memo('needles', () => {
    const S = 256;
    const cv = makeCanvas(S);
    const c = cv.getContext('2d');
    const rng = new RNG(77);
    c.fillStyle = '#163b25';
    c.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) {
      const x = rng.float(0, S);
      const y = rng.float(0, S);
      const a = rng.float(0, Math.PI * 2);
      const l = rng.float(6, 16);
      c.strokeStyle = rng.pick(['#1f5534', '#2a6b40', '#123020', '#2f7a48', '#3b8a55']);
      c.lineWidth = rng.float(1, 2);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
    // frost/snow specks
    for (let i = 0; i < 260; i++) {
      c.fillStyle = 'rgba(235,245,255,0.8)';
      c.beginPath();
      c.arc(rng.float(0, S), rng.float(0, S * 0.5), rng.float(1, 3), 0, Math.PI * 2);
      c.fill();
    }
    return canvasTexture(cv);
  });
}

export function flagstones() {
  return memo('flagstones', () => {
    const S = 512;
    const color = makeCanvas(S);
    const height = makeCanvas(S);
    const c = color.getContext('2d');
    const hc = height.getContext('2d');
    const rng = new RNG(55);
    c.fillStyle = '#3b3f4a';
    c.fillRect(0, 0, S, S);
    hc.fillStyle = '#000';
    hc.fillRect(0, 0, S, S);
    const n = 9;
    const cell = S / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const px = x * cell + rng.float(-6, 6);
        const py = y * cell + rng.float(-6, 6);
        const tone = shade('#8a8e99', rng.float(-0.1, 0.06));
        c.fillStyle = tone;
        roundRect(c, px + 4, py + 4, cell - 8, cell - 8, 10);
        c.fill();
        hc.fillStyle = '#c0c0c0';
        roundRect(hc, px + 4, py + 4, cell - 8, cell - 8, 10);
        hc.fill();
      }
    }
    // snow dusting in the joints
    for (let i = 0; i < 700; i++) {
      c.globalAlpha = rng.float(0.1, 0.5);
      c.fillStyle = '#e6eeff';
      c.beginPath();
      c.arc(rng.float(0, S), rng.float(0, S), rng.float(1, 5), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    return {
      map: canvasTexture(color),
      normalMap: canvasTexture(heightToNormal(height, 3), { srgb: false }),
    };
  });
}

export { hex, shade };
