#!/usr/bin/env node
// Regenerates the example gallery: examples/<name>/preview.png and stats.json (golden files for CI).
// Run `pnpm build` first. Usage: node tools/examples.mjs [name…]
import { readdirSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileBuild, formatDiagnostic } from "@mortar-build/compiler";
import { renderPng } from "@mortar-build/preview";
import { loadRegistry } from "@mortar-build/registry";

const root = join(import.meta.dirname, "..", "examples");
const only = process.argv.slice(2);
let failed = false;
for (const name of readdirSync(root).sort()) {
  const file = join(root, name, "build.tsx");
  if (!existsSync(file) || (only.length && !only.includes(name))) continue;
  const result = await compileBuild({ path: file, cwd: root });
  for (const d of result.diagnostics) console.log(`${name}: ${formatDiagnostic(d)}`);
  if (!result.ok) { failed = true; continue; }
  writeFileSync(join(root, name, "preview.png"), renderPng(result.toStructure(), loadRegistry(result.mc), ["iso", "iso-nw"], { size: 480 }));
  writeFileSync(join(root, name, "stats.json"), JSON.stringify({ size: result.stats.size, blocks: result.stats.blocks, carved: result.stats.carved, palette: result.stats.palette, byBlock: result.stats.byBlock }, null, 1) + "\n");
  console.log(`${name}: ${result.stats.size.join("×")}, ${result.stats.blocks} blocks`);
}
process.exitCode = failed ? 1 : 0;
