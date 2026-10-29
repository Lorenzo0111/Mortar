# Style guide: builds that look good

Flat, single-material boxes are the most common reason a build looks bad. These habits fix most of it.
Agents: follow them unless the user asks for something else.

## Depth

- **Never leave a large wall flat.** Frame it: `<Walls frame>` puts beams along the top and bottom,
  `corners` (on by default) puts log columns at the corners.
- **Recess windows and doors** or give them shutters (`<Window shutters>`), and put a stair or slab under
  windows as a sill.
- **Pillars** every 3–5 blocks on long walls (`<Pillar>`), slightly proud of the wall face.
- **Foundations**: one or two layers of a darker, rougher material (cobblestone, stone bricks) under the walls.

## Materials

- **Mix materials with `pattern()`** instead of using one block:
  `pattern({ stone_bricks: 6, cracked_stone_bricks: 2, mossy_stone_bricks: 1 })`.
  Keep the mix within one colour family; 70–80% of the main block reads best.
- **Use `gradient()`** for weathering: darker and mossier at the base, cleaner at the top.
- **Contrast trim and wall**: log or stripped-log trim against planks, plaster (white/light gray
  concrete or terracotta) against dark timber.
- **3–5 materials per building** is usually enough. Use a `<Theme>` so they stay consistent.

## Roofs

- **Always overhang** by at least one block (`overhang={1}`, the default).
- **Gable roofs** on rectangular buildings, ridge along the longer side (the default). **Hip roofs** for
  squarer or larger footprints.
- Use **a darker material for the roof** than the walls (dark oak, spruce, deepslate tiles).
- Fill gable ends with the wall material (`fill`) so the roof doesn't float.
- Add a **chimney** (`<House chimney>` or a `<Pillar>` of cobblestone poking through the roof).

## Proportions

- Storeys are **4–5 blocks** tall (walls of height 4 plus a floor). Doors are 2 tall, windows 2 tall
  with a 1-block sill.
- Odd widths (7, 9, 11) let doors and roof ridges sit exactly in the middle.
- Vary building sizes in a group; identical copies look artificial. Use the seed or index in a
  `<Repeat>` to vary them.

## Surroundings

- Paths (`<Path>`) between entrances, with a `pattern()` of gravel, dirt path and coarse dirt.
- Light every interior (`<Lighting>`) so mobs don't spawn; lanterns read better than torches.
- Fences, wells, and small details (barrels, hay bales, flower pots) make a place feel lived in.

## Checking your work

- Look at **several preview views**: `iso` (front), `iso-nw` (back), and `top` for the roof.
- Use `slice` views (`--views slice --y 2`) to check interiors and window placement.
- Treat every warning as a bug: unsupported torches, overlapping components and floating sand all show
  up in game.
