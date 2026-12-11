# Stage 08E: the shop interiors

The three shops keep their layout and every interaction. They now carry detailed, textured props, and the kit's flat materials are textured too.

## A prop library (`src/interiors/props/`)

**`PropTextures.js`** paints textures on canvases at load: wood grain, glazes, woven fabric, tartan, plush fur, burlap with a miller's mark, wicker, bread crusts, gingerbread, wrapping papers (stars, stripes, dots, snowflakes), jar labels, brushed metal, stone and lime plaster. Most come with a normal map made from their own height, so weave, grain and crust catch the lamplight.

**`PropLibrary.js`** holds the models: real geometry (lathe-turned, extruded, swept along curves). Geometries and materials are shared between copies, and each shop's dressing is merged by material at the end.

| Shop | Props |
|---|---|
| Café | Glazed mugs with handles (empty, or full of cocoa and cream); glass jars with turned lids, visible contents (cocoa beans, marshmallows, candy canes, cinnamon) and paper labels; syrup bottles with pourers; a two-group espresso machine (brushed steel, red enamel, gauges, portafilters, steam wand, cup warmer); a burr grinder; piped cushions |
| Gift shop | Plush teddy bears with satin bows; a painted wooden train (locomotive with boiler bands, chimney and cab, a log wagon and a gift wagon) on an oval of track; nutcracker soldiers; wrapped gifts with crossed ribbons and two-loop bows; open boxes of glass baubles |
| Bakery | Croissants (a swept crescent of rolled layers); cinnamon rolls (a coiled spiral with an icing drizzle); iced gingerbread men; cinnamon stars; drip-frosted Christmas cakes with berries and holly; scored round loaves, baguettes and stollen; wicker baskets with gingham cloths; sagging flour sacks; wooden trays |

## Dressing

- **Café:**
  - Labelled jars and syrup bottles on the upper shelf, and glazed mugs on the lower.
  - The espresso machine and grinder in place of the boxy coffee machine.
  - A frosted cake on the cake stand.
  - Cinnamon rolls on saucers at the tables, and a fourth table set in the middle of the room.
  - Piped cushions on the bench and armchair.
- **Gift shop:**
  - Teddies, patterned gifts, nutcrackers and bauble boxes on the shelves.
  - Large nutcrackers standing guard on top of the shelf units.
  - The train running round a snowy display table with a little fir.
  - A round dais stacked with gifts and a teddy.
  - Gifts, bauble boxes and a nutcracker on the counter.
  - Patterned paper on the interactive presents.
- **Bakery:**
  - Three dense rows of pastries in the case, on wooden trays.
  - Labelled jars and loaves on the back shelves.
  - A three-tier stand of cakes, stollen and croissants.
  - Flour sacks by the oven and in the front corner.
  - A bread rack of wicker baskets.
  - A basket of baguettes and a tray of gingerbread men on the case.
- **Indoor Christmas trees:** a small fir from the conifer system (no snow indoors) in a wooden tub, with baubles and lights on its branch tips. These replace the stacked cones.
- **Kit materials:** textured instead of flat:
  - Wood: dark wood grain.
  - Stone: speckled.
  - Mugs and jars: glazed ceramics.
  - Cushions and felt: woven fabric.
  - Bakery walls: lime plaster.

## Two old bugs found and fixed

The gift shop's wall shelf units and the bakery's back shelving were solid wooden boxes. Everything "on" their shelves sat inside the box and could never be seen. They are now open shelving (back, sides, top and shelves).

## Checks

- **Interaction zones:** every zone in all three shops still stands on free floor, with at least 0.29 m clearance. That minimum is the armchair zone, which wasn't moved.
  - Café: cocoa, fire, bench, armchair.
  - Gift shop: three presents, two globes, ornaments.
  - Bakery: counter, gingerbread, oven.
- **Doors:** all three entry points are clear.
- **New furniture:** the train table, gift dais, cake stand, bread rack and sacks register in each room's collision.
- **Cost:** about 150–200 more draw calls per interior view after merging. Frame time was 3.3–4.8 ms against 3.2–3.8 ms before, within the run-to-run noise of the loaded machine.
