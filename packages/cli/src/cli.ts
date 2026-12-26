#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, watch as fsWatch, type FSWatcher } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compileBuild, formatDiagnostic, type FileCompileResult } from "@mortar-build/compiler";
import { exportAs, FORMAT_EXTENSIONS, FORMATS, type ExportFormat, type FillEmpty } from "@mortar-build/export";
import { renderPng, VIEWS, type View } from "@mortar-build/preview";
import { availableVersions, loadRegistry, type Horizontal } from "@mortar-build/registry";
import { startViewer, type Viewer, type ViewerInput } from "@mortar-build/viewer";
import { buildName, loadConfig, type MortarConfig } from "./config.js";
import { init, TEMPLATE_NAMES } from "./init.js";
import { bold, dim, formatStats, green, printDiagnostics, red, summary } from "./output.js";
import { reference } from "./reference.js";

const HELP = `${bold("mortar")} — JSX for Minecraft builds

Usage:
  mortar init [dir] [--template ${TEMPLATE_NAMES.join("|")}]   scaffold a project
  mortar build [file] [-o out.schem]                        compile → .schem, print diagnostics + stats
  mortar watch [file] [--out <dir>]                         rebuild on save (point --out at WorldEdit's schematics folder)
  mortar preview [file]                                     open the 3D web viewer (live reload, hover → source line)
  mortar preview [file] --png out.png [--views iso,top]     render a PNG preview instead
  mortar export [file] --format nbt|litematic|mcfunction|json
  mortar blocks search <query>                              look up block IDs
  mortar blocks info <id>                                   states and family of a block
  mortar blocks families [query]                            material families (spruce → stairs, slab, …)
  mortar docs [component]                                   primitive reference

Build options:
  --mc <version>          target Minecraft version (default: latest; have: ${availableVersions().join(", ")})
  --anchor <a>            min-corner | center-bottom | front-center | <marker name>
  --fill-empty <mode>     air (default; works with any paste) | structure_void (precise)
  --facing <dir>          rotate the whole build so its front faces north|east|south|west
  --seed <n>              seed for patterns
  --source-map            embed the block → source map in the .schem
  --json                  also write a readable JSON dump next to the output
  --report json           print a machine-readable report to stdout
  --no-strict-overlap     don't warn when separate components overlap

Preview options:
  --port <n>              web viewer port (default: a free one)
  --no-open               don't open the browser
  --views <list>          ${VIEWS.join(", ")} (default iso)
  --size <px>             largest image side (default 640)
  --y <n>                 layer for the slice view
`;

type Values = Record<string, string | boolean | undefined>;

const OPTIONS = {
  output: { type: "string", short: "o" },
  out: { type: "string" },
  mc: { type: "string" },
  anchor: { type: "string" },
  "fill-empty": { type: "string" },
  facing: { type: "string" },
  seed: { type: "string" },
  "source-map": { type: "boolean" },
  json: { type: "boolean" },
  report: { type: "string" },
  "no-strict-overlap": { type: "boolean" },
  format: { type: "string", short: "f" },
  png: { type: "string" },
  port: { type: "string" },
  "no-open": { type: "boolean" },
  views: { type: "string" },
  size: { type: "string" },
  y: { type: "string" },
  template: { type: "string", short: "t" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

class UsageError extends Error {}

function oneOf<T extends string>(name: string, value: string | undefined, allowed: readonly T[]): T | undefined {
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) throw new UsageError(`--${name} must be one of: ${allowed.join(", ")} (got "${value}")`);
  return value as T;
}

function integer(name: string, value: string | boolean | undefined, min = -Infinity, max = Infinity): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (value === "" || !Number.isInteger(n) || n < min || n > max) {
    throw new UsageError(`--${name} must be a whole number${Number.isFinite(min) ? ` from ${min} to ${max}` : ""} (got "${value}")`);
  }
  return n;
}

interface Context {
  cwd: string;
  config: MortarConfig;
  configDir: string;
  values: Values;
  file: string;
}

async function context(values: Values, file: string | undefined): Promise<Context> {
  const cwd = process.cwd();
  const { config, dir } = await loadConfig(cwd);
  const entry = file ?? (config.entry ? relative(cwd, resolve(dir, config.entry)) : "build.tsx");
  return { cwd, config, configDir: dir, values, file: entry };
}

async function compileWith(ctx: Context): Promise<FileCompileResult> {
  const v = ctx.values;
  const seed = integer("seed", v.seed) ?? ctx.config.seed;
  return compileBuild({ path: ctx.file, cwd: ctx.cwd }, {
    mc: (v.mc as string | undefined) ?? ctx.config.mc,
    seed,
    facing: oneOf<Horizontal>("facing", v.facing as string | undefined, ["north", "east", "south", "west"]) ?? ctx.config.facing,
    strictOverlap: v["no-strict-overlap"] ? false : ctx.config.strictOverlap ?? true,
  });
}

function outputDir(ctx: Context): string {
  const out = (ctx.values.out as string | undefined) ?? (ctx.config.out ? resolve(ctx.configDir, ctx.config.out) : undefined);
  return out ?? dirname(resolve(ctx.cwd, ctx.file));
}

async function writeOutputs(ctx: Context, result: FileCompileResult, format: ExportFormat): Promise<string[]> {
  const v = ctx.values;
  const fillEmpty = oneOf<FillEmpty>("fill-empty", v["fill-empty"] as string | undefined, ["air", "structure_void"]) ?? ctx.config.fillEmpty;
  const structure = result.toStructure({ anchor: (v.anchor as string | undefined) ?? ctx.config.anchor, sourceMap: !!v["source-map"] });
  const target = (v.output as string | undefined) ?? join(outputDir(ctx), buildName(ctx.file) + FORMAT_EXTENSIONS[format]);
  await mkdir(dirname(resolve(target)), { recursive: true });
  await writeFile(target, exportAs(structure, format, { fillEmpty, sourceMap: !!v["source-map"], extra: { stats: result.stats } }));
  const written = [target];
  if (v.json && format !== "json") {
    const jsonPath = target.replace(/\.[^.]+$/, "") + ".json";
    await writeFile(jsonPath, exportAs(structure, "json", { extra: { stats: result.stats, diagnostics: result.diagnostics } }));
    written.push(jsonPath);
  }
  return written;
}

function report(result: FileCompileResult, outputs: string[], json: boolean): void {
  if (json) {
    process.stdout.write(JSON.stringify({ ok: result.ok, mc: result.mc, diagnostics: result.diagnostics, stats: result.stats, markers: result.markers, outputs }, null, 2) + "\n");
    return;
  }
  printDiagnostics(result.diagnostics);
  if (result.ok) {
    process.stderr.write(`${green("✓")} ${result.source} → ${outputs.map((o) => relative(process.cwd(), o)).join(", ")}  ${dim(`(Minecraft ${result.mc})`)}\n  ${formatStats(result.stats)}\n`);
  }
  process.stderr.write(`${summary(result.diagnostics)}\n`);
}

async function cmdBuild(ctx: Context, format: ExportFormat): Promise<number> {
  const json = ctx.values.report === "json";
  const result = await compileWith(ctx);
  const outputs = result.ok ? await writeOutputs(ctx, result, format) : [];
  report(result, outputs, json);
  return result.ok ? 0 : 1;
}

/**
 * Calls `onChange` (debounced) when any of the build's files change. Call the result after each build with the
 * files it used. Directories are watched rather than files, so editors that save by renaming are picked up too.
 */
function fileWatcher(ctx: Context, onChange: () => Promise<void>) {
  const entry = resolve(ctx.cwd, ctx.file);
  const watchers = new Map<string, FSWatcher>();
  let files = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let pending = false;
  const run = async () => {
    if (running) {
      pending = true;
      return;
    }
    running = true;
    do {
      pending = false;
      await onChange().catch((e: unknown) => void process.stderr.write(red(e instanceof Error ? e.message : String(e)) + "\n"));
    } while (pending);
    running = false;
  };
  return (result: FileCompileResult) => {
    // A build that doesn't bundle reports no files: keep the known ones, plus wherever the errors are.
    files = result.files.length
      ? new Set(result.files)
      : new Set([...files, entry, ...result.diagnostics.flatMap((d) => (d.loc ? [resolve(ctx.cwd, d.loc.file)] : []))]);
    const dirs = new Set([...files].map((f) => dirname(f)));
    for (const [dir, w] of watchers) {
      if (dirs.has(dir)) continue;
      w.close();
      watchers.delete(dir);
    }
    for (const dir of dirs) {
      if (watchers.has(dir) || !existsSync(dir)) continue;
      watchers.set(dir, fsWatch(dir, (_, name) => {
        if (name !== null && !files.has(join(dir, name))) return;
        clearTimeout(timer);
        timer = setTimeout(() => void run(), 80);
      }));
    }
  };
}

async function cmdViewer(ctx: Context): Promise<number> {
  const v = ctx.values;
  let viewer: Viewer | undefined;
  const watch = fileWatcher(ctx, async () => viewer?.refresh());
  const build = async (): Promise<ViewerInput> => {
    const result = await compileWith(ctx);
    watch(result);
    printDiagnostics(result.diagnostics);
    process.stderr.write(dim(`[${new Date().toLocaleTimeString()}] ${result.ok ? "built" : "failed"} ${ctx.file}: ${summary(result.diagnostics)}\n`));
    return {
      title: buildName(ctx.file),
      mc: result.mc,
      diagnostics: result.diagnostics.map(formatDiagnostic),
      structure: result.ok ? result.toStructure({ sourceMap: true }) : undefined,
      registry: result.ok ? loadRegistry(result.mc) : undefined,
      stats: { blocks: result.stats.blocks, size: result.stats.size },
      cwd: ctx.cwd,
    };
  };
  viewer = await startViewer({ build, port: integer("port", v.port, 0, 65535) });
  process.stderr.write(`${green("✓")} viewer at ${bold(viewer.url)}  ${dim("(rebuilds on save; Ctrl+C to stop)")}\n`);
  if (!v["no-open"]) {
    const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "explorer" : "xdg-open";
    spawn(opener, [viewer.url], { stdio: "ignore", detached: true }).on("error", () => {}).unref();
  }
  return new Promise<number>(() => {});
}

async function cmdPreview(ctx: Context): Promise<number> {
  const v = ctx.values;
  if (v.png === undefined && v.views === undefined) return cmdViewer(ctx);
  const result = await compileWith(ctx);
  if (!result.ok) {
    report(result, [], v.report === "json");
    return 1;
  }
  const views = ((v.views as string | undefined) ?? "iso").split(",").map((s) => oneOf<View>("views", s.trim(), VIEWS)!);
  const size = integer("size", v.size, 64, 8192) ?? 640;
  const png = renderPng(result.toStructure(), loadRegistry(result.mc), views, { size, y: integer("y", v.y) });
  const target = (v.png as string | undefined) ?? join(outputDir(ctx), `${buildName(ctx.file)}.png`);
  await mkdir(dirname(resolve(target)), { recursive: true });
  await writeFile(target, png);
  report(result, [target], v.report === "json");
  return 0;
}

async function cmdWatch(ctx: Context): Promise<number> {
  const run = async () => {
    process.stderr.write(dim(`\n[${new Date().toLocaleTimeString()}] building ${ctx.file}\n`));
    const result = await compileWith(ctx);
    watch(result);
    const outputs = result.ok ? await writeOutputs(ctx, result, "schem") : [];
    report(result, outputs, false);
    if (result.ok) process.stderr.write(dim(`in game: //schem load ${buildName(ctx.file)}  then  //paste\n`));
  };
  const watch = fileWatcher(ctx, run);
  await run();
  process.stderr.write(dim("watching for changes (Ctrl+C to stop)\n"));
  return new Promise<number>(() => {});
}

function cmdBlocks(args: string[], values: Values): number {
  const reg = loadRegistry(values.mc as string | undefined);
  const [sub, ...rest] = args;
  const query = rest.join(" ");
  if (sub === "search") {
    if (!query) throw new UsageError("usage: mortar blocks search <query>");
    const hits = reg.search(query, 40);
    if (hits.length === 0) console.log(`no blocks match "${query}"`);
    for (const id of hits) console.log(id);
    return 0;
  }
  if (sub === "info") {
    const id = rest[0];
    if (!id) throw new UsageError("usage: mortar blocks info <id>");
    const info = reg.info(id);
    if (!info) {
      console.log(`unknown block "${id}". Did you mean: ${reg.suggestIds(id, 5).join(", ")}?`);
      return 1;
    }
    console.log(bold(id));
    for (const [k, vs] of Object.entries(info.props)) console.log(`  ${k}: ${vs.map((x) => (x === info.default[k] ? bold(x) : x)).join(" | ")}`);
    const fam = reg.familyOf(id);
    if (fam) console.log(`  family: ${fam[0]} (${fam[1]}) → ${Object.entries(reg.families[fam[0]]!).map(([p, b]) => `${p}=${b}`).join(", ")}`);
    const traits = (["fullCube", "translucent", "gravity", "support", "doubleHalf", "stairs", "slabs", "fences", "walls", "panes"] as const).filter((t) => reg.is(t, id));
    if (traits.length) console.log(`  traits: ${traits.join(", ")}`);
    return 0;
  }
  if (sub === "families") {
    for (const [name, fam] of Object.entries(reg.families)) {
      if (query && !name.includes(query)) continue;
      console.log(`${bold(name)}: ${Object.keys(fam).join(", ")}`);
    }
    return 0;
  }
  throw new UsageError("usage: mortar blocks search <query> | info <id> | families [query]");
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  const [command, ...args] = positionals;
  if (values.version) {
    console.log("mortar 0.1.0");
    return 0;
  }
  if (values.help || !command) {
    process.stdout.write(HELP);
    return values.help ? 0 : 1;
  }
  // stdout carries the report, so anything the build logs has to go to stderr.
  if (oneOf("report", values.report as string | undefined, ["json"])) console.log = console.info = console.debug = console.error;
  switch (command) {
    case "init": {
      const dir = args[0] ?? ".";
      const written = init(dir, (values.template as string | undefined) ?? "cottage");
      console.log(written.length ? `created ${written.map((f) => join(dir, f)).join(", ")}` : "nothing to do: files already exist");
      console.log(`next: npm install, then ${bold("npx mortar preview")} and ${bold("npx mortar build")}`);
      return 0;
    }
    case "build":
      return cmdBuild(await context(values, args[0]), oneOf("format", values.format as string | undefined, FORMATS) ?? "schem");
    case "export": {
      const format = oneOf("format", values.format as string | undefined, FORMATS);
      if (!format) throw new UsageError(`mortar export needs --format (${FORMATS.join(", ")})`);
      return cmdBuild(await context(values, args[0]), format);
    }
    case "preview":
      return cmdPreview(await context(values, args[0]));
    case "watch":
      return cmdWatch(await context(values, args[0]));
    case "blocks":
      return cmdBlocks(args, values);
    case "docs":
      process.stdout.write(reference(args[0]));
      return 0;
    default:
      throw new UsageError(`unknown command "${command}". Run mortar --help.`);
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    if (code !== undefined) process.exitCode = code;
  },
  (err: unknown) => {
    const usage = err instanceof UsageError || (err as { code?: string }).code?.startsWith("ERR_PARSE_ARGS");
    process.stderr.write(red(`mortar: ${err instanceof Error ? err.message : String(err)}`) + "\n");
    process.exitCode = usage ? 2 : 1;
  },
);
