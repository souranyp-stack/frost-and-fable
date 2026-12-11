// A skater on the ice: loads the rigged GLB, sizes it to human scale, stands it on the ice
// with both blades touching, and drives its animation. The ice is a mirror shader that
// receives no shadow maps, so contact and moon shadows are soft decals on the ice.
//
// The main skater uses the GLB's own scene. The secondary skaters (options.variant) are
// SkeletonUtils clones of it: each has its own bones and mixer, shares the geometry, the
// normal and ORM textures and the animation clips, and only swaps the colour texture.
import * as THREE from 'three';
import { applyCharacterLook } from './CharacterLook.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { findBones, BONES } from './skeleton.js';
import { PoseRig, authoredClips, idleClip } from './SkaterClips.js';
import { SkaterAnimator } from './SkaterAnimator.js';
import { MugHold } from './MugHold.js';
import { OUTFIT_DIR } from './variants.js';
import { addAccessories } from './accessories.js';
import { RINK } from '../world/layout.js';
import { radialGlow } from '../utils/textures.js';

export const SKATER_URL = import.meta.env.BASE_URL + 'assets/characters/main-skater.glb';
// Skating clips made in Blender by tools/blender/skate_clips.py: the same armature with its
// actions, no mesh. Optional: without it the authored stand-ins in SkaterClips.js play.
export const SKATER_CLIPS_URL = import.meta.env.BASE_URL + 'assets/characters/main-skater-anims.glb';
export const SKATER_HEIGHT = 1.55; // metres, helmet top to blade edge

// One download and one parse of the GLB for every skater. `template` is an untouched clone
// taken before the main skater is sized, so variants always start from the raw asset.
const assets = new Map();
function loadAsset(url) {
  if (!assets.has(url)) {
    const loader = new GLTFLoader();
    assets.set(
      url,
      Promise.all([loader.loadAsync(url), loader.loadAsync(SKATER_CLIPS_URL).catch(() => null)]).then(([gltf, anims]) => ({
        gltf,
        template: cloneSkinned(gltf.scene),
        clips: null,
        glbClips: [...gltf.animations, ...skatingClips(gltf, anims)],
        outfits: new Map(),
      })),
    );
  }
  return assets.get(url);
}

/** The Blender clips, checked against the model's rig and trimmed to bone rotations (plus the
 *  hips' position). Scale tracks would undo the folded-away ponytail of two variants, and
 *  translation tracks on other bones carry nothing. */
function skatingClips(gltf, anims) {
  if (!anims) return [];
  const rest = new Map();
  gltf.scene.traverse((o) => o.isBone && rest.set(o.name, o.quaternion));
  let worst = 0;
  anims.scene.traverse((o) => {
    const q = rest.get(o.name);
    if (q) worst = Math.max(worst, 1 - Math.abs(q.dot(o.quaternion)));
  });
  if (worst > 1e-4) {
    console.warn('[Frost & Fable] skating clips were made for a different rig; using the stand-ins');
    return [];
  }
  return anims.animations.map((clip) => {
    const tracks = clip.tracks.filter((t) => {
      const [node, prop] = t.name.split('.');
      return rest.has(node) && (prop === 'quaternion' || (prop === 'position' && node === 'Hips'));
    });
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
}

function loadOutfit(asset, file, like) {
  if (!asset.outfits.has(file)) {
    asset.outfits.set(
      file,
      new THREE.TextureLoader().loadAsync(OUTFIT_DIR + file).then((tex) => {
        // match the GLB's colour map: glTF UVs are not flipped
        tex.flipY = false;
        tex.colorSpace = like.colorSpace;
        tex.wrapS = like.wrapS;
        tex.wrapT = like.wrapT;
        tex.anisotropy = 8;
        tex.name = file;
        return tex;
      }),
    );
  }
  return asset.outfits.get(file);
}

export class MainSkater {
  /** options: { variant (from variants.js) for a secondary skater, keyLight (default: main only) } */
  constructor(ctx, options = {}) {
    this.ctx = ctx;
    this.variant = options.variant ?? null;
    this.withKeyLight = options.keyLight ?? !this.variant;
    this.root = new THREE.Group();
    this.root.name = this.variant ? `Skater_${this.variant.id}` : 'MainSkater';
    this.groundY = RINK.iceY;
    this.heading = 0; // radians about +Y; 0 faces +Z
    this.air = 0; // height of the blades above the ice (jumps)
    this.velocity = new THREE.Vector3(); // measured each frame from the movement
    this.footwear = 'skates';
    this.footOffset = 0; // eases the body up or down when the blades come off or go back on
    this.snap = 'feet'; // 'feet': lowest blade/sole on the ground; 'hips': hips at hipsTarget (sitting)
    this.hipsTarget = 0;
    // riding a sled: the whole body pitched and rolled with it (radians: x pitch, y roll), and the
    // hips held at a point on its seat ({ point: world Vector3, k: 0..1 how firmly, for getting on
    // and off })
    this.tilt = new THREE.Vector2();
    this.seat = null;
    this._move = new THREE.Vector3();
    this._qi = new THREE.Quaternion();
    this._last = null;
    // world positions of each blade's toe and heel contact points, updated every frame
    this.blades = { l: { toe: new THREE.Vector3(), heel: new THREE.Vector3() }, r: { toe: new THREE.Vector3(), heel: new THREE.Vector3() } };
    this.info = null;
  }

  async load(url = SKATER_URL) {
    const asset = await loadAsset(url);
    const gltf = asset.gltf;
    const model = this.variant ? cloneSkinned(asset.template) : gltf.scene;
    model.name = this.variant ? `SkaterModel_${this.variant.id}` : 'SkaterModel';
    this.model = model;

    // --- inspect -----------------------------------------------------------------------
    let skinned = null;
    const materials = new Set();
    let triangles = 0;
    model.traverse((o) => {
      if (!o.isMesh) return;
      if (o.isSkinnedMesh) skinned = o;
      materials.add(o.material);
      const g = o.geometry;
      triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // skinned bounds don't follow the pose
    });
    if (!skinned) throw new Error('main-skater.glb has no skinned mesh: the character must be rigged.');
    const bones = findBones(model);
    const missing = Object.keys(BONES).filter((k) => !bones[k]);
    if (missing.length) throw new Error(`main-skater.glb is missing bones: ${missing.join(', ')}`);

    // --- materials: keep the GLB textures, add a little sheen for the vinyl-toy finish --
    if (this.variant) {
      // own material, own colour map; normal and ORM maps stay shared with the main skater
      const swaps = new Map();
      for (const m of materials) {
        const v = m.clone();
        v.name = `${m.name}_${this.variant.id}`;
        if (m.map) v.map = await loadOutfit(asset, this.variant.texture, m.map);
        swaps.set(m, v);
      }
      model.traverse((o) => {
        if (o.isMesh) o.material = swaps.get(o.material) ?? o.material;
      });
      // The key light follows only the main skater; a faint glow of their own colours keeps
      // the others readable against the night ice without adding lights to the village.
      for (const v of swaps.values()) {
        if (!v.map) continue;
        v.emissive = new THREE.Color(0xffffff);
        v.emissiveMap = v.map;
        v.emissiveIntensity = 0.16;
      }
      materials.clear();
      for (const v of swaps.values()) materials.add(v);
    }
    // the bind pose, in model space, for telling the parts apart (CharacterLook)
    skinned.updateMatrix();
    skinned.geometry.computeBoundingBox();
    const bindBox = skinned.geometry.boundingBox.clone().applyMatrix4(skinned.matrix);
    for (const m of materials) {
      if (!m.isMeshStandardMaterial) continue;
      m.envMapIntensity = 1.5;
      if (m.map) m.map.anisotropy = 8;
      applyCharacterLook(m, { bindToModel: skinned.matrix, heightRange: [bindBox.min.y, bindBox.max.y], hands: [skinned.skeleton.bones.indexOf(bones.lHand), skinned.skeleton.bones.indexOf(bones.rHand)] });
      m.needsUpdate = true;
    }

    // --- size and stand on the ground -------------------------------------------------
    const box = new THREE.Box3().setFromObject(model, true);
    const size = box.getSize(new THREE.Vector3());
    const scale = SKATER_HEIGHT / size.y;
    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);
    box.setFromObject(model, true);
    const center = box.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -box.min.y, -center.z);
    this.modelHome = model.position.clone();
    this.root.add(model);
    this.root.updateMatrixWorld(true);

    // --- blade contact points, from the lowest vertices on each side ------------------
    this.contacts = this.findBladeContacts(skinned, bones);
    this.bladeContacts = this.contacts;
    this.skinned = skinned;
    if (!this.variant) this.prepareBoots(skinned, bones);

    // --- animation ----------------------------------------------------------------------
    // clips address bones by name, so one set of clips drives every clone
    this.poseRig = new PoseRig(model, bones);
    asset.clips ??= authoredClips(this.poseRig);
    const authored = { ...asset.clips };
    if (this.variant?.idle) authored.idle = idleClip(this.poseRig, this.variant.idle);
    this.animator = new SkaterAnimator(model, { glbClips: asset.glbClips, authored });
    // each secondary skater has a personal idle (Blender-made when available)
    const ownIdle = this.variant && asset.glbClips.find((c) => c.name === `Idle_${this.variant.id}`);
    if (this.variant?.idle) this.animator.register('idle', ownIdle || authored.idle, ownIdle ? 'glb' : 'authored');
    this.animator.play('idle', { fade: 0 });
    this.bones = bones;
    // holding a mug (the café's hot chocolate): IK on the arms over whatever clip is playing
    if (!this.variant) this.mugHold = new MugHold(this);

    // --- variant look: hide the ponytail if she has none, add accessories --------------
    if (this.variant) {
      if (this.variant.hidePonytail) bones.pony.scale.setScalar(0.001); // folds it into the head
      this.accessories = addAccessories(this, skinned, this.variant.accessories);
    }

    this.createShadows();
    if (this.withKeyLight) this.createKeyLight();
    this.ctx.scene.add(this.root);

    this.info = {
      name: this.variant?.name ?? 'Main skater',
      url,
      outfit: this.variant ? OUTFIT_DIR + this.variant.texture : null,
      triangles: Math.round(triangles),
      materials: [...materials].map((m) => ({
        name: m.name,
        map: !!m.map,
        normalMap: !!m.normalMap,
        roughnessMap: !!m.roughnessMap,
        metalnessMap: !!m.metalnessMap,
      })),
      bones: skinned.skeleton.bones.length,
      glbClips: asset.glbClips.map((c) => c.name),
      clipSources: { ...this.animator.sources },
      sourceHeight: +size.y.toFixed(3),
      scale: +scale.toFixed(4),
    };
    return this;
  }

  findBladeContacts(mesh, bones) {
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    const minY = new THREE.Box3().setFromObject(mesh, true).min.y;
    const sides = { l: [], r: [] };
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      if (v.y > minY + 0.015) continue;
      sides[v.x > 0 ? 'l' : 'r'].push(v.clone());
    }
    const out = [];
    for (const side of ['l', 'r']) {
      const pts = sides[side];
      if (!pts.length) continue;
      const foot = bones[side + 'Foot'];
      const inv = new THREE.Matrix4().copy(foot.matrixWorld).invert();
      let toe = pts[0];
      let heel = pts[0];
      for (const p of pts) {
        if (p.z > toe.z) toe = p;
        if (p.z < heel.z) heel = p;
      }
      for (const [p, end] of [[toe, 'toe'], [heel, 'heel']]) out.push({ bone: foot, local: p.clone().applyMatrix4(inv), side, end });
    }
    return out;
  }

  // Winter boots for walking: the blades and their holders are the narrow part of the mesh below
  // 8 cm (the boot widens from 7.5 cm, where the holders flare into it), so the player's mesh gets
  // a second index buffer without those triangles (weights and UVs stay shared), and a rubber sole
  // on each foot bone closes the boot.
  prepareBoots(mesh, bones) {
    const BLADE_TOP = 0.08;
    const g = mesh.geometry;
    const v = new THREE.Vector3();
    const n = g.attributes.position.count;
    const y = new Float32Array(n);
    const pts = { l: [], r: [] };
    // each boot's underside, by whichever foot is nearer (not by skin weight: one heel follows the shin)
    const lx = bones.lFoot.getWorldPosition(new THREE.Vector3()).x;
    const rx = bones.rFoot.getWorldPosition(new THREE.Vector3()).x;
    for (let i = 0; i < n; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      y[i] = v.y;
      if (v.y < BLADE_TOP || v.y > BLADE_TOP + 0.02) continue;
      (Math.abs(v.x - lx) < Math.abs(v.x - rx) ? pts.l : pts.r).push(v.clone());
    }
    const src = g.index.array;
    const keep = [];
    for (let t = 0; t < src.length; t += 3) {
      const a = src[t];
      const b = src[t + 1];
      const c = src[t + 2];
      if (y[a] < BLADE_TOP && y[b] < BLADE_TOP && y[c] < BLADE_TOP) continue;
      keep.push(a, b, c);
    }
    const boots = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) boots.setAttribute(name, attr);
    boots.setIndex(keep);
    // triangles that straddle the blade line (the top of the blade holder) keep a fin hanging below
    // the boot: in the boots' own copy of the positions, their low corners rise into the sole slab
    const lift = new Set();
    for (const i of keep) if (y[i] < BLADE_TOP) lift.add(i);
    if (lift.size) {
      const pos = g.attributes.position.clone();
      const inv = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
      const lo = new THREE.Vector3();
      const hi = new THREE.Vector3();
      for (const i of lift) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
        lo.copy(v).applyMatrix4(inv);
        v.y = BLADE_TOP - 0.001;
        hi.copy(v).applyMatrix4(inv).sub(lo);
        pos.setXYZ(i, pos.getX(i) + hi.x, pos.getY(i) + hi.y, pos.getZ(i) + hi.z);
      }
      boots.setAttribute('position', pos);
    }
    // the bottom of each boot moves with the foot. In the model, part of each heel (and the
    // holder's rear post in it) follows the shin, so when her ankle bends, as on the sled, it
    // swings out of the sole. In the boots' own copy of the skin weights, everything below
    // 13 cm belongs to the nearer foot, blending back to the model's weights by 16 cm.
    const si = g.attributes.skinIndex.clone();
    const sw = g.attributes.skinWeight.clone();
    const footIndex = { l: mesh.skeleton.bones.indexOf(bones.lFoot), r: mesh.skeleton.bones.indexOf(bones.rFoot) };
    for (let i = 0; i < n; i++) {
      const a = 1 - THREE.MathUtils.smoothstep(y[i], 0.13, 0.16);
      if (a <= 0) continue;
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      const fi = footIndex[Math.abs(v.x - lx) < Math.abs(v.x - rx) ? 'l' : 'r'];
      let slot = -1;
      let low = 0;
      for (let k = 0; k < 4; k++) {
        if (si.getComponent(i, k) === fi) slot = k;
        if (sw.getComponent(i, k) < sw.getComponent(i, low)) low = k;
      }
      if (slot < 0) {
        slot = low;
        si.setComponent(i, slot, fi);
        sw.setComponent(i, slot, 0);
      }
      for (let k = 0; k < 4; k++) sw.setComponent(i, k, sw.getComponent(i, k) * (1 - a) + (k === slot ? a : 0));
    }
    boots.setAttribute('skinIndex', si);
    boots.setAttribute('skinWeight', sw);
    boots.boundingSphere = g.boundingSphere?.clone() ?? null;
    boots.boundingBox = g.boundingBox?.clone() ?? null;
    this.geometries = { skates: g, boots };

    // soles: a dark rubber slab under each boot, the size of the boot's underside
    const rubber = new THREE.MeshStandardMaterial({ color: '#1a1f31', roughness: 0.85, metalness: 0 });
    this.soles = [];
    this.soleContacts = [];
    for (const side of ['l', 'r']) {
      // the boot's underside, measured along its own length: her feet are a little toed out, so
      // a box square to the world put the sole's heel beside the boot's heel
      const fp = pts[side];
      const c = new THREE.Vector3();
      for (const p of fp) c.add(p);
      c.divideScalar(fp.length);
      let sxx = 0;
      let szz = 0;
      let sxz = 0;
      for (const p of fp) {
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        sxx += dx * dx;
        szz += dz * dz;
        sxz += dx * dz;
      }
      const ang = 0.5 * Math.atan2(2 * sxz, szz - sxx); // the long axis, from +z toward +x
      const ax = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)); // toe-ward
      const ac = new THREE.Vector3(ax.z, 0, -ax.x); // across
      let l0 = Infinity;
      let l1 = -Infinity;
      let w0 = Infinity;
      let w1 = -Infinity;
      for (const p of fp) {
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        const a = dx * ax.x + dz * ax.z;
        const b = dx * ac.x + dz * ac.z;
        l0 = Math.min(l0, a);
        l1 = Math.max(l1, a);
        w0 = Math.min(w0, b);
        w1 = Math.max(w1, b);
      }
      c.addScaledVector(ax, (l0 + l1) / 2).addScaledVector(ac, (w0 + w1) / 2);
      const size = new THREE.Vector3(w1 - w0, 0, l1 - l0);
      // a chunky winter sole that rises round the boot's pale rim and the tops of the holders.
      // It reaches right to the back of the heel, past the holder's last post, and stops a little
      // short of the toe, which curves up. The boot's heel sits higher than its toe, and the
      // skate's rear holder post showed in the gap, so the sole's top rises toward the heel to
      // fill it: a wedge, as on a real winter boot. Its underside is flat as before, so she
      // stands and sits exactly as she did.
      const sole = new THREE.Mesh(soleGeometry(size.x * 0.94, size.z * 0.97, 0.032, 0.026), rubber);
      const back = c.clone().addScaledVector(ax, -size.z * 0.035);
      sole.position.set(back.x, BLADE_TOP + 0.004, back.z);
      sole.rotation.y = ang;
      sole.castShadow = true;
      sole.name = 'BootSole';
      this.root.add(sole);
      sole.updateMatrixWorld(true);
      const foot = bones[side + 'Foot'];
      foot.attach(sole);
      sole.visible = false;
      this.soles.push(sole);
      const inv = new THREE.Matrix4().copy(foot.matrixWorld).invert();
      const bottom = BLADE_TOP - 0.012;
      for (const [k, end] of [[0.4, 'toe'], [-0.4, 'heel']]) {
        const at = c.clone().addScaledVector(ax, size.z * k).setY(bottom);
        this.soleContacts.push({ bone: foot, local: at.applyMatrix4(inv), side, end });
      }
    }
  }

  /** 'skates' or 'boots' (main skater only). The body eases to the new height. */
  setFootwear(kind) {
    if (!this.geometries || kind === this.footwear) return;
    const lowest = (contacts) => {
      let low = Infinity;
      const p = new THREE.Vector3();
      for (const c of contacts) low = Math.min(low, p.copy(c.local).applyMatrix4(c.bone.matrixWorld).y);
      return low;
    };
    const next = kind === 'boots' ? this.soleContacts : this.bladeContacts;
    this.footOffset += lowest(next) - lowest(this.contacts);
    this.contacts = next;
    this.footwear = kind;
    this.skinned.geometry = this.geometries[kind];
    for (const s of this.soles) s.visible = kind === 'boots';
  }

  createShadows() {
    const tex = radialGlow('rgba(0,0,0,1)', 'rgba(0,0,0,0)', 128);
    const mat = (opacity) =>
      new THREE.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, opacity, depthWrite: false, fog: false });
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // soft contact under the blades
    this.contactShadow = new THREE.Mesh(plane, mat(0.5));
    this.contactShadow.scale.set(0.85, 1, 0.75);
    // long faint shadow cast away from the moon
    const moon = this.ctx.lighting.moonDir;
    const away = new THREE.Vector2(-moon.x, -moon.z).normalize();
    const len = (SKATER_HEIGHT * Math.hypot(moon.x, moon.z)) / moon.y;
    this.moonShadow = new THREE.Mesh(plane, mat(0.28));
    this.moonShadow.scale.set(0.55, 1, len + 0.4);
    this.moonShadow.rotation.y = Math.atan2(away.x, away.y);
    this.moonShadowOffset = new THREE.Vector3(away.x, 0, away.y).multiplyScalar(len * 0.5);
    for (const m of [this.contactShadow, this.moonShadow]) {
      m.renderOrder = 3;
      m.name = 'SkaterShadow';
      this.ctx.scene.add(m);
    }
  }

  // A narrow warm spot that stays on the viewer's side of her, high up, like the rink's
  // overhead lights catching her: keeps the face, suit and ponytail readable at night from
  // any angle without brightening the village (the cone is about two metres wide).
  createKeyLight() {
    this.keyLight = new THREE.SpotLight('#ffe6cc', 38, 14, 0.2, 0.9, 2);
    this.keyLight.name = 'SkaterKeyLight';
    this.keyLight.target.name = 'SkaterKeyLightTarget';
    this.ctx.scene.add(this.keyLight, this.keyLight.target);
    this._toCam = new THREE.Vector3();
  }

  placeAt(x, z, heading = this.heading) {
    this.root.position.set(x, this.groundY, z);
    this.heading = heading;
    this.root.rotation.y = heading;
  }

  get position() {
    return this.root.position;
  }

  /** world-space forward direction */
  forward(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  update(dt, camera = null) {
    if (!this.model) return;
    // with the camera inside or right beside her head (first person, or flying into or out of her
    // eye) she isn't drawn: the near plane would slice the helmet, and the double-sided skin would
    // show the inside of her head
    if (camera && this.bones?.head) this.model.visible = camera.position.distanceTo(this.bones.head.getWorldPosition(this._headP ??= new THREE.Vector3())) > 0.45;
    this.root.rotation.set(this.tilt.x, this.heading, this.tilt.y, 'YXZ');
    this.animator.update(dt);
    // the model only ever moves up and down in the root, except while held on a seat (below)
    this.model.position.x = this.modelHome.x;
    this.model.position.z = this.modelHome.z;
    // keep the lowest blade edge on the ice whatever the pose does
    this.root.updateMatrixWorld(true);
    let low = Infinity;
    const p = new THREE.Vector3();
    for (const c of this.contacts) {
      p.copy(c.local).applyMatrix4(c.bone.matrixWorld);
      low = Math.min(low, p.y);
    }
    // the lowest blade (or boot sole) sits on the ground, or `air` above it during a jump; when
    // sitting, the hips sit on the seat instead
    this.footOffset *= Math.exp(-dt * 9);
    let shift = Number.isFinite(low) ? this.groundY + this.air - low + this.footOffset : 0;
    if (this.snap === 'hips') {
      const hy = this.bones.hips.getWorldPosition(p).y;
      shift = this.hipsTarget - hy;
    }
    const move = this._move.set(0, shift, 0);
    const seat = this.seat;
    if (seat && seat.k > 0) {
      // on a seat (a sled): the hips go to its point, blended with standing for getting on and off
      const hp = this.bones.hips.getWorldPosition(p);
      move.set((seat.point.x - hp.x) * seat.k, shift + (seat.point.y - hp.y - shift) * seat.k, (seat.point.z - hp.z) * seat.k);
    }
    if (move.lengthSq() > 0) {
      // a world offset, into the root's own space (it may be pitched and rolled on a sled)
      this.model.position.add(move.applyQuaternion(this._qi.copy(this.root.quaternion).invert()).divideScalar(this.root.scale.y));
      move.applyQuaternion(this.root.quaternion).multiplyScalar(this.root.scale.y);
    }
    for (const c of this.contacts) {
      this.blades[c.side][c.end].copy(c.local).applyMatrix4(c.bone.matrixWorld);
      this.blades[c.side][c.end].add(move);
    }
    this.mugHold?.update(dt);
    if (dt > 0) {
      if (this._last) this.velocity.subVectors(this.root.position, this._last).divideScalar(dt);
      (this._last ??= new THREE.Vector3()).copy(this.root.position);
    }
    const { x, z } = this.root.position;
    this.contactShadow.position.set(x, this.groundY + 0.004, z);
    this.contactShadow.rotation.set(this.tilt.x, this.heading, this.tilt.y, 'YXZ');
    this.moonShadow.position.set(x + this.moonShadowOffset.x, this.groundY + 0.003, z + this.moonShadowOffset.z);
    if (camera && this.keyLight) {
      const d = this._toCam.set(camera.position.x - x, 0, camera.position.z - z);
      if (d.lengthSq() < 1e-4) d.set(Math.sin(this.heading), 0, Math.cos(this.heading));
      d.normalize();
      // on the camera side of her, about 48 degrees up, 4.4 m from her chest
      const k = this.keyLight;
      k.position.set(x + d.x * 2.9, this.groundY + 4.1, z + d.z * 2.9);
      k.target.position.set(x, this.groundY + 0.85, z);
    }
  }
}

/** A boot sole: a rounded, stadium-like outline `w` wide and `l` long, `h` thick with soft edges,
 *  centred on the origin. */
/** A rounded rubber sole, `w` wide and `l` long (along z, the toe at +z), `h` thick; its top rises
 *  by `heelLift` over the back third, for a heel. */
function soleGeometry(w, l, h, heelLift = 0) {
  const bevel = Math.min(0.008, h * 0.3);
  const hw = w / 2 - bevel;
  const hl = l / 2 - bevel;
  const r = hw * 0.92;
  const shape = new THREE.Shape();
  // the long sides in short steps, so a heel's rise bends the sole smoothly
  const steps = heelLift > 0 ? 10 : 1;
  shape.moveTo(-hw, -hl + r);
  for (let i = 1; i <= steps; i++) shape.lineTo(-hw, -hl + r + ((2 * (hl - r)) * i) / steps);
  shape.quadraticCurveTo(-hw, hl, -hw + r, hl);
  shape.lineTo(hw - r, hl);
  shape.quadraticCurveTo(hw, hl, hw, hl - r);
  for (let i = 1; i <= steps; i++) shape.lineTo(hw, hl - r - ((2 * (hl - r)) * i) / steps);
  shape.quadraticCurveTo(hw, -hl, hw - r, -hl);
  shape.lineTo(-hw + r, -hl);
  shape.quadraticCurveTo(-hw, -hl, -hw, -hl + r);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.rotateX(-Math.PI / 2);
  g.center();
  if (heelLift > 0) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) <= 0) continue;
      const u = pos.getZ(i) / l; // -0.5 at the heel, 0.5 at the toe
      const k = THREE.MathUtils.smoothstep(-u, -0.02, 0.2);
      pos.setY(i, pos.getY(i) + heelLift * k);
    }
  }
  g.computeVertexNormals();
  return g;
}
