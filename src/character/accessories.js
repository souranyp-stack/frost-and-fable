// Small glossy accessories for the secondary skaters: earmuffs, a scarf, a knit beanie and
// pigtails. They are built in the skater's own space from the measured size of her head and
// neck at rest (so they fit whatever the scale), then parented to a bone so they follow every
// animation. Character space: she faces +Z, +X is her left, +Y is up.
import * as THREE from 'three';

const physical = (color, opts = {}) =>
  new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.55,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4,
    envMapIntensity: 1.3,
    ...opts,
  });

// soft, fluffy material for fur and pompoms: velvet sheen, no clearcoat
const fluffy = (color) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.9, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(color), envMapIntensity: 1.1 });

/** A ball with soft lumps, for earmuff fur and pompoms. */
function fluffBall(radius, seed = 1) {
  const g = new THREE.IcosahedronGeometry(radius, 4);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n =
      Math.sin(v.x * 9 + seed) * Math.sin(v.y * 11 + seed * 2) * Math.sin(v.z * 10 + seed * 3) * 0.5 +
      Math.sin(v.x * 23 + v.y * 19 + seed) * 0.25;
    v.multiplyScalar(radius * (1 + 0.07 * n));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Repeating stripes, for the scarf and the beanie's ribbing. */
function stripes(a, b, count, vertical = false) {
  const c = document.createElement('canvas');
  c.width = vertical ? 64 : 8;
  c.height = vertical ? 8 : 64;
  const x = c.getContext('2d');
  x.fillStyle = a;
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = b;
  if (vertical) x.fillRect(0, 0, 22, 8);
  else x.fillRect(0, 0, 8, 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (vertical) t.repeat.set(count, 1);
  else t.repeat.set(1, count);
  return t;
}

/** Bounding box (in the skater's root space) of the vertices each bone drives most. */
function measure(mesh, bones, root) {
  const pos = mesh.geometry.attributes.position;
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  const boneIndex = new Map(mesh.skeleton.bones.map((b, i) => [b, i]));
  const want = { head: boneIndex.get(bones.head), neck: boneIndex.get(bones.neck), chest: boneIndex.get(bones.chest) };
  const boxes = { head: new THREE.Box3(), neck: new THREE.Box3(), chest: new THREE.Box3() };
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    let best = 0;
    let w = -1;
    for (let k = 0; k < 4; k++) {
      const wk = sw.getComponent(i, k);
      if (wk > w) {
        w = wk;
        best = si.getComponent(i, k);
      }
    }
    for (const key in want) {
      if (best !== want[key]) continue;
      mesh.getVertexPosition(i, v).applyMatrix4(toRoot);
      boxes[key].expandByPoint(v);
    }
  }
  return boxes;
}

/** Build the accessories in `spec` and parent them to the skater's bones. */
export function addAccessories(skater, mesh, spec = {}) {
  const { root, bones } = skater;
  root.updateMatrixWorld(true);
  const boxes = measure(mesh, bones, root);
  const head = boxes.head;
  const c = head.getCenter(new THREE.Vector3());
  const h = head.getSize(new THREE.Vector3()).multiplyScalar(0.5); // half sizes
  const made = [];

  // place a group in root space, then hand it to a bone keeping its world transform
  const attach = (group, bone) => {
    root.add(group);
    group.updateMatrixWorld(true);
    bone.attach(group);
    group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    made.push(group);
    return group;
  };

  if (spec.earmuffs) {
    const s = spec.earmuffs;
    const g = new THREE.Group();
    g.name = 'Earmuffs';
    const r = h.x * 0.42;
    const fur = fluffy(s.color);
    for (const side of [1, -1]) {
      const muff = new THREE.Mesh(fluffBall(r, side + 2), fur);
      muff.scale.set(0.62, 1, 0.95);
      muff.position.set(side * (h.x * 0.98), c.y - h.y * 0.08, c.z - h.z * 0.12);
      g.add(muff);
    }
    // the band arcs over the top of the head, ear to ear
    const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.045, 10, 48, Math.PI), physical(s.band, { roughness: 0.4 }));
    band.scale.set(h.x * 1.0, h.y * 1.02, h.x);
    band.position.set(c.x, c.y - h.y * 0.08, c.z - h.z * 0.12);
    g.add(band);
    attach(g, bones.head);
  }

  if (spec.scarf) {
    const s = spec.scarf;
    const knit = physical(s.color, { roughness: 0.85, clearcoat: 0, map: stripes(s.color, s.stripe, 7, true), sheen: 0.6, sheenColor: new THREE.Color(s.stripe) });
    // The chibi head hides the neck, so the scarf is a chunky cowl sitting on the collar and
    // shoulders, with two striped tails down his front. All of it rides on the chest bone.
    const scarf = new THREE.Group();
    scarf.name = 'Scarf';
    const chest = boxes.chest.isEmpty() ? head : boxes.chest;
    const nb = boxes.neck.isEmpty() ? chest : boxes.neck;
    const nc = nb.getCenter(new THREE.Vector3());
    const cw = (chest.max.x - chest.min.x) * 0.5; // chest half width
    const cz = (chest.min.z + chest.max.z) * 0.5;
    const R = cw * 0.72;
    const tube = cw * 0.34;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 16, 44), knit);
    ring.rotation.x = Math.PI / 2;
    ring.scale.set(1, 1.15, 0.85);
    ring.position.set(nc.x, chest.max.y - tube * 0.2, cz + cw * 0.08);
    scarf.add(ring);
    const tailMat = physical(s.color, { roughness: 0.85, clearcoat: 0, map: stripes(s.color, s.stripe, 3), sheen: 0.6, sheenColor: new THREE.Color(s.stripe) });
    const frontZ = ring.position.z + R * 1.15 * 0.9;
    const len = (chest.max.y - chest.min.y) * 1.05;
    for (const [dx, dl, rz] of [
      [0.3, 1, 0.1],
      [0.62, 0.8, 0.26],
    ]) {
      const tail = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.48, len * dl, cw * 0.16, 1, 8, 1), tailMat);
      tail.geometry.translate(0, (-len * dl) / 2, 0);
      // follows the curve of the tummy
      const tp = tail.geometry.attributes.position;
      for (let i = 0; i < tp.count; i++) tp.setZ(i, tp.getZ(i) + Math.pow(-tp.getY(i) / len, 2) * cw * 0.35);
      tail.geometry.computeVertexNormals();
      tail.position.set(nc.x + cw * dx, ring.position.y - tube * 0.4, frontZ);
      tail.rotation.set(-0.12, 0, rz);
      // fringe at the end
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.48, cw * 0.16, cw * 0.1), physical(s.stripe, { roughness: 0.9, clearcoat: 0 }));
      fringe.position.set(0, -len * dl - cw * 0.06, cw * 0.35);
      tail.add(fringe);
      scarf.add(tail);
    }
    attach(scarf, bones.chest);
  }

  if (spec.beanie) {
    const s = spec.beanie;
    const g = new THREE.Group();
    g.name = 'Beanie';
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.43),
      physical(s.color, { roughness: 0.8, clearcoat: 0.1, map: stripes(s.color, s.rib, 26, true), sheen: 0.5, sheenColor: new THREE.Color(s.rib) }),
    );
    const sx = h.x * 1.08;
    const sy = h.y * 1.0;
    const sz = h.z * 1.04;
    const cy = c.y - h.y * 0.02;
    const cz = c.z - h.z * 0.08;
    cap.scale.set(sx, sy, sz);
    cap.position.set(c.x, cy, cz);
    cap.rotation.x = -0.12; // sits a little back on the head
    g.add(cap);
    // folded brim around the rim
    const rimY = Math.cos(Math.PI * 0.43);
    const rimR = Math.sin(Math.PI * 0.43);
    const brim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 12, 48), physical(s.rib, { roughness: 0.85, clearcoat: 0, map: stripes(s.rib, s.color, 40, true) }));
    brim.rotation.x = Math.PI / 2;
    brim.scale.set(sx * rimR * 1.02, sz * rimR * 1.02, sy * 0.9);
    const rim = new THREE.Group();
    rim.position.set(c.x, cy, cz);
    rim.rotation.x = -0.12;
    brim.position.y = sy * rimY;
    rim.add(brim);
    g.add(rim);
    // pompom on top
    const pom = new THREE.Mesh(fluffBall(h.x * 0.3, 5), fluffy(s.pompom));
    const top = new THREE.Vector3(0, sy, 0).applyEuler(cap.rotation).add(cap.position);
    pom.position.copy(top).add(new THREE.Vector3(0, h.x * 0.2, 0));
    g.add(pom);
    attach(g, bones.head);
  }

  if (spec.pigtails) {
    const s = spec.pigtails;
    const g = new THREE.Group();
    g.name = 'Pigtails';
    const hair = physical(s.color, { roughness: 0.45, clearcoat: 0.5 });
    const tie = physical(s.tie, { roughness: 0.4, clearcoat: 0.6 });
    for (const side of [1, -1]) {
      const tuft = new THREE.Group();
      // teardrop: a sphere pulled into a point at the tie end
      const geo = new THREE.SphereGeometry(1, 20, 14);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const k = y > 0 ? 1 - 0.55 * y : 1;
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const lock = new THREE.Mesh(geo, hair);
      lock.scale.set(h.x * 0.27, h.x * 0.5, h.x * 0.25);
      lock.position.y = -h.x * 0.42;
      tuft.add(lock);
      const band = new THREE.Mesh(new THREE.TorusGeometry(h.x * 0.1, h.x * 0.045, 8, 20), tie);
      band.rotation.x = Math.PI / 2;
      band.position.y = -h.x * 0.02;
      tuft.add(band);
      tuft.position.set(side * h.x * 0.9, c.y - h.y * 0.18, c.z - h.z * 0.32);
      tuft.rotation.set(0.25, 0, side * 0.75); // out to the sides, a little back
      g.add(tuft);
    }
    attach(g, bones.head);
  }

  return {
    groups: made,
    head: { center: c.toArray().map((n) => +n.toFixed(3)), half: h.toArray().map((n) => +n.toFixed(3)) },
    boxes: Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, [...b.min.toArray(), ...b.max.toArray()].map((n) => +n.toFixed(3))])),
  };
}
