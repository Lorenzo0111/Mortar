# Example builds

### Example: bridge

Half of a stone arch bridge: a solid body with two arches cut through it. */
function Half() {
  return (
    <Group>
      <Box from={[0, 0, 0]} to={[11, 4, 4]} material={stone} />
      <Repeat count={2} step={[6, 0, 0]}>
        <Arch at={[1, 0, 0]} width={4} height={4} thickness={1} depth={5} material={stone} />
      </Repeat>
      <Box from={[0, 5, 0]} to={[11, 5, 4]} material="stone_brick_slab[type=top]" />
    </Group>
  );
}

/** A stone arch bridge, mirrored for symmetry, with a fenced deck and lanterns.

```tsx
import { Arch, Box, Fence, Lighting, Mirror, pattern, Repeat, Group } from "@mortar-build/core";

const stone = pattern({ stone_bricks: 5, mossy_stone_bricks: 2, cracked_stone_bricks: 1 });

/** Half of a stone arch bridge: a solid body with two arches cut through it. */
function Half() {
  return (
    <Group>
      <Box from={[0, 0, 0]} to={[11, 4, 4]} material={stone} />
      <Repeat count={2} step={[6, 0, 0]}>
        <Arch at={[1, 0, 0]} width={4} height={4} thickness={1} depth={5} material={stone} />
      </Repeat>
      <Box from={[0, 5, 0]} to={[11, 5, 4]} material="stone_brick_slab[type=top]" />
    </Group>
  );
}

/** A stone arch bridge, mirrored for symmetry, with a fenced deck and lanterns. */
export default function Bridge() {
  return (
    <Group>
      <Half />
      <Group at={[12, 0, 0]}>
        <Mirror axis="x"><Half /></Mirror>
      </Group>
      <Fence from={[0, 6, 0]} to={[23, 6, 4]} material="stone_brick" />
      <Lighting from={[0, 7, 0]} to={[23, 7, 0]} spacing={6} material="lantern" />
      <Lighting from={[0, 7, 4]} to={[23, 7, 4]} spacing={6} material="lantern" />
    </Group>
  );
}
```

### Example: castle

A small square castle: a gatehouse at the front, round corner towers at the back and thick walls between them.

```tsx
import { Group, Theme, themes } from "@mortar-build/core";
import { CastleWall, Gate, Tower } from "@mortar-build/kit-medieval";

/** A small square castle: a gatehouse at the front, round corner towers at the back and thick walls between them. */
export default function Castle() {
  return (
    <Theme value={themes.medieval}>
      <Group at={[0, 0, 28]}>
        <Gate width={4} height={6} wallHeight={8} wing={5} />
      </Group>
      <Tower at={[0, 0, 0]} radius={3} height={12} top="crenellated" />
      <Tower at={[21, 0, 0]} radius={3} height={12} top="crenellated" />
      <CastleWall at={[7, 0, 2]} length={14} height={8} />
      <CastleWall at={[2, 0, 7]} length={19} height={8} axis="z" />
      <CastleWall at={[23, 0, 7]} length={19} height={8} axis="z" />
    </Theme>
  );
}
```

### Example: chapel

A stone chapel: a steep gable nave with arched windows cut into thick walls, and a bell tower with a spire.

```tsx
import { Arch, Box, Cone, Cylinder, Door, Floor, Lighting, Roof, Theme, themes, Walls } from "@mortar-build/core";

/** A stone chapel: a steep gable nave with arched windows cut into thick walls, and a bell tower with a spire. */
export default function Chapel() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[9, 17]} />
      <Walls at={[0, 1, 0]} size={[9, 17]} height={6} corners="stone_bricks">
        <Door side="front" width={2} material="dark_oak" />
      </Walls>
      {[3, 7, 11].map((z) => (
        <>
          <Arch at={[0, 2, z]} width={2} height={4} axis="z" material="chiseled_stone_bricks" thickness={0} />
          <Arch at={[8, 2, z]} width={2} height={4} axis="z" material="chiseled_stone_bricks" thickness={0} />
          <Box from={[0, 2, z]} to={[0, 5, z + 1]} material="glass_pane" />
          <Box from={[8, 2, z]} to={[8, 5, z + 1]} material="glass_pane" />
        </>
      ))}
      <Roof at={[0, 7, 0]} size={[9, 17]} type="gable" pitch={2} material="deepslate_tile" />
      <Lighting from={[2, 6, 2]} to={[6, 6, 14]} spacing={4} hanging />
      <Cylinder at={[4, 0, 21]} radius={3} height={14} material="stone_bricks" hollow />
      <Box from={[4, 1, 18]} to={[4, 2, 18]} material="air" />
      <Box from={[1, 10, 21]} to={[7, 11, 21]} material="air" />
      <Cone at={[4, 14, 21]} radius={3.5} height={8} material="deepslate_tiles" />
    </Theme>
  );
}
```

### Example: cottage

A small cottage: stone base, timber walls, gable roof.

```tsx
import { Door, Floor, Lighting, Roof, Theme, themes, Walls, Window, pattern } from "@mortar-build/core";

/** A small cottage: stone base, timber walls, gable roof. */
export default function Cottage() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[9, 7]} material={pattern({ cobblestone: 3, mossy_cobblestone: 1 })} />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="spruce_planks" frame>
        <Door side="front" />
        <Window side="front" count={2} shutters />
        <Window side="left" />
        <Window side="right" />
        <Window side="back" count={2} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" fill="spruce_planks" />
      <Lighting from={[2, 4, 2]} to={[6, 4, 4]} spacing={4} hanging />
    </Theme>
  );
}
```

### Example: desert-pyramid

A stepped desert pyramid: shrinking sandstone layers with a darker base, an entrance carved into the front and a gold cap.

```tsx
import { Block, Box, gradient, Repeat, Theme, themes } from "@mortar-build/core";

/** A stepped desert pyramid: shrinking sandstone layers with a darker base, an entrance carved into the front and a gold cap. */
export default function DesertPyramid() {
  const steps = 8;
  const base = 2 * steps + 1;
  const stone = gradient({ axis: "y", to: steps, stops: ["cut_sandstone", "sandstone", "smooth_sandstone"] });
  return (
    <Theme value={themes.desert}>
      <Repeat count={steps} step={[1, 1, 1]}>
        {(i) => <Box size={[base - 2 * i, 1, base - 2 * i]} material={stone} />}
      </Repeat>
      <Box from={[steps - 1, 0, base - 3]} to={[steps + 1, 2, base - 1]} material="air" />
      <Block at={[steps, 0, base - 4]} id="chiseled_sandstone" />
      <Block at={[steps, steps, steps]} id="gold_block" />
    </Theme>
  );
}
```

### Example: forest

One tree; its height and crown size vary with its index so a forest doesn't look copy-pasted. */
function Tree(props: { index: number; wood: "oak" | "birch" | "spruce" }) {
  const salt = useContext(Seed) + props.index * 7919;
  const height = 4 + (salt % 4);
  const crown = 2 + ((salt >> 3) % 2);
  const leaves = `${props.wood}_leaves[persistent=true]`;
  return (
    <Group>
      <Box from={[crown, 0, crown]} to={[crown, height, crown]} material={`${props.wood}_log`} />
      {props.wood === "spruce" ? (
        <>
          <Cylinder at={[crown, height - 2, crown]} radius={crown + 0.5} height={2} material={leaves} />
          <Cylinder at={[crown, height, crown]} radius={crown - 0.5} height={2} material={leaves} />
        </>
      ) : (
        <Sphere center={[crown, height + 1, crown]} radius={crown + 0.4} material={leaves} />
      )}
      <Translate by={[crown, height, crown]}>
        <Box size={[1, 1, 1]} material={`${props.wood}_log`} />
      </Translate>
    </Group>
  );
}

/** A small mixed forest on a mossy floor: 12 trees laid out with <Grid>, each varied by its index.

```tsx
import { Box, Cylinder, Grid, Group, pattern, Sphere, Translate, useContext, createContext } from "@mortar-build/core";

const Seed = createContext(0, "TreeSeed");

/** One tree; its height and crown size vary with its index so a forest doesn't look copy-pasted. */
function Tree(props: { index: number; wood: "oak" | "birch" | "spruce" }) {
  const salt = useContext(Seed) + props.index * 7919;
  const height = 4 + (salt % 4);
  const crown = 2 + ((salt >> 3) % 2);
  const leaves = `${props.wood}_leaves[persistent=true]`;
  return (
    <Group>
      <Box from={[crown, 0, crown]} to={[crown, height, crown]} material={`${props.wood}_log`} />
      {props.wood === "spruce" ? (
        <>
          <Cylinder at={[crown, height - 2, crown]} radius={crown + 0.5} height={2} material={leaves} />
          <Cylinder at={[crown, height, crown]} radius={crown - 0.5} height={2} material={leaves} />
        </>
      ) : (
        <Sphere center={[crown, height + 1, crown]} radius={crown + 0.4} material={leaves} />
      )}
      <Translate by={[crown, height, crown]}>
        <Box size={[1, 1, 1]} material={`${props.wood}_log`} />
      </Translate>
    </Group>
  );
}

/** A small mixed forest on a mossy floor: 12 trees laid out with <Grid>, each varied by its index. */
export default function Forest() {
  const woods = ["oak", "birch", "spruce"] as const;
  return (
    <Seed.Provider value={3}>
      <Box size={[30, 1, 24]} material={pattern({ grass_block: 6, moss_block: 2, coarse_dirt: 1, podzol: 1 })} />
      <Group at={[1, 1, 1]}>
        <Grid cols={4} gap={1}>
          {Array.from({ length: 12 }, (_, i) => (
            <Tree index={i} wood={woods[(i * 5) % 3]!} />
          ))}
        </Grid>
      </Group>
    </Seed.Provider>
  );
}
```

### Example: garden

A walled flower garden: grass beds with mixed flowers, gravel paths, hedges and a well in the middle.

```tsx
import { Block, Box, Floor, Path, pattern, Polygon, Repeat, Theme, themes } from "@mortar-build/core";
import { Well } from "@mortar-build/kit-medieval";

const flowers = pattern({ poppy: 2, dandelion: 2, cornflower: 2, oxeye_daisy: 2, allium: 1, azure_bluet: 1, short_grass: 6 });

/** A walled flower garden: grass beds with mixed flowers, gravel paths, hedges and a well in the middle. */
export default function Garden() {
  return (
    <Theme value={themes.plain}>
      <Floor size={[21, 21]} material="grass_block" />
      <Box from={[1, 1, 1]} to={[19, 1, 19]} material={flowers} />
      <Path points={[[10, 0], [10, 20]]} width={3} material="gravel" />
      <Path points={[[0, 10], [20, 10]]} width={3} material="gravel" />
      <Box from={[9, 1, 0]} to={[11, 1, 20]} material="air" />
      <Box from={[0, 1, 9]} to={[20, 1, 11]} material="air" />
      <Polygon points={[[6, 6], [14, 6], [14, 14], [6, 14]]} y={0} material="stone_bricks" />
      <Box from={[6, 1, 6]} to={[14, 1, 14]} material="air" />
      <Well at={[8, 1, 8]} />
      <Box from={[0, 1, 0]} to={[20, 2, 20]} material="oak_leaves[persistent=true]" walls />
      <Box from={[9, 1, 0]} to={[11, 2, 0]} material="air" />
      <Box from={[9, 1, 20]} to={[11, 2, 20]} material="air" />
      <Box from={[0, 1, 9]} to={[0, 2, 11]} material="air" />
      <Box from={[20, 1, 9]} to={[20, 2, 11]} material="air" />
      <Repeat count={4} step={[0, 0, 0]}>
        {(i) => <Block at={[i % 2 ? 2 : 18, 1, i < 2 ? 2 : 18]} id="flowering_azalea" />}
      </Repeat>
    </Theme>
  );
}
```

### Example: gatehouse

A castle gatehouse from kit-medieval: two crenellated towers and an arched gate.

```tsx
import { Theme, themes } from "@mortar-build/core";
import { Gate } from "@mortar-build/kit-medieval";

/** A castle gatehouse from kit-medieval: two crenellated towers and an arched gate. */
export default function Gatehouse() {
  return (
    <Theme value={themes.medieval}>
      <Gate width={4} height={6} wallHeight={9} wing={4} />
    </Theme>
  );
}
```

### Example: hollow-box

The smallest useful build: a hollow stone box with a correctly facing oak door in the front (south) wall.

```tsx
import { Box, Walls, Door, Floor } from "@mortar-build/core";

/** The smallest useful build: a hollow stone box with a correctly facing oak door in the front (south) wall. */
export default function HollowBox() {
  return (
    <>
      <Floor size={[7, 7]} material="cobblestone" />
      <Walls at={[0, 1, 0]} size={[7, 7]} height={4} material="stone_bricks" corners={false}>
        <Door side="front" material="oak" />
      </Walls>
      <Box from={[0, 5, 0]} to={[6, 5, 6]} material="stone_brick_slab" />
    </>
  );
}
```

### Example: lighthouse

A striped lighthouse: a tapering tower, a glass lantern room and a copper dome, using gradient() and Repeat.

```tsx
import { Block, Cylinder, Dome, gradient, Group, Ladder, Pillar, Repeat } from "@mortar-build/core";

/** A striped lighthouse: a tapering tower, a glass lantern room and a copper dome, using gradient() and Repeat. */
export default function Lighthouse() {
  const stripes = (y: number) => (Math.floor(y / 3) % 2 === 0 ? "white_concrete" : "red_concrete");
  return (
    <Group>
      <Cylinder at={[6, 0, 6]} radius={6} height={2} material={gradient({ axis: "y", to: 1, stops: ["stone_bricks", "polished_andesite"] })} />
      <Repeat count={6} step={[0, 3, 0]}>
        {(i) => <Cylinder at={[6, 2, 6]} radius={4.5 - i * 0.3} height={3} material={stripes(i * 3)} hollow />}
      </Repeat>
      <Pillar at={[6, 2, 6]} height={18} material="stone_bricks" />
      <Ladder at={[6, 2, 5]} height={18} facing="north" />
      <Cylinder at={[6, 20, 6]} radius={4} height={1} material="polished_andesite" />
      <Cylinder at={[6, 21, 6]} radius={3} height={3} material="glass" hollow />
      <Block at={[6, 21, 6]} id="sea_lantern" />
      <Block at={[6, 22, 6]} id="sea_lantern" />
      <Dome center={[6, 24, 6]} radius={3} material="waxed_oxidized_copper" />
    </Group>
  );
}
```

### Example: market

One market stall: a counter, four posts and a striped wool awning in the stall's colour. */
function Stall(props: { color: (typeof AWNINGS)[number] }) {
  return (
    <>
      <Box from={[0, 0, 0]} to={[4, 0, 0]} material="spruce_planks" />
      <Block at={[1, 1, 0]} id="barrel[facing=up]" />
      <Block at={[3, 1, 0]} id="hay_block" />
      {[[0, 0], [4, 0], [0, 3], [4, 3]].map(([x, z]) => <Pillar at={[x!, 0, z!]} height={3} material="spruce_fence" />)}
      <Repeat count={5} step={[1, 0, 0]}>
        {(i) => <Box from={[0, 3, -1]} to={[0, 3, 3]} material={i % 2 ? "white_wool" : `${props.color}_wool`} />}
      </Repeat>
    </>
  );
}

/** A market square: a cobbled plaza with a grid of colourful stalls.

```tsx
import { Block, Box, Floor, Grid, Group, pattern, Pillar, Repeat, Theme, themes } from "@mortar-build/core";

const AWNINGS = ["red", "yellow", "blue", "lime", "orange", "cyan"] as const;

/** One market stall: a counter, four posts and a striped wool awning in the stall's colour. */
function Stall(props: { color: (typeof AWNINGS)[number] }) {
  return (
    <>
      <Box from={[0, 0, 0]} to={[4, 0, 0]} material="spruce_planks" />
      <Block at={[1, 1, 0]} id="barrel[facing=up]" />
      <Block at={[3, 1, 0]} id="hay_block" />
      {[[0, 0], [4, 0], [0, 3], [4, 3]].map(([x, z]) => <Pillar at={[x!, 0, z!]} height={3} material="spruce_fence" />)}
      <Repeat count={5} step={[1, 0, 0]}>
        {(i) => <Box from={[0, 3, -1]} to={[0, 3, 3]} material={i % 2 ? "white_wool" : `${props.color}_wool`} />}
      </Repeat>
    </>
  );
}

/** A market square: a cobbled plaza with a grid of colourful stalls. */
export default function Market() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[25, 19]} material={pattern({ cobblestone: 4, stone_bricks: 3, mossy_cobblestone: 1, andesite: 1 })} />
      <Group at={[2, 1, 2]}>
        <Grid cols={3} gap={[3, 4]}>
          {AWNINGS.map((color) => (
            <Stall color={color} />
          ))}
        </Grid>
      </Group>
    </Theme>
  );
}
```

### Example: modern-house

A modern two-level villa: white concrete, wide glass, flat roofs and an open terrace on the cantilevered upper floor.

```tsx
import { Box, Door, Floor, Lighting, Pillar, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

/** A modern two-level villa: white concrete, wide glass, flat roofs and an open terrace on the cantilevered upper floor. */
export default function ModernHouse() {
  return (
    <Theme value={themes.modern}>
      <Floor size={[15, 9]} material="polished_andesite" />
      <Walls at={[0, 1, 0]} size={[15, 9]} height={4} corners="light_gray_concrete">
        <Door side="front" width={2} material="birch" />
        <Window side="front" count={2} width={4} height={3} />
        <Window side="back" count={3} width={3} />
        <Window side="left" width={5} />
        <Window side="right" width={5} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[15, 9]} type="flat" overhang={1} material="polished_andesite" />
      <Walls at={[4, 6, 0]} size={[11, 7]} height={3} corners={false}>
        <Window side="front" count={2} width={3} />
        <Window side="right" width={3} />
        <Window side="left" width={3} />
      </Walls>
      <Roof at={[4, 9, 0]} size={[11, 7]} type="flat" overhang={1} material="polished_andesite" />
      <Box from={[0, 6, 7]} to={[3, 6, 8]} material="smooth_quartz_slab" />
      <Pillar at={[0, 6, 8]} height={1} material="glass_pane" />
      <Lighting from={[2, 4, 2]} to={[12, 4, 6]} spacing={5} />
    </Theme>
  );
}
```

### Example: nordic-longhouse

A long Nordic hall: low spruce walls on a stone base, a steep spruce roof and a fenced yard.

```tsx
import { Door, Fence, Floor, Lighting, Path, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

/** A long Nordic hall: low spruce walls on a stone base, a steep spruce roof and a fenced yard. */
export default function NordicLonghouse() {
  return (
    <Theme value={themes.nordic}>
      <Floor size={[19, 9]} material={themes.nordic.foundation} />
      <Walls at={[0, 1, 0]} size={[19, 9]} height={3} frame>
        <Door side="front" width={2} />
        <Window side="front" count={4} />
        <Window side="back" count={4} />
        <Door side="left" />
      </Walls>
      <Roof at={[0, 4, 0]} size={[19, 9]} type="gable" pitch={2} fill="spruce_planks" />
      <Lighting from={[2, 3, 2]} to={[16, 3, 6]} spacing={4} hanging />
      <Fence from={[-3, 0, -3]} to={[21, 0, 13]} material="spruce" gate="front" />
      <Path points={[[9, 9], [9, 12]]} width={2} />
    </Theme>
  );
}
```

### Example: obelisk

An obelisk on a stepped octagonal plinth, built with <Polygon>, <Extrude>, <Stack> and a <Cone> tip.

```tsx
import { Box, Cone, Extrude, gradient, Polygon, Stack } from "@mortar-build/core";

/** An obelisk on a stepped octagonal plinth, built with <Polygon>, <Extrude>, <Stack> and a <Cone> tip. */
export default function Obelisk() {
  const octagon = (r: number, c: number) =>
    [[c - r / 2, c - r], [c + r / 2, c - r], [c + r, c - r / 2], [c + r, c + r / 2], [c + r / 2, c + r], [c - r / 2, c + r], [c - r, c + r / 2], [c - r, c - r / 2]] as const;
  return (
    <Stack>
      <Polygon points={octagon(8, 8)} material="polished_andesite" />
      <Polygon points={octagon(6, 8).map(([x, z]) => [x, z] as const)} material="stone_bricks" />
      <Extrude points={octagon(4, 8)} height={2} material="chiseled_stone_bricks" />
      <Box from={[6, 0, 6]} to={[10, 13, 10]} material={gradient({ axis: "y", to: 13, stops: ["polished_granite", "smooth_quartz"] })} />
      <Cone at={[8, 0, 8]} radius={2.6} height={4} material="gold_block" />
    </Stack>
  );
}
```

### Example: observatory

An observatory: a square stone hall with a round drum and a glass dome on top, reached by an outside staircase.

```tsx
import { Cylinder, Dome, Door, Floor, Lighting, Staircase, Theme, themes, Walls, Window } from "@mortar-build/core";

/** An observatory: a square stone hall with a round drum and a glass dome on top, reached by an outside staircase. */
export default function Observatory() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[13, 13]} />
      <Walls at={[0, 1, 0]} size={[13, 13]} height={5} frame>
        <Door side="front" width={2} />
        <Window side="left" count={2} height={3} />
        <Window side="right" count={2} height={3} />
        <Window side="back" count={3} height={3} />
      </Walls>
      <Floor at={[0, 6, 0]} size={[13, 13]} material="polished_andesite" border="stone_bricks" />
      <Cylinder at={[6, 7, 6]} radius={5} height={2} material="stone_bricks" hollow />
      <Dome center={[6, 9, 6]} radius={5} material="light_blue_stained_glass" hollow />
      <Staircase at={[13, 1, 3]} direction="back" steps={5} material="stone_brick" solid />
      <Lighting from={[2, 5, 2]} to={[10, 5, 10]} spacing={4} hanging />
    </Theme>
  );
}
```

### Example: pagoda

A three-tier pagoda: each storey is smaller than the one below, with its own wide hip roof.

```tsx
import { Door, Floor, Group, Lighting, Pillar, Roof, Theme, Walls, Window } from "@mortar-build/core";

/** A three-tier pagoda: each storey is smaller than the one below, with its own wide hip roof. */
export default function Pagoda() {
  const tiers = [11, 9, 7];
  let y = 1;
  return (
    <Theme value={{ wall: "red_terracotta", trim: "dark_oak_log", roof: "deepslate_tile", floor: "dark_oak_planks", glass: "white_stained_glass_pane", wood: "dark_oak", light: "lantern" }}>
      <Floor size={[11, 11]} material="polished_deepslate" />
      {tiers.map((size, i) => {
        const at = (11 - size) / 2;
        const base = y;
        y += 5;
        return (
          <Group at={[at, base, at]}>
            <Walls size={[size, size]} height={3}>
              {i === 0 && <Door side="front" />}
              <Window side="left" />
              <Window side="right" />
              {i > 0 && <Window side="front" />}
              <Window side="back" />
            </Walls>
            <Floor at={[0, 3, 0]} size={[size, size]} />
            <Roof at={[0, 4, 0]} size={[size, size]} type="hip" overhang={2} />
            <Lighting from={[1, 2, 1]} to={[size - 2, 2, size - 2]} spacing={4} hanging />
          </Group>
        );
      })}
      <Pillar at={[5, y - 1, 5]} height={3} material="gold_block" capital="lightning_rod" />
    </Theme>
  );
}
```

### Example: pier

A harbour pier over water: a plank deck on log piles, fences along the edges, lanterns and a ladder of stairs down to the water.

```tsx
import { Box, Fence, Fill, Lighting, Pillar, Repeat, Staircase, Theme, themes } from "@mortar-build/core";

/** A harbour pier over water: a plank deck on log piles, fences along the edges, lanterns and a ladder of stairs down to the water. */
export default function Pier() {
  return (
    <Theme value={themes.nordic}>
      <Fill from={[-4, 0, -2]} to={[10, 2, 26]} material="water" replace="all" />
      <Repeat count={7} step={[0, 0, 4]}>
        <Pillar at={[0, 0, 0]} height={4} material="spruce_log" />
        <Pillar at={[6, 0, 0]} height={4} material="spruce_log" />
      </Repeat>
      <Box from={[0, 4, 0]} to={[6, 4, 24]} material="spruce_planks" />
      <Box from={[-3, 4, 20]} to={[0, 4, 24]} material="spruce_planks" />
      <Fence from={[0, 5, 0]} to={[6, 5, 24]} material="spruce" gate="back" />
      <Lighting from={[0, 6, 0]} to={[6, 6, 24]} spacing={6} material="lantern" />
      <Staircase at={[-3, 1, 19]} direction="front" steps={3} material="spruce" solid />
    </Theme>
  );
}
```

### Example: showcase



```tsx
import { Cone, Cylinder, Door, Fence, Floor, Group, Path, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

function HipHouse() {
  return (
    <Theme value={themes.nordic}>
      <Floor size={[9, 9]} />
      <Walls at={[0, 1, 0]} size={[9, 9]} height={4}>
        <Door side="front" width={2} />
        <Window side="left" width={2} />
        <Window side="right" width={2} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 9]} type="hip" material="spruce" />
    </Theme>
  );
}

function Tower() {
  return (
    <Group at={[16, 0, 2]}>
      <Cylinder at={[3, 0, 3]} radius={3} height={10} material="stone_bricks" hollow />
      <Cone at={[3, 10, 3]} radius={4} height={6} material="dark_oak_planks" />
    </Group>
  );
}

export default function Showcase() {
  return (
    <>
      <HipHouse />
      <Tower />
      <Fence from={[-3, 1, -3]} to={[11, 1, 13]} material="oak" gate="front" />
      <Path points={[[4, 13], [4, 18]]} width={3} y={0} />
    </>
  );
}
```

### Example: village

A small village square from kit-medieval parts: three houses, a tower and a well.

```tsx
import { Group, Path, pattern, Theme, themes } from "@mortar-build/core";
import { House, Tower, Well } from "@mortar-build/kit-medieval";

/** A small village square from kit-medieval parts: three houses, a tower and a well. */
export default function Village() {
  const road = pattern({ gravel: 3, dirt_path: 4, coarse_dirt: 1, cobblestone: 1 });
  return (
    <Theme value={themes.medieval}>
      <House at={[0, 0, 0]} size={[9, 7]} chimney />
      <House at={[13, 0, 0]} size={[11, 7]} floors={2} roof="hip" />
      <House at={[28, 0, 0]} size={[9, 9]} theme={themes.nordic} />
      <Group at={[2, 0, 18]}>
        <Tower radius={3} height={14} />
      </Group>
      <Well at={[16, 0, 12]} />
      <Path points={[[4, 9], [4, 11], [32, 11], [32, 10]]} width={3} material={road} />
      <Path points={[[18, 8], [18, 11]]} width={1} material={road} />
    </Theme>
  );
}
```

### Example: windmill

A windmill: a tapering stone tower, a conical roof and four sails built from lines of planks and fences.

```tsx
import { Block, Cone, Cylinder, Group, Line, Theme, themes } from "@mortar-build/core";

/** A windmill: a tapering stone tower, a conical roof and four sails built from lines of planks and fences. */
export default function Windmill() {
  const hub: [number, number, number] = [5, 13, 11];
  const sails = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const;
  return (
    <Theme value={themes.medieval}>
      <Cylinder at={[5, 0, 5]} radius={4.5} height={4} hollow />
      <Cylinder at={[5, 4, 5]} radius={4} height={4} hollow />
      <Cylinder at={[5, 8, 5]} radius={3.5} height={4} hollow />
      <Cone at={[5, 12, 5]} radius={4.5} height={6} material="dark_oak_planks" />
      <Block at={[5, 13, 10]} id="dark_oak_log[axis=z]" />
      <Block at={hub} id="dark_oak_log[axis=z]" />
      <Group>
        {sails.map(([dx, dy]) => (
          <>
            <Line from={hub} to={[hub[0] + dx * 7, hub[1] + dy * 7, hub[2]]} material="dark_oak_fence" />
            <Line from={[hub[0] + dx * 2 + dy, hub[1] + dy * 2 - dx, hub[2]]} to={[hub[0] + dx * 7 + dy, hub[1] + dy * 7 - dx, hub[2]]} material="white_wool" />
          </>
        ))}
      </Group>
      <Block at={[5, 0, 9]} id="spruce_door[facing=north,half=lower]" />
      <Block at={[5, 1, 9]} id="spruce_door[facing=north,half=upper]" />
    </Theme>
  );
}
```
