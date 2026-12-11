# Stage 08D: the grand Christmas tree

You asked for Stage 08D to focus on the grand tree and leave the rest of the environment as it is, so the rink, buildings and other decorations are unchanged.

The stacked-cone tree is replaced by a fir built with the forest's conifer system: `buildConifer(GRAND_FIR)` in `src/world/trees/SpruceBuilder.js`, dressed in `ChristmasDecorations.createBigTree`. Its position (0, −25), height (16.5 m) and spread (5.4 m) are unchanged.

## The tree

- **Branches:** 40 whorls of 8–10 branches plus 4 smaller branches between each pair of whorls. Each branch leaves the trunk, bends and turns up at the tip, carrying fir needle sprays fanned to both sides with a drooping layer underneath. A few natural gaps and a slight lean give it an irregular silhouette.
- **Depth:** the foliage is dark deep in the crown (`inner: 0.32`) and lighter at the tips (`tipLight: 1.18`), in a rich emerald tint.
- **Snow:** a light, natural dusting of narrow pads on the boughs plus snowy twig tips, and a tree well at the foot.
- **Shadows:** it casts and receives shadows, so the boughs shade each other softly.
- **Cost:** 69.7k triangles in one draw call. The forest's needle atlas and material are shared.

## The decorations

- **Ornaments:** 430 in three sizes, in red, gold and champagne. Most are spheres; about a fifth are teardrops.
  - Each hangs on a thin gold thread from a point near an outer branch tip, with a gold cap.
  - Their finish is glossy but not a perfect mirror (a mirror only shows the dark sky at night), lightly warmed by the tree's lights so the gold and champagne read true.
  - Four instanced meshes in all.
- **Ribbon:** one continuous satin ribbon (sheen material) wound three and a half times round the crown.
  - It rests on the boughs just inside their tips, following the foliage's real edge in 24 directions, and tucks into the needles and out again.
  - It is curved across its width like fabric, and twists and pinches into soft folds along its length.
- **Lights:** 1,100 warm and gold lights along the branches, about a third of them deep inside the foliage.
  - They are smaller and dimmer than the village strands, so they glow in the green rather than washing it out.
  - They twinkle out of step with each other, as all the village's fairy lights do.
- **Gifts:** 26 wrapped gifts (some stacked) under the lowest boughs and in front, each with crossed ribbons and a bow made of two loops, a knot and two tails.
  - Paper and ribbon colours are paired.
  - They catch a little warm light from the tree, so they aren't lost in its shadow.
  - Three instanced meshes.
- **Star:** gold, lit from within, with a smaller, softer halo than before.
- **Bloom and light:** the warm light on the tree is lowered from 70 to 48, so the needles stay emerald instead of turning orange.

## Gameplay

- **Wish:** at the tree destination the wish zone is active, and E makes the wish (the event fires once).
- **Tree destination:** arrival is on free ground with 2.59 m of clearance (2.8 m before).
- **Collision boundary:** the tree takes part in the collision map as a flat disk 5.75 m in radius at 1.1 m height (`beginCollision`). Measured in twelve directions:

  | | Blocked radius (m) |
  |---|---|
  | Old tree | 5.2–6.7 |
  | New tree | 6.0–6.3 |

- **A bug found and fixed (introduced in Stage 08A):** the collision map keeps only surfaces between 0.3 m and 1.9 m above the ground, seen from above. The forest's tree proxies were tall cylinders, which from above show only their caps (at the ground and at 2.6 m), so they never registered.
  - Since 08A, the 26 trees inside the village could be walked through. The 08A check missed it because it sampled forest trees, which lie outside the walkable area anyway.
  - The proxies are now flat disks at 1.1 m. All 26 village trees block at their trunks again.
  - The forest trail keeps at least 1.09 m clearance, and all seven destinations arrive on free ground.

## Performance

Measured with the 08C commit served from a separate git worktree, runs alternating 08C, 08D, 08C, 08D at the same camera positions, in muted headless Chrome at 1440×900. Frame time is the median of a whole frame including the GPU.

| View | 08C: tris / calls / ms (run 1, run 2) | 08D: tris / calls / ms (run 1, run 2) |
|---|---|---|
| tree-close | 4.29M / 723 / 7.3, 6.2 | 4.65M / 734 / 7.5, 6 |
| tree-rink | 3.56M / 876 / 7.8, 7.3 | 3.93M / 889 / 7.2, 7.4 |
| tree-detail | 2.57M / 537 / 3.9, 2.9 | 2.76M / 544 / 3.7, 3.8 |
| tree-high | 3.49M / 899 / 10.6, 7.3 | 3.87M / 911 / 9.1, 8.2 |
| tree-gifts | 2.54M / 559 / 5.5, 3.1 | 2.73M / 566 / 4.7, 4 |
| aerial | 3.71M / 1350 / 9.7, 9.9 | 4.09M / 1362 / 13.9, 10.6 |
| overview | 4.03M / 1311 / 11, 9.5 | 4.41M / 1323 / 13.9, 9.6 |
| village-tree | 2.60M / 512 / 3.4, 2.9 | 2.62M / 514 / 4.4, 2.9 |
| rink | 3.59M / 924 / 8.9, 7.6 | 3.96M / 936 / 7.9, 7.5 |
| mountains-street | 3.84M / 1244 / 11.5, 9.2 | 4.21M / 1256 / 9.6, 9.1 |

- The tree adds about 0.37M triangles per frame. That covers the tree in the main and shadow passes, the ornaments, gifts and lights. Ornaments use light meshes and cast no shadows.
- Draw calls rise by 12: tree, ornaments (4), ribbon, gifts (3), star and halo.
- Frame time is within run-to-run noise in most views. The machine was heavily loaded during these runs (08C alone ranged 4.5–19 ms in an earlier attempt), and the first 08D runs of the aerial and overview were slower (13.9 ms against 9.7 and 11.0 ms), with the second runs level.
