# Shop interiors (Stage 06)

Three shops can be entered: the **Hot Chocolate Café**, the **Christmas Gift Shop** and the **Winter Bakery**. The other four (Ornaments, Mulled Cider, Chestnuts and Wooden Toys) still show their names and "Opens soon".

## Visiting

1. Walk up to a shop door. The prompt reads "E · Enter the Hot Chocolate Café" (or the other shop's name).
2. Press E. She walks up to the door, it swings open on a warm glow, and she walks over the step and inside. The camera follows her through and draws closer for the smaller room. The door closes behind her.
3. Inside, "E · Exit to the village" by the door reverses it and puts her back in front of the same door.

This works the same in third person (Explore) and first person.

**From anywhere:** the Destinations menu (see `docs/travel.md`) has an **Enter** shortcut beside each shop, which travels there and walks her in through the door.

| Shop | What you can do |
|---|---|
| Café | Pick up a hot chocolate: it steams in her cupped hands and she carries it while walking. You can put it back. Warm up by the fire. Sit on the cushioned bench or in the armchair by the fire. |
| Gift Shop | Open three presents, each hiding a surprise (a teddy bear, a glowing golden star, a little snowman), and wrap them up again. Shake two snow globes (the snow swirls and settles). Inspect the three special ornaments on the tree in turn. |
| Bakery | Choose a pastry at the counter (four to try, presented on a plate with steam). Inspect the gingerbread man (he hops and waves). Peek into the brick oven (the door drops open and the glow brightens). |

There are 16 little surprises to find. A counter at the top right shows progress while she's in a shop, and it's remembered in this browser.

## How it works

| Piece | File | Role |
|---|---|---|
| `ShopInteriorManager` | `src/interiors/ShopInteriorManager.js` | Door sequences, visibility, prebuilding, collectibles |
| `InteriorKit` | `src/interiors/InteriorKit.js` | Shared materials and textures, the room shell, furniture, fire, steam, string lights |
| `ShopInterior` | `src/interiors/ShopInterior.js` | Base class for one shop |
| `HotChocolateCafe` | `src/interiors/HotChocolateCafe.js` | Café |
| `ChristmasGiftShop` | `src/interiors/ChristmasGiftShop.js` | Gift Shop |
| `WinterBakery` | `src/interiors/WinterBakery.js` | Bakery |
| `ShopDoorController` | `src/interiors/ShopDoorController.js` | The door leaves |
| `InteriorCollision` | `src/interiors/InteriorCollision.js` | Room collision and camera limits |
| `InteriorCameraController` | `src/interiors/InteriorCameraController.js` | Camera distance and obstruction space |
| `InteriorLighting` | `src/interiors/InteriorLighting.js` | Three pooled warm lights |
| `CollectibleManager` | `src/interiors/CollectibleManager.js` | Tracks the 16 surprises |
| `InteractionManager` | `src/systems/InteractionManager.js` | Zones now carry a `place` |

**Interiors live inside the real buildings.**
- **Room shell:** each one is built in its building's own coordinates. The walls have real openings exactly where the outside has windows and a door, so you see the village through the windows and out of the open door.
- **What gets drawn depends on where the camera is.** While the camera is inside a shop's room, that building's exterior is hidden, its interior is drawn, and the snow shader skips the room's volume. Everywhere else the building looks exactly as before and the interior isn't drawn. Because this follows the camera, walking through the door is continuous in every view (Explore, First Person, Cinematic, Village), and the exterior is never see-through.
- **Doors:** door leaves sit just proud of the painted door and swing into the shop. While they're open and you're outside, a warm glow stands in for the room until the camera passes through.
- **Collision:** each room has its own 8 cm grid and distance field over the furniture footprints, with the same interface as the village collision. Walking slides along counters and tables, and the third-person camera stays inside the walls and under the ceiling.
- **Lighting:** three warm point lights exist from the start and sit at zero outside, so going in never changes the light count (which would recompile every material). Inside, they move to the shop's lamps and the fire, with a flicker. Wood materials carry a faint warm self-light for the bounce of a lamp-lit room.
- **Loading:** an interior is built the first time she comes within 16 m of its door, and its materials are compiled then, so the first look inside doesn't stutter. Textures and materials are shared between shops.

**New Blender clip:** `HoldMug`, both hands cupped round a mug at chest height, made by `tools/blender/skate_clips.py`.

**Sound hooks added:** `door` (open and close), plus `interact`, which every interaction already fires.
