---
name: mortar
description: Build Minecraft structures as code with Mortar (JSX/TSX that compiles to WorldEdit .schem files, plus .nbt, .litematic and .mcfunction). Use this whenever the user wants to design, generate, edit, fix or export a Minecraft build — houses, castles, towers, villages, bridges, statues, terrain features — or mentions Mortar, build.tsx, @mortar-build, schematics, .schem, WorldEdit //paste, Litematica or structure blocks, even if they don't name Mortar. Also use it to review or debug an existing Mortar build or its compile diagnostics.
---

# Building Minecraft structures with Mortar

Mortar is "JSX for Minecraft builds". A build is a `.tsx` file whose default export is a component; the
compiler turns it into blocks, checks every block ID and state against the real game registry, fixes
fiddly details (stair corners, fence/pane/wall connections, door and bed halves) and writes a `.schem`
that people paste in game with WorldEdit (`//schem load <name>` then `//paste`).

You can't see the game, so Mortar gives you three things in its place: **diagnostics** (with file:line,
cause and a suggested fix), **preview images**, and **block statistics**. Good results come from using
all three in a loop rather than writing a big build in one go and hoping.

## 1. Find out how to run Mortar here

Use the first that works:

1. **MCP tools** `mortar_compile`, `mortar_preview`, `mortar_export`, `mortar_blocks`, `mortar_docs`.
   Pass the TSX as `source`; compile returns a `handle` for preview/export. Preview returns images you can look at.
   The server is `npx -y @mortar-build/mcp` (stdio), if the user wants to add it to their client.
2. **The CLI**: `mortar` on PATH, `npx @mortar-build/cli`, or inside the Mortar repository `pnpm mortar` (run
   `pnpm install && pnpm build` first if `packages/cli/dist` is missing).
   - `mortar build <file> --report json` → diagnostics, stats and output path as JSON
   - `mortar preview <file> --views iso,iso-nw,top --png out.png` → then Read the PNG to look at it
   - `mortar export <file> --format schem|nbt|litematic|mcfunction -o <path>`
   - `mortar blocks search <words>` / `mortar blocks info <id>` / `mortar docs <Component>`
   - `mortar preview <file>` with no `--png` opens a 3D web viewer for a human (hover a block to see its
     component and source line). You can't see it, so use `--png` for yourself and offer the viewer to the user.
   - `--mc <version>` targets an older Minecraft version (e.g. `--mc 1.21.4`); blocks that don't exist
     there become errors. Ask which version their server runs if it matters.

A build file imports from `@mortar-build/core` (and kits like `@mortar-build/kit-medieval`). The
compiler supplies these modules itself, so a lone `build.tsx` in any folder compiles with the CLI or
MCP — no `npm install` needed just to compile.

## 2. The loop

1. **Plan** the structure: footprint, storeys, roof, materials, front side. Keep a few numbers in
   variables (`const w = 9, d = 7, h = 4`) and derive positions from them, so parts stay aligned when
   you change sizes.
2. **Check the API before using a primitive you haven't used in this session**: read
   `references/reference.md` (or `mortar docs Roof`). Props are validated; invented props are ignored
   or rejected, and that's the most common way builds go wrong.
3. **Write** `build.tsx` and **compile**. Fix every error *and* warning, then compile again. Warnings
   are real in-game problems: torches that pop off, sand that falls, components that overwrite each other.
4. **Preview** at least `iso` and `iso-nw` (front and back), plus `top` for roofs and `slice --y N` for
   interiors. Look critically: is the roof closed, are doors reachable, do windows line up, is anything
   floating, does it look like the thing the user asked for? Iterate.
5. **Export** and tell the user exactly how to paste it, including the anchor you chose.

## 3. Conventions that trip people up

- **Axes**: +X east, +Y up, +Z south. The build's **front faces south**. Sides: `front`=south,
  `back`=north, `left`=west, `right`=east (left/right as seen looking *at* the front).
- **`from`/`to` are inclusive** (`from={[0,0,0]} to={[6,3,8]}` is 7×4×9, like `/fill`); **`size` is a
  count**. Mixing them up gives off-by-one walls.
- **Positions are relative to the parent.** `<Group at>` / `<Translate by>` move everything inside.
  `<Repeat step>` already offsets each copy — don't also add `i * step` inside the child.
- **Stacking a house**: floor at `y=0`, `<Walls at={[0,1,0]} height={h}>`, `<Roof at={[0, h+1, 0]}>`
  with the same `size` as the walls. The roof's `at` is the height just above the top wall row; its
  overhang dips one block below that, beside the wall top.
- **Doors and windows go inside `<Walls>`** as children; they carve the wall and orient themselves.
- **Families**: parts that need several shapes (roofs, stairs, doors, fences) take a family name like
  `"spruce"`, `"dark_oak"`, `"stone_brick"`, `"deepslate_tile"`, not a block ID. `mortar blocks info
  <id>` shows a block's family.
- **Gable fill** defaults to the theme's wall material; set `fill` to match your walls if they differ.
- **Later siblings win** where things overlap. To carve, place air after (`<Block id="air">`) or use `<Subtract>`.
- **Ladders, torches, signs need something behind them.** Put a solid block where they attach.
- Diagnostics are the source of truth for block names: `"oak_plank"` → *Did you mean "oak_planks"*.
  Use `mortar blocks search` instead of guessing.

## 4. Making it look good

Read `references/style-guide.md` for the full list. The short version: no large flat walls (use
`frame`, log `corners`, pillars, recessed or shuttered windows); mix materials with `pattern()`
within one colour family; roofs overhang and are darker than the walls; storeys are 4–5 blocks; odd
widths keep doors and ridges centred; use a `<Theme>` so materials stay consistent. For complete
buildings (houses, towers, wells, castle walls, gates) the `@mortar-build/kit-medieval` components are
a fast start — compose and customise them rather than rebuilding from scratch.

## 5. Finishing

Tell the user:
- where the file is and what it is (size W×H×L, block count from stats);
- how to paste: copy it into the server's `plugins/WorldEdit/schematics/` (or FAWE's), then
  `//schem load <name>` and `//paste` (`//paste -a` skips air so existing terrain stays);
- which anchor you used (`min-corner` puts the build's north-west-bottom corner at their feet;
  `center-bottom` centres it; `front-center` puts them just outside the front);
- anything you couldn't verify, and any warnings you deliberately left.

## Reference files

- `references/reference.md` — every primitive with props, types, defaults and an example (generated
  from the source, so it matches the installed version). Read the relevant sections before writing.
- `references/style-guide.md` — what makes builds look good.
- `references/examples.md` — complete example builds (cottage, village, gatehouse, lighthouse, bridge…).
  Skim one similar to the request before starting a large build.
