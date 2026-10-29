# Mortar primitive reference

Mortar is JSX for Minecraft builds: you describe a structure as code and the compiler turns it into a
`.schem` file for WorldEdit/FAWE/Axiom (or .nbt, .litematic, .mcfunction) plus preview images.

A build is a `.tsx` file whose default export is a component:

```tsx
import { Door, Floor, Roof, Walls, Window } from "@mortar-build/core";

export default function Cottage() {
  return (
    <>
      <Floor size={[9, 7]} material="cobblestone" />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="spruce_planks">
        <Door side="front" />
        <Window side="left" count={2} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" />
    </>
  );
}
```

## Conventions

- **Axes** match Minecraft: +X = east, +Y = up, +Z = south. The build's **front faces south**.
- **Sides**: `front` = south, `back` = north, `left` = west, `right` = east (left/right as seen looking at the front). Cardinal names work too.
- **Ranges are inclusive**: `from={[0,0,0]} to={[6,3,8]}` is 7×4×9, like `/fill`. **Sizes are counts**: `size={[7, 9]}`.
- **Positions** are relative to the parent; `<Group at>`/`<Translate by>` move everything inside.
- **Overlaps**: later siblings win. Separate components that overlap get a warning.
- **Materials** are a block ID with optional states (`"oak_stairs[facing=east]"`), a family part
  (`{ family: "spruce", part: "stairs" }`), `pattern()`/`gradient()`, or a function of the position.
  Primitives that need several shapes (roofs, stairs, doors, fences) take a **family name** like `"spruce"`, `"dark_oak"`, `"stone_brick"`.
- **Themes** give primitives their default materials: `<Theme value={themes.medieval}>`. Roles: wall, trim, roof, floor, accent, glass, wood, foundation, light.
- Block states are rotated and mirrored with `<Rotate>`/`<Mirror>`. Stair corners, fence/pane/wall connections and door/bed halves are fixed automatically.
- Use `mortar blocks search <words>` (or the `mortar_blocks` MCP tool) to find block IDs.

## Geometry

### <Block>

One block.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Position. Default [0, 0, 0]. |
| **id** | `BlockSpec \| Material` |  | Block ID, optionally with states: "oak_stairs[facing=east]". |
| states | `StateInput` |  | Block states, merged over any in `id`. |

```tsx
<Block at={[0, 0, 0]} id="lantern" states={{ hanging: true }} />
```

### <Box>

A solid or hollow cuboid.

| Prop | Type | Default | Description |
|---|---|---|---|
| from | `Vec3` |  | Inclusive min corner (with `to`). |
| to | `Vec3` |  | Inclusive max corner: from=[0,0,0] to=[6,3,8] is 7×4×9, like /fill. |
| at | `Vec3` | [0, 0, 0] | Min corner when using `size`. Default [0, 0, 0]. |
| size | `Vec3` |  | Size in blocks [x, y, z] (alternative to `to`). |
| material | `Material` | the theme's wall material | Default: the theme's wall material. |
| hollow | `boolean` |  | Only the shell (walls, floor and ceiling). |
| walls | `boolean` |  | Only the four vertical sides (combine with floor/ceiling). |
| floor | `boolean` |  | Only the bottom layer (combine with walls/ceiling). |
| ceiling | `boolean` |  | Only the top layer (combine with walls/floor). |
| fill | `Material` | untouched | For hollow boxes: what fills the inside, e.g. "air" to carve it. Default: untouched. |

```tsx
<Box from={[0, 0, 0]} to={[6, 3, 8]} material="stone_bricks" hollow />
```

### <Line>

A straight line of blocks between two points (3D Bresenham), both ends included.

| Prop | Type | Default | Description |
|---|---|---|---|
| **from** | `Vec3` |  |  |
| **to** | `Vec3` |  |  |
| material | `Material` |  |  |

```tsx
<Line from={[0, 0, 0]} to={[10, 5, 0]} material="oak_fence" />
```

### <Cylinder>

A cylinder (tower bodies, columns, wells).

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Centre of the base. Default [0, 0, 0]. |
| **radius** | `number` |  |  |
| **height** | `number` |  |  |
| material | `Material` |  |  |
| hollow | `boolean` |  | A tube: only the outer `thickness` blocks. |
| thickness | `number` | 1 | Wall thickness when hollow. Default 1. |
| caps | `boolean` |  | For hollow cylinders: also close the top and bottom. |
| axis | `"x" \| "y" \| "z"` | "y" | Axis the cylinder runs along. Default "y". |

```tsx
<Cylinder at={[0, 0, 0]} radius={4} height={12} material="stone_bricks" hollow />
```

### <Sphere>

A sphere.

| Prop | Type | Default | Description |
|---|---|---|---|
| center | `Vec3` | [0, 0, 0] | Centre. Default [0, 0, 0]. |
| **radius** | `number` |  |  |
| material | `Material` |  |  |
| hollow | `boolean` |  |  |
| thickness | `number` | 1 | Shell thickness when hollow. Default 1. |

```tsx
<Sphere center={[0, 8, 0]} radius={6} material="glass" hollow />
```

### <Dome>

The upper half of a sphere; `center` is the middle of its base.

| Prop | Type | Default | Description |
|---|---|---|---|
| center | `Vec3` | [0, 0, 0] | Centre. Default [0, 0, 0]. |
| **radius** | `number` |  |  |
| material | `Material` |  |  |
| hollow | `boolean` |  |  |
| thickness | `number` | 1 | Shell thickness when hollow. Default 1. |

```tsx
<Dome center={[8, 10, 8]} radius={8} material="copper_block" hollow />
```

### <Cone>

A cone narrowing upwards (spires, tree tops).

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Centre of the base. Default [0, 0, 0]. |
| **radius** | `number` |  |  |
| **height** | `number` |  |  |
| material | `Material` |  |  |
| hollow | `boolean` |  |  |

```tsx
<Cone at={[0, 12, 0]} radius={5} height={8} material="dark_oak_planks" />
```

### <Polygon>

A flat polygon on one layer: irregular floors, plazas, footprints.

| Prop | Type | Default | Description |
|---|---|---|---|
| **points** | `readonly Vec2[]` |  | Corner points [x, z], in order. |
| y | `number` | 0 | Height of the layer. Default 0. |
| material | `Material` |  |  |
| fill | `boolean` | true | Fill the inside, or only draw the outline. Default true. |

```tsx
<Polygon points={[[0, 0], [10, 0], [14, 6], [0, 8]]} material="stone_bricks" />
```

### <Extrude>

A polygon footprint extruded upwards.

| Prop | Type | Default | Description |
|---|---|---|---|
| **points** | `readonly Vec2[]` |  | Footprint corner points [x, z], in order. |
| y | `number` | 0 | Base height. Default 0. |
| **height** | `number` |  |  |
| material | `Material` |  |  |
| hollow | `boolean` |  | Only the outline (walls of an irregular building). |

```tsx
<Extrude points={[[0, 0], [12, 0], [12, 6], [6, 10], [0, 6]]} height={5} hollow />
```

### <Fill>

Conditional fill: replaces only matching blocks in a region.

| Prop | Type | Default | Description |
|---|---|---|---|
| from | `Vec3` |  |  |
| to | `Vec3` |  |  |
| at | `Vec3` |  |  |
| size | `Vec3` |  |  |
| **material** | `Material` |  |  |
| replace | `BlockSpec \| readonly BlockSpec[] \| "air" \| "all"` |  | Only replace these: "air" means empty or air positions, "all" everything; otherwise block IDs (exact, without states) that are currently there. |

```tsx
<Fill from={[1, 1, 1]} to={[5, 3, 7]} material="air" replace="all" />
```

## Transforms

### <Group>

Groups children, optionally offset by `at`.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Offset for everything inside. Default [0, 0, 0]. |
| name | `string` |  | Name shown in component paths and diagnostics, e.g. "east-wing". |
| children | `MortarNode` |  |  |

```tsx
<Group at={[10, 0, 0]} name="stable">…</Group>
```

### <Translate>

Moves children by an offset.

| Prop | Type | Default | Description |
|---|---|---|---|
| **by** | `Vec3` |  |  |
| children | `MortarNode` |  |  |

```tsx
<Translate by={[0, 5, 0]}><Roof … /></Translate>
```

### <Rotate>

Rotates children around the Y axis in 90° steps. Block states (stairs, doors, logs…) are rotated too.

| Prop | Type | Default | Description |
|---|---|---|---|
| **turns** | `number` |  | Clockwise quarter turns seen from above (1 = 90°). Negative turns go counter-clockwise. |
| pivot | `Vec3` | in place, keeping the children's minimum corner | Rotate around this point. Default: in place, keeping the children's minimum corner. |
| children | `MortarNode` |  |  |

```tsx
<Rotate turns={1}><House /></Rotate>
```

### <Mirror>

Mirrors children. Block states are mirrored too (door hinges swap, stairs flip).

| Prop | Type | Default | Description |
|---|---|---|---|
| **axis** | `"x" \| "z"` |  | "x" flips east/west, "z" flips north/south. |
| pivot | `Vec3` | in place | Mirror across this point. Default: in place. |
| children | `MortarNode` |  |  |

```tsx
<Mirror axis="x"><Wing /></Mirror>
```

### <Union>

Combines children; later children win where they overlap. This is also what any parent does by default.

| Prop | Type | Default | Description |
|---|---|---|---|
| children | `MortarNode` |  |  |

```tsx
<Union><Box … /><Cylinder … /></Union>
```

### <Subtract>

The first child minus all the others. Use it to carve windows, doorways and tunnels.

| Prop | Type | Default | Description |
|---|---|---|---|
| carve | `boolean` | true | Subtracted positions become air instead of being left untouched. Default true. |
| children | `MortarNode` |  |  |

```tsx
<Subtract><Box size={[9, 5, 9]} /><Box at={[1, 1, 1]} size={[7, 3, 7]} /></Subtract>
```

### <Intersect>

Keeps only the positions covered by every child (the first child's blocks are kept).

| Prop | Type | Default | Description |
|---|---|---|---|
| children | `MortarNode` |  |  |

```tsx
<Intersect><Sphere radius={8} /><Box from={[-8, 0, -8]} to={[8, 8, 8]} /></Intersect>
```

## Layout

### <Row>

Places children side by side along X (east), each starting where the previous one ended.

| Prop | Type | Default | Description |
|---|---|---|---|
| gap | `number` | 0 | Blocks between children. Default 0. |
| align | `"none" \| "start" \| "center" \| "end"` | "none": children keep their own positions there | Alignment on the other two axes. Default "none": children keep their own positions there. |
| children | `MortarNode` |  |  |

```tsx
<Row gap={2}><House /><House /><House /></Row>
```

### <Column>

Places children one after another along Z (south).

| Prop | Type | Default | Description |
|---|---|---|---|
| gap | `number` | 0 | Blocks between children. Default 0. |
| align | `"none" \| "start" \| "center" \| "end"` | "none": children keep their own positions there | Alignment on the other two axes. Default "none": children keep their own positions there. |
| children | `MortarNode` |  |  |

```tsx
<Column gap={1}><Stall /><Stall /></Column>
```

### <Stack>

Stacks children vertically (Y), e.g. tower floors.

| Prop | Type | Default | Description |
|---|---|---|---|
| gap | `number` | 0 | Blocks between children. Default 0. |
| align | `"none" \| "start" \| "center" \| "end"` | "none": children keep their own positions there | Alignment on the other two axes. Default "none": children keep their own positions there. |
| children | `MortarNode` |  |  |

```tsx
<Stack><Floor … /><Walls … /><Roof … /></Stack>
```

### <Grid>

Lays children out in a grid on the ground plane, row by row. Cells are as large as the largest child.

| Prop | Type | Default | Description |
|---|---|---|---|
| **cols** | `number` |  | Number of columns (along X). |
| gap | `number \| Vec2` | 0 | Blocks between cells: one number, or [x, z]. Default 0. |
| align | `"none" \| "start" \| "center" \| "end"` | "start" | Alignment of each child inside its cell. Default "start". |
| children | `MortarNode` |  |  |

```tsx
<Grid cols={3} gap={4}>{houses}</Grid>
```

### <Repeat>

Repeats children `count` times, each copy moved by `step`.

| Prop | Type | Default | Description |
|---|---|---|---|
| **count** | `number` |  |  |
| **step** | `Vec3` |  | Offset between copies. |
| **children** | `MortarNode \| ((index: number) => MortarNode)` |  | Elements to repeat, or a function of the copy index. |

```tsx
<Repeat count={5} step={[4, 0, 0]}>{(i) => <Pillar at={[0, 0, 0]} height={4 + i} />}</Repeat>
```

### <Anchor>

A named point, written into the schematic's metadata. Use it as the paste anchor with --anchor <name>.

| Prop | Type | Default | Description |
|---|---|---|---|
| **name** | `string` |  |  |
| **at** | `Vec3` |  |  |

```tsx
<Anchor name="entrance" at={[4, 1, 9]} />
```

## Parts

### <Walls>

A rectangular ring of walls with openings as children. Openings carve the wall and place
correctly oriented blocks. Sides: front = south, back = north, left = west, right = east
(left/right as seen looking at the front).

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Minimum corner. Default [0, 0, 0]. |
| **size** | `Vec2` |  | Outer footprint [width (x), depth (z)] in blocks, corners included. |
| **height** | `number` |  |  |
| material | `Material` | the theme's wall material | Default: the theme's wall material. |
| corners | `Material \| boolean` | true | Corner columns: a material, true for the theme's trim, or false. Default true. |
| frame | `Material \| boolean` | false | Horizontal beams along the top and bottom rows: a material, true for the theme's trim, or false. Default false. |
| children | `MortarNode` |  | Openings: <Door> and <Window> elements. |

```tsx
<Walls size={[9, 7]} height={4}>
  <Door side="front" />
  <Window side="left" count={2} />
</Walls>
```

### <Door>

A door in the enclosing <Walls>: carves a 2-high opening and places both door halves, facing in.

| Prop | Type | Default | Description |
|---|---|---|---|
| side | `"front" \| "back" \| "left" \| "right" \| "north" \| "east" \| "south" \| "west"` | "front" | Wall side. Default "front". |
| offset | `number` | centred | Blocks from the left end of the wall (seen from outside). Default: centred. |
| width | `1 \| 2` | 1 | 1, or 2 for double doors. Default 1. |
| y | `number` | 0 | Height of the door's bottom above the wall base. Default 0. |
| material | `Material` | the theme's wood | Door material: a wood family ("spruce"), or a door block. Default: the theme's wood. |
| open | `boolean` |  |  |

```tsx
<Door side="front" width={2} material="dark_oak" />
```

### <Window>

Windows in the enclosing <Walls>. Glass panes connect to each other automatically.

| Prop | Type | Default | Description |
|---|---|---|---|
| side | `"front" \| "back" \| "left" \| "right" \| "north" \| "east" \| "south" \| "west"` | "front" | Wall side. Default "front". |
| count | `number` | 1 | Number of windows, spread evenly along the wall. Default 1. |
| width | `number` | 1 | Width of each window. Default 1. |
| height | `number` | 2 | Height of each window. Default 2. |
| sill | `number` | 1 | Height of the window's bottom above the wall base. Default 1. |
| offset | `number` | centred | Blocks from the left end of the wall (seen from outside) for a single window. Default: centred. |
| material | `Material` | the theme's glass | Fill material. Default: the theme's glass. |
| shutters | `Material \| boolean` |  | Open trapdoor shutters on both sides, outside: true for the theme's wood, or a wood family / trapdoor. |

```tsx
<Window side="left" count={2} width={2} shutters />
```

### <Roof>

A roof over a rectangular footprint. Stairs get the right facing and half; corners are shaped
automatically (inner and outer corners); odd spans get a slab ridge.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` |  | Position of the footprint's minimum corner, at the height of the first roof row. Put it at the top of the walls: walls of height 4 starting at y=1 → at={[0, 5, 0]}. |
| **size** | `Vec2` |  | Footprint the roof covers [width (x), depth (z)], usually the walls' size. Overhang is added around it. |
| **type** | `"gable" \| "hip" \| "flat" \| "shed" \| "pyramid" \| "dome"` |  | Roof shape. Pyramid is a hip roof on a square; dome is a hemisphere of the family's full block. |
| material | `string \| PartMap` | the theme's roof | A material family with stairs and slabs ("dark_oak", "stone_brick"), or explicit parts. Default: the theme's roof. |
| overhang | `number` | 1 | Blocks the roof extends past the footprint. Default 1. |
| pitch | `0.5 \| 1 \| 2` | 1 | Rise per block: 0.5 (slabs), 1 (stairs) or 2 (steep). Default 1. |
| axis | `"x" \| "z"` | along the longer side | Direction the ridge runs, for gable and shed roofs. Default: along the longer side. |
| fill | `Material \| false` | the theme's wall | Fills the triangular gable ends (gable and shed roofs). Default: the theme's wall; false for none. |
| ridge | `"slab" \| "full"` | "slab" | Ridge of a gable with an odd span: "slab" or "full". Default "slab". |

```tsx
<Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" overhang={1} />
```

### <Floor>

A one-block-thick floor.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Minimum corner. Default [0, 0, 0]. |
| **size** | `Vec2` |  | [width (x), depth (z)] in blocks. |
| material | `Material` | the theme's floor | Default: the theme's floor. |
| border | `Material` |  | A different material for the outer ring. |

```tsx
<Floor size={[9, 7]} material="spruce_planks" border="stripped_spruce_log" />
```

### <Pillar>

A vertical column, with optional base and capital.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Base position. Default [0, 0, 0]. |
| **height** | `number` |  |  |
| material | `Material` | the theme's trim | Default: the theme's trim. |
| base | `Material` |  | Bottom block, e.g. a stone brick wall or chiseled block. |
| capital | `Material` |  | Top block. |

```tsx
<Pillar at={[0, 1, 0]} height={4} material="spruce_log" base="cobblestone_wall" />
```

### <Staircase>

A straight staircase.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Position of the bottom step. Default [0, 0, 0]. |
| direction | `"front" \| "back" \| "left" \| "right" \| "north" \| "east" \| "south" \| "west"` | "back" (north) | Direction the stairs go up towards. Default "back" (north). |
| **steps** | `number` |  | Number of steps (= height climbed). |
| width | `number` | 1 | Width in blocks, extending to the right of the climbing direction. Default 1. |
| material | `Material` | the theme's wood | A family with stairs ("oak", "stone_brick") or a stairs block. Default: the theme's wood. |
| solid | `boolean` | false | Fill below each step with the family's full block. Default false. |
| headroom | `boolean` | true | Clear 3 blocks of headroom above each step. Default true. |

```tsx
<Staircase at={[2, 1, 6]} direction="back" steps={4} material="spruce" />
```

### <Ladder>

A ladder against a wall.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Bottom position. Default [0, 0, 0]. |
| **height** | `number` |  |  |
| **facing** | `"north" \| "east" \| "south" \| "west"` |  | Direction the ladder faces (away from the wall it hangs on). |

```tsx
<Ladder at={[1, 1, 1]} height={5} facing="south" />
```

### <Fence>

A fence around a rectangle, with optional gates. Posts connect automatically.

| Prop | Type | Default | Description |
|---|---|---|---|
| **from** | `Vec3` |  | One corner of the fenced rectangle (its y is the fence's height). |
| **to** | `Vec3` |  | The opposite corner (inclusive). |
| material | `Material` | the theme's wood | A wood family ("spruce"), a fence block, or a wall block ("cobblestone_wall"). Default: the theme's wood. |
| gate | `Side \| readonly Side[]` |  | Side(s) with a centred gate. |
| height | `number` | 1 | Height in blocks. Default 1. |

```tsx
<Fence from={[-2, 0, -2]} to={[12, 0, 10]} material="spruce" gate="front" />
```

### <Path>

A path through a list of points.

| Prop | Type | Default | Description |
|---|---|---|---|
| **points** | `readonly Vec2[]` |  | Points [x, z] the path passes through, in order. |
| width | `number` | 1 | Width in blocks. Default 1. |
| y | `number` | 0 | Height of the path layer. Default 0. |
| material | `Material` | "dirt_path" | Default "dirt_path". Try pattern({ gravel: 2, dirt_path: 3, coarse_dirt: 1 }). |

```tsx
<Path points={[[0, 0], [0, 10], [8, 14]]} width={3} />
```

### <Lighting>

Places lights on a grid, skipping positions that are already occupied.

| Prop | Type | Default | Description |
|---|---|---|---|
| **from** | `Vec3` |  | One corner of the lit area (its y is where lights go). |
| **to** | `Vec3` |  | Opposite corner (inclusive). |
| spacing | `number` | 4 | Blocks between lights. Default 4. |
| material | `Material` | the theme's light | Default: the theme's light. |
| hanging | `boolean` | false | Hang lanterns from the ceiling above. Default false. |

```tsx
<Lighting from={[1, 4, 1]} to={[7, 4, 5]} spacing={3} hanging />
```

### <Arch>

A round-topped arch around an opening: gateways, bridges, cloisters.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Bottom-left corner of the opening. Default [0, 0, 0]. |
| **width** | `number` |  | Opening width. |
| **height** | `number` |  | Opening height at the centre (including the curved top). |
| axis | `"x" \| "z"` | "x" | Axis the arch's face runs along: "x" for an arch in a north/south wall. Default "x". |
| thickness | `number` | 1 | Arch thickness around the opening. Default 1. |
| depth | `number` | 1 | Depth (through the wall). Default 1. |
| material | `Material` | the theme's trim | Default: the theme's trim. |
| carve | `boolean` | true | Carve the opening. Default true. |

```tsx
<Arch at={[3, 1, 0]} width={3} height={4} material="stone_bricks" />
```

## Themes

### <Theme>

Provides material roles to everything inside it. Partial themes inherit the rest from the enclosing theme.

| Prop | Type | Default | Description |
|---|---|---|---|
| **value** | `Partial<ThemeValue>` |  |  |
| children | `MortarNode` |  |  |

## Materials

### fam()

Shorthand for a family part: `fam("spruce", "stairs")`.

```ts
fam(family: string, part: string, states?: StateInput): FamilyRef
```

### block()

A block with states: `block("oak_log", { axis: "x" })`.

```ts
block(id: BlockId, states: StateInput = {}): BlockState
```

### pattern()

A weighted, seeded mix of materials. The single biggest upgrade to how builds look.

```ts
pattern(weights: Partial<Record<BlockId, number>> | readonly (readonly [Material, number])[], options: PatternOptions = {}): MaterialFn
```

```tsx
pattern({ stone_bricks: 6, cracked_stone_bricks: 2, mossy_stone_bricks: 2 })
```

### gradient()

Changes material along an axis, e.g. darker stone at the base of a wall.

```ts
gradient(options: GradientOptions): MaterialFn
```

### checker()

Alternates two materials in a 3D checkerboard with cells of `size`.

```ts
checker(a: Material, b: Material, size = 1): MaterialFn
```

## Kit: @mortar-build/kit-medieval

### <House>

A timber-framed house with a stone foundation, windows on every side, a roof, a front door with a
step, interior lighting and (optionally) a chimney and furniture. Adds an "entrance" marker.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Minimum corner. Default [0, 0, 0]. |
| size | `Vec2` | [9, 7] | Footprint [width, depth], walls included. Default [9, 7]. |
| floors | `number` | 1 | Number of storeys. Default 1. |
| storey | `number` | 4 | Wall height of each storey. Default 4. |
| roof | `"gable" \| "hip"` |  |  |
| theme | `Partial<ThemeValue>` | the enclosing theme, or the medieval one | Theme for this house. Default: the enclosing theme, or the medieval one. |
| walls | `Material` |  | Wall material (overrides the theme's wall). |
| chimney | `boolean` |  |  |
| furnished | `boolean` | true | Bed, crafting table, furnace and chest on the ground floor. Default true. |

```tsx
<House size={[11, 7]} floors={2} roof="gable" chimney />
```

### <Tower>

A round tower with a door, arrow slits, internal floors and a cone or battlement top.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` | [0, 0, 0] | Minimum corner. Default [0, 0, 0]. |
| radius | `number` | 3 | Radius of the tower body. Default 3. |
| height | `number` | 12 | Height of the body. Default 12. |
| top | `"cone" \| "crenellated"` | "cone" | "cone" or "crenellated" (a flat top with battlements). Default "cone". |
| floorEvery | `number` | 5 | Blocks between internal floors. Default 5. |

```tsx
<Tower radius={4} height={16} top="crenellated" />
```

### <Well>

A village well: stone rim, water, four posts and a small roof.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` |  |  |

```tsx
<Well at={[20, 0, 4]} />
```

### <CastleWall>

A thick castle wall with a walkway and battlements.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` |  |  |
| **length** | `number` |  | Length along `axis`. |
| axis | `"x" \| "z"` | "x" | Axis the wall runs along. Default "x". |
| height | `number` | 7 | Default 7. |
| thickness | `number` | 3 | Default 3. |
| crenellations | `boolean` | true | Battlements on both edges. Default true. |
| material | `Material` |  |  |

```tsx
<CastleWall length={24} height={8} />
```

### <Gate>

A gatehouse: a wall section with an arched opening, flanked by towers.

| Prop | Type | Default | Description |
|---|---|---|---|
| at | `Vec3` |  |  |
| width | `number` | 3 | Opening width. Default 3. |
| height | `number` | 5 | Opening height. Default 5. |
| wallHeight | `number` | 8 | Wall height. Default 8. |
| wing | `number` | 4 | Wall length on each side of the opening. Default 4. |
| towers | `boolean` | true | Towers on both ends. Default true. |

```tsx
<Gate width={4} height={6} />
```
