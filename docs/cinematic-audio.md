# Stage 07: the opening film, Showcase, music and sound

## The opening film

`src/cinematics/OpeningFilm.js` builds a 40-second program for `CinematicDirector`. It plays
once when the village has loaded.

| Time | Shot |
|---|---|
| 0–5 s | High over the forest, the mountains and aurora, drifting toward the lit village |
| 5–11 s | Down to the illuminated entrance and through the arches ("The village") |
| 11–17 s | Past the fire plaza and the Gift Shop, up to the Christmas tree |
| 17–23.6 s | Low over the ice: she skates a set line across the rink among the other skaters, with blade spray and trails ("The ice rink"), changing from stroking to a glide |
| 23–26.5 s | Up off the ice to the Hot Chocolate Café; its door opens and the camera goes in ("Hot Chocolate Café") |
| 26.5–31.5 s | The fire and the room, then her at the counter picking up a steaming hot chocolate (HoldMug clip, sparkles, pour and mug sounds) |
| 31.5–40 s | Back out through the door, which closes behind the camera, then a rise over the whole village and the title card |

- The camera is one continuous spline: centripetal Catmull-Rom, with time mapped to distance by a monotone cubic.
- The character is choreographed alongside the camera.
  - While the camera follows her on the ice, she skates a scripted path and the skate clip's speed follows her pace.
  - She is placed at the café counter, out of sight, before the camera comes through the door.
- When the film ends or is skipped, everything is put back: the mug on the counter, the café closed and dark, her on the rink in skates, and the camera on the village view.
- Toasts and collectible finds are held back during films, so the scripted hot chocolate doesn't count as the visitor's find.
- **Skip:** Esc, Enter or Space. **Replay:** Showcase menu → Play the opening.
- Any other key or a click turns the sound on, since browsers only start audio after a gesture. The hint line says so.

## Showcase (for recording)

Dock → **Showcase** → **Start Showcase**.

- **Since Stage 09** the Showcase is its own 60-second film, cut to the music, with Music and Full screen on its strip. See `stage-09-final-polish.md`. (In Stage 07 it was the opening film on a loop.)
- A small control strip appears when the mouse moves. It has play/pause, start again, 16:9 or 9:16 framing, titles on or off, the time, and Exit.
- In Showcase, only Esc ends the film. Space, Enter and clicks do not, so the recording isn't cut short by accident.

| Key | Action |
|---|---|
| H | Interface on or off. In Showcase, H keeps the control strip on screen. |
| P | Pause or play the film (the opening, the Showcase or the tour) |
| M | Music on or off |
| Esc | Leave the film |

**9:16 framing** is a re-framing, not a crop:
- The renderer becomes a centred portrait frame at full height, with the camera's aspect set to it.
- On every shot the camera keeps its aim but steps back along its line of sight, up to 1.5×, as far as walls allow. It checks the village collision outside and the room collision in the café.
- The lens widens to keep the subject in the narrow frame.
- The title, captions and strip are sized for the narrower frame.

## Post-processing

The existing chain stays as it is: bloom, ACES exposure, warm grade, vignette and film grain. While a film or the tour plays, a cinematic grade eases in over about a second:
- A little more contrast and vignette.
- Softer highlights: a soft knee above luminance 2.0 stops lamps and the fire from clipping.
- Slightly less bloom.

**Not implemented:** depth of field. It was optional in the brief, and with the existing full-screen passes it would cost more than it is worth for this scene.

## Sound

Everything is synthesised in code with Web Audio. Nothing is downloaded.

```
master -> compressor -> analyser -> speakers
  music bus:   MusicBox (piano, strings, celesta, bells) + reverb send
  effects bus: outdoor bus (lowpass) : fire, rink, market murmur, wind, outdoor one-shots
               interior bus          : café, gift shop, bakery beds and their one-shots
               UI one-shots          : finds, wishes, travel
  reverb:      a generated 2.6 s impulse response
```

### Start-up and settings
- Nothing plays until the first key press, click or touch (browser autoplay rules). Then the music fades in over 4 seconds.
- Music and effects each have an on/off switch and a volume, in the dock's Sound popover. M toggles the music.
- Settings are remembered in this browser (`localStorage`, key `frost-fable-audio`).
- Every change ramps rather than cuts.

### Spatial sound
- Beds and one-shots are placed in the world with equal-power panners and inverse-distance attenuation.
- The listener is the camera.

### Interiors
When the camera enters a shop:
- That shop's bed fades up.
- The outdoor bus fades to 16% behind a low-pass closing to 650 Hz.

Both reverse on the way out.

### Voices
- One-shots are limited to 14 at once.
- Minor sounds (steps, push-offs) are dropped first when it is busy.
- Buffers are built once and reused. Loops are single looping sources.

| Where | Sounds |
|---|---|
| Rink | Bed of distant skating; her glide loop follows her speed; push-offs; scrapes on turns and stops; jump whoosh; landing thud (ice or snow) |
| Fire plaza | Crackle bed and random pops while the camera is near |
| Market | Murmur in front of each shop; door bell and door open/close |
| Forest | Wind, louder away from the centre and higher up |
| Walking | Snow crunch outside (4 variants), wood steps inside (3 variants), on the footstep events of the walk clips |
| Café | Room bed, pour and mug up/down |
| Gift shop | Room bed, paper and chime for gifts, snow globe shimmer, ornament bell |
| Bakery | Oven bed, pastry knock, gingerbread sparkle, oven door |
| Magic | Sparkle on finds, wish chime at the tree, warm-up pop, travel whoosh |

### Audio assets and licences

| Asset | Source | Licence |
|---|---|---|
| "Lanterns on the Ice": waltz in D major, 66 bpm, 16 bars (43.6 s), loops seamlessly | Original composition written for this project (`src/audio/MusicBox.js`), performed live by Web Audio oscillators | Original work of this project; no third-party rights |
| All effects and ambience (crunch, wood steps, scrape, push, land, whoosh, pop, door bell, bell, chime, sparkle, wish, doors, mugs, pour, paper, globe, oven, knock; glide, fire, wind, rink, market, café, gift shop and oven loops) | Synthesised in code from noise, filters, envelopes and sine partials (`src/audio/SoundBank.js`) | Original work of this project; no recordings or samples used |

No third-party audio files, samples or libraries are used.

## Magic effects

`src/systems/Sparkles.js` is one pooled, additive point system (360 points, one draw call). It bursts for:
- Collectible finds.
- Opening a gift.
- Picking up the hot chocolate (warm sparkles).
- Ornaments.
- Wishes at the tree, alongside the existing wish ribbons.

## How it was tested

All checks ran in headless Chrome with `--mute-audio`. Nothing was played aloud; audio was measured with analyser nodes.

**The opening:**
- Every shot was captured by seeking the director, in 16:9 and 9:16.
- Esc skips and restores the state: her on the rink in skates, café closed, mug back.
- The film also ends on its own.

**Camera path:**
- Sampling at 0.05 s found no direction reversals.
- Speed changes smoothly. Before the fix to the monotone mapping it stopped and started at every key.

**Showcase:**
- Starts from the menu.
- The strip shows on mouse move.
- P pauses, H pins the strip, 9:16 resizes the frame and the camera aspect.
- It loops back to the start, Space is ignored, Esc exits back to 16:9.

**Audio:** levels are RMS from analysers on each bus.

| Check | Result |
|---|---|
| Before any gesture | No AudioContext |
| After the first key | Running; music ≈ 0.07, effects ≈ 0.06 |
| Fire bed, camera 8.8 m from the fire | 0.0145 |
| Fire bed, camera 43.8 m away (entrance) | 0.0024 |
| Inside the café | Interior bus 0.072 (0 outside); outdoor gain 0.16; lowpass 650 Hz. Back outside: lowpass 18 kHz, gain 1 |
| Walking on snow, 2.5 s | 17 crunch steps |
| Walking inside the café | Wood steps; door open, bell and close on entering |
| Her skating | Push-offs, jump whoosh and ice landing at her position. Glide loop gain 0 standing, 0.55 at 5.2 m/s, 0.13 gliding at 0.7 m/s |
| Wish at the tree | Wish chime and one sparkle burst |
| Effects off | Effects bus 0 |
| Music off | Music bus 0.0002 (from 0.065) |

Draw calls: about 1,370 during the film and 1,300 in play. Headless Chrome ran at 27–33 fps, which is not representative of a normal browser.
