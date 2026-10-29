import type { BlockId, BlockState, StateInput } from "@mortar-build/registry";

/**
 * A block ID with optional states: `"stone"`, `"oak_stairs[facing=east,half=top]"`.
 * Editors autocomplete block IDs; the compiler validates everything, with "did you mean" suggestions.
 */
export type BlockSpec = BlockId | (string & {});

/** A block from a material family, e.g. `{ family: "spruce", part: "stairs" }` → spruce_stairs. */
export interface FamilyRef {
  family: string;
  part: string;
  states?: StateInput;
}

/** Explicit parts for primitives that need several shapes of one material (roofs, stairs). */
export interface PartMap {
  full?: Material;
  stairs?: BlockSpec;
  slab?: BlockSpec;
  wall?: BlockSpec;
  fence?: BlockSpec;
  [part: string]: Material | undefined;
}

export interface MaterialContext {
  /** Position in build coordinates. */
  x: number;
  y: number;
  z: number;
  /** Position in the emitting primitive's local frame. */
  local: readonly [number, number, number];
  /** Deterministic random number in [0, 1) for this position (and salt), seeded by the build seed. */
  random(salt?: number): number;
  /** The build seed. */
  seed: number;
}

/** Chooses a material per position. Must be pure: the same position always gives the same block. */
export type MaterialFn = ((ctx: MaterialContext) => Material | null | undefined) & { readonly kind?: string };

export type Material = BlockSpec | FamilyRef | MaterialFn | BlockState;

export function isFamilyRef(m: unknown): m is FamilyRef {
  return typeof m === "object" && m !== null && typeof (m as FamilyRef).family === "string" && typeof (m as FamilyRef).part === "string";
}

export function isBlockState(m: unknown): m is BlockState {
  return typeof m === "object" && m !== null && typeof (m as BlockState).id === "string" && typeof (m as BlockState).props === "object";
}

/** Shorthand for a family part: `fam("spruce", "stairs")`. */
export function fam(family: string, part: string, states?: StateInput): FamilyRef {
  return { family, part, states };
}

/** A block with states: `block("oak_log", { axis: "x" })`. */
export function block(id: BlockId, states: StateInput = {}): BlockState {
  return { id, props: Object.fromEntries(Object.entries(states).map(([k, v]) => [k, String(v)])) };
}

/** 32-bit integer hash of a position, seed and salt. */
export function hash3(x: number, y: number, z: number, seed: number, salt = 0): number {
  let h = (seed ^ Math.imul(salt | 0, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (x | 0), 0x85ebca6b);
  h = Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64;
  h = Math.imul(h ^ (y | 0), 0xcc9e2d51);
  h = Math.imul((h << 15) | (h >>> 17), 0x1b873593);
  h = Math.imul(h ^ (z | 0), 0x85ebca6b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Hashes a string to 32 bits (FNV-1a). */
export function hashString(s: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface PatternOptions {
  /** Clump size: neighbouring blocks within a `scale`-sized cell share a pick. Default 1. */
  scale?: number;
  /** Extra salt so two patterns with the same weights differ. */
  seed?: number;
}

/**
 * A weighted, seeded mix of materials. The single biggest upgrade to how builds look.
 * @example pattern({ stone_bricks: 6, cracked_stone_bricks: 2, mossy_stone_bricks: 2 })
 */
export function pattern(weights: Partial<Record<BlockId, number>> | readonly (readonly [Material, number])[], options: PatternOptions = {}): MaterialFn {
  const entries: [Material, number][] = Array.isArray(weights)
    ? (weights as [Material, number][]).map(([m, w]) => [m, w])
    : Object.entries(weights as Record<string, number>).map(([m, w]) => [m as BlockSpec, w]);
  const total = entries.reduce((s, [, w]) => s + Math.max(0, w), 0);
  if (entries.length === 0 || total <= 0) throw new Error("pattern() needs at least one material with a positive weight");
  const scale = Math.max(1, Math.floor(options.scale ?? 1));
  const salt = (options.seed ?? 0) + 0x5eed;
  const fn: MaterialFn = (ctx) => {
    const r = scale === 1 ? ctx.random(salt) : hash3(Math.floor(ctx.x / scale), Math.floor(ctx.y / scale), Math.floor(ctx.z / scale), ctx.seed, salt) / 4294967296;
    let acc = r * total;
    for (const [m, w] of entries) {
      acc -= Math.max(0, w);
      if (acc < 0) return m;
    }
    return entries[entries.length - 1]![0];
  };
  return Object.assign(fn, { kind: "pattern" });
}

export interface GradientOptions {
  axis?: "x" | "y" | "z";
  /** Coordinate where the first stop is pure. Default 0. */
  from?: number;
  /** Coordinate where the last stop is pure. */
  to: number;
  stops: readonly Material[];
  /** Blend between neighbouring stops with seeded noise instead of hard bands. Default true. */
  dither?: boolean;
  /** "local": coordinates of the primitive using it; "world": build coordinates. Default "local". */
  space?: "local" | "world";
}

/** Changes material along an axis, e.g. darker stone at the base of a wall. */
export function gradient(options: GradientOptions): MaterialFn {
  const { axis = "y", from = 0, to, stops, dither = true, space = "local" } = options;
  if (stops.length === 0) throw new Error("gradient() needs at least one stop");
  const idx = axis === "x" ? 0 : axis === "y" ? 1 : 2;
  const fn: MaterialFn = (ctx) => {
    const v = space === "local" ? ctx.local[idx]! : [ctx.x, ctx.y, ctx.z][idx]!;
    const t = to === from ? 0 : Math.min(1, Math.max(0, (v - from) / (to - from)));
    const pos = t * (stops.length - 1);
    const i = Math.floor(pos);
    const f = pos - i;
    if (i >= stops.length - 1) return stops[stops.length - 1]!;
    if (!dither) return stops[f < 0.5 ? i : i + 1]!;
    return ctx.random(0x9ad1) < f ? stops[i + 1]! : stops[i]!;
  };
  return Object.assign(fn, { kind: "gradient" });
}

/** Alternates two materials in a 3D checkerboard with cells of `size`. */
export function checker(a: Material, b: Material, size = 1): MaterialFn {
  const fn: MaterialFn = (ctx) => ((Math.floor(ctx.x / size) + Math.floor(ctx.y / size) + Math.floor(ctx.z / size)) % 2 === 0 ? a : b);
  return Object.assign(fn, { kind: "checker" });
}
