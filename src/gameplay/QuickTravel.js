// Destinations and quick travel.
//
// Eight places, each with a chosen arrival spot and camera composition:
//   - Ice Skating Rink: at the gate, facing the ice, on foot, ready for E to skate
//   - The three shops: a few metres in front of the storefront, facing it
//   - Fire Pit Plaza: between the benches, a safe distance from the fire, facing it
//   - Grand Christmas Tree: on the rink side, facing the tree and its presents
//   - Illuminated Entrance: at the start of the arches, facing the village
//   - Sledding Hill: at the top of the run behind the Start pavilion, facing down the hill (on foot:
//     the sled is a few steps ahead, E to ride)
//
// Two ways to get there:
//   quick:  a short warm fade, she is set down safely, the view opens on the destination
//   scenic: the camera lifts above her, glides high over the village and comes down behind her
//           at the destination (about 4-6 s; any key, click or scroll skips to the end)
//
// Arriving always leaves her standing on foot, out of any shop, interaction, skating or tour,
// at a spot checked against the collision grid, with the NPCs skating on undisturbed. The
// viewer's first-person or third-person choice is kept.
import * as THREE from 'three';
import { BUILDINGS, buildingFacing, FIRE_PLAZA, BIG_TREE } from '../world/layout.js';
import { runToWorld, runTangent } from '../world/sled/SledRun.js';
import { skateEvents } from '../systems/SkateEvents.js';

const P = Math.PI;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const HEAD = 1.0; // the explore camera's aim point above her feet
const sk0 = (modes) => modes.skater.position;

// building-local (u along the front, out from the front wall) -> world, and the yaw facing it
function storefront(id, u, out) {
  const def = BUILDINGS.find((b) => b.id === id);
  const f = buildingFacing(def);
  const depth = { cafe: 8.5, gift: 8, bakery: 7.6 }[id];
  const z = depth / 2 + out;
  return { x: def.x + Math.cos(f) * u + Math.sin(f) * z, z: def.z - Math.sin(f) * u + Math.cos(f) * z, face: f + P };
}

export const DESTINATIONS = [
  {
    id: 'rink',
    name: 'Ice Skating Rink',
    icon: 'rink',
    ...{ x: 0, z: 12.7, face: P },
    cam: { dist: 4.8, elev: 0.42, side: 0.35 },
    fpPitch: -0.14,
    note: 'E to skate',
  },
  { id: 'cafe', name: 'Hot Chocolate Café', icon: 'mug', ...storefront('cafe', 0.6, 4.2), cam: { dist: 5.0, elev: 0.26, side: 0.45 }, fpPitch: 0.12, shop: 'cafe' },
  { id: 'gift', name: 'Christmas Gift Shop', icon: 'gift', ...storefront('gift', -0.6, 4.2), cam: { dist: 5.0, elev: 0.26, side: -0.45 }, fpPitch: 0.1, shop: 'gift' },
  { id: 'bakery', name: 'Winter Bakery', icon: 'bread', ...storefront('bakery', 0.2, 4.0), cam: { dist: 4.8, elev: 0.27, side: 0.4 }, fpPitch: 0.1, shop: 'bakery' },
  {
    id: 'fire',
    name: 'Fire Pit Plaza',
    icon: 'flame',
    // between two benches on the village side, 4.6 m from the fire
    ...(() => {
      const a = (240 * P) / 180;
      const x = FIRE_PLAZA.x + Math.cos(a) * 4.6;
      const z = FIRE_PLAZA.z + Math.sin(a) * 4.6;
      return { x, z, face: Math.atan2(FIRE_PLAZA.x - x, FIRE_PLAZA.z - z) };
    })(),
    cam: { dist: 4.6, elev: 0.36, side: 0.3 },
    fpPitch: -0.12,
  },
  {
    id: 'tree',
    name: 'Grand Christmas Tree',
    icon: 'tree',
    x: BIG_TREE.x + 0.4,
    z: BIG_TREE.z + BIG_TREE.radius + 2.9, // inside the tree's wish zone
    face: P,
    cam: { dist: 5.4, elev: 0.16, side: 0.32 },
    fpPitch: 0.38,
  },
  { id: 'entrance', name: 'Illuminated Entrance', icon: 'arch', x: 0, z: 50.5, face: P, cam: { dist: 4.6, elev: 0.3, side: 0.18 }, fpPitch: 0.04 },
  {
    id: 'sledding',
    name: 'Sledding Hill',
    icon: 'sled',
    // on the platform at the back of the pavilion, a step behind and left of the sled, facing down
    // the run (close enough for its prompt)
    ...(() => {
      const p = runToWorld(0.4, -1.2);
      const t = runTangent(0.4);
      return { x: p.x, z: p.z, face: Math.atan2(t.x, t.y) };
    })(),
    cam: { dist: 4.0, elev: 0.22, side: 0.42 },
    fpPitch: -0.1,
    note: 'E to ride',
  },
];

export class QuickTravel {
  constructor({ modes, shops, cameras, collision, ui }) {
    Object.assign(this, { modes, shops, cameras, collision, ui });
    this.destinations = DESTINATIONS;
    this.flight = null;
    this.mode = 'scenic';
    try {
      this.mode = localStorage.getItem('frost-fable-travel') || 'scenic';
    } catch {
      /* default */
    }
    // any key (except H for the interface), click or scroll skips a scenic flight
    const skip = (e) => {
      if (!this.flight || this.flight.t < 0.25) return;
      if (e.type === 'keydown' && (e.code === 'KeyH' || e.repeat)) return;
      if (e.target?.closest?.('#dest-menu')) return;
      this.flight.t = this.flight.duration; // jump to the landing
    };
    for (const type of ['keydown', 'mousedown', 'wheel', 'touchstart']) window.addEventListener(type, skip, { passive: true });
  }

  setMode(mode) {
    this.mode = mode;
    try {
      localStorage.setItem('frost-fable-travel', mode);
    } catch {
      /* remembered for this visit only */
    }
  }

  get busy() {
    return !!this.flight;
  }

  // --- where she stands and where the camera goes --------------------------------------------------
  /** A free spot at (or next to) the destination, never inside a wall, tree or bench. */
  safeSpot(d) {
    const col = this.collision;
    const need = 0.5;
    for (let r = 0; r <= 2.5; r += 0.25) {
      const n = r === 0 ? 1 : 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * P * 2;
        const x = d.x + Math.cos(a) * r;
        const z = d.z + Math.sin(a) * r;
        if (col.free(x, z, need)) return new THREE.Vector3(x, col.groundHeight(x, z), z);
      }
    }
    return new THREE.Vector3(d.x, col.groundHeight(d.x, d.z), d.z);
  }

  /** Camera position for the arrival: behind her, raised, a little to one side so the
   *  destination shows past her shoulder; flipped to the other side if that is blocked. */
  composition(d, spot) {
    const head = spot.clone().add(new THREE.Vector3(0, HEAD, 0));
    const tryDir = (side) => {
      const yaw = d.face + P + side;
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(d.cam.elev), Math.sin(d.cam.elev), Math.cos(yaw) * Math.cos(d.cam.elev));
      const clear = this.collision.clearDistance(head, dir, d.cam.dist);
      return { dir, clear };
    };
    let best = tryDir(d.cam.side);
    if (best.clear < d.cam.dist * 0.85) {
      const other = tryDir(-d.cam.side);
      if (other.clear > best.clear) best = other;
    }
    const dist = Math.max(2.2, Math.min(d.cam.dist, best.clear));
    return { position: head.clone().addScaledVector(best.dir, dist), target: head, dist };
  }

  // --- going ---------------------------------------------------------------------------------------------
  go(id, { enter = false, mode = this.mode } = {}) {
    const d = this.destinations.find((x) => x.id === id);
    if (!d || this.flight) return false;
    const m = this.modes;
    const fp = m.view === 'firstPerson';
    const spot = this.safeSpot(d);
    const comp = this.composition(d, spot);
    // from inside a shop the camera can't fly up through the roof: fade instead
    if (m.place !== 'outside') mode = 'quick';
    const finish = () => {
      if (enter && d.shop) this.shops.enter(d.shop); // she walks up to the door and in
      skateEvents.emit('travel', { to: id, mode, strength: 0.4 });
    };
    skateEvents.emit('travel-start', { to: id, mode, strength: 0.4 });
    if (mode === 'quick' || !this.ui?.fade) {
      const land = () => {
        this.arrive(d, spot);
        this.settleCamera(d, comp, fp);
        finish();
      };
      if (this.ui?.fade) this.ui.fade(land);
      else land();
      this.ui?.toast(d.name);
      return true;
    }
    // scenic: lift, glide over the village, come down behind her
    const cam = this.cameras.camera;
    const from = cam.position.clone();
    const fromLook = this.cameras.controls.target.clone();
    const span = from.distanceTo(comp.position);
    // straight up above her, a high arc over the village, then down behind her at the destination
    const high = Math.max(from.y, comp.position.y) + THREE.MathUtils.clamp(span * 0.6, 24, 48);
    const lift = sk0(this.modes).clone().setY(high * 0.75);
    lift.x += (from.x - lift.x) * 0.35;
    lift.z += (from.z - lift.z) * 0.35;
    const mid = lift.clone().lerp(comp.position, 0.55).setY(high);
    const drop = comp.position.clone().lerp(comp.target, -0.6).setY(comp.position.y + high * 0.35);
    const pts = [from, lift, mid, drop, comp.position.clone()];
    this.stopTour();
    this.cameras.setMode('cinematic');
    this.flight = {
      d,
      spot,
      comp,
      fp,
      finish,
      t: 0,
      duration: THREE.MathUtils.clamp(4.2 + span / 40, 4.6, 6.5),
      path: new THREE.CatmullRomCurve3(pts, false, 'centripetal'),
      fromLook,
      midLook: from.clone().lerp(spot, 0.6).setY(0),
      fromFov: cam.fov,
      moved: false,
    };
    this.ui?.flightHint?.(true, d.name);
    return true;
  }

  stopTour() {
    const m = this.modes;
    if (m.director?.playing) m.director.stop(true); // ends the tour or film cleanly
    if (m.view === 'cinematic') m.view = null;
    document.body.classList.remove('cinematic');
  }

  /** Put her down at the destination, cleanly, whatever she was doing. */
  arrive(d, spot) {
    const m = this.modes;
    const sk = m.skater;
    const w = m.walking;
    this.stopTour();
    m.sledRide?.cancel();
    this.shops?.leaveInstantly();
    // out of skating, sitting, warming, gate walks
    m.script = null;
    sk.snap = 'feet';
    sk.air = 0;
    const s = m.skating;
    s.locomotion = false;
    s.vel.set(0, 0, 0);
    s.speed = 0;
    s.turnRate = 0;
    s.braking = false;
    s.mode = 'skate';
    s.input.pressed.clear();
    sk.setFootwear('boots');
    sk.footOffset = 0;
    w.start();
    w.autopilot = null;
    w.faceTarget = null; // forget any 'turn to face' left from a door or a bench
    w.groundOverride = null;
    w.collision = this.collision;
    sk.position.copy(spot);
    sk.groundY = spot.y;
    sk.heading = d.face;
    sk._last = null;
    m.state = 'walking';
    m.place = 'outside';
    m.interactions.enabled = true;
    m.interactions.active = null;
    m.ui?.prompt(null);
  }

  /** Hand the camera over at the arrival composition, in the viewer's chosen mode. */
  settleCamera(d, comp, fp) {
    const cc = this.cameras;
    const m = this.modes;
    cc.tween = null;
    cc.mode = 'cinematic'; // so the switch below always applies
    if (fp) {
      m.view = null;
      m.setView('firstPerson');
      cc.tween = null;
      cc.fp.yaw = d.face;
      cc.fp.pitch = d.fpPitch ?? 0;
      cc.setNear(0.05);
      cc.onFirstPerson?.(true);
      cc.setFov(62);
    } else {
      m.view = null;
      m.setView('explore');
      cc.tween = null;
      cc.explore.distance = comp.dist; // the framing chosen for this place
      cc.explore.lastPoint.copy(comp.target);
      cc.explore.blocked = 1000;
      cc.camera.position.copy(comp.position);
      cc.controls.target.copy(comp.target);
      cc.camera.lookAt(comp.target);
      cc.setFov(50);
    }
  }

  // --- per frame (scenic flights) -------------------------------------------------------------------
  update(dt) {
    const f = this.flight;
    if (!f) return;
    f.t = Math.min(f.duration, f.t + dt);
    const k = easeInOut(f.t / f.duration);
    const cam = this.cameras.camera;
    // she is set down while the camera is high above the village
    if (!f.moved && k > 0.5) {
      f.moved = true;
      this.arrive(f.d, f.spot);
      this.cameras.mode = 'cinematic';
      this.cameras.controls.enabled = false;
    }
    f.path.getPointAt(k, cam.position);
    // aim: from where we looked, down over the route, onto her at the end
    const look = new THREE.Vector3();
    if (k < 0.5) look.lerpVectors(f.fromLook, f.midLook, easeInOut(k * 2));
    else look.lerpVectors(f.midLook, f.comp.target, easeInOut((k - 0.5) * 2));
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    this.cameras.controls.target.copy(look);
    this.cameras.setFov(THREE.MathUtils.lerp(f.fromFov, f.fp ? 62 : 50, k));
    if (f.t >= f.duration) {
      if (!f.moved) this.arrive(f.d, f.spot);
      this.flight = null;
      this.settleCamera(f.d, f.comp, f.fp);
      this.ui?.flightHint?.(false);
      f.finish();
    }
  }
}

