# Output format: `.schem` + Mortar conventions

Mortar's canonical output is a **Sponge Schematic v3** file (gzipped NBT), the format WorldEdit, FAWE
and Axiom read. There is no Mortar-specific file format: the compiler's block map lives in memory only
(design decision D2).

## Layout

```
"" (root compound)
└── Schematic
    ├── Version: 3
    ├── DataVersion: <int>            from the target version's registry (26.3 → 5023)
    ├── Width / Height / Length       shorts: size along x / y / z
    ├── Offset: int[3]                = -anchor (see below)
    ├── Metadata
    │   ├── Name: <source file>
    │   └── Mortar: { … }             see below; other tools ignore it
    └── Blocks
        ├── Palette: { "minecraft:oak_stairs[facing=east,half=bottom,…]": <int>, … }
        ├── Data: byte[]               one varint palette index per position, index = x + z·W + y·W·L
        └── BlockEntities: [ { Pos: int[3], Id, Data } ]
```

Block states in the palette are always **complete**: every property is written, unspecified ones with
their default, in the registry's property order.

## Unset positions: "don't touch" vs "carve"

A schematic stores every position in its box. Mortar distinguishes:

- **explicit `air`** (`<Block id="air">`, `<Subtract>`, a door opening, `headroom` on stairs): *carve*.
- **unset** (the build never placed anything there): *don't touch*.

`--fill-empty` chooses what unset positions become in the file:

| Mode | Unset becomes | Pasting |
|---|---|---|
| `air` (default) | `minecraft:air` | Works with any paste. `//paste -a` skips them; plain `//paste` clears the whole box. |
| `structure_void` | `minecraft:structure_void` | Precise in vanilla structures. WorldEdit's `//paste -a` does **not** skip structure voids. |

How FAWE and Axiom treat `structure_void` on paste has not been verified yet; use `air` with them.

The other exporters follow the same idea: vanilla `.nbt` omits unset positions (vanilla treats missing
entries as structure void); `.mcfunction` skips them; `.litematic` writes them as air.

## Offset and anchor

The anchor is the local position that lands on the player when they `//paste`. Mortar writes
`Offset = -anchor`, so WorldEdit places block (0,0,0) at `player + Offset`.

| `--anchor` | Local position |
|---|---|
| `min-corner` (default) | `(0, 0, 0)` |
| `center-bottom` | `(⌊W/2⌋, 0, ⌊L/2⌋)` |
| `front-center` | `(⌊W/2⌋, 0, L)`: one block in front of the south face, so you stand outside the door |
| any marker name | the position of an `<Anchor name>` |

Local coordinates have the build's minimum corner at `(0,0,0)`. The build's front faces south (+Z);
`--facing east` rotates the whole build first.

## `Metadata.Mortar`

```
Mortar: {
  Version: 1,
  Generator: "@mortar-build/compiler 0.1.0",
  Source: "build.tsx",
  Hash: "sha256:…",                       hash of the bundled build code
  McVersion: "26.3",
  Markers: [ { Name: "entrance", Pos: [3, 1, 0] } ],      named points, local coordinates
  SourceMap: {                                            only with --source-map
    Nodes: [ { Id, Path: "Village > House[2] > Roof", Loc: "build.tsx:14:9" } ],
    BlockNode: byte[]                                     varints parallel to Blocks.Data: node id + 1 (0 = none)
  }
}
```

Markers from reused components get unique names: `entrance`, `entrance-2`, `entrance-3`…

## Readable dump (`--json`)

`mortar build --json` also writes a sparse JSON view, one block per line, for debugging, diffs and agents.
It is a debug view, not an exchange format:

```json
{
 "mc": "26.3",
 "dataVersion": 5023,
 "size": [7, 6, 7],
 "anchor": [0, 0, 0],
 "palette": ["cobblestone", "stone_bricks", "oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]", …],
 "markers": [],
 "stats": { … },
 "blocks": [
  [0,0,0,0],
  …
 ]
}
```

Each block is `[x, y, z, paletteIndex]`.
