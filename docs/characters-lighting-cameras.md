# Stage 08F: characters, lighting, cameras, performance

## Character materials (`src/character/CharacterLook.js`)

Each skater is one skinned mesh with one texture atlas and one material, so the parts are told apart per pixel. The patch uses the texture colour and the height on the bind pose (which doesn't move with the animation), so it works for all four skaters and their different outfits.

| Part | Finish |
|---|---|
| Clothing (suit, trousers, gloves) | Matte fabric (roughness 0.82–0.92, varied), a scattered highlight, and a fine weave in the surface. The weave is a few millimetres per thread and fades out as soon as it gets smaller than a pixel or two, so it shows only up close and never shimmers. |
| Skin | Soft and matte, a gentler highlight, a little warmth in the shade |
| Helmet, eyes, hair | Kept glossy (the toy-like shine that suits them) |
| Boots | Satin leather |
| Blades | Polished metal |

- The models, skeletons, skin weights and animation clips are unchanged.
- **Not done in 08F:** the small texture artefacts around the mouth, baked into the generated texture. (Stage 09 cleans most of them as the texture is read, softens the fabric and replaces the weave; see `stage-09-final-polish.md`.)

## Lighting

Moderate changes. The look you approved is kept.

- **Bloom:** strength 0.55 → 0.44, threshold 0.92 → 1.05. Only genuinely bright lights bloom, so lamps glow without washing out the snow, the foliage and the faces.
- **Neon:** the rink's border light changes from a saturated cyan (0.35, 2.6, 4.0) to a soft frost blue (0.5, 1.35, 1.95), and the ice's cyan rim glow is roughly halved.
- **Grade:** the saturation boost drops from 12% to 4%. Highlights still roll off softly above luminance 2.
- **Fill:** the hemisphere sky light takes a faint hint of the aurora, and the ground light a little more bounce from the snow.
- **Contact shadows:** from the shadow maps, plus the baked ones in the snow (round building footprints, tree wells).
- **Not used: screen-space ambient occlusion.** It would render the whole scene a second time (about 1,300 draw calls), which isn't practical here.

## Cameras

- **Indoors:** the third-person camera sits 3.5 m back (was 2.6 m) with a 58° lens (was 50°), so the room shares the frame with her. The walls still pull it in where they're closer. Leaving the shop restores the outdoor distance and lens, including the instant way out used by travel and the film.
- **Overview:** the home view aims a little higher, so the new peaks and the aurora are framed above the village.
- **Opening film:** its first shot was re-aimed at the summits in Stage 08B. The other cameras and paths were checked against the new environment and left as they were.

## Decorated trees

The small decorated trees round the village (by the plaza, the shops and the fire) were the old stacked cones. They are now firs from the conifer system, snowed and with tree wells like the forest, with the same heights, spots and coloured lights, plus baubles at the branch tips and a star on top. The old cone generator (`TreeFactory.js`) is no longer used and has been removed.

## Performance

**Adaptive quality** (`ChristmasVillage.adaptQuality`):
- If frames stay slower than 25 fps for three seconds, the render resolution steps down by a quarter, never below 1:1.
- When frames stay faster than 50 fps for eight seconds, it steps back up to the screen's own resolution (capped at 1.5).
- At 1:1 already, it changes nothing.

**Measurements.** The 08E commit was served from a separate git worktree, and runs alternated 08E, 08F, 08E, 08F at the same eighteen camera positions in muted headless Chrome at 1440×900. Frame time is the median of a whole frame including the GPU.

| View | 08E: tris / calls / ms (run 1, run 2) | 08F: tris / calls / ms (run 1, run 2) |
|---|---|---|
| tree-close | 4.67M / 734 / 4.9, 3.8 | 4.74M / 734 / 6.7, 6.1 |
| tree-rink | 3.95M / 884 / 5.2, 4.9 | 4.02M / 891 / 8.1, 6.4 |
| tree-detail | 2.77M / 544 / 2.8, 2.6 | 2.81M / 544 / 2.7, 2.1 |
| tree-high | 3.90M / 926 / 5, 4.6 | 3.98M / 929 / 5.3, 5 |
| tree-gifts | 2.74M / 566 / 2.6, 2.5 | 2.78M / 566 / 2.7, 2.2 |
| aerial | 4.11M / 1362 / 5.8, 13.6 | 4.23M / 1362 / 6.8, 6.6 |
| mountains-west | 1.96M / 504 / 3.7, 2.1 | 2.00M / 504 / 5.1, 2.2 |
| aurora-north | 4.09M / 1076 / 12.4, 5.1 | 4.17M / 1076 / 11.3, 7.1 |
| sky-overhead | 3.31M / 541 / 5, 3.3 | 3.36M / 541 / 7.6, 2.3 |
| snow-ground | 3.44M / 542 / 2.6, 2.4 | 3.48M / 542 / 5.2, 2.2 |
| overview | 4.43M / 1323 / 5.7, 7.6 | 4.55M / 1323 / 6.6, 6 |
| forest-edge | 3.81M / 448 / 2.1, 2 | 3.84M / 448 / 2.1, 2.4 |
| forest-trail | 3.98M / 451 / 2.1, 2.2 | 4.02M / 451 / 2.2, 1.5 |
| deep-forest | 4.25M / 448 / 2.7, 2.1 | 4.28M / 448 / 2.2, 1.6 |
| village-tree | 2.64M / 514 / 3.7, 2.4 | 2.67M / 514 / 4.4, 2.9 |
| rink | 3.98M / 922 / 8.1, 4.9 | 4.06M / 922 / 13.8, 6.1 |
| mountains-street | 4.24M / 1256 / 8.4, 6.9 | 4.35M / 1256 / 18.1, 6.3 |
| mountains-high | 3.81M / 841 / 6.5, 4.3 | 3.88M / 841 / 16.4, 4.1 |

- Draw calls are identical.
- Triangles rise by 0.04–0.12M (the decorated trees are now real firs).
- The machine was heavily loaded during these runs: 08E alone swung from 5.8 to 13.6 ms on the same view.
  - On the second runs, 08F matched or beat 08E in most views.
  - The first 08F run had four slow outliers (rink, mountains from the street and from above, the tree from the rink); three did not repeat.
  - **One real cost:** the two views right beside the grand tree (tree-close and tree-rink) were slower in both 08F runs, by about 1.5–2.3 ms. The small decorated trees nearby are now real firs with alpha-tested needle cards, which cost more to fill than the old solid cones did.

## Regression checks (all passed)

- All 26 village trees block at their trunks.
- The forest trail keeps at least 1.09 m clearance.
- All seven destinations arrive on free ground.
- The wish fires, and the grand tree's collision ring is 6.0–6.3 m.
- Every interaction zone in the three shops has at least 0.29 m clearance, and every door entry point is clear.
- The indoor camera switches to 3.5 m / 58° on entering and restores the outdoor 4.8 m / 50° on leaving.
- The opening film renders without errors.
