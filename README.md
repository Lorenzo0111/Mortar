<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="branding/mortar-logo-dark.svg" />
  <img src="branding/mortar-logo.svg" alt="Mortar" width="420" />
</picture>

[![Minecraft](https://img.shields.io/badge/Minecraft-26.3%20·%201.21.4-%2362B47A?style=for-the-badge&logo=minecraft&logoColor=white)](#-minecraft-versions)
[![WorldEdit](https://img.shields.io/badge/WorldEdit-.schem-%23E8754A?style=for-the-badge)](docs/format.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-TSX-%233178C6?style=for-the-badge&logo=typescript&logoColor=white)](docs/reference.md)
[![MCP](https://img.shields.io/badge/MCP-agent%20ready-%232DD4BF?style=for-the-badge&logo=modelcontextprotocol&logoColor=white)](#-for-ai-agents)

**JSX for Minecraft builds.**<br />
Describe a structure as code, get a `.schem` you can `//paste`, with previews and errors that tell you the fix.

</div>

<p align="center">
  <img src="examples/village/preview.png" alt="A village built with kit-medieval" width="820" />
</p>

---

## ✨ Features

### 🧱 Build like you build a web page

- **Components** - Write builds in TSX: `<Walls>`, `<Roof>`, `<Door>`, `<Window>`, or your own `<House>`
- **Architectural parts** - Gable, hip, shed, pyramid, flat and dome roofs with correct stair corners
- **Layout & CSG** - `<Row>`, `<Stack>`, `<Grid>`, `<Repeat>`, `<Rotate>`, `<Mirror>`, `<Subtract>`
- **Materials** - Block IDs, wood and stone families, seeded `pattern()` mixes and `gradient()` weathering
- **Themes** - Restyle a whole build by swapping `<Theme value={themes.medieval}>`

### 🛠️ The details Minecraft gets fiddly about

- **Block states** - Stairs, doors, logs and signs face the right way, even after `<Rotate>` and `<Mirror>`
- **Connections** - Fences, panes, bars and walls connect to their neighbours automatically
- **Multi-blocks** - Upper door halves and bed heads are added for you
- **Support checks** - Warnings for torches with nothing behind them and sand that will fall

### 🔍 A feedback loop you can see

- **Diagnostics** - Every error has a file, line, cause and fix
- **Previews** - Deterministic isometric, top, front and slice PNGs
- **3D viewer** - Orbit the build in your browser; hover a block to see its component and source line
- **Stats** - Size, block counts and a material list for survival builders

```
build.tsx:14:9  error: <Roof>: unknown type "gabel". Valid: gable, hip, flat, shed, pyramid, dome. Fix: type="gable"
build.tsx:3:22  error: <Box>: unknown block "oak_plank" in Minecraft 26.3. Did you mean "oak_planks"? Fix: oak_planks
```

### 📦 Works with the tools you already use

- **WorldEdit / FAWE / Axiom** - Sponge v3 `.schem`, the canonical output
- **Litematica** - `.litematic` for survival building with the overlay
- **Vanilla** - Structure `.nbt` for structure blocks and `/place template`, or a `.mcfunction` datapack

---

## 🚀 Quick Start

> **Note:** the packages aren't on npm yet. Clone this repo, run `pnpm install && pnpm build`, and use
> `pnpm mortar …` wherever you see `mortar …`.

**1. Write** a `build.tsx`:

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

**2. Look** at it:

```bash
mortar preview          # 3D viewer in your browser, reloads on save
```

**3. Build** it:

```bash
mortar build            # → cottage.schem, diagnostics and block stats
```

**4. Paste** it in game: `//schem load cottage` then `//paste` ✨

---

## 🎮 Commands

| Command | What it does |
|---|---|
| `mortar init [dir]` | Scaffold a project (`build.tsx`, `tsconfig.json`, `mortar.config.json`) |
| `mortar preview` | Open the 3D web viewer with live reload |
| `mortar preview --png out.png --views iso,top` | Render PNGs (`iso`, `iso-nw`, `top`, `front`, `slice --y 2`, …) |
| `mortar build` | Compile to `.schem` (`--anchor center-bottom`, `--facing east`, `--json`, `--report json`) |
| `mortar watch --out <dir>` | Rebuild on save into WorldEdit's `schematics` folder |
| `mortar export --format litematic` | Also `nbt`, `mcfunction`, `json` |
| `mortar blocks search spruce stairs` | Look up block IDs, states and families |
| `mortar docs Roof` | Show the reference for a primitive |

`mortar.config.json` (or `.ts`) sets defaults: `entry`, `out`, `mc`, `seed`, `anchor`, `fillEmpty`, `facing`.

---

## 🤖 For AI Agents

Mortar was designed for agents first: TSX is something LLMs already write well, and every step gives
them something they can read or see.

- **MCP server** - `mortar_compile`, `mortar_preview` (returns images), `mortar_export`, `mortar_blocks`, `mortar_docs`, plus a `build` prompt
- **Agent skill** - [`skills/mortar`](skills/mortar/SKILL.md) teaches the write → compile → preview → export loop
- **`llms.txt`** - [`llms.txt`](llms.txt) and [`llms-full.txt`](llms-full.txt), generated from the types so they never drift

Any MCP client works; the server runs over stdio:

```json
{ "mcpServers": { "mortar": { "command": "node", "args": ["/path/to/mortar/packages/mcp/dist/cli.js"] } } }
```

> **Security:** a build is ordinary code. Compiling one, from the CLI or through `mortar_compile`, runs it with
> your user's permissions and no sandbox, so only compile builds you trust.

---

## 🏰 Gallery

<table>
  <tr>
    <td><img src="examples/castle/preview.png" alt="Castle" /></td>
    <td><img src="examples/market/preview.png" alt="Market" /></td>
    <td><img src="examples/pagoda/preview.png" alt="Pagoda" /></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/castle/build.tsx"><b>castle</b></a></td>
    <td align="center"><a href="examples/market/build.tsx"><b>market</b></a></td>
    <td align="center"><a href="examples/pagoda/build.tsx"><b>pagoda</b></a></td>
  </tr>
  <tr>
    <td><img src="examples/lighthouse/preview.png" alt="Lighthouse" /></td>
    <td><img src="examples/garden/preview.png" alt="Garden" /></td>
    <td><img src="examples/modern-house/preview.png" alt="Modern house" /></td>
  </tr>
  <tr>
    <td align="center"><a href="examples/lighthouse/build.tsx"><b>lighthouse</b></a></td>
    <td align="center"><a href="examples/garden/build.tsx"><b>garden</b></a></td>
    <td align="center"><a href="examples/modern-house/build.tsx"><b>modern-house</b></a></td>
  </tr>
</table>

All 20 builds are in [`examples/`](examples). Their previews double as golden files that CI checks pixel for pixel.

---

## 🧭 Minecraft Versions

Block data is **generated, never hand-edited**. `mortar-datagen` downloads Mojang's server and client jars,
runs the game's own data generator, and derives block states, orientation rules, material families, traits
and colours. A weekly GitHub Action opens a PR when a new release comes out.

- **Generated today** - 26.3 (latest) and 1.21.4
- **Pick one** - `mortar build --mc 1.21.4`; blocks that don't exist in that version become errors

```bash
pnpm datagen latest      # or a specific version: pnpm datagen 1.21.4
pnpm datagen --list      # versions we have vs versions available
```

---

## 🗂️ Packages

| Package | Description |
|---|---|
| [`@mortar-build/core`](packages/core) | Primitives, transforms, layout, architectural parts, themes and materials |
| [`@mortar-build/compiler`](packages/compiler) | Bundles, evaluates, voxelizes, post-processes and validates builds |
| [`@mortar-build/export`](packages/export) | `.schem`, `.nbt`, `.litematic`, `.mcfunction` and JSON |
| [`@mortar-build/preview`](packages/preview) | Deterministic PNG renderer |
| [`@mortar-build/viewer`](packages/viewer) | Web 3D viewer with source hover and component toggles |
| [`@mortar-build/cli`](packages/cli) | The `mortar` command |
| [`@mortar-build/mcp`](packages/mcp) | MCP server for agents |
| [`@mortar-build/registry`](packages/registry) | Generated block data for each Minecraft version |
| [`@mortar-build/jsx`](packages/jsx) | The tiny JSX runtime: no hooks, builds are pure |
| [`@mortar-build/kit-medieval`](kits/medieval) | Complete buildings: `House`, `Tower`, `Well`, `CastleWall`, `Gate` |

---

## 📚 Documentation

- [**Reference**](docs/reference.md) - every primitive, prop, type and default (generated from the source)
- [**Style guide**](docs/style-guide.md) - how to make builds look good
- [**Output format**](docs/format.md) - how Mortar uses `.schem`, anchors and metadata
- [**Design**](docs/DESIGN.md) - the decisions behind it all

**Conventions:** +X east, +Y up, +Z south. The build's front faces south. `from`/`to` ranges are
inclusive, like `/fill`; sizes are block counts.

---

## 👨‍💻 Development

```bash
pnpm install
pnpm build           # compile every package
pnpm test            # unit, property, golden and visual-regression tests
pnpm run docs        # regenerate the reference and llms.txt
pnpm run examples    # regenerate example previews and stats
pnpm --filter @mortar-build/site dev   # landing page (site/), after pnpm build
```

Requires Node 20.19+. Running `datagen` also needs Java (25 for Minecraft 26.3).

---

## 🤝 Contributing

Contributions are welcome! Feel free to:

- Report bugs
- Suggest primitives or kits
- Submit pull requests
- Share your builds

---

## 📄 License

Not decided yet (MIT or GPL). See design decision D9 in [`docs/DESIGN.md`](docs/DESIGN.md).
