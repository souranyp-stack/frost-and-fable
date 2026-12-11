// Shared material library. Sharing materials lets the building batcher merge geometry
// into a handful of draw calls per building.
import * as THREE from 'three';
import { woodPlanks, logWall, stoneWall, snowSurface, bark, windowGlow, pineNeedles, candyStripe } from '../utils/textures.js';

function std(params) {
  return new THREE.MeshStandardMaterial(params);
}

function wood(base, { vertical = false, planks = 8, seed = 3, roughness = 0.78, color = '#ffffff' } = {}) {
  const t = woodPlanks({ base, vertical, planks, seed });
  return std({ map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness, color });
}

export function createMaterials() {
  const snowN = snowSurface().normalMap;
  const M = {};

  // snow: slightly blue-white, soft sheen
  M.snow = std({ color: '#dfe7fa', roughness: 0.62, metalness: 0, normalMap: snowN, normalScale: new THREE.Vector2(0.35, 0.35) });
  M.snowRoof = std({ color: '#f1f5ff', roughness: 0.55, normalMap: snowN, normalScale: new THREE.Vector2(0.5, 0.5) });
  M.ice = std({ color: '#a9dcff', roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82, emissive: '#1d5f88', emissiveIntensity: 0.35 });

  // timber
  M.woodWarm = wood('#8a5a34', { seed: 3 });
  M.woodHoney = wood('#a7713d', { seed: 4 });
  M.woodDark = wood('#4d3020', { seed: 5 });
  M.woodVertical = wood('#6e4428', { vertical: true, planks: 10, seed: 6 });
  M.woodVerticalLight = wood('#9b6a3c', { vertical: true, planks: 10, seed: 7 });
  M.woodRed = wood('#8f2a22', { vertical: true, planks: 10, seed: 8, roughness: 0.7 });
  M.woodGreen = wood('#2f5a40', { vertical: true, planks: 10, seed: 9, roughness: 0.7 });
  M.woodNavy = wood('#2b3d63', { vertical: true, planks: 10, seed: 10, roughness: 0.7 });
  M.roofUnder = wood('#3d2618', { planks: 12, seed: 11 });
  const logs = logWall({ base: '#7b4b2a' });
  M.logs = std({ map: logs.map, normalMap: logs.normalMap, roughness: 0.85 });
  const logs2 = logWall({ base: '#5e3a22', seed: 6 });
  M.logsDark = std({ map: logs2.map, normalMap: logs2.normalMap, roughness: 0.85 });
  M.timber = std({ color: '#3a2316', roughness: 0.8 });
  M.timberMid = std({ color: '#5a3820', roughness: 0.75 });

  // painted trims
  M.trimCream = std({ color: '#efe2c4', roughness: 0.6 });
  M.trimRed = std({ color: '#a3241f', roughness: 0.55 });
  M.trimGreen = std({ color: '#1f4a33', roughness: 0.55 });
  M.trimGold = std({ color: '#d6a34a', roughness: 0.35, metalness: 0.8 });

  const st = stoneWall();
  M.stone = std({ map: st.map, normalMap: st.normalMap, roughness: 0.9 });
  M.rock = std({ color: '#5f6573', roughness: 0.92, normalMap: st.normalMap });

  M.iron = std({ color: '#20242c', roughness: 0.42, metalness: 0.75 });
  M.gold = std({ color: '#e0ae52', roughness: 0.28, metalness: 1.0, emissive: '#4a2c08', emissiveIntensity: 0.4 });
  M.brass = std({ color: '#c08f48', roughness: 0.35, metalness: 0.9 });

  // light-emitting materials (HDR so bloom picks them up)
  M.lampGlass = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.0, 3.0, 1.35) });
  M.lampGlassSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.45, 0.7) });
  // the rink's border light: a soft frost-blue glow (it was a saturated neon cyan)
  M.cyanLED = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.35, 1.95) });
  M.whiteLED = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.6) });
  M.starGlow = std({ color: '#ffd77a', emissive: '#ffbe45', emissiveIntensity: 4.5, roughness: 0.3, metalness: 0.4 });
  M.windows = [0, 1, 2, 3, 4, 5].map((v) =>
    std({ color: '#160c05', emissive: '#ffffff', emissiveMap: windowGlow(v), emissiveIntensity: 1.55, roughness: 0.12, metalness: 0.1 })
  );

  // fabrics & decorations
  M.fabricRed = std({ color: '#a51f22', roughness: 0.85 });
  M.fabricCream = std({ color: '#efe4cf', roughness: 0.9 });
  M.needles = std({ map: pineNeedles(), roughness: 0.85, color: '#d2ecd2' });
  M.berry = std({ color: '#c3121b', roughness: 0.3, emissive: '#3a0205', emissiveIntensity: 0.5 });
  M.ribbon = std({ color: '#b8121d', roughness: 0.45, metalness: 0.15 });
  M.candy = std({ map: candyStripe(), roughness: 0.3, metalness: 0.05 });
  M.coal = std({ color: '#121214', roughness: 0.6 });
  M.carrot = std({ color: '#e8701f', roughness: 0.6 });
  M.scarf = std({ color: '#b3202a', roughness: 0.9 });
  M.bark = std({ ...bark(), roughness: 0.95 });
  M.charcoal = std({ color: '#1a1412', roughness: 0.95 });
  M.present = std({ color: '#ffffff', roughness: 0.5, metalness: 0.05 });
  M.presentRibbon = std({ color: '#ffffff', roughness: 0.3, metalness: 0.4 });
  M.ornament = std({ color: '#ffffff', roughness: 0.18, metalness: 0.85, envMapIntensity: 1.6 });
  M.treeFoliage = std({ vertexColors: true, roughness: 0.85, metalness: 0 });
  M.chalk = std({ color: '#1b1f1c', roughness: 0.95 });
  M.ceramic = std({ color: '#f0ece4', roughness: 0.35 });

  return M;
}
