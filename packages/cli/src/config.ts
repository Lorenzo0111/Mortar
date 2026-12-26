import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runInThisContext } from "node:vm";
import { build } from "esbuild";
import type { FillEmpty } from "@mortar-build/export";

/** `mortar.config.{ts,js,mjs,json}`: defaults for every command. */
export interface MortarConfig {
  /** Build file. Default "build.tsx". */
  entry?: string;
  /** Output directory, e.g. a server's plugins/WorldEdit/schematics. */
  out?: string;
  mc?: string;
  seed?: number;
  anchor?: string;
  fillEmpty?: FillEmpty;
  facing?: "north" | "east" | "south" | "west";
  strictOverlap?: boolean;
}

const NAMES = ["mortar.config.ts", "mortar.config.mjs", "mortar.config.js", "mortar.config.json"];

export function defineConfig(config: MortarConfig): MortarConfig {
  return config;
}

/** Runs a bundled config. `defineConfig` is supplied here, so the CLI doesn't have to be installed next to it. */
function evaluate(code: string, path: string): MortarConfig {
  const require = createRequire(path);
  const module = { exports: {} as { default?: MortarConfig } };
  const fn = runInThisContext(`(function (require, module, exports) {${code}\n})`, { filename: path }) as (...args: unknown[]) => void;
  fn((id: string): unknown => (id === "@mortar-build/cli" ? { defineConfig } : require(id)), module, module.exports);
  if (!module.exports.default) throw new Error(`${path} has no default export`);
  return module.exports.default;
}

/** Finds and loads the nearest config file, walking up from `cwd`. */
export async function loadConfig(cwd: string): Promise<{ config: MortarConfig; dir: string }> {
  let dir = resolve(cwd);
  for (;;) {
    for (const name of NAMES) {
      const path = join(dir, name);
      if (!existsSync(path)) continue;
      if (name.endsWith(".json")) return { config: JSON.parse(readFileSync(path, "utf8")) as MortarConfig, dir };
      if (name.endsWith(".ts")) {
        const out = await build({ entryPoints: [path], bundle: true, write: false, format: "cjs", platform: "node", logLevel: "silent", external: ["@mortar-build/*"] });
        return { config: evaluate(out.outputFiles[0]!.text, path), dir };
      }
      return { config: ((await import(pathToFileURL(path).href)) as { default: MortarConfig }).default, dir };
    }
    const parent = dirname(dir);
    if (parent === dir) return { config: {}, dir: resolve(cwd) };
    dir = parent;
  }
}

/** "examples/cottage/build.tsx" → "cottage"; "tower.tsx" → "tower". */
export function buildName(file: string): string {
  const base = basename(file, extname(file));
  return base === "build" || base === "index" ? basename(dirname(resolve(file))) : base;
}
