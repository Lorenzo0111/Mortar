import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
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

/** Finds and loads the nearest config file, walking up from `cwd`. */
export async function loadConfig(cwd: string): Promise<{ config: MortarConfig; dir: string }> {
  let dir = resolve(cwd);
  for (;;) {
    for (const name of NAMES) {
      const path = join(dir, name);
      if (!existsSync(path)) continue;
      if (name.endsWith(".json")) return { config: JSON.parse(readFileSync(path, "utf8")) as MortarConfig, dir };
      if (name.endsWith(".ts")) {
        const out = await build({ entryPoints: [path], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", external: ["@mortar-build/*"] });
        const url = `data:text/javascript;base64,${Buffer.from(out.outputFiles[0]!.text).toString("base64")}`;
        return { config: ((await import(url)) as { default: MortarConfig }).default, dir };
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
