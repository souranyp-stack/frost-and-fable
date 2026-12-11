// The camera manager: one camera, OrbitControls for the orbiting views, and these modes:
//  - overview:    the opening move, then a free 360-degree orbit of the whole village, from high
//                 aerial views down to street level (zoom toward the cursor, pan within the
//                 village, never inside a building)
//  - rink:        a wide, long-lens view of the whole rink and everyone skating on it
//  - explore:     third person on foot. Drag to circle her, scroll for distance; the camera slides
//                 in front of walls, trees and stalls instead of passing through them
//  - firstPerson: her eyes. Mouse look (pointer lock, or drag), adjustable sensitivity, a barely
//                 there step motion
//  - cinematic:   driven by the CinematicDirector
//  - follow:      a third-person camera behind the main skater. It trails her with damping,
//              pulls back as she speeds up, looks a little ahead and into her turns, swings
//              back behind her when she moves and the viewer has let go, and slides in front of
//              lamp posts, the entrance arch and buildings rather than through them. Drag to
//              orbit around her, scroll to change the distance.
// Switching modes flies the camera on a gentle arc and eases the lens (field of view) too.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const ease = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

const OVERVIEW_LIMITS = { minDistance: 2.2, maxDistance: 170, minPolarAngle: 0.08, maxPolarAngle: Math.PI * 0.495, pan: true, zoom: true, zoomToCursor: true };
const FOLLOW_LIMITS = { minDistance: 1.8, maxDistance: 20, minPolarAngle: Math.PI * 0.18, maxPolarAngle: Math.PI * 0.47, pan: false, zoom: false, zoomToCursor: false };
const EXPLORE_LIMITS = { minDistance: 1.2, maxDistance: 20, minPolarAngle: Math.PI * 0.12, maxPolarAngle: Math.PI * 0.52, pan: false, zoom: false, zoomToCursor: false };
const FOV = { overview: 42, rink: 30, follow: 46, explore: 50, firstPerson: 62 };
const EYE_HEIGHT = 1.28; // her eyes, metres above her boots

export class CameraController {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.controls = new OrbitControls(camera, dom);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.055;
    c.rotateSpeed = 0.55;
    c.zoomSpeed = 0.8;
    c.panSpeed = 0.6;
    c.screenSpacePanning = false;
    this.applyLimits(OVERVIEW_LIMITS);

    this.mode = 'overview';
    this.home = {
      position: new THREE.Vector3(39, 24, 66),
      target: new THREE.Vector3(-2, 10, -16), // (raised a little in 08F: the peaks and aurora above the village)
    };
    // The whole ice from the south-east, clear of the entrance arch, on a longer lens (30°)
    // from further back: near and far skaters come out closer in size, and the buildings
    // keep their proportions.
    this.rinkView = {
      position: new THREE.Vector3(15, 19.5, 33),
      target: new THREE.Vector3(0.4, 0, -1.2),
    };
    this.introFrom = {
      position: new THREE.Vector3(120, 95, 150),
      target: new THREE.Vector3(0, 6, -20),
    };
    this.introDuration = 7.5;
    this.introTime = -1;
    this.tween = null;
    camera.position.copy(this.introFrom.position);
    c.target.copy(this.introFrom.target);
    c.update();

    // follow-mode state
    this.subject = null;
    this.obstacles = []; // Box3s the follow camera must not pass through
    this.follow = {
      distance: 4.6, // viewer's chosen distance at rest, metres (scroll changes it)
      speedPull: 0.32, // extra metres per m/s of speed
      maxPull: 2.2,
      elevation: 0.3, // radians above horizontal when it swings in behind her
      lookHeight: 0.85, // where on her body the camera aims (metres above the ice)
      point: new THREE.Vector3(),
      lastPoint: new THREE.Vector3(),
      lead: new THREE.Vector3(),
      heading: 0,
      turnRate: 0,
      blocked: 1000, // current distance limit from obstacles (1000: nothing in the way)
      idle: 10, // seconds since the viewer last touched the controls
    };
    // on foot, third person
    // indoor (0..1, set by the shop interiors): over her shoulder, and craning up when a wall pulls
    // the camera in, so the room shows past her rather than her back filling the frame
    this.explore = { distance: 4.3, lookHeight: 1.0, lastPoint: new THREE.Vector3(), blocked: 1000, indoor: 0, shoulder: 0.32 };
    this._post = new THREE.Vector3(); // that offset as applied this frame (removed first thing next frame)
    // first person
    this.fp = { yaw: 0, pitch: 0, sensitivity: 1, bob: 0, bobPhase: 0, locked: false, dragging: false };
    this.collision = null; // CollisionSystem, for explore and street-level obstruction
    this.dragging = false;
    this._ray = new THREE.Ray();
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._hit = new THREE.Vector3();
    this.setupFirstPersonInput(dom);

    c.addEventListener('start', () => {
      this.dragging = true;
      this.introTime = -1; // the viewer takes over: stop any scripted move
      this.tween = null;
    });
    c.addEventListener('end', () => {
      this.dragging = false;
      this.follow.idle = 0;
    });
    // follow mode zooms by changing the trailing distance, so speed pull and obstacles still apply
    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'follow' && this.mode !== 'explore') return;
        e.preventDefault();
        const f = this.mode === 'follow' ? this.follow : this.explore;
        f.distance = THREE.MathUtils.clamp(f.distance * Math.pow(1.0015, e.deltaY), this.mode === 'follow' ? FOLLOW_LIMITS.minDistance : 1.6, 12);
      },
      { passive: false },
    );
  }

  applyLimits(L) {
    const c = this.controls;
    c.minDistance = L.minDistance;
    c.maxDistance = L.maxDistance;
    c.minPolarAngle = L.minPolarAngle;
    c.maxPolarAngle = L.maxPolarAngle;
    c.enablePan = L.pan;
    c.enableZoom = L.zoom;
    c.zoomToCursor = L.zoomToCursor;
  }

  /** The character the follow camera tracks: needs .position, .heading and .velocity. */
  setSubject(subject) {
    this.subject = subject;
    if (subject) this.follow.heading = subject.heading;
  }

  setCollision(collision) {
    this.collision = collision;
  }

  // Mouse look: pointer lock when the canvas is clicked in first person (Esc releases it), or
  // drag to look when the lock isn't available.
  setupFirstPersonInput(dom) {
    const fp = this.fp;
    const look = (dx, dy) => {
      const k = 0.0022 * fp.sensitivity;
      fp.yaw -= dx * k;
      fp.pitch = THREE.MathUtils.clamp(fp.pitch - dy * k, -1.25, 1.25);
    };
    dom.addEventListener('mousedown', () => {
      if (this.mode !== 'firstPerson' || this.tween) return;
      if (!fp.locked && dom.requestPointerLock) {
        try {
          const r = dom.requestPointerLock();
          r?.catch?.(() => {});
        } catch {
          /* lock unavailable: drag to look instead */
        }
      }
      fp.dragging = true;
    });
    window.addEventListener('mouseup', () => (fp.dragging = false));
    document.addEventListener('pointerlockchange', () => {
      fp.locked = document.pointerLockElement === dom;
      this.onPointerLock?.(fp.locked);
    });
    window.addEventListener('mousemove', (e) => {
      if (this.mode !== 'firstPerson' || this.tween) return;
      if (fp.locked || fp.dragging) look(e.movementX, e.movementY);
    });
  }

  /** Which way the viewer is looking, flattened (radians; 0 = toward +z). */
  lookYaw() {
    if (this.mode === 'firstPerson') return this.fp.yaw;
    const t = this.controls.target;
    const c = this.camera.position;
    return Math.atan2(t.x - c.x, t.z - c.z);
  }

  /** Boxes (world space) the follow camera keeps in front of. */
  setObstacles(boxes) {
    this.obstacles = boxes;
  }

  playIntro() {
    this.introTime = 0;
  }

  /** Overview: glide back to the opening framing. Rink: back to the whole-rink framing.
   *  Follow: swing back behind the skater. */
  resetView() {
    if (this.mode === 'explore') {
      this.explore.distance = 4.3;
      this.flyTo(this.exploreBehind(), this.explorePoint(), 1.3, { liveTarget: 'explore' });
      return;
    }
    if (this.mode === 'firstPerson') {
      this.fp.pitch = 0;
      this.fp.yaw = this.subject.heading;
      return;
    }
    if (this.mode === 'follow') {
      this.follow.distance = 4.6;
      this.flyTo(this.behindPosition(), this.followPoint(), 1.6, { liveTarget: true });
      return;
    }
    if (this.mode === 'rink') {
      this.flyTo(this.rinkView.position, this.rinkView.target, 1.8);
      return;
    }
    this.introFrom = { position: this.camera.position.clone(), target: this.controls.target.clone() };
    this.introDuration = 2.2;
    this.introTime = 0;
  }

  setMode(mode) {
    if (mode === this.mode || ((mode === 'follow' || mode === 'explore' || mode === 'firstPerson') && !this.subject)) return;
    const from = this.mode;
    if (from === 'firstPerson') {
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.setNear(0.3);
      this.onFirstPerson?.(false);
    }
    this.mode = mode;
    this.introTime = -1;
    this.controls.enabled = mode !== 'firstPerson' && mode !== 'cinematic';
    if (mode === 'cinematic') {
      this.tween = null;
      return;
    }
    if (mode === 'explore') {
      this.applyLimits(EXPLORE_LIMITS);
      const e = this.explore;
      e.lastPoint.copy(this.explorePoint());
      e.blocked = 1000;
      if (from === 'follow' || from === 'firstPerson') {
        // keep the view where it is; just ease to the walking framing
        this.flyTo(this.exploreBehind(from === 'firstPerson'), this.explorePoint(), 1.1, { liveTarget: 'explore', fov: FOV.explore });
      } else {
        this.flyTo(this.exploreBehind(), this.explorePoint(), 2.4, { liveTarget: 'explore', fov: FOV.explore });
      }
      return;
    }
    if (mode === 'firstPerson') {
      const fp = this.fp;
      fp.yaw = this.subject.heading;
      fp.pitch = -0.05;
      const eye = this.eyePosition();
      const fwd = new THREE.Vector3(Math.sin(fp.yaw), Math.sin(fp.pitch), Math.cos(fp.yaw));
      this.flyTo(eye, eye.clone().add(fwd), 1.0, { liveTarget: 'eye', fov: FOV.firstPerson });
      return;
    }
    if (mode === 'follow') {
      this.applyLimits(FOLLOW_LIMITS);
      this.follow.lastPoint.copy(this.followPoint());
      this.follow.lead.set(0, 0, 0);
      this.follow.heading = this.subject.heading;
      this.follow.blocked = 1000;
      this.follow.idle = 10;
      this.flyTo(this.behindPosition(), this.followPoint(), 2.4, { liveTarget: true, fov: FOV.follow });
    } else if (mode === 'rink') {
      this.applyLimits(OVERVIEW_LIMITS);
      this.flyTo(this.rinkView.position, this.rinkView.target, 2.6, { fov: FOV.rink });
    } else {
      this.applyLimits(OVERVIEW_LIMITS);
      this.flyTo(this.home.position, this.home.target, 2.8, { fov: FOV.overview });
    }
  }

  followPoint(out = this.follow.point) {
    const p = this.subject.position;
    return out.set(p.x, p.y + this.follow.lookHeight + (this.subject.air || 0) * 0.5, p.z);
  }

  /** Camera position behind the skater at the follow distance and elevation. */
  behindPosition(out = new THREE.Vector3()) {
    const f = this.follow;
    const h = this.subject.heading;
    const d = f.distance + this.speedPull();
    const horiz = Math.cos(f.elevation) * d;
    return out
      .set(-Math.sin(h) * horiz, Math.sin(f.elevation) * d, -Math.cos(h) * horiz)
      .add(this.followPoint(new THREE.Vector3()));
  }

  speedPull() {
    const v = this.subject?.velocity;
    const speed = v ? Math.hypot(v.x, v.z) : 0;
    return Math.min(this.follow.maxPull, speed * this.follow.speedPull);
  }

  // Scripted move with an arc: it rises a little mid-way so it never cuts through the scene.
  flyTo(position, target, duration, { liveTarget = false, fov = null } = {}) {
    this.tween = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos: position.clone(),
      toTarget: target.clone(),
      fromFov: this.camera.fov,
      toFov: fov ?? this.camera.fov,
      liveTarget,
      t: 0,
      duration,
    };
  }

  update(dt) {
    const c = this.controls;
    if (this._post.lengthSq() > 0) {
      this.camera.position.sub(this._post);
      this._post.set(0, 0, 0);
    }
    if (this.tween) {
      const tw = this.tween;
      tw.t += dt;
      const raw = Math.min(1, tw.t / tw.duration);
      const k = easeInOut(raw);
      if (tw.liveTarget && this.subject) {
        // the skater may move while we fly in: aim for where she is now
        if (tw.liveTarget === 'explore') {
          tw.toTarget.copy(this.explorePoint());
        } else if (tw.liveTarget === 'eye') {
          tw.toPos.copy(this.eyePosition());
          const fp = this.fp;
          tw.toTarget.set(Math.sin(fp.yaw), Math.sin(fp.pitch), Math.cos(fp.yaw)).add(tw.toPos);
        } else {
          this.behindPosition(tw.toPos);
          this.followPoint(tw.toTarget);
        }
      }
      const lift = Math.sin(k * Math.PI) * Math.min(6, tw.fromPos.distanceTo(tw.toPos) * 0.08);
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
      this.camera.position.y += lift;
      c.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
      this.setFov(THREE.MathUtils.lerp(tw.fromFov, tw.toFov, k));
      if (raw >= 1) {
        this.tween = null;
        if (this.mode === 'follow') this.follow.lastPoint.copy(c.target);
        if (this.mode === 'explore') this.explore.lastPoint.copy(c.target);
        if (this.mode === 'firstPerson') {
          this.setNear(0.05);
          this.onFirstPerson?.(true);
        }
      }
    } else if (this.introTime >= 0) {
      this.introTime += dt;
      const k = ease(Math.min(1, this.introTime / this.introDuration));
      // swing around slightly while descending for parallax
      const from = this.introFrom.position;
      const to = this.home.position;
      const p = new THREE.Vector3().lerpVectors(from, to, k);
      const swing = Math.sin(k * Math.PI) * 0.18 * (this.introDuration > 5 ? 1 : 0);
      p.applyAxisAngle(new THREE.Vector3(0, 1, 0), swing);
      this.camera.position.copy(p);
      c.target.lerpVectors(this.introFrom.target, this.home.target, k);
      if (k >= 1) this.introTime = -1;
    } else if (this.mode === 'cinematic') {
      return; // the director moves the camera
    } else if (this.mode === 'firstPerson' && this.subject) {
      this.updateFirstPerson(dt);
      return;
    } else if (this.mode === 'follow' && this.subject) {
      this.updateFollow(dt);
    } else if (this.mode === 'explore' && this.subject) {
      this.updateExplore(dt);
    }

    if (this.mode === 'overview' || this.mode === 'rink') {
      // keep the orbit target inside the village, at most a little above roof height
      const t = c.target;
      const r = Math.hypot(t.x, t.z);
      if (r > 78) t.multiplyScalar(78 / r);
      t.y = THREE.MathUtils.clamp(t.y, 0.4, 20);
    }
    c.update();
    if (this.mode !== 'cinematic' && this.mode !== 'firstPerson' && this.collision && !this.tween && this.introTime < 0) this.keepOutOfSolids();
    if (this.mode === 'explore' && !this.tween && this.explore.indoor > 0.001) this.indoorFraming();
  }

  /** Indoors: shift the camera and its aim to her right shoulder, and lift the camera by part of
   *  whatever the walls took off its distance, within the room. */
  indoorFraming() {
    const e = this.explore;
    const k = e.indoor;
    const cam = this.camera.position;
    const t = this.controls.target;
    const fwd = this._v1.copy(t).sub(cam).setY(0);
    if (fwd.lengthSq() < 1e-6) return;
    fwd.normalize();
    const right = this._v2.set(-fwd.z, 0, fwd.x);
    const room = this.collision;
    let side = e.shoulder * k;
    if (room?.clearDistance) side = Math.min(side, Math.max(0, room.clearDistance(cam, right, side + 0.2) - 0.15));
    const short = Math.max(0, e.distance - cam.distanceTo(t));
    let lift = Math.min(0.5, short * 0.35) * k;
    if (room?.clearDistance && lift > 0) lift = Math.min(lift, Math.max(0, room.clearDistance(cam, this._v3.set(0, 1, 0), lift + 0.3) - 0.2));
    const base = this._v3.copy(cam);
    cam.addScaledVector(right, side);
    cam.y += lift;
    room?.clampCamera?.(cam);
    this._post.subVectors(cam, base);
    this.camera.lookAt(t.x + right.x * side, t.y, t.z + right.z * side);
  }

  // Street level in the free views: never under the snow or inside a building or tree.
  keepOutOfSolids() {
    const cam = this.camera.position;
    const floor = this.collision.topAt(cam.x, cam.z) + 0.35;
    if (cam.y < floor) cam.y += (floor - cam.y) * 0.5 + 0.001;
  }

  setNear(near) {
    if (this.camera.near === near) return;
    this.camera.near = near;
    this.camera.updateProjectionMatrix();
  }

  // --- on foot, third person ---------------------------------------------------------------------
  explorePoint(out = new THREE.Vector3()) {
    const p = this.subject.position;
    return out.set(p.x, p.y + this.explore.lookHeight + (this.subject.air || 0) * 0.6, p.z);
  }

  /** Behind her (or from where the camera already looks) at the explore distance. */
  exploreBehind(fromEye = false) {
    const t = this.explorePoint();
    let dir;
    if (fromEye) {
      dir = new THREE.Vector3(-Math.sin(this.fp.yaw), 0, -Math.cos(this.fp.yaw));
    } else {
      dir = this.camera.position.clone().sub(t).setY(0);
      if (dir.lengthSq() < 0.01 || this.mode === 'explore') dir.set(-Math.sin(this.subject.heading), 0, -Math.cos(this.subject.heading));
      dir.normalize();
    }
    const e = 0.38;
    const d = this.explore.distance;
    return t.clone().add(dir.multiplyScalar(Math.cos(e) * d)).setY(t.y + Math.sin(e) * d);
  }

  /** On foot: swing the camera to a chosen spot (still looking at her), e.g. to show an
   *  interaction. Only in the explore view; the viewer can orbit away again at once. */
  frameExplore(position, duration = 1.5) {
    if (this.mode !== 'explore') return;
    this.flyTo(position, this.explorePoint(), duration, { liveTarget: 'explore' });
  }

  /** Take over again from wherever something else (the doorway rail) left the camera. */
  resumeExplore() {
    const e = this.explore;
    this.tween = null;
    this._post.set(0, 0, 0);
    e.lastPoint.copy(this.explorePoint());
    this.controls.target.copy(e.lastPoint);
    e.blocked = this.camera.position.distanceTo(e.lastPoint);
  }

  updateExplore(dt) {
    const e = this.explore;
    const c = this.controls;
    const cam = this.camera;
    // carry the camera with her, damped
    const goal = this.explorePoint();
    const smoothed = e.lastPoint.clone().lerp(goal, damp(9, dt));
    cam.position.add(smoothed.clone().sub(e.lastPoint));
    e.lastPoint.copy(smoothed);
    c.target.copy(smoothed);
    // distance: the viewer's choice, shortened smoothly when a wall or tree is in the way
    const off = cam.position.clone().sub(c.target);
    const dir = off.clone().normalize();
    const limit = this.collision ? this.collision.clearDistance(c.target, dir, e.distance) : 1000;
    e.blocked = limit < e.blocked ? limit : e.blocked + (limit - e.blocked) * damp(1.8, dt);
    const want = Math.max(0.5, Math.min(e.distance, e.blocked));
    const len = off.length();
    off.multiplyScalar((len + (want - len) * damp(limit < len ? 14 : 3, dt)) / len);
    cam.position.copy(c.target).add(off);
    if (this.collision) cam.position.y = Math.max(cam.position.y, this.collision.groundHeight(cam.position.x, cam.position.z) + 0.3);
    // in a shop the camera never leaves the room, however close she backs up to a wall
    this.collision?.clampCamera?.(cam.position);
  }

  // --- first person ------------------------------------------------------------------------------
  eyePosition(out = new THREE.Vector3()) {
    const s = this.subject;
    const f = this.fp;
    return out.set(s.position.x + Math.sin(f.yaw) * 0.06, s.position.y + EYE_HEIGHT + (s.air || 0) + f.bob, s.position.z + Math.cos(f.yaw) * 0.06);
  }

  updateFirstPerson(dt) {
    const f = this.fp;
    const s = this.subject;
    // a barely-there step motion: 7 mm at a walk, scaled with speed, eased in and out
    const v = Math.hypot(s.velocity.x, s.velocity.z);
    const amp = Math.min(1, v / 2.7) * 0.007;
    f.bobPhase += dt * (5 + v * 2.2);
    f.bob += (Math.sin(f.bobPhase) * amp - f.bob) * damp(10, dt);
    const cam = this.camera;
    this.eyePosition(cam.position);
    cam.rotation.set(f.pitch, f.yaw + Math.PI, 0, 'YXZ');
    this.controls.target.copy(cam.position).add(new THREE.Vector3(Math.sin(f.yaw), Math.sin(f.pitch), Math.cos(f.yaw)));
  }

  setFov(fov) {
    if (Math.abs(this.camera.fov - fov) < 1e-3) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  updateFollow(dt) {
    const f = this.follow;
    const c = this.controls;
    const s = this.subject;
    const cam = this.camera;
    const v = s.velocity;
    const speed = Math.hypot(v.x, v.z);

    // her turn rate, smoothed, for anticipation
    const dh = Math.atan2(Math.sin(s.heading - f.heading), Math.cos(s.heading - f.heading));
    f.heading = s.heading;
    f.turnRate += (dh / Math.max(dt, 1e-4) - f.turnRate) * damp(3, dt);

    // look a little ahead of her and into the turn (at most a metre or so)
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const ahead = Math.min(1.1, speed * 0.16);
    const into = THREE.MathUtils.clamp(f.turnRate * speed * 0.14, -0.9, 0.9); // + is to her left
    const wantLead = new THREE.Vector3(fx * ahead + fz * into, 0, fz * ahead - fx * into);
    f.lead.lerp(wantLead, damp(2.2, dt));

    // carry the camera along with her (damped), keeping the viewer's chosen angle
    const goal = this.followPoint(new THREE.Vector3()).add(f.lead);
    const smoothed = f.lastPoint.clone().lerp(goal, damp(7, dt));
    const delta = smoothed.clone().sub(f.lastPoint);
    f.lastPoint.copy(smoothed);
    cam.position.add(delta);
    c.target.copy(smoothed);

    const off = cam.position.clone().sub(c.target);
    // once the viewer lets go and she is moving, swing back behind her (faster when faster)
    f.idle = this.dragging ? 0 : f.idle + dt;
    if (!this.dragging && speed > 0.4 && f.idle > 0.9) {
      const cur = Math.atan2(off.x, off.z);
      // skating backward: stay in front of her so she still faces the camera's way of travel
      const back = s.velocity.x * fx + s.velocity.z * fz < -0.3;
      const want = s.heading + (back ? 0 : Math.PI);
      let d = want - cur;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), d * damp(0.9 + speed * 0.25, dt));
      // and drift back to the default height above her
      const horiz = Math.max(1e-4, Math.hypot(off.x, off.z));
      const elev = Math.atan2(off.y, horiz);
      const e = elev + (f.elevation - elev) * damp(0.8, dt);
      const len = off.length();
      off.set((off.x / horiz) * Math.cos(e) * len, Math.sin(e) * len, (off.z / horiz) * Math.cos(e) * len);
    }

    // distance: the viewer's choice plus a pull-back with speed, limited by obstacles
    let want = f.distance + this.speedPull();
    const limit = this.clearDistance(c.target, off, want);
    f.blocked = limit < f.blocked ? limit : f.blocked + (limit - f.blocked) * damp(1.5, dt); // in fast, out slow
    want = Math.max(FOLLOW_LIMITS.minDistance, Math.min(want, f.blocked));
    const len = off.length();
    off.multiplyScalar((len + (want - len) * damp(2.5, dt)) / len);
    cam.position.copy(c.target).add(off);
    // never below the boards' height
    cam.position.y = Math.max(cam.position.y, s.position.y + 0.55);
  }

  /** How far the camera can sit from `target` along `dir` before something is in the way. */
  clearDistance(target, dir, max) {
    if (!this.obstacles.length) return 1000;
    const ray = this._ray;
    ray.origin.copy(target);
    ray.direction.copy(dir).normalize();
    let best = 1000;
    for (const box of this.obstacles) {
      if (box.containsPoint(target)) continue;
      if (!ray.intersectBox(box, this._hit)) continue;
      const d = this._hit.distanceTo(target);
      if (d < max + 0.5) best = Math.min(best, d - 0.35);
    }
    return best;
  }

  get target() {
    return this.controls.target;
  }
}
