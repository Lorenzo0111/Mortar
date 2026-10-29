import { toChildArray, type MortarNode } from "@mortar-build/jsx";
import type { MirrorAxis } from "@mortar-build/registry";
import {
  boundsSize, compose, defineHost, mirror, rotation, transformBounds, translate,
  type Bounds, type HostApi, type Transform, type Vec2, type Vec3,
} from "./host.js";

export interface GroupProps {
  /** Offset for everything inside. Default [0, 0, 0]. */
  at?: Vec3;
  /** Name shown in component paths and diagnostics, e.g. "east-wing". */
  name?: string;
  children?: MortarNode;
}

/**
 * Groups children, optionally offset by `at`.
 * @example <Group at={[10, 0, 0]} name="stable">…</Group>
 */
export const Group = defineHost<GroupProps>("Group", (p, api) => {
  if (p.at) api.transformed(translate(p.at[0], p.at[1], p.at[2]), p.children);
  else api.render(p.children);
});

export interface TranslateProps {
  by: Vec3;
  children?: MortarNode;
}

/**
 * Moves children by an offset.
 * @example <Translate by={[0, 5, 0]}><Roof … /></Translate>
 */
export const Translate = defineHost<TranslateProps>("Translate", (p, api) => {
  api.transformed(translate(p.by[0], p.by[1], p.by[2]), p.children);
});

function aroundPivot(t: Transform, pivot: Vec3): Transform {
  return compose(translate(pivot[0], pivot[1], pivot[2]), compose(t, translate(-pivot[0], -pivot[1], -pivot[2])));
}

/** Applies `t` so the children's bounding box keeps its minimum corner. */
function inPlace(api: HostApi, t: Transform, children: MortarNode): Transform | undefined {
  const b = api.measure(children);
  if (!b) return undefined;
  const moved = transformBounds(t, b);
  return compose(translate(b.min[0] - moved.min[0], 0, b.min[2] - moved.min[2]), t);
}

export interface RotateProps {
  /** Clockwise quarter turns seen from above (1 = 90°). Negative turns go counter-clockwise. */
  turns: number;
  /** Rotate around this point. Default: in place, keeping the children's minimum corner. */
  pivot?: Vec3;
  children?: MortarNode;
}

/**
 * Rotates children around the Y axis in 90° steps. Block states (stairs, doors, logs…) are rotated too.
 * @example <Rotate turns={1}><House /></Rotate>
 */
export const Rotate = defineHost<RotateProps>("Rotate", (p, api) => {
  if (!Number.isInteger(p.turns)) return api.error(`turns must be a whole number of quarter turns, got ${p.turns}`, "turns={1}");
  const r = rotation(p.turns);
  const t = p.pivot ? aroundPivot(r, p.pivot) : inPlace(api, r, p.children);
  if (t) api.transformed(t, p.children);
});

export interface MirrorProps {
  /** "x" flips east/west, "z" flips north/south. */
  axis: MirrorAxis;
  /** Mirror across this point. Default: in place. */
  pivot?: Vec3;
  children?: MortarNode;
}

/**
 * Mirrors children. Block states are mirrored too (door hinges swap, stairs flip).
 * @example <Mirror axis="x"><Wing /></Mirror>
 */
export const Mirror = defineHost<MirrorProps>("Mirror", (p, api) => {
  if (!api.oneOf("axis", p.axis, ["x", "z"] as const)) return;
  const m = mirror(p.axis);
  const t = p.pivot ? aroundPivot(m, p.pivot) : inPlace(api, m, p.children);
  if (t) api.transformed(t, p.children);
});

/**
 * Combines children; later children win where they overlap. This is also what any parent does by default.
 * @example <Union><Box … /><Cylinder … /></Union>
 */
export const Union = defineHost<{ children?: MortarNode }>("Union", (p, api) => api.render(p.children));

export interface SubtractProps {
  /** Subtracted positions become air instead of being left untouched. Default true. */
  carve?: boolean;
  children?: MortarNode;
}

/**
 * The first child minus all the others. Use it to carve windows, doorways and tunnels.
 * @example <Subtract><Box size={[9, 5, 9]} /><Box at={[1, 1, 1]} size={[7, 3, 7]} /></Subtract>
 */
export const Subtract = defineHost<SubtractProps>("Subtract", (p, api) => {
  const kids = toChildArray(p.children);
  if (kids.length === 0) return;
  api.commit(kids.map((k) => api.layer(k)), "subtract", { carve: p.carve ?? true });
});

/**
 * Keeps only the positions covered by every child (the first child's blocks are kept).
 * @example <Intersect><Sphere radius={8} /><Box from={[-8, 0, -8]} to={[8, 8, 8]} /></Intersect>
 */
export const Intersect = defineHost<{ children?: MortarNode }>("Intersect", (p, api) => {
  const kids = toChildArray(p.children);
  if (kids.length === 0) return;
  api.commit(kids.map((k) => api.layer(k)), "intersect");
});

type Align = "none" | "start" | "center" | "end";

function alignOffset(align: Align, available: number, size: number): number {
  if (align === "center") return Math.floor((available - size) / 2);
  if (align === "end") return available - size;
  return 0;
}

interface FlowProps {
  /** Blocks between children. Default 0. */
  gap?: number;
  /** Alignment on the other two axes. Default "none": children keep their own positions there. */
  align?: Align;
  children?: MortarNode;
}

function flow(axis: 0 | 1 | 2, p: FlowProps, api: HostApi) {
  const align = p.align ?? "none";
  if (!api.oneOf("align", align, ["none", "start", "center", "end"] as const)) return;
  const kids = toChildArray(p.children);
  const measured = kids.map((k) => ({ k, b: api.measure(k) })).filter((m): m is { k: typeof kids[number]; b: Bounds } => m.b !== null);
  const maxSize = [0, 0, 0];
  for (const { b } of measured) boundsSize(b).forEach((s, i) => (maxSize[i] = Math.max(maxSize[i]!, s)));
  let cursor = 0;
  for (const { k, b } of measured) {
    const size = boundsSize(b);
    const off = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (i === axis) off[i] = cursor - b.min[i]!;
      else if (align !== "none") off[i] = alignOffset(align, maxSize[i]!, size[i]!) - b.min[i]!;
    }
    api.transformed(translate(off[0]!, off[1]!, off[2]!), k);
    cursor += size[axis]! + (p.gap ?? 0);
  }
}

/**
 * Places children side by side along X (east), each starting where the previous one ended.
 * @example <Row gap={2}><House /><House /><House /></Row>
 */
export const Row = defineHost<FlowProps>("Row", (p, api) => flow(0, p, api));

/**
 * Places children one after another along Z (south).
 * @example <Column gap={1}><Stall /><Stall /></Column>
 */
export const Column = defineHost<FlowProps>("Column", (p, api) => flow(2, p, api));

/**
 * Stacks children vertically (Y), e.g. tower floors.
 * @example <Stack><Floor … /><Walls … /><Roof … /></Stack>
 */
export const Stack = defineHost<FlowProps>("Stack", (p, api) => flow(1, p, api));

export interface GridProps {
  /** Number of columns (along X). */
  cols: number;
  /** Blocks between cells: one number, or [x, z]. Default 0. */
  gap?: number | Vec2;
  /** Alignment of each child inside its cell. Default "start". */
  align?: Align;
  children?: MortarNode;
}

/**
 * Lays children out in a grid on the ground plane, row by row. Cells are as large as the largest child.
 * @example <Grid cols={3} gap={4}>{houses}</Grid>
 */
export const Grid = defineHost<GridProps>("Grid", (p, api) => {
  if (!Number.isInteger(p.cols) || p.cols < 1) return api.error(`cols must be a whole number ≥ 1, got ${p.cols}`);
  const align = p.align ?? "start";
  if (!api.oneOf("align", align, ["start", "center", "end"] as const)) return;
  const [gx, gz] = typeof p.gap === "number" ? [p.gap, p.gap] : p.gap ?? [0, 0];
  const measured = toChildArray(p.children).map((k) => ({ k, b: api.measure(k) }));
  let cw = 0, cd = 0;
  for (const { b } of measured) if (b) { const s = boundsSize(b); cw = Math.max(cw, s[0]); cd = Math.max(cd, s[2]); }
  measured.forEach(({ k, b }, i) => {
    if (!b) return;
    const s = boundsSize(b);
    const x = (i % p.cols) * (cw + gx) + alignOffset(align, cw, s[0]) - b.min[0];
    const z = Math.floor(i / p.cols) * (cd + gz) + alignOffset(align, cd, s[2]) - b.min[2];
    api.transformed(translate(x, -b.min[1], z), k);
  });
});

export interface RepeatProps {
  count: number;
  /** Offset between copies. */
  step: Vec3;
  /** Elements to repeat, or a function of the copy index. */
  children: MortarNode | ((index: number) => MortarNode);
}

/**
 * Repeats children `count` times, each copy moved by `step`.
 * @example <Repeat count={5} step={[4, 0, 0]}>{(i) => <Pillar at={[0, 0, 0]} height={4 + i} />}</Repeat>
 */
export const Repeat = defineHost<RepeatProps>("Repeat", (p, api) => {
  if (!Number.isInteger(p.count) || p.count < 0) return api.error(`count must be a whole number ≥ 0, got ${p.count}`);
  for (let i = 0; i < p.count; i++) {
    const node = typeof p.children === "function" ? p.children(i) : p.children;
    api.transformed(translate(p.step[0] * i, p.step[1] * i, p.step[2] * i), node);
  }
});

export interface AnchorProps {
  name: string;
  at: Vec3;
}

/**
 * A named point, written into the schematic's metadata. Use it as the paste anchor with --anchor <name>.
 * @example <Anchor name="entrance" at={[4, 1, 9]} />
 */
export const Anchor = defineHost<AnchorProps>("Anchor", (p, api) => api.marker(p.name, p.at[0], p.at[1], p.at[2]));
