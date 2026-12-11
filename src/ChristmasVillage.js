// Frost & Fable: the Christmas village and its main skater.
// Owns the renderer, scene and frame loop, and assembles every world component.
import * as THREE from 'three';
import { createMaterials } from './core/Materials.js';
import { LightingSystem } from './systems/LightingSystem.js';
import { FairyLights, LightPools } from './systems/FairyLights.js';
import { Particles } from './systems/Particles.js';
import { SnowfallSystem } from './systems/SnowfallSystem.js';
import { CameraController } from './systems/CameraController.js';
import { PostProcessing } from './systems/PostProcessing.js';
import { Terrain } from './world/Terrain.js';
import { IceRink } from './world/IceRink.js';
import { VillageBuildings } from './world/VillageBuildings.js';
import { SleddingHill } from './world/sled/SleddingHill.js';
import { SledRide } from './gameplay/SledRide.js';
import { Fireplace } from './world/Fireplace.js';
import { ChristmasForest } from './world/ChristmasForest.js';
import { ChristmasDecorations } from './world/ChristmasDecorations.js';
import { BUILDINGS, BIG_TREE, FIRE_PLAZA, RINK } from './world/layout.js';
import { radialGlow } from './utils/textures.js';
import { MainSkater } from './character/MainSkater.js';
import { SkaterController } from './character/SkaterController.js';
import { createNpcSkaters } from './character/NpcSkaters.js';
import { IceFX } from './systems/IceFX.js';
import { CollisionSystem } from './systems/CollisionSystem.js';
import { InteractionManager } from './systems/InteractionManager.js';
import { FootprintSystem } from './systems/FootprintSystem.js';
import { WishSparkles } from './systems/WishSparkles.js';
import { CinematicDirector } from './systems/CinematicDirector.js';
import { WalkingController } from './gameplay/WalkingController.js';
import { GameplayModeManager } from './gameplay/GameplayModeManager.js';
import { ShopInteriorManager } from './interiors/ShopInteriorManager.js';
import { QuickTravel } from './gameplay/QuickTravel.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { Sparkles } from './systems/Sparkles.js';
import { buildOpening } from './cinematics/OpeningFilm.js';
import { buildShowcase } from './cinematics/ShowcaseFilm.js';
import { applyQuality, savedQuality } from './systems/QualitySettings.js';
import { skateEvents } from './systems/SkateEvents.js';

export class ChristmasVillage {
  constructor(container, { onProgress = () => {}, ui = null } = {}) {
    this.container = container;
    this.onProgress = onProgress;
    this.ui = ui; // prompts, toasts and hints (see main.js)
    this.clock = new THREE.Clock(false);
    this.elapsed = 0;
  }

  async init() {
    const step = async (label, pct, fn) => {
      this.onProgress(label, pct);
      // yield so the loading label can paint; timers (unlike rAF) also run in background tabs
      await new Promise((r) => setTimeout(r, 16));
      return fn();
    };

    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.3, 3000);
    // layer 1: things the main view shows but the ice reflection skips (snowfall, ice spray, blade
    // trails), which keeps the reflection pass cheaper
    camera.layers.enable(1);
    this.camera = camera;

    const ctx = {
      renderer,
      scene,
      camera,
      time: { value: 0 },
      heightAt: () => 0,
      blockers: [
        { x: 0, z: 0, r: 22 },
        { x: BIG_TREE.x, z: BIG_TREE.z, r: BIG_TREE.radius + 2 },
        { x: FIRE_PLAZA.x, z: FIRE_PLAZA.z, r: FIRE_PLAZA.radius + 2 },
        ...BUILDINGS.map((b) => ({ x: b.x, z: b.z, r: b.type === 'stall' ? 5 : 8.5 })),
      ],
    };
    this.ctx = ctx;
    this.events = skateEvents; // sound hooks for Stage 07

    await step('Mixing materials', 5, () => {
      ctx.materials = createMaterials();
      this.lighting = new LightingSystem(ctx);
      ctx.lighting = this.lighting;
      ctx.fairy = new FairyLights(ctx);
      ctx.pools = new LightPools(ctx);
      ctx.particles = new Particles(ctx);
    });
    await step('Shaping the valley', 15, () => {
      this.terrain = new Terrain(ctx);
      this.decorations = new ChristmasDecorations(ctx);
    });
    await step('Freezing the rink', 30, () => {
      this.rink = new IceRink(ctx);
    });
    await step('Raising the chalets', 45, () => {
      this.buildings = new VillageBuildings(ctx);
      // the toboggan run on the hillside behind the café (its shape is already in the terrain)
      this.sledHill = new SleddingHill(ctx);
      ctx.sledHill = this.sledHill;
    });
    await step('Lighting the fire', 60, () => {
      this.fireplace = new Fireplace(ctx);
    });
    await step('Growing the forest', 70, () => {
      this.forest = new ChristmasForest(ctx);
    });
    await step('Hanging the decorations', 82, () => {
      this.decorations.build();
      this.decorations.finalize();
      ctx.fairy.build();
      ctx.pools.build(radialGlow('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 256));
      ctx.particles.build();
    });
    await step('Letting it snow', 90, () => {
      this.snow = new SnowfallSystem(ctx);
      this.snow.group.traverse((o) => o.layers.set(1));
      this.cameraController = new CameraController(camera, renderer.domElement);
      this.post = new PostProcessing(renderer, scene, camera);
      this.onResize();
    });
    await step('Lacing up the skates', 93, async () => {
      // The village still runs without her if the GLB is missing or not rigged.
      try {
        this.skater = await new MainSkater(ctx).load();
        this.skaterController = new SkaterController(this.skater);
        this.skaterController.placeAtStart();
        this.skater.update(0, camera);
        this.cameraController.setSubject(this.skater);
      } catch (err) {
        console.warn('[Frost & Fable] main skater not loaded:', err.message);
        this.skater = null;
      }
    });
    await step('Inviting the other skaters', 95, async () => {
      this.npcs = [];
      if (!this.skater) return; // they are clones of her: no main skater, no friends
      try {
        this.npcs = await createNpcSkaters(ctx);
      } catch (err) {
        console.warn('[Frost & Fable] secondary skaters not loaded:', err.message);
      }
      // everyone on the ice, for avoidance and collisions
      this.skaters = [this.skater, ...this.npcs.map((n) => n.skater)];
      this.skaterController.others = this.skaters;
      this.fx = new IceFX(ctx, this.skaters);
      this.cameraController.setObstacles(this.collectObstacles());
    });
    await step('Mapping the paths', 95.5, () => {
      if (!this.skater) return;
      // the walkable village, from one render from above (see CollisionSystem)
      const skaterRoots = new Set(this.skaters.map((s) => s.root));
      const skip = (o) => skaterRoots.has(o) || o.name === 'Ice' || o.name === 'IceSpray' || o.name === 'SkateTrails' || o.name === 'SkaterShadow' || o.name === 'SnowfallSystem';
      // trees take part as simple cylinders (their trunks and low branches), not as LOD meshes
      this.forest?.lod.beginCollision();
      this.decorations?.beginCollision();
      this.collision = new CollisionSystem(ctx).build(scene, skip);
      this.forest?.lod.endCollision();
      this.decorations?.endCollision();
      this.cameraController.setCollision(this.collision);
      this.footprints = new FootprintSystem(ctx, this.collision, this.fx);
      this.wish = new WishSparkles(ctx, { x: BIG_TREE.x, z: BIG_TREE.z, height: BIG_TREE.height, radius: BIG_TREE.radius });
      this.interactions = new InteractionManager();
      this.walking = new WalkingController(this.skater, this.collision, this.skaterController.input);
      this.director = new CinematicDirector(this.cameraController, {
        collisionAt: (p) => {
          const inside = this.shopInteriors && Object.values(this.shopInteriors.shops).find((s) => s.collision?.contains(p, 0.1));
          return inside ? inside.collision : this.collision;
        },
        finale: () => this.modes.finalePose(),
        onEnd: () => this.modes.endCinematic(),
      });
      this.modes = new GameplayModeManager({
        ctx,
        skater: this.skater,
        skating: this.skaterController,
        walking: this.walking,
        collision: this.collision,
        cameras: this.cameraController,
        interactions: this.interactions,
        wish: this.wish,
        director: this.director,
        ui: this.ui,
      });
      this.modes.director = this.director;
      // the three shop interiors (built lazily as she approaches each door)
      this.shopInteriors = new ShopInteriorManager({
        ctx,
        buildings: this.buildings.byId,
        modes: this.modes,
        walking: this.walking,
        village: this.collision,
        cameras: this.cameraController,
        interactions: this.interactions,
        footprints: this.footprints,
        snow: this.snow,
        ui: this.ui,
      });
      // destinations: quick (fade) or scenic (flight over the village) travel
      // sound: starts on the first key press or click (browser autoplay rules)
      this.audio = new AudioEngine(this);
      this.sparkles = new Sparkles(ctx);
      this.travel = new QuickTravel({ modes: this.modes, shops: this.shopInteriors, cameras: this.cameraController, collision: this.collision, ui: this.ui });
      // the ride down the Sledding Hill (E beside the sled at the top)
      if (this.sledHill) {
        this.sledRide = new SledRide({ modes: this.modes, hill: this.sledHill, fx: this.fx, cameras: this.cameraController, ui: this.ui });
        this.modes.sledRide = this.sledRide;
      }
    });
    // what the ice reflection leaves out (nothing that could show in it; see IceRink)
    if (this.rink) {
      const skipStatic = [];
      scene.traverse((o) => {
        if (o.name === 'Ground' || o.name === 'ChimneySmoke' || o.name === 'Embers' || o.name === 'SkateTrails' || /^Conifer-/.test(o.name)) skipStatic.push(o);
      });
      const shops = this.shopInteriors;
      this.rink.reflectionSkip = () => {
        const list = skipStatic.slice();
        for (const s of Object.values(shops?.shops ?? {})) if (s.interior) list.push(s.interior.group);
        return list;
      };
    }
    applyQuality(this, savedQuality());
    await step('Warming up', 96, () => {
      // compile shaders and render the shadow map once before showing anything
      renderer.compile(scene, camera);
      this.post.render(0);
    });

    window.addEventListener('resize', () => this.onResize());
    this.stats = this.collectStats();
    return this;
  }

  // Boxes around the tall things near the rink (lamp posts, the entrance arch, trees, buildings)
  // for the follow camera to stay in front of. Low things (boards, benches) don't block the view.
  collectObstacles() {
    const boxes = [];
    const skaterRoots = new Set(this.skaters.map((s) => s.root));
    const box = new THREE.Box3();
    const m = new THREE.Matrix4();
    const keep = (b) => {
      const size = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      if (size.y < 1.4 || Math.max(size.x, size.z) > 16 || Math.hypot(c.x, c.z) > 32) return;
      boxes.push(b.clone());
    };
    this.scene.updateMatrixWorld(true);
    this.scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.name === 'Ice' || !o.visible || o.name.startsWith('Conifer')) return;
      for (let p = o; p; p = p.parent) if (skaterRoots.has(p)) return;
      const g = o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      if (o.isInstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          keep(box.copy(g.boundingBox).applyMatrix4(m.premultiply(o.matrixWorld)));
        }
      } else keep(box.copy(g.boundingBox).applyMatrix4(o.matrixWorld));
    });
    // the trees near the middle, as boxes around their crowns
    for (const t of this.forest?.lod.trees ?? []) {
      if (t.h < 1.4) continue;
      keep(new THREE.Box3(new THREE.Vector3(t.x - t.r, t.y, t.z - t.r), new THREE.Vector3(t.x + t.r, t.y + t.h, t.z + t.r)));
    }
    return boxes;
  }

  collectStats() {
    let meshes = 0;
    let instances = 0;
    this.scene.traverse((o) => {
      if (o.isInstancedMesh) instances += o.count;
      else if (o.isMesh) meshes++;
    });
    return {
      meshes,
      instances,
      lights: this.lighting.points.length,
      bulbs: this.ctx.fairy.bulbs.length,
      skater: this.skater?.info ?? null,
      npcs: this.npcs?.map((n) => n.skater.info) ?? [],
      cameraObstacles: this.cameraController.obstacles.length,
      collision: this.collision?.stats() ?? null,
      zones: this.interactions?.zones.map((z) => ({ id: z.id, kind: z.kind, x: +z.x.toFixed(1), z: +z.z.toFixed(1), action: !!z.action, upcoming: !!z.data?.upcoming })) ?? [],
    };
  }

  /** 'high', 'balanced' or 'performance' (see QualitySettings). */
  setQuality(name) {
    return applyQuality(this, name);
  }

  /** 'landscape' (fills the window) or 'portrait' (a centred 9:16 frame for Reels, TikTok, Shorts). */
  setFrame(mode) {
    this.frameMode = mode;
    document.body.classList.toggle('portrait-frame', mode === 'portrait');
    if (this.director) this.director.portrait = mode === 'portrait';
    this.onResize();
  }

  onResize() {
    let w = window.innerWidth;
    const h = window.innerHeight;
    const el = this.renderer.domElement;
    if (this.frameMode === 'portrait') {
      w = Math.min(w, Math.round((h * 9) / 16));
      el.style.left = `${Math.round((window.innerWidth - w) / 2)}px`;
    } else el.style.left = '0px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h);
    const ph = h * this.renderer.getPixelRatio();
    this.rink?.setReflectionScale(this.reflectScale ?? 0.5, w * this.renderer.getPixelRatio(), ph);
    this.snow?.setViewportHeight(ph);
    this.ctx.particles.setViewportHeight(ph);
  }

  // --- films -----------------------------------------------------------------------------------------
  /** The opening film, or the Showcase (the 60 s film cut to the music, looping, interface hidden). */
  playFilm(kind = 'opening') {
    if (!this.modes || !this.director) {
      this.cameraController.playIntro();
      return;
    }
    if (this.travel?.busy) return;
    if (this.director.playing) this.director.stop(true);
    this.sledRide?.cancel(); // off the sled: the film places her itself
    this.modes.view = 'cinematic';
    this.ui?.view?.('cinematic', this.modes.state);
    this.film = kind;
    if (this.shopInteriors) this.shopInteriors.collectibles.suspended = true;
    this.setFrame(this.framePref ?? 'landscape');
    this.director.play(kind === 'showcase' ? buildShowcase(this) : buildOpening(this));
    this.ui?.film?.(kind, true);
  }

  onFilmEnd(kind) {
    this.film = null;
    if (this.shopInteriors) this.shopInteriors.collectibles.suspended = false;
    this.ui?.film?.(kind, false);
    this.modes.view = null;
    this.cameraController.mode = 'cinematic';
    this.modes.setView('overview');
    if (this.frameMode === 'portrait') this.setFrame('landscape');
  }

  start() {
    this.clock.start();
    // the opening film plays once on arrival (Esc, Enter or Space skips; any other key turns sound on)
    if (this.modes && this.director) this.playFilm('opening');
    else this.cameraController.playIntro();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  /**
   * Adaptive quality: when frames stay slow (under 25 fps for three seconds) the render resolution
   * steps down by a quarter, never below 1:1; when they stay quick (over 50 fps for eight seconds)
   * it steps back up to the screen's own (capped at 1.5). At 1:1 already it changes nothing.
   */
  adaptQuality(raw) {
    const q = (this.quality ??= { ema: 1 / 60, slow: 0, quick: 0, max: Math.min(window.devicePixelRatio, 1.5) }); // (the ceiling comes from the quality preset)
    q.ema += (raw - q.ema) * 0.05;
    q.slow = q.ema > 1 / 25 ? q.slow + raw : 0;
    q.quick = q.ema < 1 / 50 ? q.quick + raw : 0;
    const pr = this.renderer.getPixelRatio();
    let next = pr;
    if (q.slow > 3 && pr > 1) next = Math.max(1, pr - 0.25);
    else if (q.quick > 8 && pr < q.max) next = Math.min(q.max, pr + 0.25);
    if (next !== pr) {
      q.slow = q.quick = 0;
      this.renderer.setPixelRatio(next);
      this.onResize();
    }
  }

  frame() {
    const raw = this.clock.getDelta();
    const dt = Math.min(raw, 0.05);
    this.adaptQuality(Math.min(raw, 0.5));
    this.elapsed += dt;
    const t = this.elapsed;
    this.ctx.time.value = t;
    // lights from outside faded while the camera is in a shop: undo last frame's fade first
    this.shopInteriors?.lighting.restore();
    if (this.modes) this.modes.update(dt);
    else this.skaterController?.update(dt, this.camera);
    if (this.npcs) for (const npc of this.npcs) npc.update(dt, this.skaters);
    this.fx?.update(dt, t, this.camera);
    this.footprints?.update(dt, t);
    this.wish?.update(dt, this.camera, this.renderer);
    this.director?.update(dt);
    // the cinematic grade (a touch more contrast and vignette) whenever a film or the tour is running
    this.post?.setCinematic(!!this.director?.playing);
    this.post?.setFade(1 - (this.director?.playing ? this.director.dip : 0));
    this.travel?.update(dt);
    this.audio?.update(dt, this.camera);
    this.sparkles?.update(dt, this.camera, this.renderer);
    this.cameraController.update(dt);
    // after the camera moves: which building's inside or outside to draw
    this.shopInteriors?.update(dt, t, this.camera, this.renderer);
    // indoors, the moon's shadows (cast over the whole village) only show through the windows and
    // nothing out there moves enough to matter: keep the last shadow map instead of re-rendering it
    const moon = this.lighting?.moon;
    if (moon) {
      const inside = !!this.shopInteriors?.cameraInside;
      if (moon.shadow.autoUpdate === inside) {
        moon.shadow.autoUpdate = !inside;
        if (!inside) moon.shadow.needsUpdate = true;
      }
    }
    this.lighting.update(dt, t);
    this.ctx.fairy.update(dt, t);
    this.rink.update(dt, t);
    this.fireplace.update(dt, t, this.camera);
    this.decorations.update(dt, t);
    this.snow.update(dt, t, this.camera, this.cameraController.target);
    this.forest?.update(this.camera); // which trees are drawn in full, light, or as impostors
    this.ctx.particles.update(dt, t, this.snow.wind);
    // (and faded again, now that everything else has set its lights for this frame)
    this.shopInteriors?.lighting.dim();
    this.post.render(t);
  }
}
