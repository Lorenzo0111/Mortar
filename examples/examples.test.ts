import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compileBuild, formatDiagnostic } from "@mortar-build/compiler";
import { renderPng } from "@mortar-build/preview";
import { loadRegistry } from "@mortar-build/registry";

const root = import.meta.dirname;
const names = readdirSync(root).filter((n) => existsSync(join(root, n, "build.tsx"))).sort();

// Golden files come from `pnpm run examples`; regenerate them when a change to the output is intended.
describe.each(names)("example %s", (name) => {
  it("compiles without problems and matches its golden stats and preview", async () => {
    const result = await compileBuild({ path: join(root, name, "build.tsx"), cwd: root });
    expect(result.diagnostics.map(formatDiagnostic)).toEqual([]);
    const stats = JSON.parse(readFileSync(join(root, name, "stats.json"), "utf8"));
    expect({ size: result.stats.size, blocks: result.stats.blocks, carved: result.stats.carved, palette: result.stats.palette, byBlock: result.stats.byBlock }).toEqual(stats);
    const png = renderPng(result.toStructure(), loadRegistry(result.mc), ["iso", "iso-nw"], { size: 480 });
    expect(Buffer.from(png).equals(readFileSync(join(root, name, "preview.png"))), "preview.png differs; regenerate with `pnpm run examples` if the change is intended").toBe(true);
  });
});
