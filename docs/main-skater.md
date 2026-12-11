# Main skater

## The asset

- **File:** `public/assets/characters/main-skater.glb`, 2.4 MB, loaded by `src/character/MainSkater.js`.
- **Source:** your A-pose picture (`reference/skater-front-apose.png`) was turned into a model with Tripo 3.1 ("detailed" quality) on the Fil canvas "Frost & Fable · Main Skater". Meshy was unavailable at the time.
  - The raw output was 1.4M triangles with three 4096² textures and no rig or animation.
- **Prepared in Blender 4.5** with `tools/blender/prep_skater.py`:
  - turned to face +Z in three.js and scaled to 1.55 m, blade edges at y = 0
  - decimated to 50k triangles
  - textures reduced to WebP: colour and normal 2048², ORM 1024²
  - skinned with automatic weights, at most 4 bones per vertex
- **Skeleton:** 21 bones with Mixamo-style names (`Hips`, `Spine`, `Spine1`, `Neck`, `Head`, `Left/RightShoulder`, `…Arm`, `…ForeArm`, `…Hand`, `…UpLeg`, `…Leg`, `…Foot`), plus `Ponytail` and `Ponytail1`.

Rebuild it from the raw Tripo GLB:

```bash
~/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/prep_skater.py -- tripo-raw.glb public/assets/characters/main-skater.glb
```

Other scripts in `tools/blender/`:
- `inspect_glb.py` prints a GLB's size, materials, textures, bones and clips.
- `render_views.py` renders turnarounds.
- `pose_test.py` poses the rig to check the skin weights.

## Animation states

`SkaterAnimator` has ten states:
- **Loops:** `idle`, `skate`, `glide`, `turnLeft`, `turnRight`, `spin` and `backward`.
- **One-shots:** `brake`, `jump` and `land` play once and hold their last pose.

Each state plays a clip from the GLBs when one matches its name (see `ALIASES`). Otherwise it falls back to the authored stand-ins in `src/character/SkaterClips.js`. In the console, `village.skater.info.clipSources` shows which source each state uses.

### Blender skating clips (Stage 04)

`tools/blender/skate_clips.py` builds the clips in headless Blender on the rig from `main-skater.glb`. It exports them as `public/assets/characters/main-skater-anims.glb` (0.9 MB): the armature and its actions only, with no mesh or materials. The character file is never rewritten. To rebuild:

```bash
~/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/skate_clips.py -- public/assets/characters/main-skater.glb public/assets/characters/main-skater-anims.glb --variants src/character/variants.js --sheet /tmp/skate-sheet
```

- **Legs use IK.** Each foot has a target that gives the ankle position and blade orientation, and each knee has a pole. A planted blade stays where it is set on the ice, and the knee bends to suit.
- **Other bones are posed in character axes.** The upper body, hips and ponytail use the same convention as `SkaterClips.js`.
- **Every frame is read back as plain bone rotations.** The IK targets are then deleted, so the GLB holds ordinary rotation tracks on the original 21 bones. The rest pose survives the Blender round trip within 0.000006.
- **The loader checks the rig.** If the clips were made for a different rig, it falls back to the stand-ins. It keeps only rotation tracks plus the hips' position, because scale tracks would undo the hidden ponytail on two variants.
- **The clips:**
  - `Idle` (4 s), plus `Idle_<variant>` for each secondary skater's personal stance
  - `Skate` (1.2 s): two strides. Each leg pushes out and back on its inside edge, lifts, swings back under the hip and glides. The weight shifts over the gliding leg, and the arms swing opposite the pushing leg.
  - `Glide` (3 s)
  - `TurnLeft` / `TurnRight` (2 s): leans into the curve on the blade edges
  - `Brake` (1.1 s): a hockey stop
  - `Spin` (0.8 s per turn): a scratch spin on the left blade
  - `BackwardSkate` (1.4 s): C-cuts
  - `Jump` (0.9 s): crouch, take-off at 0.3 s, tuck
  - `Land` (0.6 s): absorbs the landing and ends in the glide pose
- **All loops stay in place.** The physics moves the character, and `MainSkater.update` keeps the lowest blade on the ice, or `air` metres above it during a jump.

To change a move, edit its pose function in the script, re-run it, and check the contact sheet (`--sheet`).

## Playing (Stage 04)

Controls are relative to her, so they work the same in every camera view:

| Key | Action |
|---|---|
| W / Up | Skate forward |
| S / Down | Brake (hockey stop), then skate backward |
| A / Left, D / Right | Turn |
| Shift | Faster |
| Space | Small jump |
| R | Spin |
| V | Cycles the camera through Village, Rink and Skater |

**Physics** (`src/character/SkaterController.js`, tuning in `SKATING`):
- **Speed:** velocity and momentum. Strides push in time with the Skate clip, strongest mid-push. Top speed is 4.6 m/s, or 6.8 with Shift.
- **Gliding:** low blade friction plus a little drag, so she coasts for several seconds.
- **Edge grip:** turns sideways drift into her new heading.
- **Turning:** the radius grows with speed (1.5 m plus 0.55 m per m/s), with slow step-turns when nearly still.
- **Hockey stop:** decelerates at 6.5 m/s², and holding S then skates backward.
- **Jump:** about 0.43 m high and 0.6 s in the air. The jump keeps its momentum and the landing costs a little speed.
- **Spin:** bleeds off momentum. W or S ends it early.
- **Boards:** remove only the speed going into them, so she slides along.
- **Collisions:** keep at least 0.84 m between bodies.
- **Animation:** the clip follows what she is actually doing. Stride rate follows speed.

**NPCs** (`src/character/NpcSkaters.js`):
- Each skates its own route at its own pace, with strides, glides, leans in bends, stops, personal idles and spins.
- Predictive avoidance looks 2.5 s ahead using everyone's velocity. If someone will pass within 2.1 m, the NPC eases off and swings up to 2.2 m wide. It never comes closer than 1 m.

**Ice effects** (`src/systems/IceFX.js`):
- **Sprays** come from each blade's real skid, the speed across its length. Pushes throw small sprays and sharp turns throw a spray from the outside blade. A hockey stop throws a fan of ice ahead plus dust, and landings throw a ring.
- **Trails** follow the actual blade positions. They are stronger when cornering or braking and fade within 6.5 s.
- **Cost:** one pooled Points draw (1,200 particles) and one trail mesh (2,600 segments, ring buffer). Both are on layer 1, so the ice reflection skips them, as it skips the snowfall.

**Ice** (`src/world/IceRink.js`):
- **Reflection:** rougher, softer reflections (a 9-tap blur scaled by surface roughness), with bright points compressed so fairy lights glint instead of glaring.
- **Surface:** uneven resurfacing, three directions of micro scratches, blue/cyan drift, and trapped air a few centimetres down with parallax.
- **Cost:** the reflection renders at half resolution with no MSAA, and the surface noise is baked once into a 256² tiling texture (`iceNoiseTexture`). The shader samples it instead of computing noise per pixel.

**Camera** (`src/systems/CameraController.js`):
- **Follow view:** damped, pulls back up to 2.2 m with speed, leads a little ahead and into turns, and swings behind her when she moves and you let go. When she skates backward it moves in front of her.
- **Obstacles:** keeps in front of lamp posts, the arch and buildings.
- **Distance:** scroll changes the distance.
- **Rink view:** uses a 30° lens. Mode changes ease the lens too.

**Sound hooks** (`src/systems/SkateEvents.js`, `village.events`): `push-off`, `blade-slide`, `ice-scrape`, `jump-takeoff`, `jump-land` and `spin-start` fire with skater, position and strength. Nothing plays yet; sound design is Stage 07.

## Secondary skaters (Stage 03)

Three NPC skaters share the main skater's asset: Winter Girl, Christmas Boy and Pink Skater.

- **Cloning:** `MainSkater` with `{ variant }` makes a `SkeletonUtils.clone` of an untouched copy of the GLB scene. Each clone has its own bones, mixer and material.
- **Shared:** the 50k-triangle geometry, the normal and ORM textures, and the authored clips are shared. The GLB is downloaded and parsed once.
- **Outfits:** each variant has one colour texture in `public/assets/characters/outfits/` (about 200–240 KB WebP).
  - The textures are baked from the main texture by `tools/outfits/bake.html`.
  - The bake labels every texel with the body part its bone drives and classifies its colour. It then recolours by the rules in `src/character/variants.js`, keeping the shading.
  - To re-bake after changing colours, start the dev server and run `node tools/outfits/bake.mjs` (needs `puppeteer-core` and Chrome).
- **Accessories:** `src/character/accessories.js` holds earmuffs, a scarf, a beanie with pompom, and pigtails.
  - They are sized from the measured head, neck and chest, and parented to bones.
  - The Christmas Boy and Pink Skater fold the ponytail away by scaling its bone to zero.
- **Idle poses:** each NPC has its own idle (`variant.idle`, baked by `idleClip`).
- **Behaviour:** `src/character/NpcSkaters.js`.
  - Each NPC has its own closed route (`NPC_PLANS`) with its own speed, direction and rest rhythm.
  - Each cycles through push (skate), glide, and a lean on tight bends (turn clips), and sometimes a hockey stop, idle and spin.
  - The routes don't cross and stay at least 1.7 m from the boards and 4.5 m from the main skater's start spot.
  - Avoidance slows an NPC behind anyone ahead, swings it wide, and never lets two skaters come closer than 0.95 m. This matters once the main skater moves.
- **Camera:** the **Rink** view frames the whole ice.

### Limits of the shared geometry

Every variant has the main skater's body and face. Only colours and add-on pieces change.

- The helmet is part of the mesh, so on the others it is recoloured as hair. It still has a helmet's shape and shine.
- Truly different hairstyles or a boy's build would need their own models. One route is a Tripo model per character on the Fil canvas, run through the same `prep_skater.py` rig, so the same clips still drive them.
