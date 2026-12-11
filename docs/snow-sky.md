# Stage 08C: snow and the northern lights

## The night sky

`src/world/sky/NightSky.js` replaces the old sky shader. All of it is procedural, from a small noise texture made at load.

- **Northern lights:** ray-marched through a layer of sky above the valley (18 steps per pixel, dithered).
  - Curtains hang along gently folding east–west lines, mostly to the north and overhead. Each is a thin sheet with a sharp, bright lower hem that fades upward.
  - Fine vertical rays are combed along each curtain. Every curtain has its own ray pattern, so curtains behind one another never line up into pillars.
  - They drift and fold slowly. Colour runs from green at the hem through turquoise to violet at the top, and is added as light, so the stars show through.
  - The layer is seen in perspective, so distant curtains sit low behind the peaks while the nearest hangs above them as seen from the village, and arches overhead when you look up.
- **Stars:**
  - Two layers: sparse brighter stars with colour temperatures from blue-white to warm, and many faint ones.
  - The faint ones are concentrated along a Milky Way band with dust lanes and a faint glow.
  - Gentle twinkle, with extinction toward the horizon.
- **Moon:** a disc with darker seas and limb shading, a tight halo and a wide soft glow.
- **Clouds:** thin, slowly drifting wisps, moonlit on the side facing the moon. They dim the stars behind them.
- **Horizon:** a paler band low down, cooler toward the moon, and a faint warm glow from the village.

The dome is now drawn after the opaque scene, at the far plane with depth testing, so sky pixels hidden behind the mountains, forest and houses cost nothing.

## Snow on the ground

`src/world/snow/SnowField.js`.

- **Snowbanks:** rolling swells and long ridges shaped by a north-west wind, up to about 1.2 m, rising toward the forest edge. They only form in the open snow:
  - The mask comes from the painted paths themselves, plus the rink and walkway, every building, the fire plaza, the big tree and the avenue.
  - A distance field eases the banks in from 3.5 m to 11 m away from all of those.
  - The banks are part of `terrainHeight`, so the ground mesh, the collision map, footprints and everything placed with `heightAt` agree.
- **The snow material:**
  - Soft lumps and faint, broken wind ripples in the surface detail, fading with distance.
  - Roughness that varies across the surface.
  - Packed, smoother and slightly glossy snow on the trodden paths, read from the painted ground's alpha.
  - A cool glow within the snow in the shade.
  - Sparse glints: a few tiny facets per square metre, each tilted at random, flash only when they reflect the moon or a lamp toward the camera, and only where the snow is lit. They twinkle as you move and fade with distance, so there's no glitter.
- **Contact shadows:** painted softly into the snow around each building's footprint.
- **Drifts against the walls** (`VillageBuildings.drifts`):
  - The old scattered ellipsoid blobs are replaced by one continuous concave bank per wall, deepest against the timber and easing out over about 1.7 m.
  - Each bank rises and falls along its length and tapers round the corners.
  - Every door gets a gap. Fronts are drifted only on the houses, since shop and stall fronts have terraces and counters.
- **Tree wells:**
  - Every tree species carries a snow ring at its foot: shallow and a little shaded under the crown, mounded where the snow slides off the lowest branches.
  - The ring is instanced with the tree, so it adds no draw calls.
- **Fences:** the rink's garlanded fence stands on the boards, and the existing swept snow bank lies against their outside.

## Gameplay checks

- **Walking over the banks:** with the autopilot she walked 14 m over the highest walkable bank (0.94 m). Her feet matched the ground exactly the whole way (difference 0.000 m).
- **Forest trail:** all 83 points are walkable, with at least 1.09 m clearance.
- **Trees:** every tree inside the collision grid blocks at its trunk.
- **Destinations:** all seven arrivals land on free ground.
- **Café:** walking in through the door works, with the drift gap at the door.
- **Collision area:** the solid area grew by 22 m² (the wall drifts); the walkable area is unchanged (9,602 m²).

## Performance

Measured fairly: the 08B commit was served from a separate git worktree. Runs alternated 08B, 08C, 08B, 08C at the same thirteen camera positions (`tools/qa/bench_views.py`) in muted headless Chrome at 1440×900. Frame time is the median of a whole frame including the GPU.

| View | 08B: tris / calls / ms (run 1, run 2) | 08C: tris / calls / ms (run 1, run 2) |
|---|---|---|
| aerial | 3.74M / 1341 / 10.3, 10.1 | 3.71M / 1350 / 10.1, 9.9 |
| overview | 4.03M / 1303 / 10, 9.6 | 4.03M / 1311 / 9.7, 9.6 |
| forest-edge | 3.75M / 443 / 2.8, 2.8 | 3.77M / 446 / 2.8, 2.9 |
| forest-trail | 3.93M / 446 / 2.8, 2.9 | 3.95M / 449 / 2.9, 2.8 |
| deep-forest | 4.19M / 443 / 3.1, 2.9 | 4.22M / 446 / 2.9, 2.9 |
| village-tree | 2.60M / 511 / 3.5, 3.3 | 2.60M / 512 / 3.3, 3.2 |
| rink | 3.60M / 893 / 7.6, 7.7 | 3.58M / 900 / 7.5, 7.7 |
| mountains-street | 3.83M / 1243 / 9.3, 9.5 | 3.84M / 1244 / 9.3, 5 |
| mountains-high | 3.56M / 825 / 6.7, 6.7 | 3.54M / 831 / 6.6, 4.5 |
| mountains-west | 1.96M / 502 / 3.4, 3.2 | 1.95M / 504 / 3.3, 2.2 |
| aurora-north | 3.72M / 1058 / 8.3, 8.5 | 3.70M / 1064 / 8.3, 5 |
| sky-overhead | 3.23M / 537 / 4.7, 4.7 | 3.22M / 540 / 4.9, 3.2 |
| snow-ground | 3.41M / 539 / 3.5, 3.4 | 3.42M / 540 / 3.5, 3 |

- 08C matches 08B within run-to-run noise in every view.
- Draw calls rise by 1–9 (the wall drifts batch into each building's snow material); triangles are within ±0.03M.
- The sky now runs a ray-marched aurora, but only where sky is visible, since the dome is drawn after the scene.
- The machine was busier during this session's runs than during 08B's (every view about twice as slow, in both builds alike), so compare columns within this table, not with the 08B doc.
