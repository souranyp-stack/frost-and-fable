// A shop's front door that really opens, into a real doorway (VillageBuildings' walk-in doors cut
// the opening through the wall and line it; the room behind shows through it).
//
// Each leaf is built like a joiner's door: two stiles and three rails round a raised lower panel
// and a glazed upper half with glazing bars, lever handles on both faces and three hinge knuckles.
// It hangs on the INNER corner of the opening (where the building's reveal boards and the room's
// jambs meet, 3 cm inside the opening), so it swings into the room without ever cutting through the
// wall or the frame, to about 100 degrees, where it stands clear beside the doorway.
//
// The swing is a lightly damped spring: it starts briskly, slows, overshoots by a few degrees and
// settles, as a door pushed open does. Closing, it eases shut and comes to rest against the stop
// with a small bounce instead of stopping dead.
import * as THREE from 'three';
import { FH } from './InteriorKit.js';

const OPEN = THREE.MathUtils.degToRad(100);
const THICK = 0.055;
const INSET = 0.03; // the reveal boards' thickness: the clear opening is w - 2 * INSET
const HINGE_Z = -0.14; // the room's wall panels' inner face, behind the building's outer face

// the lit room seen through the glazing while the room itself isn't drawn (door shut, camera outside),
// like the building's other windows
let glowMat = null;
function warmGlow() {
  if (glowMat) return glowMat;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#f6c47a');
  g.addColorStop(0.55, '#e9a050');
  g.addColorStop(1, '#a8582a');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  glowMat = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.15, 1.05, 0.95) });
  return glowMat;
}

function box(parent, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** One leaf, hinge at the origin, extending along +x (dir 1) or -x (dir -1), thickness toward +z. */
function buildLeaf(lw, h, dir, mat, M) {
  const g = new THREE.Group();
  const zc = THICK / 2;
  const at = (x) => dir * x;
  const stile = 0.11;
  const railB = 0.24;
  const railL = 0.12;
  const railT = 0.11;
  const lockY = h * 0.47;
  // stiles and rails
  box(g, stile, h, THICK, mat, at(stile / 2 + 0.004), h / 2, zc);
  box(g, stile, h, THICK, mat, at(lw - stile / 2 - 0.002), h / 2, zc);
  const inner = lw - 2 * stile - 0.006;
  const cx = at(lw / 2);
  box(g, inner, railB, THICK, mat, cx, railB / 2, zc);
  box(g, inner, railL, THICK, mat, cx, lockY, zc);
  box(g, inner, railT, THICK, mat, cx, h - railT / 2, zc);
  // the raised lower panel, with a moulded edge on both faces
  const ph = lockY - railL / 2 - railB;
  const py = railB + ph / 2;
  box(g, inner, ph, THICK * 0.45, mat, cx, py, zc);
  for (const s of [-1, 1]) {
    box(g, inner - 0.08, ph - 0.08, 0.012, M.woodDark, cx, py, zc + s * (THICK * 0.225 + 0.006));
    box(g, inner - 0.16, ph - 0.16, 0.01, mat, cx, py, zc + s * (THICK * 0.225 + 0.016));
  }
  // the glazed upper half: glass and glazing bars
  const gy0 = lockY + railL / 2;
  const gy1 = h - railT;
  const gh = gy1 - gy0;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(inner, gh), M.glass);
  glass.position.set(cx, gy0 + gh / 2, zc);
  glass.renderOrder = 4;
  g.add(glass);
  const glassBack = glass.clone();
  glassBack.rotation.y = Math.PI;
  g.add(glassBack);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(inner, gh), warmGlow());
  glow.position.set(cx, gy0 + gh / 2, zc - 0.012);
  g.add(glow);
  g.userData.glow = glow;
  box(g, 0.03, gh, THICK * 0.6, mat, cx, gy0 + gh / 2, zc);
  for (const k of [1 / 3, 2 / 3]) box(g, inner, 0.03, THICK * 0.6, mat, cx, gy0 + gh * k, zc);
  // lever handles on both faces, on the free edge
  const hx = at(lw - 0.075);
  for (const s of [-1, 1]) {
    const z = zc + s * (THICK / 2 + 0.008);
    box(g, 0.05, 0.16, 0.012, M.brass, hx, h * 0.45, z);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 10), M.brass);
    lever.rotation.z = Math.PI / 2;
    lever.position.set(hx - dir * 0.05, h * 0.45 + 0.03, z + s * 0.035);
    g.add(lever);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.04, 8), M.brass);
    neck.rotation.x = Math.PI / 2;
    neck.position.set(hx, h * 0.45 + 0.03, z + s * 0.018);
    g.add(neck);
  }
  // three hinge knuckles on the hinge edge, on the room side
  for (const y of [0.22, h / 2 + 0.1, h - 0.22]) {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 10), M.iron);
    k.position.set(0, y, -0.004);
    g.add(k);
  }
  return g;
}

export class ShopDoorController {
  /** info: the building's { matrix, d }. door: { u, w, h, double, mat } */
  constructor(scene, info, door, materials) {
    this.group = new THREE.Group();
    this.group.name = 'ShopDoor';
    this.group.applyMatrix4(info.matrix);
    this.door = door;
    const leaves = door.double ? 2 : 1;
    const clear = door.w - 2 * INSET;
    const lw = clear / leaves - (leaves === 2 ? 0.003 : 0.004);
    this.leaves = [];
    for (let i = 0; i < leaves; i++) {
      // a single leaf hangs on the side away from the shop's centre line, so it opens against the wall
      const left = leaves === 2 ? i === 0 : door.u < 0;
      const hinge = new THREE.Group();
      // its foot just clears the room's floor (3 cm up) and the threshold
      hinge.position.set(left ? door.u - clear / 2 : door.u + clear / 2, FH + 0.04, info.d / 2 + HINGE_Z);
      const leaf = buildLeaf(lw, door.h - INSET - 0.048, left ? 1 : -1, door.mat, materials);
      hinge.add(leaf);
      this.group.add(hinge);
      this.leaves.push({ hinge, sign: left ? 1 : -1, glow: leaf.userData.glow });
    }
    // the middle of the doorway (where its sounds come from)
    this.anchor = new THREE.Object3D();
    this.anchor.position.set(door.u, FH + door.h / 2, info.d / 2 - 0.05);
    this.group.add(this.anchor);
    scene.add(this.group);
    this.amount = 0; // 0 closed .. 1 open (may overshoot a little while it swings)
    this.velocity = 0;
    this.target = 0;
  }

  open() {
    this.target = 1;
  }

  close() {
    this.target = 0;
  }

  get isOpen() {
    return this.amount > 0.9;
  }

  /** roomShown: whether the room behind is being drawn (else its glow stands in, in the glazing) */
  update(dt, roomShown = false) {
    for (const l of this.leaves) l.glow.visible = !roomShown;
    // a spring toward the target: brisk and a touch underdamped opening, firmer closing
    const opening = this.target > 0.5;
    const w = opening ? 6.5 : 5.2;
    const zeta = opening ? 0.62 : 0.8;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const acc = w * w * (this.target - this.amount) - 2 * zeta * w * this.velocity;
      this.velocity += acc * h;
      this.amount += this.velocity * h;
      // the stop: shutting, it meets the frame and bounces back a little
      if (this.amount < 0) {
        this.amount = 0;
        this.velocity = this.velocity < -0.4 ? -this.velocity * 0.18 : 0;
      }
    }
    if (Math.abs(this.target - this.amount) < 1e-4 && Math.abs(this.velocity) < 1e-3) {
      this.amount = this.target;
      this.velocity = 0;
    }
    for (const l of this.leaves) l.hinge.rotation.y = l.sign * this.amount * OPEN;
  }
}
