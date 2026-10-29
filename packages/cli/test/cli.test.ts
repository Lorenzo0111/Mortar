import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSchem } from "@mortar-build/export";
import { buildName, init, reference } from "../src/index.js";

// Runs the built CLI (pnpm build first), the way users do.
const cli = join(import.meta.dirname, "..", "dist", "cli.js");

describe("mortar CLI", () => {
  it("names outputs after the build", () => {
    expect(buildName("examples/cottage/build.tsx")).toBe("cottage");
    expect(buildName("tower.tsx")).toBe("tower");
  });

  it("init + build + preview + export", () => {
    const dir = mkdtempSync(join(tmpdir(), "mortar-cli-"));
    expect(init(dir)).toContain("build.tsx");
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8" });
    const build = run("build", "--report", "json");
    expect(build.status, build.stderr).toBe(0);
    const report = JSON.parse(build.stdout);
    expect(report.ok).toBe(true);
    const schem = readSchem(readFileSync(report.outputs[0]));
    expect(schem.size).toEqual(report.stats.size);
    // mortar.config.json sets anchor center-bottom
    expect(schem.offset).toEqual([-Math.floor(schem.size[0] / 2), 0, -Math.floor(schem.size[2] / 2)]);
    expect(run("preview", "--views", "iso,top", "--png", "p.png").status).toBe(0);
    expect(readFileSync(join(dir, "p.png")).subarray(1, 4).toString()).toBe("PNG");
    expect(run("export", "--format", "mcfunction", "-o", "f.mcfunction").status).toBe(0);
    expect(readFileSync(join(dir, "f.mcfunction"), "utf8")).toContain("fill ");
  });

  it("exits with 1 and prints located diagnostics on errors", () => {
    const dir = mkdtempSync(join(tmpdir(), "mortar-cli-"));
    writeFileSync(join(dir, "build.tsx"), `import { Box } from "@mortar-build/core";\nexport default () => <Box size={[2, 2, 2]} material="oak_plank" />;\n`);
    const r = spawnSync(process.execPath, [cli, "build"], { cwd: dir, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('build.tsx:2:22  error: <Box>: unknown block "oak_plank"');
    expect(existsSync(join(dir, "build.schem"))).toBe(false);
  });

  it("looks up blocks and docs", () => {
    expect(execFileSync(process.execPath, [cli, "blocks", "search", "spruce", "stairs"], { encoding: "utf8" }).split("\n")[0]).toBe("spruce_stairs");
    expect(reference("Roof")).toContain("| **type** |");
    expect(reference("roofs")).toContain("Did you mean");
  });
});
