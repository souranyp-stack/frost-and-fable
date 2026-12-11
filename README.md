# Frost & Fable

A playable 3D Christmas village in the browser, built with Claude Code and Three.js. Skate on the rink with three
other skaters, step off the ice and walk the whole village, go into the Hot Chocolate Café, the Christmas Gift Shop and
the Winter Bakery, fly between places, and take the sled down the hill. It has its own opening film, a showcase film,
and music and sound made in code.

## ▶ Play it live

**[souranyp-stack.github.io/frost-and-fable](https://souranyp-stack.github.io/frost-and-fable/)**

Best on a computer with a recent Chrome, Safari, Edge or Firefox. Sound starts at your first key press; add
[`?mute`](https://souranyp-stack.github.io/frost-and-fable/?mute) to the link for none at all.

![The village from above](docs/images/village.jpg)

<p>
  <img src="docs/images/rink.jpg" width="32.5%" alt="Skating on the rink">
  <img src="docs/images/cafe.jpg" width="32.5%" alt="A hot chocolate in the café">
  <img src="docs/images/sled.jpg" width="32.5%" alt="Sledding down the hill">
</p>

## Controls

The bar at the bottom switches between views: **Village**, **Rink**, **Skate**, **Explore**, **First Person** and
**Cinematic**.

| | |
| --- | --- |
| **Skate** | WASD to skate, Shift faster, Space jump, R spin, E at the gate to step off |
| **Explore** | WASD to walk, Shift faster, Space jump, drag to look around, E to open doors and interact |
| **First Person** | click to look with the mouse, Esc releases it |
| **Sled** | A and D steer, S brakes |
| **Village / Rink** | drag to orbit, scroll to zoom, right-drag to pan |
| **Anywhere** | G opens Destinations, V switches the camera, M toggles the music, H hides the interface |

**Destinations** flies you (Scenic) or fades you (Quick) to any place in the village. The **Showcase** button plays the
opening film or a 60-second showcase cut to the music, in 16:9 or 9:16. There are 16 little surprises hidden in the
shops.

## How it was made

Every prompt is in **[PROMPTS.md](PROMPTS.md)**, word for word, with the pictures that went with them. It was built in
stages, one prompt each:

1. The village, from two reference pictures made in ChatGPT
2. A real character: an A-pose picture from ChatGPT, a 3D model from Tripo, rigged and animated in Blender
3. Three more skaters on the rink
4. Real skating physics and animations
5. A world you can walk, with first-person and overview cameras
6. Three shops you can walk into, and quick travel between places
7. The films, music and sound
8. The art-direction pass that made it beautiful
9. The final polish
10. The sledding hill

## Run it yourself

```bash
npm install
npm run dev
```

Then open http://localhost:5174. `npm run build` makes the static site in `dist/`. Every push to `main` builds it and
publishes the live demo on GitHub Pages (`.github/workflows/pages.yml`).

## What's inside

- `src/world/`: the village, forest, mountains, rink, the grand tree, snow and sky
- `src/character/`: the main skater, her animations and controls, and the other skaters
- `src/gameplay/`: walking, the sled ride, quick travel and the game modes
- `src/interiors/`: the three shops and what you can do in them
- `src/audio/`: the music box and the sound, all synthesised in code
- `src/cinematics/`: the opening and showcase films
- `public/assets/characters/`: the skater model and her skating clips
- `tools/blender/`: the Blender scripts that rigged the model and made the skating clips
- `docs/`: notes on each part of the build

Built with Claude Code (Claude Opus 5.5), Three.js and Vite, with ChatGPT for the reference pictures, Tripo for the 3D
character and Blender for its rig and animations. The music and sound are original, made in code for the game.
