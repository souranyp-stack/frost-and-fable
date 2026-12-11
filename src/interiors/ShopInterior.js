// Common ground for the three shops: the room group in the building's frame, local -> world
// helpers, interaction zones, collision footprints, lamp spots and per-frame effects.
import * as THREE from 'three';
import { FH } from './InteriorKit.js';

export class ShopInterior {
  constructor({ ctx, kit, info, id, name }) {
    Object.assign(this, { ctx, kit, info, id, name });
    this.group = new THREE.Group();
    this.group.name = `Interior_${id}`;
    this.group.applyMatrix4(info.matrix);
    this.group.visible = false;
    this.obstacles = []; // { rect: [cx, cz, hw, hd, ry], top } | { circle: [cx, cz, r], top }: top (m above the floor) for things tall enough to block the camera
    this.zones = []; // local zone definitions (see addZone)
    this.lamps = []; // { position (local), color, intensity, distance, flicker }
    this.updaters = [];
    this.door = null; // { u, w, h, double }
    this.t = 0;
  }

  /** building-local -> world */
  world(x, y, z) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.info.matrix);
  }

  yaw(localYaw) {
    return localYaw + this.info.ry;
  }

  addZone(z) {
    this.zones.push(z);
    return z;
  }

  rect(cx, cz, hw, hd, ry = 0, top = 0) {
    this.obstacles.push({ rect: [cx, cz, hw, hd, ry], top });
  }

  circle(cx, cz, r, top = 0) {
    this.obstacles.push({ circle: [cx, cz, r], top });
  }

  lamp(x, y, z, o = {}) {
    this.lamps.push({ local: new THREE.Vector3(x, y, z), ...o });
  }

  /** world-space lamp spots for InteriorLighting */
  lampSpots() {
    return this.lamps.map((l) => ({ ...l, position: l.local.clone().applyMatrix4(this.info.matrix) }));
  }

  /** Where to stand outside the door, just inside it, and the door's facing (world). */
  doorPoints() {
    const d = this.info.d;
    const u = this.door.u;
    return {
      outside: this.world(u, 0, d / 2 + 1.25),
      step: this.world(u, 0, d / 2 + 0.5),
      inside: this.world(u, 0, d / 2 - 1.8),
      inYaw: this.yaw(Math.PI), // facing into the shop
      outYaw: this.yaw(0),
      axisOut: new THREE.Vector3(Math.sin(this.info.ry), 0, Math.cos(this.info.ry)),
    };
  }

  /** Height of the floor along the walk through the door: snow, steps, then the floor. */
  doorwayGround(worldPos, snowHeight) {
    const l = worldPos.clone().applyMatrix4(this.info.matrix.clone().invert());
    const d = this.info.d;
    const k = THREE.MathUtils.smoothstep(l.z, d / 2 + 0.05, d / 2 + 0.95); // 0 at the door, 1 off the step
    return THREE.MathUtils.lerp(FH + 0.03, snowHeight, k);
  }

  /** Turn a fire's flame planes toward the camera (they are flat cards). */
  faceCamera(fire, camera) {
    const local = fire.worldToLocal(camera.position.clone());
    const a = Math.atan2(local.x, local.z);
    for (const c of fire.children) if (c.material?.isShaderMaterial) c.rotation.y = a;
  }

  update(dt, t, camera, renderer) {
    this.t = t;
    this.kit.uTime.value = t;
    for (const f of this.updaters) f(dt, t, camera, renderer);
  }
}
