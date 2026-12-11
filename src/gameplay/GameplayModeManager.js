// Ties the player's two ways of moving together and decides what the camera shows.
//
// States:
//   skating   on the ice: SkaterController (Stage 04 physics), skate follow camera
//   exiting   she glides to the gate, steps off, the blades come off, she walks out onto the snow
//   walking   on foot: WalkingController, camera-relative, collision with the village
//   entering  she walks to the gate, steps on, the blades go back on, skating resumes
//   seating / seated   walking to a bench and sitting on it (move or press E to stand)
//   warming   hands out to the fire (move or press E to stop)
//   sledding  a ride down the Sledding Hill (SledRide: getting on, the run, getting off)
//
// Views (the dock): overview (Village), rink, skate (follow), explore (third person on foot),
// firstPerson, cinematic. Both transitions at the gate are continuous: no teleports, the camera
// keeps its place and eases to the new framing.
import * as THREE from 'three';
import { RINK, FIRE_PLAZA, BIG_TREE, BUILDINGS, buildingFacing } from '../world/layout.js';
import { skateEvents } from '../systems/SkateEvents.js';

const GATE_ICE = new THREE.Vector3(0, 0, 9.75); // just inside the entrance, on the ice
const GATE_SNOW = new THREE.Vector3(0, 0, 12.3); // just outside it, on the snow
const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// shop doors: name, door offset along the front (u) and the building's depth
const SHOPS = {
  cafe: { name: 'Hot Chocolate Café', u: 0, d: 8.5 },
  gift: { name: 'Gift Shop', u: 0, d: 8 },
  bakery: { name: 'Winter Bakery', u: 1.6, d: 7.6 },
  ornaments: { name: 'Ornaments', u: -1.4, d: 6.8 },
  cider: { name: 'Mulled Cider', u: 0, d: 3.6 },
  chestnut: { name: 'Chestnuts', u: 0, d: 3.6 },
  toys: { name: 'Wooden Toys', u: 0, d: 3.6 },
};

export class GameplayModeManager {
  constructor({ ctx, skater, skating, walking, collision, cameras, interactions, wish, director, ui }) {
    Object.assign(this, { ctx, skater, skating, walking, collision, cameras, interactions, wish, director, ui });
    this.state = 'skating';
    this.place = 'outside'; // or the id of the shop she is in
    this.shops = null; // ShopInteriorManager, set when it is created
    this.sledRide = null; // SledRide, set when it is created
    this.view = 'overview';
    this.script = null;
    this.lastHeading = skater.heading;
    this.setupZones();
    interactions.onChange = (z) => this.ui?.prompt(z);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target?.closest?.('input, textarea, select')) return;
      this.pressE();
    });
    cameras.onFirstPerson = (on) => this.showPlayer(!on);
  }

  // --- zones ---------------------------------------------------------------------------------------
  setupZones() {
    const I = this.interactions;
    I.add({ id: 'rink-exit', kind: 'rink', x: 0, z: 9.3, radius: 2.4, when: 'skating', label: 'Leave the rink', action: () => this.exitRink() });
    I.add({ id: 'rink-enter', kind: 'rink', x: 0, z: 12.2, radius: 2.1, when: 'walking', label: 'Skate', action: () => this.enterRink() });
    I.add({ id: 'fire', kind: 'fire', x: FIRE_PLAZA.x, z: FIRE_PLAZA.z, radius: 4.6, inner: 0.9, when: 'walking', label: 'Warm up', sub: 'by the fire', action: () => this.warmUp() });
    I.add({
      id: 'tree',
      kind: 'tree',
      x: BIG_TREE.x,
      z: BIG_TREE.z,
      radius: BIG_TREE.radius + 3.2,
      when: 'walking',
      label: 'Make a wish',
      sub: 'at the Christmas tree',
      available: () => !this.wish.playing,
      action: () => {
        this.wish.play();
        this.ui?.toast('Your wish rises to the star');
        // look up at the tree past her shoulder
        const p = this.skater.position;
        const away = new THREE.Vector3(p.x - BIG_TREE.x, 0, p.z - BIG_TREE.z).normalize();
        this.cameras.frameExplore(p.clone().addScaledVector(away, 3.6).setY(p.y + 0.9));
        skateEvents.emit('wish', { position: this.skater.position.clone().add(new THREE.Vector3(0, 1.2, 0)), strength: 0.7 });
      },
    });
    // benches: in front of each seat, facing out from its backrest
    const benches = this.ctx.props?.benches?.matrices ?? [];
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    benches.forEach((m, i) => {
      m.decompose(pos, quat, scl);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(quat).setY(0).normalize();
      const yaw = Math.atan2(fwd.x, fwd.z);
      const front = pos.clone().addScaledVector(fwd, 0.55);
      I.add({
        id: `bench-${i}`,
        kind: 'bench',
        x: front.x,
        z: front.z,
        radius: 0.95,
        when: 'walking',
        label: 'Sit down',
        action: () => this.sitDown({ seat: pos.clone(), front, yaw, height: pos.y + 0.565 }),
      });
    });
    // shop entrances: named, clearly upcoming; Stage 06 attaches the interiors to these zones
    for (const def of BUILDINGS) {
      const shop = SHOPS[def.id];
      if (!shop) continue;
      const f = buildingFacing(def);
      const out = shop.d / 2 + 1.0;
      const x = def.x + Math.cos(f) * shop.u + Math.sin(f) * out;
      const z = def.z - Math.sin(f) * shop.u + Math.cos(f) * out;
      I.add({ id: `shop-${def.id}`, kind: 'shop', x, z, radius: 2.2, when: 'walking', label: shop.name, sub: 'Opens soon', action: null, data: { shopId: def.id, upcoming: true, stage: 6, door: { x, z, facing: f } } });
    }
  }

  pressE() {
    if (this.view === 'cinematic') return;
    if (this.state === 'seated' || this.state === 'warming') return this.standUp();
    this.interactions.interact();
  }

  // --- rink gate -------------------------------------------------------------------------------------
  exitRink() {
    if (this.state !== 'skating') return;
    this.state = 'exiting';
    this.skating.locomotion = false;
    this.script = { phase: 'glide', speed: Math.max(0.9, Math.min(2.2, this.skating.groundSpeed)) };
    this.interactions.enabled = false;
    this.skater.animator.play('glide', { fade: 0.4 });
  }

  enterRink() {
    if (this.state !== 'walking') return;
    this.state = 'entering';
    this.interactions.enabled = false;
    const w = this.walking;
    w.groundOverride = null;
    w.walkTo(GATE_SNOW.clone().setZ(12.1), {
      speed: 1.35,
      onArrive: () => {
        w.walkTo(GATE_ICE, {
          speed: 1.2,
          faceAtEnd: Math.PI,
          onArrive: () => this.finishEnter(),
        });
      },
    });
  }

  finishEnter() {
    const sk = this.skater;
    this.walking.stop();
    this.walking.groundOverride = null;
    sk.setFootwear('skates');
    sk.groundY = RINK.iceY;
    sk.position.y = RINK.iceY;
    sk.heading = Math.PI; // facing into the rink
    const s = this.skating;
    s.vel.set(0, 0, 0);
    s.speed = 0;
    s.turnRate = 0;
    s.mode = 'skate';
    s.state = null;
    s.braking = false;
    s.input.pressed.clear();
    s.locomotion = true;
    this.state = 'skating';
    this.interactions.enabled = true;
    skateEvents.emit('footwear', { skater: sk, footwear: 'skates', strength: 0.3 });
    if (this.view === 'explore') this.setView('skate');
    this.ui?.hint(this.view, this.state);
  }

  updateExit(dt) {
    const sk = this.skater;
    const sc = this.script;
    if (sc.phase === 'glide') {
      // ease toward the gate, slowing down, turning to face out through it
      const to = new THREE.Vector3().subVectors(GATE_ICE, sk.position).setY(0);
      const d = to.length();
      sc.speed = Math.max(0.9, sc.speed - 1.6 * dt);
      const step = Math.min(d, sc.speed * dt);
      if (d > 1e-4) sk.position.addScaledVector(to.normalize(), step);
      const want = d > 0.3 ? Math.atan2(to.x, to.z) : 0;
      sk.heading += wrap(want - sk.heading) * (1 - Math.exp(-5 * dt));
      sk.groundY = RINK.iceY;
      sk.position.y = RINK.iceY;
      if (d < 0.08) {
        // step off: blades off, boots on, walk out onto the snow
        sk.setFootwear('boots');
        skateEvents.emit('footwear', { skater: sk, footwear: 'boots', strength: 0.3 });
        this.walking.start();
        this.walking.walkTo(GATE_SNOW, { speed: 1.35, faceAtEnd: 0, onArrive: () => this.finishExit() });
        sc.phase = 'walk';
        if (this.view === 'skate') this.setView('explore');
      }
      sk.update(dt, this.cameras.camera);
      return;
    }
    this.updateWalking(dt);
  }

  finishExit() {
    this.walking.groundOverride = null;
    this.state = 'walking';
    this.script = null;
    this.interactions.enabled = true;
    this.ui?.hint(this.view, this.state);
  }

  // the boards' gap: ice height on the inside, the snow's height outside, blended through the gate
  gateGround() {
    const z = this.skater.position.z;
    const snow = this.collision.groundHeight(GATE_SNOW.x, GATE_SNOW.z);
    return THREE.MathUtils.lerp(RINK.iceY, snow, smooth(10.2, 11.6, z));
  }

  // --- benches and the fire ----------------------------------------------------------------------------
  sitDown(bench) {
    if (this.state !== 'walking') return;
    this.state = 'seating';
    this.interactions.enabled = false;
    this.walking.walkTo(bench.front, {
      speed: 1.1,
      faceAtEnd: bench.yaw,
      onArrive: () => {
        this.walking.stop();
        const sk = this.skater;
        sk.heading = bench.yaw;
        sk.animator.play('sit', { fade: 0.45 });
        sk.snap = 'hips';
        sk.hipsTarget = bench.height + 0.075;
        this.script = { kind: 'sit', from: sk.position.clone(), to: bench.seat.clone().addScaledVector(new THREE.Vector3(Math.sin(bench.yaw), 0, Math.cos(bench.yaw)), 0.04), t: 0, bench };
        this.state = 'seated';
        this.ui?.prompt({ label: 'Stand up', key: 'E' });
        this.ui?.hint(this.view, 'seated');
        // a front view of her on the bench
        const f = new THREE.Vector3(Math.sin(bench.yaw), 0, Math.cos(bench.yaw));
        const side = new THREE.Vector3(f.z, 0, -f.x);
        const k = this.place === 'outside' ? 1 : 0.6; // rooms are small
        this.cameras.frameExplore(bench.seat.clone().addScaledVector(f, 3.2 * k).addScaledVector(side, 0.9 * k).setY(bench.seat.y + 1.5 * k), 1.8);
      },
    });
  }

  /** Hands out to a fire: the plaza fire by default, or any other (e.g. the café hearth). */
  warmUp(fire = FIRE_PLAZA, message = 'Warming up by the fire') {
    if (this.state !== 'walking') return;
    const sk = this.skater;
    this.walking.stop();
    this.state = 'warming';
    this.interactions.enabled = false;
    this.script = { kind: 'warm', face: Math.atan2(fire.x - sk.position.x, fire.z - sk.position.z) };
    sk.animator.play('warmUp', { fade: 0.5 });
    // from beside the fire: her hands and face lit by it
    const toFire = new THREE.Vector3(fire.x - sk.position.x, 0, fire.z - sk.position.z).normalize();
    if (this.place === 'outside') {
      const cam = toFire.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.0).multiplyScalar(2.9);
      this.cameras.frameExplore(sk.position.clone().add(cam).setY(sk.position.y + 1.35), 1.6);
    } else {
      // indoors: over her shoulder, the fire beyond her hands (the room is behind her)
      const side = new THREE.Vector3(toFire.z, 0, -toFire.x);
      this.cameras.frameExplore(sk.position.clone().addScaledVector(toFire, -1.5).addScaledVector(side, 0.55).setY(sk.position.y + 1.3), 1.4);
    }
    this.ui?.prompt({ label: 'Step back', key: 'E' });
    this.ui?.toast(message);
    skateEvents.emit('warm-up', { skater: sk, position: sk.position.clone(), strength: 0.4 });
  }

  standUp() {
    const sk = this.skater;
    if (this.state === 'seated') {
      sk.snap = 'feet';
      sk.position.copy(this.script.bench.front);
      sk.position.y = this.walking.collision.groundHeight(sk.position.x, sk.position.z);
    }
    this.script = null;
    this.walking.start();
    this.state = 'walking';
    this.interactions.enabled = true;
    this.interactions.active = null;
    this.ui?.prompt(null);
    this.ui?.hint(this.view, this.state);
  }

  // --- views -------------------------------------------------------------------------------------------
  /** 'overview' | 'rink' | 'skate' | 'explore' | 'firstPerson' | 'cinematic' */
  setView(view) {
    if (this.state === 'sledding') {
      // mid-ride: the tour waits, and the on-foot views are the ride's own camera
      if (view === 'cinematic') return this.ui?.toast('After the ride');
      if (this.sledRide?.takeView(view)) {
        this.view = view;
        this.ui?.view(view, this.state);
        return;
      }
    }
    if (view === 'cinematic') {
      this.view = 'cinematic';
      this.director.play();
      this.ui?.view(view, this.state);
      return;
    }
    const onIce = this.state === 'skating' || (this.state === 'exiting' && this.script?.phase === 'glide');
    if (view === 'skate' && !onIce) {
      this.ui?.toast('Walk to the rink gate and press E to skate');
      view = 'explore';
    }
    if (view === 'explore' && onIce) {
      this.ui?.toast('Glide to the gate and press E to step off the ice');
      view = 'skate';
    }
    const mode = { overview: 'overview', rink: 'rink', skate: 'follow', explore: 'explore', firstPerson: 'firstPerson' }[view];
    this.view = view;
    this.walking.firstPerson = view === 'firstPerson';
    if (view !== 'firstPerson') this.showPlayer(true);
    this.cameras.setMode(mode);
    this.ui?.view(view, this.state);
  }

  /** The cinematic tour hands back control here (to her, from wherever the camera is). */
  endCinematic() {
    const onIce = this.state === 'skating';
    this.view = null;
    this.cameras.mode = 'cinematic';
    this.setView(onIce ? 'skate' : 'explore');
  }

  /** Where the tour's last shot ends: her usual third-person framing. */
  finalePose() {
    const cc = this.cameras;
    if (this.state === 'skating') return { position: cc.behindPosition(), target: cc.followPoint(new THREE.Vector3()), fov: 46 };
    const t = cc.explorePoint();
    const h = this.skater.heading;
    const d = cc.explore.distance;
    return { position: t.clone().add(new THREE.Vector3(-Math.sin(h) * d * 0.93, d * 0.37, -Math.cos(h) * d * 0.93)), target: t, fov: 50 };
  }

  showPlayer(on) {
    const sk = this.skater;
    sk.root.visible = on;
    sk.contactShadow.visible = on;
    sk.moonShadow.visible = on;
    if (sk.keyLight) sk.keyLight.intensity = on ? 38 : 0;
  }

  // --- per frame ------------------------------------------------------------------------------------------
  updateWalking(dt) {
    const w = this.walking;
    w.lookYaw = this.cameras.lookYaw();
    if (this.state === 'exiting' || this.state === 'entering') w.groundOverride = this.gateGround();
    if (this.state === 'doorway') w.groundOverride = this.shops?.doorwayGround() ?? null;
    w.update(dt, this.cameras.camera);
    this.skater.update(dt, this.cameras.camera);
  }

  update(dt) {
    const sk = this.skater;
    const camera = this.cameras.camera;
    if (this.view === 'cinematic') {
      // she waits where she is while the tour plays; the NPCs keep skating
      if (this.state === 'skating') this.skating.input.enabled = false;
      sk.update(dt, camera);
    } else {
      this.skating.input.enabled = true;
      switch (this.state) {
        case 'skating':
          this.skating.update(dt, camera);
          break;
        case 'exiting':
          this.updateExit(dt);
          break;
        case 'walking':
        case 'entering':
        case 'seating':
        case 'doorway':
          this.updateWalking(dt);
          break;
        case 'seated': {
          const sc = this.script;
          sc.t = Math.min(1, sc.t + dt / 0.45);
          const k = sc.t * sc.t * (3 - 2 * sc.t);
          sk.position.lerpVectors(sc.from, sc.to, k);
          sk.groundY = this.walking.collision.groundHeight(sk.position.x, sk.position.z);
          if (this.wantsToMove()) this.standUp();
          sk.update(dt, camera);
          break;
        }
        case 'sledding':
          this.sledRide.update(dt);
          break;
        case 'scripted':
          // a cinematic is moving her (the opening film): just animate
          sk.update(dt, camera);
          break;
        case 'warming':
          sk.heading += wrap(this.script.face - sk.heading) * (1 - Math.exp(-6 * dt));
          if (this.wantsToMove()) this.standUp();
          sk.update(dt, camera);
          break;
      }
    }
    // a sled left at the bottom of the hill goes back to the top once she has walked away from it
    this.sledRide?.tick();
    // first person while skating: the view turns with her
    if (this.view === 'firstPerson' && this.state === 'skating') this.cameras.fp.yaw += wrap(sk.heading - this.lastHeading);
    this.lastHeading = sk.heading;
    const zoneState = this.state === 'skating' ? 'skating' : this.state === 'walking' ? 'walking' : 'none';
    this.interactions.update(sk.position, this.view === 'cinematic' ? 'none' : zoneState, this.place);
  }

  wantsToMove() {
    const i = this.skating.input;
    return i.forward !== 0 || i.turn !== 0;
  }
}
