import type { Component, Context, MortarNode } from "@mortar-build/jsx";
import type { BlockState, Horizontal, MirrorAxis, Registry, StateInput } from "@mortar-build/registry";
import type { Material } from "./material.js";

/** `[x, y, z]`. +X = east, +Y = up, +Z = south. */
export type Vec3 = readonly [number, number, number];
/** `[x, z]` on the ground plane, or `[width, depth]` for sizes. */
export type Vec2 = readonly [number, number];

export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

export function boundsSize(b: Bounds): [number, number, number] {
  return [b.max[0] - b.min[0] + 1, b.max[1] - b.min[1] + 1, b.max[2] - b.min[2] + 1];
}

/**
 * An integer transform: a horizontal rotation/mirror matrix `[a, b, c, d]` applied to (x, z),
 * then a translation. Y is never rotated.
 */
export interface Transform {
  readonly m: readonly [number, number, number, number];
  readonly t: Vec3;
}

export const IDENTITY: Transform = { m: [1, 0, 0, 1], t: [0, 0, 0] };

export function translate(x: number, y: number, z: number): Transform {
  return { m: [1, 0, 0, 1], t: [x, y, z] };
}

/** Clockwise quarter turns seen from above: north → east → south → west. */
export function rotation(turns: number): Transform {
  const t = ((turns % 4) + 4) % 4;
  const m: [number, number, number, number][] = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]];
  return { m: m[t]!, t: [0, 0, 0] };
}

export function mirror(axis: MirrorAxis): Transform {
  return { m: axis === "x" ? [-1, 0, 0, 1] : [1, 0, 0, -1], t: [0, 0, 0] };
}

/** `compose(a, b)` applies `b` first, then `a`. */
export function compose(a: Transform, b: Transform): Transform {
  const [a0, a1, a2, a3] = a.m;
  const [b0, b1, b2, b3] = b.m;
  const [bx, by, bz] = b.t;
  return {
    m: [a0 * b0 + a1 * b2, a0 * b1 + a1 * b3, a2 * b0 + a3 * b2, a2 * b1 + a3 * b3],
    t: [a0 * bx + a1 * bz + a.t[0], by + a.t[1], a2 * bx + a3 * bz + a.t[2]],
  };
}

export function applyTransform(t: Transform, x: number, y: number, z: number): [number, number, number] {
  return [t.m[0] * x + t.m[1] * z + t.t[0], y + t.t[1], t.m[2] * x + t.m[3] * z + t.t[2]];
}

export function transformBounds(t: Transform, b: Bounds): Bounds {
  const a = applyTransform(t, b.min[0], b.min[1], b.min[2]);
  const c = applyTransform(t, b.max[0], b.max[1], b.max[2]);
  return {
    min: [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.min(a[2], c[2])],
    max: [Math.max(a[0], c[0]), Math.max(a[1], c[1]), Math.max(a[2], c[2])],
  };
}

export type CsgMode = "union" | "subtract" | "intersect";

/** A rendered set of blocks that has not been committed yet (used for CSG). */
export interface Layer {
  readonly size: number;
}

export interface SetOptions {
  /**
   * When true (the default for states passed by primitives), properties the block doesn't have are ignored,
   * so e.g. `{ axis: "x" }` can be passed for any material and only applies to logs.
   */
  soft?: boolean;
}

/** What a host primitive can do while it renders. Implemented by the compiler. */
export interface HostApi {
  readonly registry: Registry;
  /** Component path, e.g. "Village > House[2] > Roof". */
  readonly path: string;
  /** This node's seed, derived from the build seed and the node path. */
  readonly seed: number;
  /** Deterministic random number in [0, 1) for this node; `salt` picks an independent stream. */
  random(salt?: number | string): number;

  /** Places `material` at a position in this node's local frame. `null` places nothing; "air" carves. */
  set(x: number, y: number, z: number, material: Material | null | undefined, states?: StateInput, options?: SetOptions): void;
  /** Places explicit air (carves). */
  carve(x: number, y: number, z: number): void;
  /** Reads the block currently at a local position, if anything was placed there. */
  get(x: number, y: number, z: number): BlockState | undefined;
  /** Resolves a material to a concrete block at a position, without placing it. */
  resolve(material: Material, x?: number, y?: number, z?: number): BlockState | undefined;
  /** Resolves a family part: `part("spruce", "stairs")` → spruce_stairs. Accepts a family name, a block of the family, or a part map. */
  part(material: Material | undefined, part: string): string | undefined;

  /** Renders child elements in this node's frame. */
  render(children: MortarNode): void;
  /** Renders child elements (or runs a callback) with an extra local transform. */
  transformed(transform: Transform, children: MortarNode | (() => void)): void;
  /** Bounds of child elements in this node's local frame, without placing anything. `null` when empty. */
  measure(children: MortarNode): Bounds | null;
  /** Renders child elements into a separate layer (in this node's frame) for CSG. */
  layer(children: MortarNode): Layer;
  /** Combines layers and commits the result: union (later wins), subtract (first minus the rest), intersect. */
  commit(layers: Layer[], mode: CsgMode, options?: { carve?: boolean }): void;

  /** Reads a context value (theme, etc.). */
  context<T>(ctx: Context<T>): T;
  /** Records a named point, written to the schematic's Mortar metadata. */
  marker(name: string, x: number, y: number, z: number): void;

  error(message: string, fix?: string): void;
  warn(message: string, fix?: string): void;
  /** Validates an enum-like prop; reports an error with suggestions and returns false when invalid. */
  oneOf<T extends string>(prop: string, value: unknown, allowed: readonly T[]): value is T;
}

export const HOST = Symbol.for("mortar.host");

export interface HostSpec<P> {
  name: string;
  render(props: P, api: HostApi): void;
}

/** Defines a primitive that the compiler voxelizes directly. */
export function defineHost<P>(name: string, render: (props: P, api: HostApi) => void): Component<P> {
  const component = ((() => {
    throw new Error(`<${name}> is a Mortar primitive and can only be rendered by the Mortar compiler.`);
  }) as unknown) as Component<P>;
  component.displayName = name;
  Object.defineProperty(component, "name", { value: name });
  (component as unknown as Record<symbol, HostSpec<P>>)[HOST] = { name, render };
  return component;
}

export function hostSpec(type: unknown): HostSpec<unknown> | undefined {
  return typeof type === "function" ? (type as unknown as Record<symbol, HostSpec<unknown>>)[HOST] : undefined;
}

export type Side = "front" | "back" | "left" | "right" | Horizontal;

export const SIDES: readonly Side[] = ["front", "back", "left", "right", "north", "east", "south", "west"];

/** The build's front faces south. Left and right are as seen by someone looking at the front. */
export function sideToDirection(side: Side): Horizontal {
  switch (side) {
    case "front": return "south";
    case "back": return "north";
    case "left": return "west";
    case "right": return "east";
    default: return side;
  }
}
