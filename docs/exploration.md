# Exploring the village (Stage 05)

## Playing

| Key | On skates | On foot |
|---|---|---|
| W A S D / arrows | skate (turn with A/D) | walk, relative to the camera |
| Shift | faster | brisk walk |
| Space | jump | jump |
| R | spin | none |
| E | at the rink gate: step off the ice | step on the ice at the gate, warm up at the fire, sit on a bench, make a wish at the tree |
| Mouse | drag to orbit | drag to look; in first person, click to capture the mouse (Esc releases it) |
| V | cycle the views | cycle the views |
| H | hide or show the interface (for recording) | same |

The dock: **Village** (360° view, from aerial down to street level), **Rink**, **Skate**, **Explore** (third person on foot), **First Person**, **Cinematic**, reset view, hide interface. When the interface is hidden, press H or move the mouse to reveal a small "Show interface" button.

## How it works

| Piece | File |
|---|---|
| `GameplayModeManager` | `src/gameplay/GameplayModeManager.js` |
| `WalkingController` | `src/gameplay/WalkingController.js` |
| `CollisionSystem` | `src/systems/CollisionSystem.js` |
| `CameraManager` | `src/systems/CameraController.js` |
| `CinematicDirector` | `src/systems/CinematicDirector.js` |
| `InteractionManager` | `src/systems/InteractionManager.js` |
| `FootprintSystem` | `src/systems/FootprintSystem.js` |
| Wish effect | `src/systems/WishSparkles.js` |

**GameplayModeManager** switches between skating and walking and runs the scripted moments.
- **Leaving the rink:** she glides to the gate, steps off, and walks out onto the snow in boots.
- **Returning:** the reverse.
- **Benches and fire:** sitting down and warming up at the fire.
- **Views:** it decides which camera view is allowed in each state.

**WalkingController** handles walking:
- **Movement:** camera-relative, with eased acceleration and turning toward the direction of travel.
- **Ground:** her feet follow the terrain height.
- **Stride:** the Walk and WalkFast clips play at the rate that keeps the planted boot still.
- **Footsteps:** every heel strike fires a `footstep` event.

**Boots** (`MainSkater.prepareBoots`): the blades and their holders are the narrow part of the mesh below 6.6 cm. The player's mesh switches to a second index buffer without those triangles, sharing all other data. A rubber sole on each foot bone closes the boot. The body eases to the new height.

**CollisionSystem** renders the village from above once at load into 15 cm grids:
- **Solid grid:** whatever is between 0.3 m and 1.9 m above the ground at that cell.
- **Height grid:** the top of whatever stands there.
- **Walkable space:** the clearing, the avenue and the forest trail, minus solid cells and the ice. A chamfer distance field over it lets walkers slide along any edge.
- **Camera rays:** they march an eroded height grid, so thin poles don't stop the camera but walls and trees do.
- **Result:** no hand-placed colliders. New props block walking automatically after a reload.

**Camera modes** (`CameraController`):
- **Explore:** pulls in when a wall or tree is in the way and eases back out.
- **First person:** pointer-lock mouse look, a look-speed slider, and a 7 mm step motion.
- **Village (360°):** keeps the camera out of buildings at street level.

**CinematicDirector:** a 72 s tour through 15 keyframes on two centripetal Catmull-Rom splines, for the camera position and the point it looks at.
- **Timing:** time maps to arc length through a monotone cubic, so the speed changes smoothly with no stops or jumps.
- **No roll:** the camera always uses world up.
- **Interrupting:** any key (except H), click or scroll ends it.
- **Ending:** it ends behind the player and hands over control.

**InteractionManager:** reusable zones with `id`, `kind`, `x`, `z`, `radius`, `when`, `label`, `sub`, `action` and `data`.
- **Shops:** seven shop entrances are zones of kind `shop` with `data.upcoming = true` and no action, so the prompt names the shop and says it opens soon. Stage 06 can attach the interiors to them.
- **Other zones:** the rink gate (both directions), the fire, all 18 benches and the Christmas tree.

**FootprintSystem:** boot prints in a pool of 240 instances, one draw call.
- **Placement:** each print goes at the actual sole position, mirrored left and right.
- **Fading:** prints fade over about 25 s.
- **Where:** never on the ice or the paved fire plaza.
- **Snow kicks:** each step and landing kicks up a little snow through the shared IceFX particle pool.

**Forest trail** (`FOREST_TRAIL` in `layout.js`): it is painted into the ground, cleared of trees, lit with lamps and walkable end to end.

**Sound hooks** added this stage: `footstep`, `interact`, `warm-up`, `wish`, `footwear`, plus `jump-takeoff` and `jump-land` with `surface: 'snow'`.

## Blender clips added

`tools/blender/skate_clips.py` now also makes these clips, on the same rig and with the same IK feet:
- `Walk` (0.6 s, small quick steps)
- `WalkFast` (0.5 s, brisk trot)
- `WarmUp` (hands to the fire)
- `Sit` (the game places her hips on the seat)
