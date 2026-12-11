# Destinations and quick travel (Stage 06.5)

The **Destinations** button in the dock (or **G**) opens a small menu above it. Pick a place with a click or its number key (1-8). **Esc** closes the menu.

| # | Destination | Where she arrives |
|---|---|---|
| 1 | Ice Skating Rink | At the gate, facing the ice. Press E to skate. |
| 2 | Hot Chocolate Café | About 4 m in front of the storefront, facing it. |
| 3 | Christmas Gift Shop | In front of the door and display windows. |
| 4 | Winter Bakery | In front of the shop window and door. |
| 5 | Fire Pit Plaza | Between two benches, 4.6 m from the fire, facing it. Press E to warm up. |
| 6 | Grand Christmas Tree | On the rink side, facing the tree and its presents. Press E to make a wish. |
| 7 | Illuminated Entrance | At the start of the arches, looking down them toward the village. |
| 8 | Sledding Hill | At the top of the toboggan run, beside the Start pavilion and the waiting sled. Press E to ride. |

The three shops also have an **Enter** button: she arrives, walks up to the door and goes in as usual. Travel never puts her inside a building by itself.

## Two ways to travel

The switch at the top of the menu chooses, and the choice is remembered in this browser.

- **Quick:** a short warm fade, she is set down, and the view opens on the destination.
- **Scenic:** the camera lifts straight up above her, sweeps high over the village and comes down behind her at the destination, in about 4.5-6.5 s. Any key, click or scroll skips to the landing (H still toggles the interface, for recording). From inside a shop, travel always uses the fade, since the camera can't fly up through the roof.

## Arriving

Wherever she was and whatever she was doing, she arrives standing on foot:
- **Tours and other states:** a running cinematic tour stops. Skating speed, sitting, warming up and door or gate walks are all cleared.
- **Skates:** the blades come off.
- **Leaving a shop:** a held mug goes back on its counter, the shop's lights go out, and outdoor collision and footprints return.
- **Safe spot:** each arrival spot is checked against the walkable grid. If anything solid is within 0.5 m, she is moved to the nearest free spot.
- **NPCs:** they keep skating throughout.

The camera keeps the viewer's choice:
- **First person:** she arrives looking at the destination, with a slight upward tilt at the tree.
- **Third person:** the camera sits behind her, raised and a little to one side, so the storefront, fire or tree shows past her shoulder. If a tree, lamp or wall would block that side, it uses the other side. Each destination has its own distance and angle.

`src/gameplay/QuickTravel.js` holds the destinations (spot, facing, camera distance, elevation and side angle, first-person pitch), the safe-spot search, the camera composition and the scenic flight path. Arrivals fire a `travel` sound hook.
