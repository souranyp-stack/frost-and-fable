// The light inside the shops: every light that falls on a room comes from something you can see
// in it (a pendant, the chandelier, the fireplace, the oven, candles) or through its windows.
//
// 1. A small, fixed pool of warm point lights. They are created once at load and always exist (so
//    going in or out never changes the light count, which would recompile every material in the
//    village); outside they sit at zero intensity. Going in, each light moves onto one of the
//    shop's fixtures (ShopInterior.lamp) and fades up; going out, they fade down.
// 2. Lights from outside are faded out while the camera is in a shop: the skater's key light (a
//    spotlight that follows her outdoors, so the faces read at night) and the village's lamps
//    whose reach crosses the room (a shop's porch lamp, the plaza lights). They light nothing
//    you can see indoors, and with no walls in their way they would shine straight through. The
//    dimming is applied last thing each frame and undone first thing the next, so it composes
//    with anything else that sets those lights (flickering lamps).
// 3. The room's materials take their soft fill from the room, not the sky: the village's cool
//    blue hemisphere light becomes a dim warm bounce (lamplight off the wood) on every material
//    that is only used indoors. Nothing outside changes.
import * as THREE from 'three';

export const INDOOR = {
  uIndoorSky: { value: new THREE.Color(0.55, 0.43, 0.31) },
  uIndoorGround: { value: new THREE.Color(0.26, 0.18, 0.12) },
  // how far indoors the camera is (0..1): the skaters take the room's fill too, as they go in
  uIndoorK: { value: 0 },
};
const HEMI_LINE = 'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );';

/** Patch an indoor-only material: its hemisphere fill comes from the room (see 3). */
export function indoorMaterial(m) {
  if (!m || m.userData.indoor || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
  if (!THREE.ShaderChunk.lights_fragment_begin.includes(HEMI_LINE)) return;
  m.userData.indoor = true;
  const prev = m.onBeforeCompile;
  const prevKey = m.customProgramCacheKey;
  // (the default key is the hook's source: keep whatever told this material's programs apart before)
  const tag = prevKey === THREE.Material.prototype.customProgramCacheKey ? String(prev) : prevKey.call(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    Object.assign(shader.uniforms, INDOOR);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <lights_pars_begin>',
        `#include <lights_pars_begin>
        uniform vec3 uIndoorSky;
        uniform vec3 uIndoorGround;`
      )
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace(
          HEMI_LINE,
          'irradiance += mix( uIndoorGround, uIndoorSky, 0.5 * dot( geometryNormal, hemisphereLights[ i ].direction ) + 0.5 );'
        )
      );
  };
  m.customProgramCacheKey = () => `${tag}|indoor`;
  m.needsUpdate = true;
}

export class InteriorLighting {
  constructor(scene, count = 3) {
    this.scene = scene;
    this.lights = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight('#ffb468', 0, 9, 1.6);
      l.position.set(0, -50, 0);
      l.name = `InteriorLight${i}`;
      scene.add(l);
      this.lights.push({ light: l, target: 0, base: 0, flicker: 0, seed: Math.random() * 10 });
    }
    this.active = null;
    this.indoor = 0; // 0 outside .. 1 with the camera in a shop (eased)
    this.outdoor = []; // [{ light, factor }] faded while indoors
    this.dimmed = []; // [{ light, intensity }] to restore at the start of the next frame
  }

  /** spots: [{ position (world), color, intensity, distance, flicker }] */
  activate(id, spots) {
    this.active = id;
    this.lights.forEach((s, i) => {
      const spot = spots[i];
      if (!spot) {
        s.target = 0;
        return;
      }
      s.light.position.copy(spot.position);
      s.light.color.set(spot.color ?? '#ffb468');
      s.light.distance = spot.distance ?? 9;
      s.base = spot.intensity ?? 14;
      s.target = s.base;
      s.flicker = spot.flicker ?? 0;
    });
  }

  deactivate() {
    this.active = null;
    for (const s of this.lights) s.target = 0;
  }

  /** The lights from outside that reach a room (its building-local box `room`, matrix `toLocal`),
   *  plus `always` (the skater's key light): these fade while the camera is in it. */
  outdoorLightsFor(room, toLocal, always = []) {
    const pool = new Set(this.lights.map((s) => s.light));
    const out = new Set(always.filter(Boolean));
    const p = new THREE.Vector3();
    this.scene.traverse((o) => {
      if (!(o.isPointLight || o.isSpotLight) || pool.has(o)) return;
      o.getWorldPosition(p).applyMatrix4(toLocal);
      const dx = Math.max(room.x0 - p.x, 0, p.x - room.x1);
      const dz = Math.max(room.z0 - p.z, 0, p.z - room.z1);
      if (o.distance === 0 || Math.hypot(dx, dz) < o.distance) out.add(o);
    });
    this.outdoor = [...out];
    return this.outdoor.length;
  }

  update(dt, t, cameraInside) {
    for (const s of this.lights) {
      const f = s.flicker ? 1 + s.flicker * (Math.sin(t * 9.3 + s.seed) * 0.5 + Math.sin(t * 15.1 + s.seed * 2) * 0.3) : 1;
      const want = s.target * f;
      s.light.intensity += (want - s.light.intensity) * (1 - Math.exp(-dt * 4));
    }
    this.indoor += ((cameraInside ? 1 : 0) - this.indoor) * (1 - Math.exp(-dt * 5));
    if (!cameraInside && this.indoor < 0.002) this.indoor = 0;
    INDOOR.uIndoorK.value = this.indoor;
  }

  /** Undo last frame's dimming (first thing in a frame, before anything sets lights). */
  restore() {
    for (const d of this.dimmed) d.light.intensity = d.intensity;
    this.dimmed.length = 0;
  }

  /** Fade the outside lights by how far indoors the camera is (last thing before rendering). */
  dim() {
    if (this.indoor <= 0) return;
    const k = 1 - this.indoor;
    for (const light of this.outdoor) {
      this.dimmed.push({ light, intensity: light.intensity });
      light.intensity *= k;
    }
  }
}
