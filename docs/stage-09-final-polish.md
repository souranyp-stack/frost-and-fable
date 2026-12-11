# Stage 09: final polish and the Showcase

*(A later fix pass, `stage-09b-fix-pass.md`, cleaned up her pelvis, the shop doors, the interior lights, a few props and the interior camera, and moved two of the Showcase's café shots.)*

Nothing in the environment was redesigned. This stage fixes the hot chocolate, cleans up the characters' materials, builds a 60-second Showcase for social media with a clean recording mode, and makes the village cheaper to render where it was most expensive.

## Hot chocolate (`src/character/MugHold.js`)

- **The mug is attached to her right hand bone**, at a fixed grip, so it goes wherever the hand goes.
- **Her arms are posed by IK on top of whatever clip is playing:**
  - Each frame, a two-bone IK puts the right hand on its grip, and the left hand comes up to the other side of the mug.
  - Standing, both gloves cup the mug. The palms lie flat against its sides, a little round toward the front.
  - The palm positions were measured from the glove mesh, so nothing passes through the china. The handle points away from her, clear of both hands.
- **The sip:** every 7.2 s she lifts the mug to just below her lips, tilts it toward her, pauses, and lowers it. Her head bows a little as it comes up.
- **Walking:** she carries the mug in her right hand at her side. The left arm keeps its walking swing.
- **Picking it up:** the mug glides from the counter into her hands, then rides on the bone.
- **The cocoa:**
  - The cone of cream is replaced by whipped cream piped from a star nozzle: a ridged rope swept in two and a half coils into a soft peak.
  - Mini marshmallows (one pink) are tumbled over it, with a light dusting of cocoa.
  - Steam rises from the cream wherever the mug is.
  - The hero mug is a size up from the shelf mugs, so it reads in her gloves. The floating straw and cane are gone.

## Characters (`src/character/CharacterLook.js`)

The designs, geometry, skeletons and animations are unchanged. No new texture was generated, and no credits were spent.

- **Fabric:**
  - The shimmer on the suit in close-ups came from two sources: the model's own knit normal map at full strength, and the 08F procedural weave.
  - The weave is gone. Each part now keeps its own share of the normal map:

    | Part | Share of the normal map |
    |---|---|
    | Suit | 32% |
    | Gloves | 18% |
    | Skin | 10% |
    | Helmet, eyes, hair | 80% (the helmet stays glossy) |

  - The normal map gets 8× anisotropic filtering.
- **Gloves:** found by their skin weights on the hand bones. They get a soft winter-fabric finish: very matte, almost no sheen, and a faint fuzz where the surface turns away from the eye.
- **Face clean-up,** done as the texture is read, on the head and chin only:
  - Pale flecks and hatching ringed by skin (where the strap's colour bled in) take the skin round them.
  - Grey smudges, and the dull patches beside the strap, are filled from a wider ring of samples.
  - The skin is smoothed with an edge-preserving filter, so the mouth, brows, lashes and eyes are never blurred.
  - **Not fully clean:** a little shading remains under the strap. It shows only in extreme close-ups, which the cameras no longer use.

## The Showcase (`src/cinematics/ShowcaseFilm.js`)

**Timing.** "Lanterns on the Ice" is a waltz at 66 bpm, so a bar lasts 2.73 s and 22 bars are exactly 60 s.
- The score restarts with the film.
- The picture follows the music's own clock. Pausing suspends both, so they never drift apart.
- Every cut lands on a bar line, most with a dip to black a quarter of a second long.

| Time | Bars | Shot |
|---|---|---|
| 0–11 s | 0–4 | Aerial over the mountains and the forest to the lit village, then down through the arches of light |
| 11–19 s | 4–7 | Low on the ice as she sweeps past the lens, with the other three skaters beyond. Then alongside her: skating, a turn, a three-turn spin, a long glide |
| 19–25 s | 7–9 | An orbit of the grand tree, all of it in frame |
| 25–35 s | 9–13 | Behind her through the market to the café door. Inside, the door swings open; she crosses to the counter, picks up the hot chocolate and turns to the room |
| 35–41 s | 13–15 | The cozy café: she holds the steaming mug and sips (the sip is timed to this shot) |
| 41–49 s | 15–18 | The gift shop: the tree, the stacked presents, the snow globes, and her behind them |
| 49–60 s | 18–22 | Past the fire where she warms her hands, rising over the whole village. The Frost & Fable title comes up at 54.5 s and the music fades |

- **Medium shots throughout:** she is never closer than about 1.8 m to the lens. The opening film's two café close-ups are now medium shots too.
- **The same every take:**
  - Her moves are functions of time.
  - The other skaters restart their routines from the same seed, on their own clock.
  - When the film ends or loops, everything is put back: the mug, the shops, her on the rink.

**Director.** The director (`CinematicDirector`) gained:
- Cuts: a key ending in `'cut'` starts a new spline.
- Dips to black.
- A program clock to follow (the music).
- `seek()`, and pause hooks.

## Recording mode

Open **Films** (bottom bar), then **Start Showcase**.

| Control | What it does |
|---|---|
| (start) | Begins with nothing on screen: no control strip and no fading interface in the first frames. The pointer hides while the mouse rests |
| Mouse move | Shows the strip for a moment: pause/play, from the start, 16:9 / 9:16, Titles, Music, Full screen, time, Exit |
| **P** | Pause / play (picture and music together) |
| **F** | Full screen |
| **M** | Music on / off |
| **H** | Keep the strip on screen |
| **Esc** | Leave the Showcase |

- **Words on screen:** the only words in the film are the closing title. Place-name captions are not used, and **Titles: Off** removes the title too.
- **9:16** reframes the camera for the narrow frame rather than cropping.

## Performance

**Profile.** Six views were profiled at the Retina pixel ratio (1.5), with each feature switched off in turn. The timing is the median of a whole frame including the GPU, in muted headless Chrome at 1440×900.

| View | All on | No ice reflection | No shadow pass | No bloom | No mountains | Pixel ratio 1 |
|---|---|---|---|---|---|---|
| Overview | 10.0 ms | 5.4 | 8.9 | 10.0 | 10.1 | 10.9* |
| Rink | 12.2 | 6.1 | 12.1 | 11.5 | 12.1 | 13.6* |
| Tree from the rink | 15.3 | 7.2 | 14.0 | 15.0 | 13.7 | 16.9* |
| Forest trail | 5.1 | 4.5 | 2.8 | 4.9 | 4.8 | 4.9 |
| Mountains from the street | 16.1 | 9.2 | 20.7* | 16.4 | 17.0 | 13.6 |
| Inside the café | 8.7 | 8.3 | 5.4 | 8.2 | 8.5 | 8.3 |

\* Run-to-run noise: another job was using about seven CPU cores throughout, so single numbers swing by about 30%.

**The real bottlenecks:**
- **The ice's planar reflection.** It renders the scene a second time, and roughly doubles the frame wherever the rink is in view.
- **The moon's shadow map indoors.** It re-rendered the whole village every frame (about 3 ms and 800 draw calls), though inside a shop it only shows through the windows.
- **Not bottlenecks:** bloom, the mountains, the forest and the snow particles each cost little.

**What changed:**
- **The reflection pass leaves out what cannot show in it**, in every preset:
  - the ground (below the ice plane, so clipped anyway)
  - the near forest's needle cards
  - smoke, embers and skate trails
  - the shop interiors
- **It can update every other frame**, keeping its last image and projection in between. A camera jump of more than 1.5 m (a cut) renders it at once.
- **Its resolution now follows the window.**
- **Indoors, the moon's shadow map is kept, not re-rendered.** It refreshes as the camera comes back out.
- **Quality presets** live in the Films menu and are remembered in the browser:

  | Preset | Pixel ratio | Ice reflection | Moon shadows | Multisampling |
  |---|---|---|---|---|
  | High (default) | up to 1.5 | every frame, half resolution | 4096 px | 4× |
  | Balanced | up to 1.25 | every other frame | 2048 px | 4× |
  | Performance | 1 | every other frame, a third of the resolution | 2048 px | 2× |

  The adaptive resolution still steps down by a quarter when frames stay slow, under each preset's ceiling.

**Before and after.** The previous commit was served from a separate worktree, and runs alternated old, new, old, new at the same seven views.

| View | Before (2 runs) | High (2 runs) | Balanced | Performance |
|---|---|---|---|---|
| Overview | 18.4, 12.1 ms | 19.8, 17.0 | 9.4 | 7.6 |
| Rink | 14.2, 9.1 | 14.1, 11.0 | 7.0 | 6.6 |
| Tree from the rink | 14.2, 11.8 | 13.0, 11.4 | 6.7 | 6.5 |
| Forest trail | 6.2, 4.0 | 5.1, 4.6 | 4.1 | 2.9 |
| Mountains from the street | 17.1, 15.6 | 16.3, 16.2 | 10.6 | 8.6 |
| Inside the café | 8.2, 8.6 | 5.3, 6.1 | 4.9 | 3.4 |
| Aerial | 17.3, 17.2 | 17.5, 16.6 | 11.6 | 8.9 |

- **High** looks exactly as before. It is clearly faster indoors (1140 → 319 draw calls), and within the noise outdoors.
- **Balanced and Performance** roughly halve the frame in the views that look at the rink.
- Balanced and Performance ran at pixel ratio 1 here, because headless Chrome has a 1× screen. On a Retina display, Balanced uses 1.25.

**Texture memory.** Balanced and Performance cut the moon's shadow map from 64 MB to 16 MB. Nothing else was large enough to matter.

## Regression testing

**Where it ran:**
- **Headless:** muted headless Chrome, with `?mute`.
- **Normal browser:** the desktop app's own browser (Chromium, GPU, device pixel ratio 2). Real clicks and key presses were used for the interface, and scripted key holds for longer movement.
- **No sound:** `?mute` sends all audio into a media stream that nothing plays, and in the visible browser every connection to the speakers was also blocked before the first click.
- **The suite:** `tools/qa/regression.js`, so it can be run again.
- **Frame rate in the normal browser** is not reported: the app's browser panel was hidden during the run, and a hidden page is throttled (at times to one frame a second). The timings above come from headless Chrome.

**What was checked** (headless / normal browser):

| Feature | Result |
|---|---|
| Opening film | Plays on load; Esc skips it (both) |
| Skating controls | W moves her 4.5–5.1 m in 1.5 s (top speed 2.9–3.0 m/s); A turns her; Space jumps (0.38 m); R spins; S skates backward (both) |
| Other skaters | All three moving (both) |
| Views | Village, Rink, Skate, Explore, First Person all switch; a mouse drag turns the view 117–125° (both) |
| Walking, first person | Off the rink in boots, walking 2.0 m in 1.5 s; first person walks with the eye 1.28 m up (both) |
| Wish | The prompt shows and the wish plays (both) |
| Fireplace | Warm-up starts, and moving ends it (both) |
| Hot chocolate | Picked up and attached to `RightHand`; the sip seen; put back on the counter; she leaves the café (both) |
| Three interiors | Entered and left by their doors; all 13 interactions prompt and run; collectibles count up (both) |
| Destinations | All seven arrive on free ground, facing the right way, camera unobstructed (both; in the normal browser, one by the scenic flight and the rest by the quick fade) |
| Music and sound | Running, signal on the music bus; Music off/on and the M key work (headless; normal browser: running, signal present) |
| Showcase | Starts clean; pause freezes picture and music; resume; from the start; 9:16; loops at 60 s; Esc puts everything back (headless). In the normal browser: started from the Films menu, strip shown by moving the mouse, Pause, Music, Play and Esc all used by real clicks and keys |
| Hide interface | H hides and shows it (both) |
| Quality presets | All three apply (headless); Balanced chosen in the Films menu and remembered across a reload (normal browser) |

**Partly tested:**
- **Full screen:** pressing F in the Showcase makes one full-screen request. The browser's request was replaced by a counter for the test, so the switch to full screen itself was not seen.

**Not tested:**
- **What it sounds like:** never played aloud, by design. The music and effects were checked as signal levels inside the audio graph.
