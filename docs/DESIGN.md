# Mortar — Design Document

> Status: **draft** · Name: **Mortar** · Domain: `mortar.build` · npm scope: `@mortar-build/*`
>
> One-line pitch: *JSX for Minecraft builds.* You describe a structure as code, and Mortar compiles it to a `.schem` file you can paste with WorldEdit, export to other formats, or preview as an image. It is designed first for AI agents and works just as well for human builders.

---

## 0. Decisions so far

| # | Topic | Decision |
|---|---|---|
| D1 | Audience | **Everyone**: agents, human builders, server owners, educators |
| D2 | Output format | **`.schem` (Sponge v3) is the canonical output.** There is no custom IR file format. The compiler keeps an internal block map only |
| D3 | Server plugin | **Not now.** WorldEdit/FAWE `//paste` covers placement. A plugin may come later (Paper + Folia) for diff/undo/ghost preview |
| D4 | MC versions | **Latest release first (26.3 today)**, but every layer is keyed by version, so older versions can be added later without redesign |
| D5 | Registry | **Fully generated** from Mojang's own data generator by a CLI tool, and kept up to date by a scheduled CI job. Never edited by hand |
| D6 | Complete buildings | **Not in core.** Core stops at architectural parts (walls, roofs, doors…). `<House>`, `<Tower>`, etc. live in separate kit packages |
| D7 | Naming | Mortar, `mortar.build`, `@mortar-build/*` |
| D8 | Remote agents / relay | Not now |
| D9 | License | Undecided (MIT vs GPL); decide before the first public release |

---

## 1. Goals and non-goals

### Goals
1. **An agent can build something good in one shot.** The language is close to what LLMs already write well (JSX/TSX), and high-level primitives (`<Walls>`, `<Roof>`, `<Door>`) handle the fiddly Minecraft details: block states, orientation and stair shapes.
2. **The build is a pure function of the source.** The same source always gives the same blocks, which makes it diffable, reviewable, version-controllable and testable.
3. **The output works with the tools people already use.** A `.schem` file works with WorldEdit, FAWE, Axiom, and conversion tools for Litematica.
4. **There is a feedback loop for agents.** Compile errors include source locations, there are rendered preview images, and there are block statistics.

### Non-goals (for now)
- A server plugin (D3).
- Redstone logic simulation.
- Entities beyond simple ones.
- A visual editor. Code is the source of truth.
- Remote/relay connectivity (D8).

---

## 2. Big-picture architecture

```
  build.tsx ──► @mortar-build/jsx runtime ──► element tree
               (+ core primitives, kits, user components)
                                │
                                ▼
                 ┌──────────────────────────────┐
                 │   Compiler (TypeScript)      │
                 │   layout → transform →       │◄── registry/<mc-version>  (generated)
                 │   voxelize → post-process →  │
                 │   validate                   │
                 └──────────────┬───────────────┘
                                │  internal block map (in memory only)
         ┌──────────────────────┼─────────────────────────┬─────────────────┐
         ▼                      ▼                         ▼                 ▼
   build.schem            other exporters           preview PNG /      diagnostics +
   (Sponge v3 +           (.nbt, .litematic,        web viewer         stats (JSON)
    Mortar metadata)       .mcfunction)
         │
         ▼
   WorldEdit / FAWE  //schem load + //paste      (later: Mortar plugin, RCON automation)
```

**Why there's no custom IR file (D2):** the compiler needs an in-memory "position → block" map to merge shapes, fix connections and validate. That map is an internal data structure. For the *file* everyone exchanges, `.schem` already does the job, works everywhere, and has a `Metadata` field where our extras fit. If we ever need something it can't express (streaming huge builds, rich entities), we add a format then.

---

## 3. Components to build

| # | Component | Lang | MVP | Summary |
|---|-----------|------|-----|---------|
| C1 | Registry generator + registry data | TS (Node) | ✅ | Automatically generated block data per MC version |
| C2 | Output format conventions | spec doc | ✅ | How we use `.schem`, plus Mortar metadata |
| C3 | JSX runtime | TS | ✅ | `jsx()`, `Fragment`, components, context |
| C4 | Core primitives | TS | ✅ (subset) | Shapes, transforms, layout, architectural parts |
| C5 | Compiler | TS | ✅ | Tree → block map → outputs, plus diagnostics |
| C6 | CLI | TS | ✅ | `mortar build/watch/preview/export` |
| C7 | Exporters | TS | ✅ `.schem` | `.schem` first, then nbt, litematic, mcfunction |
| C8 | Preview renderer | TS | ✅ (isometric PNG) | Images for agents, then a web 3D viewer |
| C9 | MCP server | TS | ✅ | Agent tools: compile, preview, export, blocks, docs |
| C10 | Kits | TS | ◻︎ | `@mortar-build/kit-*`: complete buildings (D6) |
| C11 | Docs, examples, `llms.txt` | MD | ✅ (minimal) | What makes agents good at using Mortar |
| C12 | Test & CI infra | TS | ✅ | Snapshots, golden files, registry auto-update |
| — | *Paper plugin, bridge, world reader* | *Java* | *later* | *See §6 "Deferred"* |

---

### C1. Registry: generated automatically (D4, D5)

Agents and humans constantly guess block names wrong (`oak_plank`, `stone_brick`). The registry is the source of truth for block IDs and states, and **no one edits it by hand**.

#### The generator (`tools/datagen`, exposed as `mortar-datagen`)

```
mortar-datagen latest            # newest release
mortar-datagen 26.3              # a specific version
mortar-datagen 1.21.4            # an older one (D4: same pipeline, works for any version with --reports)
mortar-datagen --check           # exit 1 if a newer release exists than the newest we have (for CI)
mortar-datagen --list            # versions we have vs versions available
```

Pipeline:
1. **Resolve the version** from Mojang's public manifest (`piston-meta.mojang.com/mc/game/version_manifest_v2.json`).
2. **Read the version's metadata**: server jar URL + SHA-1, and the required Java major version. Fail clearly if the local Java is too old (or use `--java <path>`).
3. **Download the server jar** to a local cache (`~/.cache/mortar/datagen/<version>/`) and verify the SHA-1. The jar is **never committed or redistributed**; only derived data is.
4. **Run Mojang's data generator:**
   `java -DbundlerMainClass=net.minecraft.data.Main -jar server.jar --reports --output <tmp>`.
   This produces `reports/blocks.json` (every block, its properties, allowed values and default state). The jar's `version.json` gives the **data version** that goes into `.schem` files.
5. **Derive everything else automatically:**
   - **Orientation rules** per property, used by `<Rotate>`/`<Mirror>`. They're classified by name and values: `facing` (cardinal or six-way), `axis`, `rotation` (0–15), side flags `north/east/south/west`, `hinge`/stair `shape` (swap left/right when mirrored), and rail `shape`.
   - **Material families**, from naming patterns: `spruce_planks` → `spruce_stairs`, `spruce_slab`, `spruce_fence`, `spruce_door`, …; `stone_bricks` → `stone_brick_stairs`, `stone_brick_wall`, …
   - **Block traits**: needs support (torches, doors, carpets), gravity, multi-block (doors, beds, tall plants), connects (fences, panes, walls). These come from names, properties (`half`, `part`) and block tags read from the jar's data folder.
   - **TypeScript types**: a `BlockId` union and per-block state types for autocomplete and compile-time errors.
6. **Self-check:** any property that looks like it carries orientation (direction words in its name or values) but isn't classified is **reported as "unknown"**. That's the only time a human needs to look, typically when Mojang adds a new kind of block mechanic.
7. **Write** `packages/registry/data/<version>/` and update `packages/registry/data/index.json` (list of versions and the latest).

#### Keeping it up to date
A scheduled GitHub Action runs `mortar-datagen --check` weekly. When a new release is out, it runs the generator and **opens a PR** with the new data and the generated types. If the self-check reported unknown properties, the PR is marked as needing attention.

#### Supporting older versions later (D4)
- Everything is keyed by version from day one: `registry/data/<version>/`, `compile({ mc: "26.3" })`, and the `.schem` `DataVersion`.
- The default target is the latest version. `--mc 1.21.4` compiles against that version's registry, so blocks that don't exist there produce errors with suggestions.
- Primitives refer to blocks **through families and semantic roles** (`wood="spruce"`, theme `roof`) rather than hard-coding IDs, so they adapt to each version's registry automatically.
- Renamed blocks (e.g. `grass` → `short_grass`) are handled with a small, generated-where-possible alias table, so old names still resolve with a deprecation warning.

---

### C2. Output format: `.schem` + Mortar conventions (D2)

**Sponge Schematic v3** (gzipped NBT): palette, varint block data, block entities, entities, `DataVersion`, and a free-form `Metadata` compound.

Mortar conventions:
- **"Don't touch" vs "carve":** a `.schem` stores every position in its box. Positions the build doesn't set are written as `minecraft:structure_void`, and explicit `air` means carve.
  - With WorldEdit, `//paste -a` skips air but **not** structure voids. So the CLI offers `--fill-empty air|structure_void`: `air` (the default, works with any paste) or `structure_void` (precise; vanilla structures and the future plugin respect it).
  - **Open:** check how FAWE and Axiom treat `structure_void` on paste, and pick the default accordingly.
- **`Metadata.Mortar`** (ignored by other tools):
  ```
  Mortar: {
    Version: 1, Generator: "@mortar-build/compiler 0.1.0", Source: "build.tsx", Hash: "sha256:…",
    Markers: [ { Name: "entrance", Pos: [3,1,0] } ],        // named points
    SourceMap: { Nodes: [ {Id, Path: "Village > House[2] > Roof", Loc: "build.tsx:14:9"} ],
                 BlockNode: <varint array parallel to block data> }   // optional, --source-map
  }
  ```
- **Offset:** the schematic `Offset` is set so `//paste` puts the build's local origin (or a chosen anchor such as `center-bottom`) at the player's position.
- **Readable dump:** `mortar build --json` writes a sparse JSON view (palette + `[x,y,z,i]` + stats) for debugging, diffs and agents. It's a debug view, not an exchange format.

---

### C3. JSX runtime (`@mortar-build/jsx`)

A tiny custom runtime, not React. It's used via `"jsxImportSource": "@mortar-build/jsx"`, so any TS/Bun/esbuild toolchain works.

- `jsx`, `jsxs`, `Fragment` build a plain immutable element tree: `{ type, props, key, loc }`.
- **Function components** are pure functions from props to elements. There are no hooks or state, because builds are pure.
- **Context** carries themes, the current facing, the random seed and level-of-detail down the tree, resolved synchronously.
- **Source locations** come from the dev JSX transform (`__source`) and are kept as `loc` for diagnostics and source maps.
- **Later:** a `react-reconciler` host config for live-updating builds. The element tree stays compatible with that.

---

### C4. Core primitives (`@mortar-build/core`)

Core stops at architectural *parts* (D6). Complete buildings are in kits (C10).

#### 4a. Geometry
| Primitive | Example | Notes |
|---|---|---|
| `<Block>` | `<Block at={[0,0,0]} id="stone" />` | One block, optional `states` |
| `<Box>` | `<Box from={[0,0,0]} to={[6,3,8]} material="stone" hollow />` | Solid or hollow cuboid, with `walls`/`floor`/`ceiling` flags |
| `<Line>` | `<Line from to material />` | 3D Bresenham |
| `<Cylinder> <Sphere> <Dome> <Cone>` | `radius height hollow thickness` | Towers, domes, trees |
| `<Polygon>` / `<Extrude>` | 2D outline + height | Irregular footprints |
| `<Fill>` | `<Fill region material replace="air">` | Conditional fill |

**Materials** can be a block ID, a family role (`{ family: "spruce", part: "stairs" }`), a `pattern()` (weighted, seeded mix, which is the single biggest upgrade to how builds look), a `gradient()`, or a function `(x,y,z) => BlockId`.

#### 4b. Transforms & CSG
- `<Translate by>`, `<Rotate turns>` (90° steps around Y; **it rewrites block states** using C1's orientation rules), `<Mirror axis>`.
- `<Union>` (the default), `<Subtract>` (carve windows out of walls), `<Intersect>`.
- **Overlap:** later siblings win. `--strict-overlap` warns when separate components overlap, which catches agent mistakes.

#### 4c. Layout
- `<Row gap axis>`, `<Column>`, `<Stack>` (vertical), `<Grid cols gap>`, `<Repeat count step>`.
- Sizes come from bounding boxes computed bottom-up (two-pass: measure → place). `align`/`justify` work per axis.
- `<Anchor name at />` creates named markers (written into `Metadata.Mortar.Markers`).

#### 4d. Architectural parts
- `<Floor size material border?>`
- `<Walls height material corners frame?>` with **openings as children**: `<Door side>`, `<Window side count width height sill? shutters?>`. Openings carve the wall and place correctly oriented blocks.
- `<Roof type="gable|hip|flat|shed|pyramid|dome" material overhang pitch?>`. It produces stairs with the correct `facing`/`half`/`shape`, including inner and outer corners, and slabs on the ridge. **This is the hardest primitive and the most valuable one.**
- `<Staircase>`, `<Ladder>`, `<Pillar>`, `<Arch>`, `<Fence perimeter>`, `<Path>`, `<Lighting spacing>`.

#### 4e. Themes
```tsx
<Theme value={themes.medieval}>   // roles: wall, trim, roof, floor, accent, glass, wood
  <Walls height={4} />             // primitives read their roles from the theme when no material is given
</Theme>
```

---

### C5. Compiler (`@mortar-build/compiler`)

1. **Load:** bundle `build.tsx` with esbuild in memory, then run it in Node/Bun. Untrusted sources (a hosted playground, later) run in a sandbox such as isolated-vm or QuickJS.
2. **Evaluate:** expand function components, resolve context, and enforce depth and size limits.
3. **Measure:** a bottom-up pass computes each node's bounding box.
4. **Place:** a top-down pass gives each node its absolute transform.
5. **Voxelize:** each primitive emits `(pos, blockState, nodeId)`. Block states are rotated and mirrored via the registry.
6. **Resolve:** merge everything into a chunked sparse block map, applying overlap and CSG rules.
7. **Post-process:**
   - **Neighbour-dependent fixes:** fence, pane, wall and iron-bar connections; stair inner/outer corner shapes; redstone wire.
   - **Multi-block parts:** door upper/lower halves, bed head/foot, tall plants.
   - **Support warnings:** a torch with nothing to attach to, sand over air.
8. **Validate:** check every ID and state against the target version's registry, with "did you mean" suggestions.
9. **Emit:** the block map goes to exporters (C7) and the preview (C8). The compiler also returns **diagnostics** (location, component path, suggested fix) and **stats** (block count per material, bounds).

**Determinism:** one seeded random generator, derived per node from `seed` plus the node's path. Adding a component doesn't reshuffle randomness elsewhere.

---

### C6. CLI (`mortar`)

```
mortar init [template]                 # scaffold a project
mortar build [file] -o out.schem       # compile → .schem, print diagnostics + stats
          --mc 26.3 --anchor center-bottom --fill-empty air --source-map --json
mortar watch [file] --out <worldedit schematics dir>   # rebuild on save straight into WorldEdit's folder
mortar preview [file] --png out.png    # isometric render; without --png, open the web viewer
mortar export [file] --format nbt|litematic|mcfunction
mortar blocks search <query>           # registry lookup
```

**The workflow without a plugin:** point `--out` (or `mortar.config.ts`) at `plugins/WorldEdit/schematics/` on a local or dev server. Then in-game run `//schem load village` and `//paste`. With `watch`, the loop is: save the file, then `//schem load` + `//paste` again.

---

### C7. Exporters (`@mortar-build/export`)

| Format | Use | Notes |
|---|---|---|
| **Sponge v3 `.schem`** | WorldEdit/FAWE/Axiom | **Canonical (D2).** Done first |
| Vanilla structure `.nbt` | Structure blocks, datapacks, `/place template` | Structure *blocks* are limited to 48³, but `/place template` isn't |
| Litematica `.litematic` | Survival building with the overlay | Popular with human builders |
| `.mcfunction` | Datapacks, no mods | `setblock`/`fill` commands, merged into `fill` boxes |

All pure TS (an NBT writer), with round-trip tests against real files.

---

### C8. Preview renderer (`@mortar-build/preview`)

- **Isometric PNG first:** a software renderer with no GPU, deterministic and robust. It's what agents use to "see" their build. Views: iso (4 angles), top and front, plus Y-slices.
- **Web 3D viewer later:** three.js with greedy meshing, orbit controls, hover a block → component path + source line (from the source map), and component toggles.
- **Textures:** Mojang textures can't be redistributed. The default is **flat colours per block**. The registry generator can compute an average-colour table from the client jar locally (derived data, the same approach as the block data). Real textures are used only from the user's own installation or resource pack.

---

### C9. MCP server (`@mortar-build/mcp`)

| Tool | Input | Output |
|---|---|---|
| `mortar_compile` | `source` (TSX) or `path`, `mc?` | diagnostics, stats, bounds, build handle |
| `mortar_preview` | handle, `views`, `size` | **PNG images** |
| `mortar_export` | handle, `format`, `path` | file path (e.g. straight into WorldEdit's schematics folder) |
| `mortar_blocks` | query | matching block IDs and their states |
| `mortar_docs` | topic | the primitive reference, so agents don't invent props |

Plus **resources** (primitive reference, themes, example gallery) and a **prompt** that teaches the loop:
```
write build.tsx → compile (fix diagnostics) → preview (look, iterate) → export .schem → human (or later: automation) pastes
```
Placement and world-reading tools arrive with §6 (deferred).

---

### C10. Kits (`@mortar-build/kit-*`) (D6)

Complete, parameterized buildings made from core parts, versioned and published separately:
- `kit-medieval`: `<House>`, `<Tower>`, `<Wall>`, `<Gate>`, `<Well>`, `<Market>`
- `kit-modern`, `kit-fantasy`, `kit-nature` (`<Tree>`, `<Bush>`, `<Pond>`) …
- Third parties can publish their own: `npm install @someone/mortar-kit-japanese`.

Keeping kits out of core keeps core small and stable, and lets styles evolve independently.

---

### C11. Docs, examples and agent DX

- **`llms.txt` / `llms-full.txt`:** the complete primitive reference in one file, with every prop's type and default, and an example per primitive. **Generated from the TS types and doc comments**, so it can't drift.
- **Example gallery:** 20–30 builds, each with its source, a preview PNG and stats. They double as test fixtures.
- **Diagnostics written for LLMs:** location, cause and fix.
  `build.tsx:14:9  <Roof type="gabel">: unknown roof type "gabel". Valid: gable, hip, flat, shed, pyramid, dome.`
- **Style guide:** depth in walls, `pattern()` mixes, log corners, overhangs. Agents follow it when it's in their context.

---

### C12. Testing & CI

- **Compiler:** IR snapshot tests per primitive and example. Property tests: rotating 4× = identity, mirroring 2× = identity, the bounds contain every block.
- **Registry:** generator tests against a pinned version, plus the weekly `--check` job and auto-PR (C1).
- **Exporters:** golden files, verified once by loading them in WorldEdit.
- **Visual regression:** preview PNGs of the examples are diffed in CI.
- **Agent evals (later):** fixed prompts run through an agent using the MCP tools, scored on compile success and rubric checks.

---

## 4. Repository layout

```
mortar/
├── docs/                      # this doc, the primitive reference, the style guide
├── tools/
│   └── datagen/               # C1 generator (mortar-datagen)
├── packages/
│   ├── registry/              # C1 output: data/<version>/…, generated types, lookup API
│   ├── jsx/                   # C3
│   ├── core/                  # C4
│   ├── compiler/              # C5
│   ├── export/                # C7
│   ├── preview/               # C8
│   ├── cli/                   # C6 `mortar`
│   └── mcp/                   # C9
├── kits/
│   └── medieval/              # C10 (first kit, also a real-world test of core)
├── examples/                  # gallery, also test fixtures
├── .github/workflows/         # CI + weekly registry update
└── package.json / pnpm-workspace.yaml
```

A TypeScript monorepo (pnpm workspaces), tested on Node and also runnable with Bun. A Java `plugin/` module joins later (§6).

---

## 5. Coordinate & orientation conventions

- **Axes** match Minecraft: +X = east, +Y = up, +Z = south.
- **Local origin** is the minimum corner of the bounds, `(0,0,0)`. `y=0` is the first floor layer.
- **The build's "front" faces south (+Z).** Primitives accept relative sides (`front|back|left|right`) as well as cardinal directions. `mortar build --facing east` rotates the whole build.
- **Ranges are inclusive** (`from=[0,0,0] to=[6,3,8]` is 7×4×9, like `/fill`). **Sizes are counts** (`size={[7,9]}`). Every prop documents which one it takes.
- **Anchor:** the point placed at the paster's position (`min-corner` by default, or `center-bottom`, `front-center`, or a named marker). It's written to the `.schem` `Offset`.

---

## 6. Deferred (designed for, not built now)

| Item | Why later | Notes kept for when we do it |
|---|---|---|
| **Paper/Folia plugin** (D3) | WorldEdit covers placement | Diff re-push, per-build undo history, in-game ghost preview (`BlockDisplay`), time-budgeted placement, region-protection checks, Folia region scheduler. It reads `.schem` + `Metadata.Mortar`, and never runs JS |
| **Automated placement without a plugin** | Nice for agents, not essential | Option: RCON + vanilla `/place template` with a `.nbt` written to the world's `generated/<ns>/structures/` folder. It works on any server, no plugin needed |
| **World reading** | Needs the plugin, or parsing world files | Heightmap + summary for terrain-aware primitives (`<OnGround>`, `<Foundation>`) and agent context |
| **Bridge / relay** (D8) | Not needed without the plugin | WebSocket, scoped tokens, outbound relay for servers behind NAT |
| **Schematic import / decompile** | Research | `.schem` → `<Schematic src>`; IR → readable JSX |
| **Live mode** | Nice-to-have | React reconciler + plugin diff = edits appear in-game instantly |
| **Fabric mod** | Platform reach | Same `.schem` input |

---

## 7. Roadmap

### Phase 0: Foundations
- Repo scaffold. **`mortar-datagen`** + registry for 26.3 + the weekly update workflow.
- JSX runtime, `<Block> <Box> <Line> <Translate> <Rotate> <Mirror> <Group>`.
- Compiler → `.schem`. `mortar build`.
- **Done when:** a hollow box with a correctly facing oak door pastes correctly with WorldEdit.

### Phase 1: The agent loop
- Isometric PNG preview. The MCP server (`compile`, `preview`, `export`, `blocks`, `docs`).
- Diagnostics with suggestions, `llms.txt` generation, the first examples.
- **Demo:** "Claude, build me a cottage" → TSX → preview → `.schem` → `//paste`.

### Phase 2: Builds that look good
- `<Walls>` with openings, `<Roof>` (gable + hip with correct corners), `<Floor>`, `<Staircase>`, `<Pillar>`.
- `pattern()`, themes, layout containers, connection post-processing.
- `kit-medieval`, the style guide, a 20+ example gallery, visual regression in CI.

### Phase 3: Reach
- `.nbt`, `.litematic`, `.mcfunction` exporters. The web 3D viewer with source-map hover.
- A second MC version via the registry (proves D4).

### Phase 4: Beyond (from §6)
- Plugin, automated placement, world reading, import/decompile, live mode.

---

## 8. Open questions

1. **License** (D9): decide before the first public release.
2. **`structure_void` default:** confirm how WorldEdit, FAWE and Axiom paste it (C2), then choose the `--fill-empty` default.
3. **Overlap warnings:** on by default for agents (`--strict-overlap`), or opt-in?
4. **Kit API stability:** which core props are "public API" that kits can rely on, and how do we version them?
5. **Old-version aliases:** how much of the rename table (C1) can be generated rather than curated?
