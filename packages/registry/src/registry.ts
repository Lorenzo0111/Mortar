import { readFileSync } from "node:fs";
import { isDirection, mirrorDirection, rotateDirection, type Direction, type MirrorAxis } from "./directions.js";
import { suggest } from "./suggest.js";

export interface BlockState {
  /** Block ID without the `minecraft:` namespace. */
  readonly id: string;
  readonly props: Readonly<Record<string, string>>;
}

export interface BlockInfo {
  props: Record<string, string[]>;
  default: Record<string, string>;
}

export type OrientationRule = "direction" | "axis" | "rotation16" | "side" | "words" | "hand";

export interface RegistryMeta {
  version: string;
  dataVersion: number;
  javaVersion?: number;
  releaseTime: string;
  generator: string;
  blockCount: number;
}

export interface Problem {
  severity: "error" | "warning";
  message: string;
  /** Short suggested replacement or action. */
  fix?: string;
}

export type TraitName =
  | "fullCube" | "translucent" | "gravity" | "support" | "doubleHalf" | "bed" | "stairs" | "slabs" | "fences"
  | "woodenFences" | "fenceGates" | "walls" | "panes" | "doors" | "trapdoors" | "leaves" | "logs" | "liquids" | "air";

export type StateInput = Record<string, string | number | boolean>;

/**
 * Renamed blocks as [old name, new name]. Used both ways: a newer name compiles for an older version
 * and an older name for a newer one, with a warning, when only the other name exists in that version.
 */
const RENAMES: readonly (readonly [string, string])[] = [
  ["grass", "short_grass"],
  ["grass_path", "dirt_path"],
  ["chain", "iron_chain"],
];
const ALIASES: Record<string, string> = Object.fromEntries(RENAMES.flatMap(([a, b]) => [[a, b], [b, a]]));

const DATA_DIR = new URL("../data/", import.meta.url);

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(path, DATA_DIR), "utf8")) as T;
}

export interface RegistryIndex {
  latest: string;
  versions: { id: string; dataVersion: number; releaseTime: string }[];
}

let indexCache: RegistryIndex | undefined;
export function registryIndex(): RegistryIndex {
  return (indexCache ??= readJson<RegistryIndex>("index.json"));
}

export function latestVersion(): string {
  return registryIndex().latest;
}

export function availableVersions(): string[] {
  return registryIndex().versions.map((v) => v.id);
}

const cache = new Map<string, Registry>();

/** Loads the registry for a Minecraft version (default: the latest generated one). Cached. */
export function loadRegistry(version?: string): Registry {
  const v = version ?? latestVersion();
  let reg = cache.get(v);
  if (!reg) {
    if (!availableVersions().includes(v)) {
      const near = suggest(v, availableVersions(), 3);
      throw new Error(`No registry data for Minecraft ${v}. Available: ${availableVersions().join(", ")}.${near.length ? ` Did you mean ${near.join(", ")}?` : ""} Generate it with: mortar-datagen ${v}`);
    }
    reg = new Registry(v);
    cache.set(v, reg);
  }
  return reg;
}

export class Registry {
  readonly meta: RegistryMeta;
  readonly blocks: Readonly<Record<string, BlockInfo>>;
  readonly families: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly colors: Readonly<Record<string, readonly [string, string, number]>>;
  readonly tags: Readonly<Record<string, readonly string[]>>;
  private readonly orientation: Record<string, Record<string, OrientationRule>>;
  private readonly traitSets: Record<TraitName, Set<string>>;
  private readonly ids: string[];

  constructor(readonly version: string) {
    this.meta = readJson(`${version}/meta.json`);
    this.blocks = readJson(`${version}/blocks.json`);
    this.families = readJson(`${version}/families.json`);
    this.colors = readJson(`${version}/colors.json`);
    this.tags = readJson(`${version}/tags.json`);
    this.orientation = readJson(`${version}/orientation.json`);
    const traits = readJson<Record<TraitName, string[]>>(`${version}/traits.json`);
    this.traitSets = Object.fromEntries(Object.entries(traits).map(([k, v]) => [k, new Set(v)])) as Record<TraitName, Set<string>>;
    this.ids = Object.keys(this.blocks);
  }

  get dataVersion(): number {
    return this.meta.dataVersion;
  }

  get blockIds(): readonly string[] {
    return this.ids;
  }

  has(id: string): boolean {
    return Object.hasOwn(this.blocks, stripNamespace(id));
  }

  info(id: string): BlockInfo | undefined {
    return this.blocks[stripNamespace(id)];
  }

  is(trait: TraitName, id: string): boolean {
    return this.traitSets[trait]?.has(id) ?? false;
  }

  trait(trait: TraitName): ReadonlySet<string> {
    return this.traitSets[trait];
  }

  inTag(tag: string, id: string): boolean {
    return this.tags[stripNamespace(tag).replace(/^#/, "")]?.includes(id) ?? false;
  }

  color(id: string): readonly [string, string, number] | undefined {
    return this.colors[id];
  }

  suggestIds(query: string, limit = 3): string[] {
    return suggest(stripNamespace(query), this.ids, limit);
  }

  /** Blocks whose ID contains every word of the query, best matches first. Falls back to fuzzy matches. */
  search(query: string, limit = 20): string[] {
    const words = query.toLowerCase().split(/[\s_]+/).filter(Boolean);
    const hits = this.ids.filter((id) => words.every((w) => id.includes(w)));
    hits.sort((a, b) => a.length - b.length || a.localeCompare(b));
    if (hits.length > 0) return hits.slice(0, limit);
    return suggest(query, this.ids, limit);
  }

  /** Returns `family[part]`, e.g. `familyBlock("spruce", "stairs")` → "spruce_stairs". */
  familyBlock(family: string, part: string): string | undefined {
    if (part === "full" || part === "block") return this.families[family]?.full;
    return this.families[family]?.[part];
  }

  /** The family a block belongs to, e.g. "spruce_stairs" → ["spruce", "stairs"]. */
  familyOf(id: string): [string, string] | undefined {
    for (const [name, fam] of Object.entries(this.families)) {
      for (const [part, bid] of Object.entries(fam)) if (bid === id && part !== "full") return [name, part];
      if (fam.full === id) return [name, "full"];
    }
    return undefined;
  }

  /**
   * Parses and validates a block spec such as `"oak_stairs[facing=east]"`, filling unspecified properties
   * with their defaults. Problems carry "did you mean" suggestions.
   */
  resolve(spec: string | BlockState, extra?: StateInput): { state?: BlockState; problems: Problem[] } {
    const problems: Problem[] = [];
    let parsed: { id: string; props: Record<string, string> };
    if (typeof spec === "string") {
      const p = parseBlockSpec(spec);
      if ("error" in p) return { problems: [{ severity: "error", message: p.error }] };
      parsed = p;
    } else {
      parsed = { id: spec.id, props: { ...spec.props } };
    }
    if (extra) for (const [k, v] of Object.entries(extra)) parsed.props[k] = String(v);
    let id = parsed.id;
    if (!this.has(id) && ALIASES[id] && this.has(ALIASES[id]!)) {
      problems.push({ severity: "warning", message: `"${id}" is called "${ALIASES[id]}" in Minecraft ${this.version}`, fix: ALIASES[id] });
      id = ALIASES[id]!;
    }
    const info = this.blocks[id];
    if (!info) {
      const near = this.suggestIds(id);
      problems.push({
        severity: "error",
        message: `unknown block "${id}" in Minecraft ${this.version}.${near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(", ")}?` : ""}`,
        fix: near[0],
      });
      return { problems };
    }
    const props: Record<string, string> = {};
    for (const [k, def] of Object.entries(info.default)) props[k] = def;
    for (const [k, v] of Object.entries(parsed.props)) {
      const allowed = info.props[k];
      if (!allowed) {
        const valid = Object.keys(info.props);
        const near = suggest(k, valid, 1);
        problems.push({
          severity: "error",
          message: valid.length
            ? `"${id}" has no property "${k}". Valid: ${valid.join(", ")}.${near.length ? ` Did you mean "${near[0]}"?` : ""}`
            : `"${id}" has no block state properties (got "${k}")`,
          fix: near[0],
        });
        continue;
      }
      if (!allowed.includes(v)) {
        const near = suggest(v, allowed, 1);
        problems.push({
          severity: "error",
          message: `invalid value "${v}" for ${id}.${k}. Valid: ${allowed.join(", ")}.`,
          fix: near[0],
        });
        continue;
      }
      props[k] = v;
    }
    return { state: { id, props }, problems };
  }

  /** Rotates a block state clockwise (seen from above) by quarter turns. */
  rotate(state: BlockState, turns: number): BlockState {
    const t = ((turns % 4) + 4) % 4;
    const rules = this.orientation[state.id];
    if (t === 0 || !rules) return state;
    return this.transform(state, rules, (d) => rotateDirection(d, t), t % 2 === 1, (r) => (r + 4 * t) % 16, false);
  }

  /** Mirrors a block state: axis "x" flips east/west, "z" flips north/south. */
  mirror(state: BlockState, axis: MirrorAxis): BlockState {
    const rules = this.orientation[state.id];
    if (!rules) return state;
    const rot16 = axis === "x" ? (r: number) => (16 - r) % 16 : (r: number) => (24 - r) % 16;
    return this.transform(state, rules, (d) => mirrorDirection(d, axis), false, rot16, true);
  }

  private transform(
    state: BlockState,
    rules: Record<string, OrientationRule>,
    dir: (d: Direction) => Direction,
    swapAxis: boolean,
    rot16: (r: number) => number,
    swapHands: boolean,
  ): BlockState {
    const info = this.blocks[state.id]!;
    const out: Record<string, string> = { ...state.props };
    for (const [prop, rule] of Object.entries(rules)) {
      const v = state.props[prop];
      if (v === undefined) continue;
      switch (rule) {
        case "direction":
          out[prop] = isDirection(v) ? dir(v) : v;
          break;
        case "axis":
          out[prop] = swapAxis ? (v === "x" ? "z" : v === "z" ? "x" : v) : v;
          break;
        case "rotation16":
          out[prop] = String(rot16(Number(v)));
          break;
        case "side": {
          const target = dir(prop as Direction);
          out[target] = v;
          break;
        }
        case "words":
          out[prop] = matchWords(v.split("_").map((w) => (isDirection(w) ? dir(w) : w)), info.props[prop]!) ?? v;
          break;
        case "hand":
          if (swapHands) out[prop] = matchWords(v.split("_").map((w) => (w === "left" ? "right" : w === "right" ? "left" : w)), info.props[prop]!) ?? v;
          break;
      }
    }
    return { id: state.id, props: out };
  }
}

/** Finds the allowed value made of the same words: same order first, then any order (rail "south_east" ↔ "east_south"). */
function matchWords(words: string[], allowed: string[]): string | undefined {
  const joined = words.join("_");
  if (allowed.includes(joined)) return joined;
  const key = [...words].sort().join("_");
  return allowed.find((a) => a.split("_").sort().join("_") === key);
}

export function stripNamespace(id: string): string {
  return id.startsWith("minecraft:") ? id.slice("minecraft:".length) : id;
}

/** Parses `"minecraft:oak_stairs[facing=east,half=top]"` without validating it. */
export function parseBlockSpec(spec: string): { id: string; props: Record<string, string> } | { error: string } {
  const m = /^\s*([a-z0-9_.:-]+)\s*(?:\[([^\]]*)\])?\s*$/i.exec(spec);
  if (!m) return { error: `cannot parse block "${spec}". Expected e.g. "oak_stairs" or "oak_stairs[facing=east,half=top]".` };
  const id = stripNamespace(m[1]!.toLowerCase());
  if (id.includes(":")) return { error: `"${spec}": only vanilla (minecraft:) blocks are supported` };
  const props: Record<string, string> = {};
  if (m[2]) {
    for (const part of m[2].split(",")) {
      if (!part.trim()) continue;
      const [k, v] = part.split("=").map((s) => s.trim());
      if (!k || v === undefined || v === "") return { error: `cannot parse block state "${part}" in "${spec}". Expected key=value.` };
      props[k] = v;
    }
  }
  return { id, props };
}

/** Canonical string for a state: `minecraft:id[k=v,…]` with properties in registry order. */
export function formatState(state: BlockState, namespace = true): string {
  const keys = Object.keys(state.props);
  const base = namespace ? `minecraft:${state.id}` : state.id;
  if (keys.length === 0) return base;
  return `${base}[${keys.map((k) => `${k}=${state.props[k]}`).join(",")}]`;
}
