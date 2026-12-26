import { IDENTITY, rotation } from "@mortar-build/core";
import { anchorPosition, type Structure } from "@mortar-build/export";
import { createElement, isElement, type Component, type MortarNode } from "@mortar-build/jsx";
import { loadRegistry, type Horizontal } from "@mortar-build/registry";
import { unkey } from "./blockmap.js";
import type { Diagnostic } from "./diagnostics.js";
import { Engine } from "./engine.js";
import { loadBuild, type LoadInput } from "./load.js";
import { postProcess } from "./postprocess.js";
import type { SourceMapper } from "./sourcemap.js";

export const GENERATOR = "@mortar-build/compiler 0.1.0";

export interface CompileOptions {
  /** Target Minecraft version. Default: the latest generated registry. */
  mc?: string;
  /** Seed for patterns and random choices. Default 0. */
  seed?: number;
  /** Warn when separate components overlap. Default true. */
  strictOverlap?: boolean;
  /** Fix connections, stair shapes and door halves. Default true. */
  postProcess?: boolean;
  /** Rotate the whole build so its front faces this way. Default "south". */
  facing?: Horizontal;
  maxBlocks?: number;
  maxDepth?: number;
  maxElements?: number;
  /** Name of the source, for metadata. */
  source?: string;
  hash?: string;
  mapper?: SourceMapper;
}

export interface Stats {
  /** Non-air blocks placed. */
  blocks: number;
  /** Explicit air (carved) positions. */
  carved: number;
  /** [width (x), height (y), length (z)]. */
  size: [number, number, number];
  /** Bounds in build coordinates. */
  bounds: { min: [number, number, number]; max: [number, number, number] };
  /** Count per block ID (states ignored), most used first. */
  byBlock: { id: string; count: number }[];
  /** Distinct block states. */
  palette: number;
}

export interface CompileResult {
  /** No errors. */
  ok: boolean;
  diagnostics: Diagnostic[];
  stats: Stats;
  mc: string;
  dataVersion: number;
  markers: { name: string; pos: [number, number, number]; path: string }[];
  /** Turns the block map into a structure for exporters and the preview. */
  toStructure(options?: { anchor?: string; sourceMap?: boolean }): Structure;
}

/** Exporters and previews use a dense grid, so the bounding box is limited too, not just the block count. */
const MAX_VOLUME = 1 << 27;
/** Schematics store each dimension as an unsigned 16-bit number. */
const MAX_SIDE = 65_535;

const FACING_TURNS: Record<Horizontal, number> = { south: 0, west: 1, north: 2, east: 3 };

/** Compiles an element (or component) to a block map. */
export function compile(root: MortarNode | Component, options: CompileOptions = {}): CompileResult {
  const registry = loadRegistry(options.mc);
  const engine = new Engine({
    registry,
    seed: options.seed ?? 0,
    strictOverlap: options.strictOverlap ?? true,
    maxBlocks: options.maxBlocks ?? 16_000_000,
    maxDepth: options.maxDepth ?? 256,
    maxElements: options.maxElements ?? 1_000_000,
    mapper: options.mapper,
  });
  const node: MortarNode = typeof root === "function" ? createElement(root, {}) : root;
  if (!isElement(node) && !Array.isArray(node)) {
    engine.diagnostics.push({ severity: "error", code: "invalid-root", message: `the build's default export must be a component or an element, got ${typeof root}` });
  } else {
    engine.run(node, options.facing ? rotation(FACING_TURNS[options.facing]) : IDENTITY);
  }
  if (options.postProcess ?? true) engine.diagnostics.push(...postProcess(engine.map, engine.palette, registry));
  if (engine.map.size === 0 && !engine.diagnostics.some((d) => d.severity === "error")) {
    engine.diagnostics.push({ severity: "error", code: "empty-build", message: "the build placed no blocks", fix: "return some elements from the default export, e.g. <Box size={[5, 5, 5]} />" });
  }

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const counts = new Map<string, number>();
  let carved = 0;
  for (const [k, s] of engine.map.states) {
    const p = unkey(k);
    for (let i = 0; i < 3; i++) {
      if (p[i]! < min[i]!) min[i] = p[i]!;
      if (p[i]! > max[i]!) max[i] = p[i]!;
    }
    const id = engine.palette.states[s]!.id;
    if (s === engine.air) carved++;
    else counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const empty = engine.map.size === 0;
  const size: [number, number, number] = empty ? [0, 0, 0] : [max[0] - min[0] + 1, max[1] - min[1] + 1, max[2] - min[2] + 1];
  if (Math.max(...size) > MAX_SIDE || size[0] * size[1] * size[2] > MAX_VOLUME) {
    engine.diagnostics.push({
      severity: "error",
      code: "too-large",
      message: `the build spans ${size.join("×")} blocks, more than the supported ${MAX_VOLUME.toLocaleString("en")} positions (or ${MAX_SIDE.toLocaleString("en")} per side)`,
      fix: "check for a stray block far from the rest, or split the build into several files",
    });
  }
  const byBlock = [...counts].map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  const stats: Stats = {
    blocks: engine.map.size - carved,
    carved,
    size,
    bounds: empty ? { min: [0, 0, 0], max: [0, 0, 0] } : { min, max },
    byBlock,
    palette: new Set(engine.map.states.values()).size,
  };
  const diagnostics = sortDiagnostics(engine.diagnostics);

  const toStructure = (opts: { anchor?: string; sourceMap?: boolean } = {}): Structure => {
    const [w, h, l] = size;
    const volume = w * h * l;
    const raw = new Int32Array(volume).fill(-1);
    const rawNodes = opts.sourceMap ? new Int32Array(volume).fill(-1) : undefined;
    for (const [k, s] of engine.map.states) {
      const [x, y, z] = unkey(k);
      const i = x - min[0] + (z - min[2]) * w + (y - min[1]) * w * l;
      raw[i] = s;
      if (rawNodes) rawNodes[i] = engine.map.nodes.get(k)!;
    }
    // Re-index the palette in scan order so output is deterministic and has no unused entries.
    const remap = new Map<number, number>();
    const palette = [];
    for (let i = 0; i < volume; i++) {
      const s = raw[i]!;
      if (s < 0) continue;
      let r = remap.get(s);
      if (r === undefined) {
        r = palette.length;
        remap.set(s, r);
        palette.push(engine.palette.states[s]!);
      }
      raw[i] = r;
    }
    const structure: Structure = {
      size: [w, h, l],
      palette,
      blocks: raw,
      blockEntities: [],
      markers: engine.markers.map((m) => ({ name: m.name, pos: [m.pos[0] - min[0], m.pos[1] - min[1], m.pos[2] - min[2]] })),
      anchor: [0, 0, 0],
      mcVersion: registry.version,
      dataVersion: registry.dataVersion,
      meta: { generator: GENERATOR, source: options.source, hash: options.hash },
    };
    if (rawNodes) {
      structure.blockNodes = rawNodes;
      structure.nodes = engine.nodes.map((n) => ({ id: n.id, path: n.path, loc: n.loc ? `${n.loc.file}:${n.loc.line}:${n.loc.column}` : undefined }));
    }
    structure.anchor = anchorPosition(structure, opts.anchor);
    return structure;
  };

  return {
    ok: !diagnostics.some((d) => d.severity === "error"),
    diagnostics,
    stats,
    mc: registry.version,
    dataVersion: registry.dataVersion,
    markers: engine.markers,
    toStructure,
  };
}

function sortDiagnostics(ds: Diagnostic[]): Diagnostic[] {
  const rank = { error: 0, warning: 1, info: 2 };
  return [...ds].sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export interface FileCompileResult extends CompileResult {
  files: string[];
  source: string;
  hash: string;
}

/** Loads (bundles and evaluates) a build file or source string, then compiles it. */
export async function compileBuild(input: LoadInput, options: CompileOptions = {}): Promise<FileCompileResult> {
  const loaded = await loadBuild(input);
  const base = { files: loaded.files, source: loaded.source, hash: loaded.hash };
  if (loaded.root === undefined || loaded.diagnostics.some((d) => d.severity === "error")) {
    const registry = loadRegistry(options.mc ?? loaded.options.mc);
    return {
      ...base,
      ok: false,
      diagnostics: sortDiagnostics(loaded.diagnostics),
      stats: { blocks: 0, carved: 0, size: [0, 0, 0], bounds: { min: [0, 0, 0], max: [0, 0, 0] }, byBlock: [], palette: 0 },
      mc: registry.version,
      dataVersion: registry.dataVersion,
      markers: [],
      toStructure: () => { throw new Error("the build failed to load; see diagnostics"); },
    };
  }
  const result = compile(loaded.root as MortarNode | Component, {
    ...options,
    mc: options.mc ?? loaded.options.mc,
    seed: options.seed ?? loaded.options.seed,
    facing: options.facing ?? loaded.options.facing,
    source: loaded.source,
    hash: loaded.hash,
    mapper: loaded.mapper,
  });
  return { ...result, ...base, diagnostics: sortDiagnostics([...loaded.diagnostics, ...result.diagnostics]), ok: result.ok };
}
