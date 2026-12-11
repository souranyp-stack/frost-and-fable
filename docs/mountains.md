# Stage 08B: the mountains

The old mountains were a single vertex-coloured ring with baked shading. They are replaced by alpine terrain sculpted on the GPU when the village loads (about 0.5 s; nothing is downloaded and no credits are spent). The code is in `src/world/mountains/AlpineRange.js`.

## The land

A polar heightfield, 4096 steps around the valley × 512 outward, spaced geometrically from 330 m to 1,700 m: fine close in, coarse far away. It is built in four shader passes into float textures.

**1. Form**
- Three ranges at increasing distance:
  - A front range around 580 m, broken by gaps.
  - The main massif around 1,100 m, taller behind the village and rising and falling along its length.
  - A far skyline beyond 1,250 m.
- Valleys lie between the ranges.
- Seven named summits stand out of the main range. They are warped so none is a cone, and carved by a finer ridged pattern into crests and arêtes.
- The forms are domain-warped eroded fBm (valleys stay smooth, detail gathers on the ridges) combined with ridged multifractal noise for sharp crests.

**2. Erosion**
- Gullies run down the fall line: noise stripes are turned at every point to follow the steepest descent, over four octaves.
- They are deeper on steep, high ground and come in patches, so they never form an even curtain.
- Fine rock texture is added on steep faces.

**3. Light**
- Soft moon shadows come from a 48-step march toward the moon over the heightfield.
- Ambient occlusion compares each point with the land around it at 22 m and 80 m.
- Both are baked once, since the moon doesn't move.

**4. Read-back**
- A 1024×256 copy is read back to the CPU (`heightAt`, `slopeAt`) for planting trees.

## Drawing it

The mesh is a ring of 1024×128 vertices (262k triangles, one draw call) lifted by the height texture in its vertex shader. The fragment shader:

- **Normals:** worked out from the height texture, so detail finer than the mesh still shades.
- **Snow or rock:**
  - Snow holds on all but the steep faces, more readily higher up.
  - Scoured gullies and cliffs show dark rock with strata.
- **Forest below a ragged tree line:** dark crowns with snow between them, on slopes that aren't too steep.
- **Lighting:** the scene's own moonlight (through the baked shadows) and sky light, as the rest of the scene is lit.
  - Snowfields get a stronger sky term, since they gather light from the whole moonlit sky.
  - A moonlit rim and glints catch the crests.
- **Atmosphere:**
  - The scene fog plus a gentle distance haze.
  - Mist lying in the valleys between the ranges separates them into layers.

## Fog that thins with height

`src/systems/HeightFog.js` replaces three.js's fog chunks for every material:
- The scene's FogExp2 density is unchanged at ground level (nothing in the village is more than about 12 m up).
- Above 12 m the density falls off with a 70 m scale height.
- Beyond 250 m a light haze is added at every height.
- The mountain shader uses the same formula, so the land and the mountains meet without a seam.

## Trees on the slopes

`ChristmasForest` plants a fourth ring of up to 6,500 trees from 296 m to 760 m, on the mountain land:
- Below a ragged tree line (150 ± 60 m), thinning as they climb.
- Never on slopes steeper than 0.7.
- Mostly subalpine fir and Norway spruce.

They are always far enough away to be impostors (2 triangles each). The forest now has 14,876 trees, and sorting the near ones costs 0.07–0.12 ms a frame.

## Cameras

The opening film's first shot now looks up at the summits against the sky before it descends to the village. Its old aim was set for the low ring and cut the new peaks off at the top of the frame. Everything else is unchanged; the full camera review is Stage 08F.

## Performance

Measured fairly: the 08A commit was served from a separate git worktree. Each build was benchmarked twice, alternating 08A, 08B, 08A, 08B, at the same ten camera positions (`tools/qa/bench_views.py`) in muted headless Chrome at 1440×900. Frame time is the median of a whole frame including the GPU.

| View | 08A: tris / calls / ms (run 1, run 2) | 08B: tris / calls / ms (run 1, run 2) |
|---|---|---|
| aerial | 3.24M / 1341 / 4.3, 4.4 | 3.74M / 1341 / 4.4, 4.4 |
| overview | 3.53M / 1303 / 4.3, 4.3 | 4.03M / 1303 / 5.4, 5.2 |
| forest-edge | 3.50M / 443 / 2, 2.1 | 3.75M / 443 / 1.8, 1.6 |
| forest-trail | 3.68M / 446 / 1.9, 2.2 | 3.93M / 446 / 1.5, 1.4 |
| deep-forest | 3.94M / 443 / 2.1, 2.2 | 4.19M / 443 / 1.9, 1.6 |
| village-tree | 2.35M / 511 / 2.4, 2.7 | 2.60M / 511 / 2.6, 2.6 |
| rink | 3.10M / 903 / 3.8, 3.9 | 3.60M / 903 / 3.9, 3.6 |
| mountains-street | 3.33M / 1243 / 4.3, 4.4 | 3.83M / 1243 / 4.4, 4.8 |
| mountains-high | 3.06M / 825 / 3.9, 3.7 | 3.56M / 825 / 3.7, 3.7 |
| mountains-west | 1.71M / 502 / 2.6, 2.6 | 1.96M / 502 / 2.5, 2.4 |

- Frame time is unchanged within ±0.4 ms in every view except the overview, which costs about 1 ms more: the mountain shader fills much of that frame.
- Draw calls are identical, since one mountain mesh replaces another.
- Triangles rise by 0.25–0.5M: the mountain mesh, plus the slope trees as impostors.
- Building the land takes about 0.5 s at load.

## Not in 08B

These belong to 08C:
- The aurora is still the old sky-shader band.
- The stars and the moon are unchanged.
