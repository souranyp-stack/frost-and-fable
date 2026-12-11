# Stage 10: the Sledding Hill

A toboggan run on the forested hillside behind the café, and a sled ride down it. Everything that was there before (the village, the rink, the shops, travel, the films and sound) works as it did, apart from the few shared changes listed under section 5.

**Screenshots** are in `screenshots/stage-10/`. Each was taken in muted headless Chrome at 1920 × 1080:

| File | What it shows |
|---|---|
| `01-overview.jpg` | The village overview; the lit run climbs the hill behind the café |
| `02-arrival-start.jpg` | Arriving by Destinations: under the Start pavilion, the red sled waiting |
| `03-seated-ready.jpg` | Seated at the top, heels on the front bar, hands on the rope |
| `04-push-off.jpg` | Pushing off with her hands in the snow |
| `05-chase.jpg` | The chase camera mid-run, at about 27 km/h, with the runner spray |
| `06-outrun-swing.jpg` | The camera swinging round to her front as the slope ends |
| `07-cheer.jpg` | Stopped in the outrun, arms up, the Finish arch behind |
| `08-entrance-arches.jpg` | The bottom of the run from the village side: the Sledding Hill and Finish arches |
| `09-boots-close-up.jpg` | Her winter boots: seated on the sled (soles to the camera), and standing, side on and from behind |

## 1. The run

The run's shape lives in `src/world/sled/SledRun.js` as plain functions of `s` (metres down the run) and `d` (metres across it), so the ground, the forest, the walkable map, the scenery and the ride all agree.

- **Where:** from the hilltop north-west of the café down to the edge of the clearing, 64.5 m long and 10.3 m high.
- **Shape:** a gentle S-bend, left then right, tightest at about 18 m radius. The start pavilion and the outrun stay straight.
- **Profile:** a 5.5 m flat start, steepening to about 21° a third of the way down, then easing into a flat outrun.
- **Across:**
  - a groomed bed 5.2 m wide, slightly dished so the sled keeps to the middle;
  - soft moguls on the slope for the sled to bob over;
  - rounded snowbanks either side (2 m wide, 0.62 m high);
  - the hillside blending back in beyond the banks.
- **The forest** is cleared to 12.5 m either side and thins out to 20 m, close enough to hem the run in without reaching the fences, lamps or footpath. A fixed hash decides which trees go, so the rest of the forest is untouched.

## 2. The scenery (`SleddingHill.js`)

- **Start pavilion:** a covered timber shelter under a heavy snow roof, with the "Start" board, a wreath with warm bulbs in the gable, fairy lights on the eaves and lanterns. The sled waits under it.
- **Down the run:**
  - split-rail fences with snow on the rails and warm fairy lights;
  - lamps every 7 m on alternating sides, each pooling its light on the slope (softer on the back of each bank, where from the run it would show only as a thin warm strip along the fence);
  - sled tracks in the groomed bed.
- **Finish arch** over the start of the outrun, with a fir garland, red bows and a lit board.
- **Sledding Hill arch** where the path from the village arrives, with a rounded board, a roll of snow along its top, a garland and bows.
- **Props:** parked sleds (red, green and blue), benches, and decorated firs at the top and by the arches. The parked sleds are solid: each carries an unseen block on a layer only the collision map draws, so she walks round them.
- **Beside the start:** the open snow on the footpath's side has a lamp with its pool of light, two decorated firs and two of the parked sleds, and a snowman stands up behind the top with a second lamp, looking down the run. They are what you see behind her as she waits on the sled.
- **Glints in the snow:** 14,000 tiny points on and beside the run, each catching the light for a moment now and then. Their twinkle follows the camera's position as well as the time, so moving past the snow sets them sparkling. They are brighter than the snow (the scene is HDR), so the bloom gives each a small halo, and they fade out by 25 m.

## 3. The ride (`src/gameplay/SledRide.js`)

At the top, E ("Ride the sled") starts it. The phases run in this order:

1. **Approach.** She walks to the sled's left side.
2. **Mount.** She steps over, sits down and takes the rope; the camera swings round to her front.
3. **Ready.** A breath at the top ("Hold on tight!").
4. **Push.** A few strokes with both hands until the slope takes the sled. Each surge throws a little burst of snow from the back of the runners.
5. **Ride.**
   - **Forces:** gravity along the slope, runner friction and air drag.
   - **A and D** steer and lean her into the turn; **S** digs her heels in.
   - **Bends:** the sled drifts to the outside of each bend (more the faster it goes) and she leans into it, so the banks carry her round.
   - **Feel:** the moguls rock the sled and her with it, and the banks knock it back with a little camera shake.
   - **Spray:** a tight plume of fine snow comes off the back of the runners, drawn as short motion-blur streaks, with the odd heavier clump and a low mist left in her wake at speed.
   - **Speed:** about 29 km/h at the top.
6. **Outrun.** The run flattens and she glides on, then brakes with her heels to stop before the arch.
7. **Cheer.** Arms up ("What a ride!").
8. **Dismount.** She stands and steps off to the right, and the view is hers again, on foot.

The sled waits at the bottom until she has walked away and it is out of sight. Then it is back under the pavilion for the next ride.

**Camera:**
- **Third person:** an orbit round her, eased by its angle, distance and height rather than by position, so it never passes through her.
  - Ahead of her and to her right while she gets on, close and low, so she fills the frame and the snowman, lamps and firs beside the start are behind her.
  - Round her right side as she pushes off, keeping inside the pavilion's posts while it is under the roof, and looking at her rather than down the run until it is behind her.
  - Behind and a little to the side down the slope.
  - Round to her front for the stop.
- **First person:** also works mid-ride, from her eyes.
- **Other views:** asking for Village, Rink or Cinematic during the ride shows "After the ride".
- **Ending early:** travelling elsewhere or starting a film ends the ride cleanly.

**Her pose on the sled** (`SLED_POSE` in `SkaterClips.js`):
- She sits upright with her legs stretched forward along the slats.
- Her boots are tipped forward with the heels on the front bar, and her hands are up on the rope.
- Her legs are short for her boots, so she sits well forward on the deck (`SLED.seatZ`) to reach the bar. The angles were found by measuring her joints against the sled.
- The rope is tied round the bar's ends outside the curls. Her hands rest on her shins just behind her ankles, so a straight rope would run through her boots: it bows out round each ankle to her glove instead, and straightens when she pushes off, brakes hard or lets go.

**Travel:** Destinations has an eighth place, **Sledding Hill** (key 8). It sets her down at the top beside the pavilion, facing down the run.

## 4. How it was refined

The look was refined by hand in five rounds of "dream loop" judging. Each round captured the same fixed shots, and a fresh, independent reviewer scored them against the reference image (composition, lighting, materials and details, out of 10). Each round's main issues were then fixed.

| Round | Score | Main fixes after it |
|---|---|---|
| 1 | 5.0 | Spray and puffs; lamp light pools; garland, bows and the pavilion wreath; boots inside the runners' curls; Finish board framing |
| 2 | 5.3 | Her seated pose (heels on the bar, not hanging in the curls); skate blades gone from her boots; dunes taken out of the banks; long shadows from the arch tops; brighter fence lights; sign lettering and the snow on the rounded board |
| 3 | 6.1 | A straighter-legged pose; the rope moved clear of her boots; a soft contact shadow under every sled; warm sign lettering; the push-off; the stars sitting on the hill's tree tops |
| 4 | 6.2 | The S-bend and the forest closer in (both before this round); the ready camera turned to her right, with a snowman, lamps and firs behind her; the parked sleds moved from behind her head; glints in the snow; a tighter, finer spray; soft chimney smoke. Since then: the boots' heel fleck gone, the parked sleds solid, and the push camera kept clear of the pavilion's posts |
| 5 | 6.2 | The rope showing (it ran hidden behind her boots); the light pools held closer to the snow, so no tan band along the fence or notches at the banks' feet; the blue sled moved off a 20° slope it stood tipped on; the mist left in her wake instead of over her back; a closer, lower camera at the top |

The last two rounds both scored 6.2, so the loop stopped there. Most of what the reviewer still marks down comes from things this stage doesn't own: her face and suit (the character model), the shared lamps and the village overview (see Known limits).

## 5. Shared changes

- **Her winter boots** (`MainSkater.prepareBoots`):
  - **What was wrong:** the skates' blades and holders showed under her boots whenever she walked. On the sled they were obvious.
  - **The cut:** the blade line moved from 6.6 cm to 8 cm, where the boot actually begins. The boot's own copy of the mesh lifts the last straddling triangles into the sole.
  - **The sole:** a rounded rubber sole, measured from whichever foot is nearer and fitted along the boot's own length (her feet are toed out about 8°). Its top rises toward the heel, a wedge that fills the gap under the raised heel where the holder's rear post showed.
  - **The heel's skinning:** part of each heel follows the shin bone, so on the sled, with her ankles bent, the post swung out of the sole. In the boots' own skin weights, everything below 13 cm belongs to the foot, blending back to the model's weights by 16 cm.
  - **Checked:** walking, skating and the shops behave as before (see Tests).
- **Particles** (`IceFX`):
  - particles fade out close to the lens, so spray never fills the screen as soft discs;
  - `spawn()` takes an optional `stretch` (seconds): the particle is drawn as a short streak along its motion relative to the camera. The default, 0, is the old round sprite, so the rink's ice spray is unchanged.
- **Collision** (`CollisionSystem`): the walkable map now spans 240 m (it was 180), so it covers the top of the run.
- **Decorations** (`ChristmasDecorations`):
  - `addSmallTree` has a `snug` option that puts the lights up to the tip and the star on it. Only the hill's trees use it; the village's trees are unchanged.
  - `snowman()` builds one snowman. The village's five snowmen are built by it exactly as before, and the hill borrows one.
- **Chimney smoke** (`Particles`): each puff is now a soft blob rather than a disc with a rim, so a column of puffs reads as smoke instead of a stack of circles when it is large on screen (from a rooftop, say). Puffs also fade out in the last few metres before the camera.
- **Animator:** new states `sled`, `sledPush`, `sledBrake` and `sledCheer`.

## Tests

`tools/qa/regression.js` has a new `sled` part:
- arrival by travel;
- the ride from start to finish (every phase, top speed, where it stops, the state afterwards);
- the sled going home after she walks away;
- a ride cut short by travel;
- a first-person ride.

The full suite passes: sled, travel (all eight destinations), walk, skate, views and the three shops.

## Known limits

- **No grin.** Her face is a texture with no morph targets, so she can't open her mouth to laugh as in the reference.
- **Her hands don't reach the snow.** At the push-off her gloves stop about 25 cm above it: her arms are 33 cm long from shoulders 66 cm up. The snow each stroke throws comes from the runners instead.
- **Light pools over her soles.** The village's warm light pools are flat decals 5 cm above the snow, so in very low close-ups near a lamp the bottom of her soles takes their glow. That is the village's lighting, not new.
- **Not acted on from rounds 4 and 5:**
  - **Her suit:** the reviewer wanted fabric folds and no flame panel. It is the character model's own texture.
  - **Blown-out lanterns:** the lamp heads are the village's shared lamp props.
  - **The village overview:** the judge's fixed overview camera shows the run only as a small lit clearing behind the café. No view in the game uses that camera.
  - **A dark ring on the snow:** seen from the judge's rooftop camera by the entrance, it has been there since the first round and is not under any of the hill's objects.
  - **The two arches in line:** from the chase camera the Finish board stands just in front of the Sledding Hill board further down. Both arches span the same path, so they line up from up the run.
  - **Snow "like plaster" up close:** the snow is the village's own material. The hill adds the glints and the sled tracks.
