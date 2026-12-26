import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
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

  it("loads a TypeScript config, keeps stdout clean and validates numbers", () => {
    const dir = mkdtempSync(join(tmpdir(), "mortar-cli-"));
    writeFileSync(join(dir, "mortar.config.ts"), `import { defineConfig } from "@mortar-build/cli";\nexport default defineConfig({ out: "dist" });\n`);
    writeFileSync(join(dir, "tower.tsx"), `import { Box } from "@mortar-build/core";\nconsole.log("noise");\nexport default () => <Box size={[2, 2, 2]} material="stone" />;\n`);
    const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: dir, encoding: "utf8" });
    const r = run("build", "tower.tsx", "--report", "json");
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout).ok).toBe(true);
    expect(existsSync(join(dir, "dist", "tower.schem"))).toBe(true);
    expect(run("preview", "tower.tsx", "--png", "a.png", "--size", "abc").status).toBe(2);
  });

  it("watch follows renames and errors in imported files", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mortar-cli-"));
    mkdirSync(join(dir, "parts"));
    const part = join(dir, "parts", "part.tsx");
    const source = (size: number) => `import { Box } from "@mortar-build/core";\nexport const Part = () => <Box size={[${size}, 1, 1]} material="stone" />;\n`;
    writeFileSync(join(dir, "tower.tsx"), `import { Part } from "./parts/part";\nexport default () => <Part />;\n`);
    writeFileSync(part, "export const Part = (;\n");
    const child = spawn(process.execPath, [cli, "watch", "tower.tsx"], { cwd: dir });
    let log = "";
    child.stderr.on("data", (d: Buffer) => (log += d));
    const width = () => readSchem(readFileSync(join(dir, "tower.schem"))).size[0];
    try {
      await vi.waitFor(() => expect(log).toContain("watching for changes"), 10_000);
      writeFileSync(part, source(3));
      await vi.waitFor(() => expect(width()).toBe(3), 10_000);
      writeFileSync(`${part}.tmp`, source(5));
      renameSync(`${part}.tmp`, part);
      await vi.waitFor(() => expect(width()).toBe(5), 10_000);
    } finally {
      child.kill();
    }
  }, 30_000);

  it("looks up blocks and docs", () => {
    expect(execFileSync(process.execPath, [cli, "blocks", "search", "spruce", "stairs"], { encoding: "utf8" }).split("\n")[0]).toBe("spruce_stairs");
    expect(reference("Roof")).toContain("| **type** |");
    expect(reference("roofs")).toContain("Did you mean");
  });
});
