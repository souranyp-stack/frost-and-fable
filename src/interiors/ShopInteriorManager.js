// The three shop interiors and their doors.
//
// Each interior is built inside its building's footprint (lazily, the first time the player comes
// near) and lines up with the real door and windows. Which one you see is decided by where the
// CAMERA is: while it is inside a shop's room, that building's outside shell is hidden and its
// interior shown (and snow stops falling inside it); everywhere else the building looks exactly as
// before and the interior isn't drawn at all. So walking through a door is continuous in every
// camera mode, and the outside never shows a see-through building.
//
// The doorway is real (VillageBuildings cuts it through the wall): while a door stands open the
// room is drawn behind it, so from outside you look into the lit shop itself; the room's own front
// wall is only drawn once the camera is inside.
//
// Going in: E at the door -> she walks up to it, the door swings open, she walks through (her
// height follows the step) and on into the room, the camera following on a rail along the door's
// axis, through the middle of the opening and under the lintel, then easing to one side and up so
// the room opens out beyond her; the door swings shut behind her. Coming out, the camera follows
// her back out along the same axis and she walks on down the steps into the snow.
import * as THREE from 'three';
import { InteriorKit, FH } from './InteriorKit.js';
import { InteriorLighting, indoorMaterial } from './InteriorLighting.js';
import { InteriorCollision } from './InteriorCollision.js';
import { InteriorCameraController } from './InteriorCameraController.js';
import { ShopDoorController } from './ShopDoorController.js';
import { CollectibleManager } from './CollectibleManager.js';
import { HotChocolateCafe } from './HotChocolateCafe.js';
import { ChristmasGiftShop } from './ChristmasGiftShop.js';
import { WinterBakery } from './WinterBakery.js';
import { skateEvents } from '../systems/SkateEvents.js';
import { SHOP_DOORS } from '../world/VillageBuildings.js';
import { BOUNCE, BOUNCE_INSIDE, BOUNCE_OUTSIDE } from '../character/CharacterLook.js';

const SHOPS = {
  cafe: { name: 'Hot Chocolate Café', Interior: HotChocolateCafe, door: SHOP_DOORS.cafe, height: 3.4 },
  gift: { name: 'Christmas Gift Shop', Interior: ChristmasGiftShop, door: SHOP_DOORS.gift, height: 3.4 },
  bakery: { name: 'Winter Bakery', Interior: WinterBakery, door: SHOP_DOORS.bakery, height: 3.1 },
};
// how far she walks in past the outer face of the wall, and out onto the snow coming back
const IN_DEPTH = 3.1;
const OUT_DEPTH = 3.6; // past the steps and the porch roof, so the camera behind her ends in the open
const EXIT_FROM = 1.15; // where she waits inside for the door: clear of the leaves' swing
const smooth = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);

const COLLECTIBLES = [
  ['cafe-cocoa', 'a hot chocolate'],
  ['cafe-fire', 'a warm-up by the café fire'],
  ['gift-teddy', 'the tiny teddy bear'],
  ['gift-star', 'the golden star'],
  ['gift-snowman', 'the little snowman'],
  ['gift-globe-0', 'the snow globe house'],
  ['gift-globe-1', 'the snow globe forest'],
  ['gift-ornament-0', 'the glass star ornament'],
  ['gift-ornament-1', 'the silver bell'],
  ['gift-ornament-2', 'the painted bauble'],
  ['bakery-cinnamon', 'a cinnamon roll'],
  ['bakery-croissant', 'a butter croissant'],
  ['bakery-stollen', 'a slice of Christmas cake'],
  ['bakery-cookie', 'a cinnamon star'],
  ['bakery-gingerbread', 'the gingerbread man'],
  ['bakery-oven', 'a peek into the oven'],
];

export class ShopInteriorManager {
  constructor({ ctx, buildings, modes, walking, village, cameras, interactions, footprints, snow, ui }) {
    Object.assign(this, { ctx, buildings, modes, walking, village, cameras, interactions, footprints, snow, ui });
    this.kit = new InteriorKit(ctx);
    this.lighting = new InteriorLighting(ctx.scene, 3);
    this.camera = new InteriorCameraController(cameras);
    this.collectibles = new CollectibleManager();
    for (const [id, label] of COLLECTIBLES) this.collectibles.register(id, label);
    this.collectibles.onChange = (n, total, label) => {
      this.ui?.found?.(n, total, label);
      skateEvents.emit('collect', { label, count: n, total, skater: this.modes.skater, position: this.modes.skater.position.clone(), strength: 0.6 });
    };
    this.shops = {};
    this.transition = null;
    this.cameraInside = null;
    for (const [id, cfg] of Object.entries(SHOPS)) {
      const info = buildings[id];
      if (!info) continue;
      const door = new ShopDoorController(ctx.scene, info, { ...cfg.door, mat: ctx.materials.woodGreen }, this.doorMaterials());
      this.shops[id] = { id, cfg, info, door, interior: null, collision: null, toLocal: info.matrix.clone().invert() };
      // the outside door zone (made in Stage 05 as "opens soon") now lets you in
      const zone = interactions.zones.find((z) => z.id === `shop-${id}`);
      if (zone) {
        zone.label = `Enter the ${cfg.name.replace(/^Christmas /, '')}`;
        zone.sub = null;
        zone.action = () => this.enter(id);
        zone.data = { ...zone.data, upcoming: false, interior: true };
      }
    }
    modes.shops = this;
  }

  get place() {
    return this.modes.place;
  }

  /** The door leaves' own copies of the kit's materials: they are seen from outside, so they must
   *  not take the room's warm fill (see indoorMaterial). */
  doorMaterials() {
    if (this._doorMats) return this._doorMats;
    const k = this.kit.mat;
    this._doorMats = { woodDark: k.woodDark.clone(), brass: k.brass.clone(), glass: k.glass.clone(), iron: k.iron.clone() };
    return this._doorMats;
  }

  /** Every material used only inside the shops takes its soft fill from the room. */
  indoorMaterials(group) {
    if (!this._outdoorMats) {
      this._outdoorMats = new Set();
      const rooms = new Set(Object.values(this.shops).map((s) => s.interior?.group).filter(Boolean));
      const walk = (o) => {
        if (rooms.has(o)) return;
        if (o.material) for (const m of [].concat(o.material)) this._outdoorMats.add(m);
        for (const c of o.children) walk(c);
      };
      walk(this.ctx.scene);
    }
    let n = 0;
    group.traverse((o) => {
      if (!o.material) return;
      for (const m of [].concat(o.material)) {
        if (this._outdoorMats.has(m) || m.userData.indoor) continue;
        indoorMaterial(m);
        n++;
      }
    });
    return n;
  }

  /** Build a shop's interior the first time it is needed. */
  ensure(id) {
    const s = this.shops[id];
    if (s.interior) return s;
    const hooks = {
      skater: this.modes.skater,
      toast: (t) => this.ui?.toast(t),
      discover: (cid) => this.collectibles.discover(cid),
      refresh: () => this.interactions.refresh(),
      setIdle: (state) => {
        this.walking.idleState = state;
        this.walking.state = null; // re-pick the clip
      },
      warmUp: (target, message, cid) => {
        this.modes.warmUp(target, message);
        if (cid) this.collectibles.discover(cid);
      },
      sit: (bench) => this.modes.sitDown(bench),
    };
    const shop = new s.cfg.Interior({ ctx: this.ctx, kit: this.kit, info: s.info, id, name: s.cfg.name });
    shop.hooks = hooks;
    shop.build();
    this._outdoorMats = null; // (measured before this room joins the scene)
    this.indoorMaterials(shop.group);
    this.ctx.scene.add(shop.group);
    s.interior = shop;
    s.collision = new InteriorCollision(s.info.matrix, shop.room, shop.obstacles);
    // its interaction zones, in world space, only while she is in this shop
    const m = s.info.matrix;
    for (const z of shop.zones) {
      const p = new THREE.Vector3(z.x, 0, z.z).applyMatrix4(m);
      const def = this.interactions.add({ ...z, id: `${id}-${z.id}`, kind: 'interior', x: p.x, z: p.z, when: 'walking', place: id });
      z.registered = def;
      // shops change their own labels: keep the registered zone in step
      Object.defineProperty(z, 'label', { get: () => def.label, set: (v) => (def.label = v) });
    }
    const dp = shop.doorPoints();
    const exitAt = new THREE.Vector3(shop.door.u, 0, s.info.d / 2 - 1.15).applyMatrix4(m);
    this.interactions.add({ id: `${id}-exit`, kind: 'door', x: exitAt.x, z: exitAt.z, radius: 1.1, when: 'walking', place: id, label: 'Exit to the village', action: () => this.exit(id) });
    void dp;
    // compile its materials now, so the first look inside doesn't stutter
    shop.group.visible = true;
    try {
      this.ctx.renderer.compileAsync?.(shop.group, this.cameras.camera, this.ctx.scene)?.catch?.(() => {});
    } catch {
      /* fine: they compile on first draw */
    }
    shop.group.visible = false;
    return s;
  }

  // --- going in and out ---------------------------------------------------------------------------------
  enter(id) {
    if (this.modes.state !== 'walking' || this.transition) return;
    const s = this.ensure(id);
    const shop = s.interior;
    const dp = shop.doorPoints();
    const m = this.modes;
    m.state = 'doorway';
    this.interactions.enabled = false;
    this.camera.doorway(true);
    this.transition = { id, dir: 'in', phase: 'approach', t: 0, snow: this.village.groundHeight(dp.outside.x, dp.outside.z), rail: null };
    if (this.cameras.mode === 'explore') this.cameras.frameExplore(dp.outside.clone().addScaledVector(dp.axisOut, 2.9).setY(dp.outside.y + 1.7), 1.2);
    this.walking.walkTo(dp.outside, {
      speed: 1.3,
      faceAtEnd: dp.inYaw,
      onArrive: () => {
        s.door.open();
        this.lighting.activate(id, shop.lampSpots());
        skateEvents.emit('door', { shop: id, phase: 'open', strength: 0.5 });
        this.transition.phase = 'opening';
        this.transition.t = 0.55;
      },
    });
  }

  exit(id) {
    if (this.modes.state !== 'walking' || this.transition) return;
    const s = this.shops[id];
    const shop = s.interior;
    const dp = shop.doorPoints();
    shop.onExit?.();
    this.modes.state = 'doorway';
    this.interactions.enabled = false;
    this.transition = { id, dir: 'out', phase: 'approach', t: 0, snow: this.village.groundHeight(dp.outside.x, dp.outside.z), rail: null };
    // straight to the door (never back into the room first), facing out
    this.walking.walkTo(shop.world(shop.door.u, 0, s.info.d / 2 - EXIT_FROM), {
      speed: 1.2,
      faceAtEnd: dp.outYaw,
      onArrive: () => {
        s.door.open();
        skateEvents.emit('door', { shop: id, phase: 'open', strength: 0.5 });
        this.transition.phase = 'opening';
        this.transition.t = 0.55;
      },
    });
  }

  finish() {
    const tr = this.transition;
    const s = this.shops[tr.id];
    const m = this.modes;
    this.transition = null;
    this.walking.groundOverride = null;
    s.door.close();
    skateEvents.emit('door', { shop: tr.id, phase: 'close', strength: 0.4 });
    if (tr.dir === 'in') {
      m.place = tr.id;
      this.walking.collision = s.collision;
      this.footprints.enabled = false;
      this.ui?.toast(`Welcome to the ${s.cfg.name}`);
      this.ui?.inShop?.(true);
    } else {
      m.place = 'outside';
      this.walking.collision = this.village;
      this.footprints.enabled = true;
      this.lighting.deactivate();
      this.walking.idleState = 'idle';
      this.ui?.inShop?.(false);
      this.camera.doorway(false);
    }
    // the camera carries on from where the rail left it
    if (tr.rail && this.cameras.mode === 'explore') this.cameras.resumeExplore();
    m.state = 'walking';
    this.interactions.enabled = true;
  }

  /** Leave whatever shop she is in without the walk to the door (quick travel elsewhere):
   *  mugs go back on counters, doors close, the room's lights go out, outdoor rules return. */
  leaveInstantly() {
    const m = this.modes;
    for (const s of Object.values(this.shops)) s.interior?.onExit?.();
    if (this.transition) {
      this.shops[this.transition.id].door.close();
      this.transition = null;
    }
    if (m.place !== 'outside') {
      m.place = 'outside';
      this.ui?.inShop?.(false);
    }
    this.walking.collision = this.village;
    this.walking.idleState = 'idle';
    this.footprints.enabled = true;
    this.lighting.deactivate();
    if (this.camera.outdoorFov != null) {
      this.cameras.setFov(this.camera.outdoorFov);
      this.camera.outdoorFov = null;
    }
    if (this.camera.outdoorDistance != null) {
      this.cameras.explore.distance = this.camera.outdoorDistance;
      this.camera.outdoorDistance = null;
    }
    this.camera.use(this.village);
  }

  /** Her height through the doorway: the snow, the stone step, the floor. */
  doorwayGround() {
    const tr = this.transition;
    if (!tr) return null;
    return this.shops[tr.id].interior.doorwayGround(this.modes.skater.position, tr.snow);
  }

  /** The camera through the doorway (explore view only): on the door's axis, through the middle of
   *  the opening and under the lintel; once inside it moves aside and up, so the room opens out
   *  beyond her. Blends in from wherever the camera was over the first 0.8 s. */
  railCamera(dt, tr) {
    const s = this.shops[tr.id];
    const cam = this.cameras.camera;
    const d = s.info.d;
    const door = s.door.door;
    const sk = this.modes.skater;
    const L = sk.position.clone().applyMatrix4(s.toLocal);
    const p = d / 2 - L.z; // how far in past the outer face of the wall she is
    const floor = L.y; // her feet
    let zin, x, y;
    if (tr.dir === 'in') {
      const D = 2.7 - 0.7 * smooth(0.6, IN_DEPTH, p);
      zin = p - D;
      // on the axis until past the open leaves (they reach a metre in), then a little aside toward
      // the middle of the room (or to the right, for a door in the middle), and up
      const side = door.u > 0.2 ? -1 : 1;
      x = door.u + side * 0.35 * smooth(1.0, 1.15, zin);
      y = floor + 1.6 + 0.45 * smooth(0.3, 1.1, zin);
    } else {
      zin = p + 2.0;
      x = door.u + (L.x - door.u) * 0.3;
      y = floor + 1.6;
    }
    const want = new THREE.Vector3(x, y, d / 2 - zin).applyMatrix4(s.info.matrix).sub(sk.position);
    const look = sk.position.clone();
    look.y += 1.0;
    // blend in from wherever the camera was, round her (by angle and distance), never through her
    if (!tr.rail) tr.rail = { t: 0, from: cam.position.clone().sub(sk.position), fromLook: this.cameras.target.clone() };
    const r = tr.rail;
    r.t = Math.min(1, r.t + dt / 0.9);
    const k = r.t * r.t * (3 - 2 * r.t);
    const a0 = Math.atan2(r.from.x, r.from.z);
    const a1 = Math.atan2(want.x, want.z);
    const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    const a = a0 + da * k;
    const rad = THREE.MathUtils.lerp(Math.hypot(r.from.x, r.from.z), Math.hypot(want.x, want.z), k);
    cam.position.set(sk.position.x + Math.sin(a) * rad, sk.position.y + THREE.MathUtils.lerp(r.from.y, want.y, k), sk.position.z + Math.cos(a) * rad);
    const tgt = new THREE.Vector3().lerpVectors(r.fromLook, look, k);
    this.cameras.target.copy(tgt);
    cam.lookAt(tgt);
    // the rail has the camera now: no indoor framing offset to take back next frame
    this.cameras._post.set(0, 0, 0);
    this.cameras.explore.indoor = 0;
  }

  // --- per frame ------------------------------------------------------------------------------------------
  update(dt, t, camera, renderer) {
    // prebuild a shop's interior as she approaches its door
    const p = this.modes.skater.position;
    for (const s of Object.values(this.shops)) {
      if (!s.interior && Math.hypot(p.x - s.info.matrix.elements[12], p.z - s.info.matrix.elements[14]) < 16) this.ensure(s.id);
    }
    // scripted walk through the door, on into the room or down onto the snow
    const tr = this.transition;
    if (tr && tr.phase === 'opening') {
      tr.t -= dt;
      if (tr.t <= 0) {
        const s = this.shops[tr.id];
        const dp = s.interior.doorPoints();
        const d = s.info.d;
        const u = s.door.door.u;
        const end = tr.dir === 'in' ? s.interior.world(u, 0, d / 2 - IN_DEPTH) : s.interior.world(u, 0, d / 2 + OUT_DEPTH);
        tr.phase = 'through';
        this.walking.walkTo(end, { speed: 1.25, faceAtEnd: tr.dir === 'in' ? dp.inYaw : dp.outYaw, onArrive: () => this.finish() });
      }
    }
    // the camera on its rail: going in, once she is at the door; coming out, from the start
    if (tr && (tr.phase !== 'approach' || tr.dir === 'out') && this.cameras.mode === 'explore') this.railCamera(dt, tr);
    // in first person the view turns gently to look along the doorway she is walking through
    if (tr && this.cameras.mode === 'firstPerson') {
      const dp = this.shops[tr.id].interior.doorPoints();
      const fp = this.cameras.fp;
      const want = tr.dir === 'in' ? dp.inYaw : dp.outYaw;
      const k = 1 - Math.exp(-dt * 3.5);
      fp.yaw += Math.atan2(Math.sin(want - fp.yaw), Math.cos(want - fp.yaw)) * k;
      fp.pitch += (-0.04 - fp.pitch) * k;
    }
    // which space is the camera in? (in the room's box; the doorway itself counts as outside)
    let inside = null;
    for (const s of Object.values(this.shops)) if (s.collision && s.collision.contains(camera.position, 0.05)) inside = s.id;
    // a room is drawn while the camera is in it, or while its door stands open
    for (const s of Object.values(this.shops)) {
      const here = s.id === inside;
      const show = here || (!!s.interior && (s.door.amount > 0.005 || s.door.target > 0));
      s.info.group.visible = !here;
      if (s.interior) {
        s.interior.group.visible = show;
        if (s.interior.room?.frontWall) s.interior.room.frontWall.visible = here;
      }
    }
    const shown = inside ?? Object.values(this.shops).find((s) => s.interior?.group.visible)?.id ?? null;
    if (inside !== this.cameraInside && inside) {
      const s = this.shops[inside];
      this.lighting.outdoorLightsFor(s.interior.room, s.toLocal, [this.modes.skater.keyLight]);
    }
    if (inside !== this.cameraInside || shown !== this.snowClipFor) {
      this.cameraInside = inside;
      this.snowClipFor = shown;
      const u = this.snow.uniforms;
      if (shown) {
        const s = this.shops[shown];
        const h = s.cfg.height;
        const toRoom = new THREE.Matrix4().makeTranslation(0, -(FH + h / 2), 0).multiply(s.toLocal);
        u.uClip.value.copy(toRoom);
        u.uClipHalf.value.set(s.info.w / 2, h / 2 + 0.6, s.info.d / 2);
        u.uClipOn.value = 1;
      } else u.uClipOn.value = 0;
    }
    // the light bounced up onto the skaters: off the snow outside, off the warm floor in a shop
    BOUNCE.value.lerp(inside ? BOUNCE_INSIDE : BOUNCE_OUTSIDE, 1 - Math.exp(-dt * 3));
    // obstruction tests: her room while she is in a shop (this also draws the camera in through the
    // door after her), otherwise whatever space the camera is in
    if (!this.transition) {
      const here = this.place !== 'outside' ? this.shops[this.place].collision : inside ? this.shops[inside].collision : this.village;
      this.camera.use(here);
    }
    this.camera.framing(dt, !this.transition && this.place !== 'outside' && !!inside);
    for (const s of Object.values(this.shops)) {
      s.door.update(dt, !!s.interior?.group.visible);
      const active = s.interior && (s.id === inside || this.place === s.id || this.transition?.id === s.id);
      if (active) s.interior.update(dt, t, camera, renderer);
    }
    this.lighting.update(dt, t, !!this.cameraInside);
  }
}
