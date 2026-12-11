# Stage 09B: fix pass (avatar shape, doors, interior light, props, interior camera)

A targeted quality pass on the existing build. No new features, and nothing was redesigned. The village, gameplay, films and sound are as they were, apart from what is listed here.

**The requested screenshots** are in `screenshots/stage-09b/`. Each was taken in muted headless Chrome at 1920 × 1080:

| File | What it shows |
|---|---|
| `01-entry-outdoor-to-indoor.jpg` | Walking into the café: the doors have swung in and the lit room shows beyond her |
| `02-interior-medium.jpg` | Inside the café, a medium shot: hot chocolate in hand, lit by the pendants you can see |
| `03-avatar-body-before-after.jpg` | Her front before and after; after from behind, standing and in a skating stride |
| `04-door-and-lighting.jpg` | The door from outside, open on its inner hinges; the same doorway from the room |

The other images in that folder are working evidence: Blender pose sheets, before and after sequences for the doors, and close-ups of the props.

## 1. Avatar: pelvis and inner legs

**What was wrong.** Rendering the GLB in Blender with the skating clips showed three separate problems.

- **Cracks.** The mesh had been decimated with its UV seams split, so along every seam the two sides no longer met. That included the zip line down her front, the crotch and the seat. There were 507 slits wider than 0.5 mm, up to 5 mm. In the game, the background showed through them: the "hole" at the bottom of the zip and the white specks on her legs.
- **Skin weights.** The automatic weights treated the two sides of each slit as separate surfaces. They differed side to side, and the left thigh owned twice as many vertices as the right. The lower belly took up to half its weight from the thighs. Whenever her hips bent (skating, walking, sitting), the suit tore open along the zip and crumpled.
- **Shape.** The inner thighs rose to the crotch as two walls about a centimetre apart. That made a slot no light reached, which read as a black, pinched hole.

**What changed.** `tools/blender/fix_skater_pelvis.py` rewrites only the positions, normals and skin weights, in place in the GLB. The skeleton, bind matrices, UVs, textures and animations are byte for byte unchanged, and running the tool on the previous GLB reproduces the committed one exactly.

- **Cracks stitched.** Wherever the stitching would fold a thin triangle, that move is skipped. The result:
  - gaps over 0.5 mm: 507 → 286 (in the pelvis, 17 → 7);
  - triangles turned over: 1 of 50,000 (an unguarded first try turned 518).
- **A soft arch between the thighs.** The inner faces just below the crotch move out by up to 9 mm per side. The move fades to nothing at the crotch, at mid-thigh and toward the outside of the leg.
- **Pelvis re-skinned:**
  - At the front, a groin crease on each side. Below it the thigh owns the skin; above it the pelvis does.
  - The seat keeps its own weights, evened out left to right and smoothed.
  - Every stitched vertex moves with the edge it sits on, so the cracks stay shut in motion.
- **Shader (`CharacterLook`):**
  - A soft bounce light from below (off the ice, the snow or a shop floor) lifts surfaces that face down or inward, between the thighs a little more.
  - The skin is drawn from both sides, so any hairline crack left shows suit colour, not sky.
  - She isn't drawn while the camera is within 0.45 m of her head. That covers first person and the flight into and out of her eye; otherwise the inside of her head showed for a frame or two (found in the normal-browser pass). The flight's frames are clean in and out, including the thin slice of helmet that used to flash as the camera passed through it.

**Checked:**
- In Blender: rest, idle, two skating frames, glide, walk and sit, front and back (`avatar-poses-blender-*.png`).
- In the game: close-ups front, back and in a skating stride.
- The other three skaters share this geometry, so they get the same fix.

**Not fully fixed:**
- **Sitting.** From behind, the seat still squashes into two rounded forms, as it did before. The bench hides it in practice.
- **Remaining cracks.** 279 smaller gaps (0.5 to 5 mm) remain away from the pelvis, mostly round the helmet and the hair. A few show as tiny dark nicks in extreme close-ups.

## 2. Doors and entering a shop

**What was wrong:**
- **No real opening.** Each shop was a solid block with a closed door modelled into its wall.
- **Fake leaves and a card.** Separate leaves sat in front of that door, hinged on the outer face of the wall, and swung 100°, cutting into the wall. When they opened you saw a flat glowing card, not the room.
- **She vanished.** She disappeared behind that card as she walked in.
- **Camera through the wall.** The camera then passed through the wall, and inside it ended pressed against her back.

**What changed:**
- **A real doorway.** The three walk-in shops have a 10 cm wall skin with a real doorway, lined with reveal boards and an oak threshold. Their porch (steps, frame, reveals, canopy) is its own group, drawn from inside as well, so the doorway looks out onto it.
- **The room's walls.** Its wall panels sit 2 cm inside that skin, so the two surfaces never flicker through each other. Its front wall is drawn only from inside.
- **The leaves** (`ShopDoorController`):
  - Built like a joiner's door: stiles and rails, a raised panel, glazing with bars, levers on both faces, hinge knuckles.
  - Hung on the inner corner of the opening, so each swings 100° into the room, clear of the wall.
  - The swing is a damped spring: brisk, a few degrees of overshoot, then settling; shutting, it meets a soft stop.
  - While the room isn't drawn, a warm glow fills the glass.
- **The room shows through the open door.** From outside you look into the lit shop itself.
- **Going in** (`ShopInteriorManager`):
  - She walks up the steps and 3.1 m into the room.
  - The camera rides a rail along the door's axis, through the middle of the opening and under the lintel.
  - Past the leaves it eases slightly aside and up, so the room opens out beyond her.
- **Coming out.** She walks straight to the door (never back into the room first) and on down the steps; the camera follows her out and ends in the open, clear of the porch roof.
- **First person.** The view turns gently to look along the doorway.
- **Café table.** The middle table moved 0.7 m to the right, out of the way in from the door, and its pendant moved with it.

## 3. Interior lighting

**Audit.** I measured, in the page, every light whose reach crosses each room.

| Source | Strength | Problem | Now |
|---|---|---|---|
| Her key light (a spotlight that follows her outdoors) | 38 | Shone on her through the roof: a moving pool of light and hot spots on her face and suit | Faded out indoors |
| Each shop's porch lamp | 30–38 | Lit the room through the front wall | Faded out indoors |
| Plaza lights; a faint cyan rink light (bakery) | 24–48 | Reached in through the walls | Faded out indoors |
| The village's cool sky fill (hemisphere) | 0.82 | An even blue light on every room surface | Indoor materials take a dim warm fill (lamplight off the wood) instead; she blends to it as the camera goes in |
| Café light beside the door | 10 | Hung in the air, 1.5 m from any lamp, right where she stands on coming in | On the pendant over the middle table |
| Gift shop light over the shelves | 9 | Hung in the air, 2.8 m from any lamp | On the right-hand pendant |
| Café fire light, bakery oven light | 11–13 | Sat out in the room, where she stands to warm up or peek in, and blew her out | In the firebox and the oven mouth (the oven's glow too) |

- **How the fading works.** Outside lights are faded last thing in each frame and restored first thing in the next, so they still flicker normally. Nothing changes outdoors.
- **What lights each room now:**
  - **Café:** the fire, the pendants over the counter and the middle table, candles.
  - **Gift shop:** the chandelier, the pendants.
  - **Bakery:** the oven, the pendants.
  - **All three:** moonlight through the windows.

**Not changed:** no new shadow-casting lights indoors. Shadows there are her contact shadow and the moon's, through the windows.

## 4. Flat props replaced with 3D

From a survey of each room, eight views per shop:

- **Stockings** (café mantel, gift shop wall) were flat boxes. Each is now a swept felt stocking with a plush cuff, a contrasting toe and heel, and a loop. The gift shop's hang from its garland.
- **The café's chalkboard menus** were planes set into their backing board, which also flickered. They are now framed slates standing 5 cm off the wall, with a gilt lip, a ledge, chalk and a felt eraser.
- **Board walls, floors and ceilings, and the brick fireplace and oven,** were painted texture only. They now have relief maps made from the same layouts as their colour maps: sunk board seams, a slight cup to each board, recessed mortar joints.
- **Already 3D:** the rest of what the survey covered (jars, bottles, mugs, presents, nutcrackers, teddies, bread baskets, the glass cases, the snow globes). It was left as it was.

## 5. Interior camera

- **Tall furniture blocks the camera.**
  - **Stops it:** trees, shelving, the fireplace and oven chimneys, display cases, counters, the bread rack, the cake stand. The camera stops short of these as it does of walls.
  - **Looked over:** tables and chairs.
- **It never leaves the room.** Backing her into the front wall had taken the camera through it, on 231 of 541 sampled frames in the gift shop.
- **Framing:**
  - 3.8 m and 62° (was 3.5 m and 58°), over her right shoulder.
  - When a wall pulls the camera in, it rises rather than closing on her back.
  - This framing is applied after everything else and undone first thing next frame, so orbiting with the mouse is unaffected.
- **The Showcase's first café shot** had its camera behind the left door leaf, which now really swings into the room. That shot and the next one were moved to look in through the doorway and keep about 2.4 m from her. The opening film's café shots work through the real doorway unchanged.

## Testing

All runs were in muted headless Chrome with `?mute` (audio goes to a media stream nothing plays); see also the normal-browser note below.

| Check | Result |
|---|---|
| Walking into each shop from outside, third person | All three: door opens, she walks through whole, camera through the middle of the doorway, settles inside |
| Entering from the side, at an angle | Gift shop: walks round to the door, enters cleanly |
| First-person entry and exit | Café: the view turns to the doorway; in and out cleanly |
| Exiting back outside | All three: out down the steps; she ends on free ground 1.35–2.7 m from anything |
| Standing at the door | Shut door glows warm through its glass; the room isn't drawn |
| Door pivot and swing | Hinges on the inner corner; leaves clear of wall and frame throughout; spring settles |
| Camera inside, while walking forward, sideways, back and orbiting (541 frames per shop) | 0 frames outside the room or inside anything tall, in all three |
| Hot chocolate after entering | Picked up, attached to her right hand, sipped, put back |
| Sitting and other shop interactions | All 13 interactions in the three shops prompt and run (bench, armchair, fire, presents, globes, ornaments, pastries, gingerbread, oven) |
| Lighting in all three interiors | Every remaining light sits on a visible fixture; no light pool following her; no blown-out skin by the fire or oven |
| Pelvis and inner legs, walking and skating | Clean in close-ups and in all the posed Blender renders |
| Opening film and Showcase door shots | Opening film through the real doorway as before; Showcase inside shots re-placed (above) |
| Console errors | None in any run |
| Full Stage 09 suite (skate, views, hide UI, quality, audio, showcase, walk, wish and fire, mug, shops, travel) | All pass: W moves her 5.0 m with top speed 3.0 m/s; jump 0.40 m; spin; S backward; the other skaters move; all five views and a 128° drag; hide UI; all three quality presets; music and effects as signal, music off and on; Showcase pause, resume, replay, 9:16, loop, Esc; walking and first person; wish and fire; the mug; all 13 shop interactions; all seven destinations on free ground with the camera clear |

**In the normal browser** (the desktop app's own browser: Chromium, GPU, device pixel ratio 2):
- **Sound blocked.** `?mute` sends all audio to a silent stream, and every connection to the speakers was also blocked before the first key press.
- **What was done:** with real key presses and a real click,
  - entered the café (E), watched the doors open and her walk through, and checked the room state;
  - switched to First Person from the view bar, then left by the door (E);
  - entered the bakery (E) and looked inside.
- **Results:**
  - Everything matched the headless runs.
  - No page errors.
  - Inside, the outdoor lights were faded (the key light from 38 to 0.3) and the porch stayed drawn.
- **One bug found, and fixed:** the inside of her head showing during the first-person flight (above).

**Not tested in the normal browser:**
- **Timings and frame rates.** The panel was hidden (the session wasn't open in a window), and a hidden page runs at about 1.5 frames a second.
- **Movement.** Walking and orbiting inside the shops were tested headless only.

**Not tested at all:**
- **Sound.** Nothing was heard, by design: the door, bell and footstep sounds were not listened to.
