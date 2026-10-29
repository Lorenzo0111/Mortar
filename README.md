# Mortar

**JSX for Minecraft builds.** Describe a structure as code; Mortar compiles it to a `.schem` file you
paste with WorldEdit, plus preview images and diagnostics. Designed first for AI agents, and works just
as well for human builders.

![A village built from kit-medieval](examples/village/preview.png)

```tsx
import { Door, Floor, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

export default function Cottage() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[9, 7]} />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="spruce_planks" frame>
        <Door side="front" />
        <Window side="front" count={2} shutters />
        <Window side="left" />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" />
    </Theme>
  );
}
```

```bash
mortar build cottage.tsx      # → cottage.schem, diagnostics, block stats
```

Then in game: `//schem load cottage` and `//paste`.

## Why

- **One-shot builds for agents.** The language is TSX, which LLMs already write well. High-level parts
  (`<Walls>`, `<Roof>`, `<Door>`) handle block states, orientation, stair corners and connections.
- **Pure and reproducible.** The same source always gives the same blocks: diffable, reviewable, testable.
- **Works with existing tools.** Sponge v3 `.schem` for WorldEdit/FAWE/Axiom; also `.nbt`, `.litematic`, `.mcfunction`.
- **A feedback loop.** Diagnostics with source locations and fixes, rendered previews, block statistics:

```
build.tsx:14:9  error: <Roof>: unknown type "gabel". Valid: gable, hip, flat, shed, pyramid, dome. (in Village > House[2] > Roof) Fix: type="gable"
build.tsx:3:22  error: <Box>: unknown block "oak_plank" in Minecraft 26.3. Did you mean "oak_planks", …? Fix: oak_planks
```

## Using it

> The packages are not published to npm yet. From this repository, run `pnpm install && pnpm build`,
> then use `pnpm mortar …` wherever this README says `mortar …`.

```bash
mortar init my-build                      # scaffold build.tsx, tsconfig, mortar.config.json
mortar preview                            # 3D web viewer: orbit, hover a block → component + source line, live reload
mortar preview --png out.png --views iso,top   # PNG renders (iso, iso-nw, top, front, slice --y 2, …)
mortar build --anchor center-bottom       # → <name>.schem
mortar watch --out ~/server/plugins/WorldEdit/schematics   # rebuild on save, then //schem load + //paste
mortar export --format litematic          # or nbt, mcfunction, json
mortar build --mc 1.21.4                  # target an older Minecraft version (blocks are checked against it)
mortar blocks search spruce stairs        # registry lookup
mortar docs Roof                          # primitive reference
```

`mortar.config.json` (or `.ts`) sets defaults: `entry`, `out`, `mc`, `seed`, `anchor`, `fillEmpty`, `facing`.

### With an AI agent (MCP)

`@mortar-build/mcp` is an MCP server with tools `mortar_compile`, `mortar_preview` (returns PNG images),
`mortar_export`, `mortar_blocks` and `mortar_docs`, plus the reference as resources and a `build` prompt
that teaches the write → compile → preview → export loop. For Claude Code:

```bash
claude mcp add mortar -- node /path/to/mortar/packages/mcp/dist/cli.js
```

Exported paths are relative to the server's working directory (or `MORTAR_CWD`). Point them at a
server's `plugins/WorldEdit/schematics/` folder and paste in game.

## What's in the box

| Package | What it does |
|---|---|
| [`@mortar-build/jsx`](packages/jsx) | Tiny JSX runtime: elements, components, context. No hooks; builds are pure. |
| [`@mortar-build/core`](packages/core) | Primitives: `Block Box Line Cylinder Sphere Dome Cone Polygon Extrude Fill`, transforms and CSG (`Translate Rotate Mirror Subtract Intersect`), layout (`Row Column Stack Grid Repeat Anchor`), parts (`Floor Walls Door Window Roof Pillar Staircase Ladder Fence Path Lighting Arch`), `Theme`, `pattern()`, `gradient()` |
| [`@mortar-build/compiler`](packages/compiler) | Bundles a build with esbuild, evaluates it, voxelizes, post-processes (stair shapes, fence/pane/wall connections, door and bed halves, support warnings) and validates against the registry |
| [`@mortar-build/export`](packages/export) | Sponge v3 `.schem`, vanilla `.nbt`, `.litematic`, `.mcfunction`, JSON dump; NBT reader/writer |
| [`@mortar-build/preview`](packages/preview) | Deterministic software renderer: isometric (4 angles), top, front/back/left/right, Y-slices |
| [`@mortar-build/viewer`](packages/viewer) | Web 3D viewer (three.js, greedy meshing): hover a block to see its state, component path and source line; toggle components; reloads on save |
| [`@mortar-build/cli`](packages/cli) | The `mortar` command |
| [`@mortar-build/mcp`](packages/mcp) | MCP server for agents |
| [`@mortar-build/registry`](packages/registry) | Block IDs, states, families, traits and colours per Minecraft version, **generated** from Mojang's data generator |
| [`@mortar-build/kit-medieval`](kits/medieval) | Complete buildings: `House Tower Well CastleWall Gate` |
| [`tools/datagen`](tools/datagen) | `mortar-datagen`: downloads a server and client jar, runs Mojang's data generator, derives everything else |

[`examples/`](examples) has 20 builds (cottage, village, castle, market, garden, pagoda, lighthouse, windmill, pier…), each with a
golden `preview.png` and `stats.json` that CI checks pixel for pixel.

Docs: [reference](docs/reference.md) (generated from the types), [style guide](docs/style-guide.md),
[output format](docs/format.md), [design](docs/DESIGN.md), [`llms.txt`](llms.txt) / [`llms-full.txt`](llms-full.txt).

## Conventions

+X = east, +Y = up, +Z = south. The build's **front faces south**; sides are `front back left right` (left/right
as seen looking at the front) or cardinal names. Ranges (`from`/`to`) are **inclusive** like `/fill`; sizes are counts.

## Registry

Block data is never edited by hand. `mortar-datagen` resolves a version from Mojang's manifest, downloads
the server and client jars (cached in `~/.cache/mortar`, never committed), runs
`java -DbundlerMainClass=net.minecraft.data.Main -jar server.jar --reports`, and derives orientation rules,
material families, traits, average colours and TypeScript types. A weekly GitHub Action opens a PR when a
new release appears.

```bash
pnpm datagen latest      # or a version: pnpm datagen 1.21.4 (26.3 and 1.21.4 are generated)
pnpm datagen --list
pnpm datagen --check     # exit 1 if a newer release exists
```

## Development

```bash
pnpm install
pnpm build        # tsc -b over every package
pnpm test         # vitest: unit, property, golden and visual-regression tests
pnpm docs         # regenerate docs/reference.md, llms.txt, llms-full.txt from the types
pnpm examples     # regenerate example previews and stats (golden files)
```

Requires Node 20.19+ and, for `datagen` only, Java (the version Minecraft needs; 25 for 26.3).

## License

Not decided yet (MIT vs GPL, design decision D9).
