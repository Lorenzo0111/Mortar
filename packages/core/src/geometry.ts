import type { StateInput } from "@mortar-build/registry";
import { defineHost, type HostApi, type Vec2, type Vec3 } from "./host.js";
import type { BlockSpec, Material } from "./material.js";
import { ThemeContext } from "./theme.js";

const ORIGIN: Vec3 = [0, 0, 0];

function wallMaterial(api: HostApi, material: Material | undefined): Material {
  return material ?? api.context(ThemeContext).wall;
}

/** Resolves `from`/`to` (inclusive) or `at`/`size` (counts) into an inclusive range. */
export function boxRange(api: HostApi, p: { from?: Vec3; to?: Vec3; at?: Vec3; size?: Vec3 }): [Vec3, Vec3] | undefined {
  if (p.from && p.to) {
    return [
      [Math.min(p.from[0], p.to[0]), Math.min(p.from[1], p.to[1]), Math.min(p.from[2], p.to[2])],
      [Math.max(p.from[0], p.to[0]), Math.max(p.from[1], p.to[1]), Math.max(p.from[2], p.to[2])],
    ];
  }
  if (p.size) {
    const at = p.at ?? p.from ?? ORIGIN;
    if (p.size.some((s) => s < 1 || !Number.isInteger(s))) {
      api.error(`size must be whole numbers ≥ 1, got [${p.size.join(", ")}]`);
      return undefined;
    }
    return [at, [at[0] + p.size[0] - 1, at[1] + p.size[1] - 1, at[2] + p.size[2] - 1]];
  }
  api.error("needs either from + to (inclusive corners) or size (block counts, with optional at)", "from={[0,0,0]} to={[6,3,8]}");
  return undefined;
}

export interface BlockProps {
  /** Position. Default [0, 0, 0]. */
  at?: Vec3;
  /** Block ID, optionally with states: "oak_stairs[facing=east]". */
  id: BlockSpec | Material;
  /** Block states, merged over any in `id`. */
  states?: StateInput;
}

/**
 * One block.
 * @example <Block at={[0, 0, 0]} id="lantern" states={{ hanging: true }} />
 */
export const Block = defineHost<BlockProps>("Block", (p, api) => {
  const [x, y, z] = p.at ?? ORIGIN;
  api.set(x, y, z, p.id, p.states, { soft: false });
});

export interface BoxProps {
  /** Inclusive min corner (with `to`). */
  from?: Vec3;
  /** Inclusive max corner: from=[0,0,0] to=[6,3,8] is 7×4×9, like /fill. */
  to?: Vec3;
  /** Min corner when using `size`. Default [0, 0, 0]. */
  at?: Vec3;
  /** Size in blocks [x, y, z] (alternative to `to`). */
  size?: Vec3;
  /** Default: the theme's wall material. */
  material?: Material;
  /** Only the shell (walls, floor and ceiling). */
  hollow?: boolean;
  /** Only the four vertical sides (combine with floor/ceiling). */
  walls?: boolean;
  /** Only the bottom layer (combine with walls/ceiling). */
  floor?: boolean;
  /** Only the top layer (combine with walls/floor). */
  ceiling?: boolean;
  /** For hollow boxes: what fills the inside, e.g. "air" to carve it. Default: untouched. */
  fill?: Material;
}

/**
 * A solid or hollow cuboid.
 * @example <Box from={[0, 0, 0]} to={[6, 3, 8]} material="stone_bricks" hollow />
 */
export const Box = defineHost<BoxProps>("Box", (p, api) => {
  const range = boxRange(api, p);
  if (!range) return;
  const [[x0, y0, z0], [x1, y1, z1]] = range;
  const material = wallMaterial(api, p.material);
  const parts = p.walls || p.floor || p.ceiling;
  const walls = parts ? !!p.walls : !!p.hollow;
  const floor = parts ? !!p.floor : !!p.hollow;
  const ceiling = parts ? !!p.ceiling : !!p.hollow;
  const solid = !parts && !p.hollow;
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const edge = x === x0 || x === x1 || z === z0 || z === z1;
        const shell = (walls && edge) || (floor && y === y0) || (ceiling && y === y1);
        if (solid || shell) api.set(x, y, z, material);
        else if (p.fill !== undefined && !edge && y > y0 && y < y1) api.set(x, y, z, p.fill);
      }
    }
  }
});

export interface LineProps {
  from: Vec3;
  to: Vec3;
  material?: Material;
}

/**
 * A straight line of blocks between two points (3D Bresenham), both ends included.
 * @example <Line from={[0, 0, 0]} to={[10, 5, 0]} material="oak_fence" />
 */
export const Line = defineHost<LineProps>("Line", (p, api) => {
  const material = wallMaterial(api, p.material);
  for (const [x, y, z] of bresenham(p.from, p.to)) api.set(x, y, z, material);
});

export function bresenham(a: Vec3, b: Vec3): [number, number, number][] {
  const out: [number, number, number][] = [];
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = Math.max(Math.abs(d[0]!), Math.abs(d[1]!), Math.abs(d[2]!));
  for (let i = 0; i <= n; i++) {
    const t = n === 0 ? 0 : i / n;
    out.push([Math.round(a[0] + d[0]! * t), Math.round(a[1] + d[1]! * t), Math.round(a[2] + d[2]! * t)]);
  }
  return out;
}

/** True when cell (dx, dz) is inside a disc of `radius`; radius 2.5 gives a 5-wide disc. */
function inDisc(dx: number, dz: number, radius: number): boolean {
  return dx * dx + dz * dz <= radius * radius + radius * 0.8;
}

export interface CylinderProps {
  /** Centre of the base. Default [0, 0, 0]. */
  at?: Vec3;
  radius: number;
  height: number;
  material?: Material;
  /** A tube: only the outer `thickness` blocks. */
  hollow?: boolean;
  /** Wall thickness when hollow. Default 1. */
  thickness?: number;
  /** For hollow cylinders: also close the top and bottom. */
  caps?: boolean;
  /** Axis the cylinder runs along. Default "y". */
  axis?: "x" | "y" | "z";
}

/**
 * A cylinder (tower bodies, columns, wells).
 * @example <Cylinder at={[0, 0, 0]} radius={4} height={12} material="stone_bricks" hollow />
 */
export const Cylinder = defineHost<CylinderProps>("Cylinder", (p, api) => {
  const [cx, cy, cz] = p.at ?? ORIGIN;
  const axis = p.axis ?? "y";
  if (!api.oneOf("axis", axis, ["x", "y", "z"] as const)) return;
  const material = wallMaterial(api, p.material);
  const r = p.radius;
  const t = p.thickness ?? 1;
  const ri = Math.ceil(r);
  for (let h = 0; h < p.height; h++) {
    const cap = !!p.caps && (h === 0 || h === p.height - 1);
    for (let a = -ri; a <= ri; a++) {
      for (let b = -ri; b <= ri; b++) {
        if (!inDisc(a, b, r)) continue;
        if (p.hollow && !cap && inDisc(a, b, r - t)) continue;
        if (axis === "y") api.set(cx + a, cy + h, cz + b, material);
        else if (axis === "x") api.set(cx + h, cy + a, cz + b, material);
        else api.set(cx + a, cy + b, cz + h, material);
      }
    }
  }
});

export interface SphereProps {
  /** Centre. Default [0, 0, 0]. */
  center?: Vec3;
  radius: number;
  material?: Material;
  hollow?: boolean;
  /** Shell thickness when hollow. Default 1. */
  thickness?: number;
}

function sphere(p: SphereProps, api: HostApi, upperOnly: boolean) {
  const [cx, cy, cz] = p.center ?? ORIGIN;
  const material = wallMaterial(api, p.material);
  const r = p.radius;
  const t = p.thickness ?? 1;
  const ri = Math.ceil(r);
  const inBall = (x: number, y: number, z: number, rad: number) => x * x + y * y + z * z <= rad * rad + rad * 0.8;
  for (let y = upperOnly ? 0 : -ri; y <= ri; y++) {
    for (let z = -ri; z <= ri; z++) {
      for (let x = -ri; x <= ri; x++) {
        if (!inBall(x, y, z, r)) continue;
        if (p.hollow && inBall(x, y, z, r - t)) continue;
        api.set(cx + x, cy + y, cz + z, material);
      }
    }
  }
}

/**
 * A sphere.
 * @example <Sphere center={[0, 8, 0]} radius={6} material="glass" hollow />
 */
export const Sphere = defineHost<SphereProps>("Sphere", (p, api) => sphere(p, api, false));

/**
 * The upper half of a sphere; `center` is the middle of its base.
 * @example <Dome center={[8, 10, 8]} radius={8} material="copper_block" hollow />
 */
export const Dome = defineHost<SphereProps>("Dome", (p, api) => sphere(p, api, true));

export interface ConeProps {
  /** Centre of the base. Default [0, 0, 0]. */
  at?: Vec3;
  radius: number;
  height: number;
  material?: Material;
  hollow?: boolean;
}

/**
 * A cone narrowing upwards (spires, tree tops).
 * @example <Cone at={[0, 12, 0]} radius={5} height={8} material="dark_oak_planks" />
 */
export const Cone = defineHost<ConeProps>("Cone", (p, api) => {
  const [cx, cy, cz] = p.at ?? ORIGIN;
  const material = wallMaterial(api, p.material);
  const ri = Math.ceil(p.radius);
  for (let h = 0; h < p.height; h++) {
    const r = (p.radius * (p.height - h)) / p.height;
    const rAbove = (p.radius * (p.height - h - 1)) / p.height;
    for (let z = -ri; z <= ri; z++) {
      for (let x = -ri; x <= ri; x++) {
        if (!inDisc(x, z, r)) continue;
        if (p.hollow && h < p.height - 1 && inDisc(x, z, Math.min(r - 1, rAbove))) continue;
        api.set(cx + x, cy + h, cz + z, material);
      }
    }
  }
});

function pointInPolygon(x: number, z: number, pts: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i]!;
    const [xj, zj] = pts[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Cells of a polygon footprint: its outline, and its inside when `fill`. */
export function polygonCells(points: readonly Vec2[], fill: boolean): { outline: Set<string>; inside: Set<string> } {
  const outline = new Set<string>();
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    for (const [x, , z] of bresenham([a[0], 0, a[1]], [b[0], 0, b[1]])) outline.add(`${x},${z}`);
  }
  const inside = new Set<string>();
  if (fill) {
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
        const key = `${x},${z}`;
        if (!outline.has(key) && pointInPolygon(x + 0.5, z + 0.5, points)) inside.add(key);
      }
    }
  }
  return { outline, inside };
}

export interface PolygonProps {
  /** Corner points [x, z], in order. */
  points: readonly Vec2[];
  /** Height of the layer. Default 0. */
  y?: number;
  material?: Material;
  /** Fill the inside, or only draw the outline. Default true. */
  fill?: boolean;
}

/**
 * A flat polygon on one layer: irregular floors, plazas, footprints.
 * @example <Polygon points={[[0, 0], [10, 0], [14, 6], [0, 8]]} material="stone_bricks" />
 */
export const Polygon = defineHost<PolygonProps>("Polygon", (p, api) => {
  if (p.points.length < 3) return api.error("needs at least 3 points");
  const material = p.material ?? api.context(ThemeContext).floor;
  const { outline, inside } = polygonCells(p.points, p.fill ?? true);
  for (const key of [...outline, ...inside]) {
    const [x, z] = key.split(",").map(Number) as [number, number];
    api.set(x, p.y ?? 0, z, material);
  }
});

export interface ExtrudeProps {
  /** Footprint corner points [x, z], in order. */
  points: readonly Vec2[];
  /** Base height. Default 0. */
  y?: number;
  height: number;
  material?: Material;
  /** Only the outline (walls of an irregular building). */
  hollow?: boolean;
}

/**
 * A polygon footprint extruded upwards.
 * @example <Extrude points={[[0, 0], [12, 0], [12, 6], [6, 10], [0, 6]]} height={5} hollow />
 */
export const Extrude = defineHost<ExtrudeProps>("Extrude", (p, api) => {
  if (p.points.length < 3) return api.error("needs at least 3 points");
  const material = wallMaterial(api, p.material);
  const { outline, inside } = polygonCells(p.points, !p.hollow);
  const y0 = p.y ?? 0;
  for (let h = 0; h < p.height; h++) {
    for (const key of [...outline, ...inside]) {
      const [x, z] = key.split(",").map(Number) as [number, number];
      api.set(x, y0 + h, z, material);
    }
  }
});

export interface FillProps {
  from?: Vec3;
  to?: Vec3;
  at?: Vec3;
  size?: Vec3;
  material: Material;
  /**
   * Only replace these: "air" means empty or air positions, "all" everything; otherwise block IDs
   * (exact, without states) that are currently there.
   */
  replace?: BlockSpec | readonly BlockSpec[] | "air" | "all";
}

/**
 * Conditional fill: replaces only matching blocks in a region.
 * @example <Fill from={[1, 1, 1]} to={[5, 3, 7]} material="air" replace="all" />
 */
export const Fill = defineHost<FillProps>("Fill", (p, api) => {
  const range = boxRange(api, p);
  if (!range) return;
  const [[x0, y0, z0], [x1, y1, z1]] = range;
  const replace = p.replace ?? "air";
  const ids = replace === "all" || replace === "air" ? undefined : new Set((Array.isArray(replace) ? replace : [replace]).map((s: string) => s.replace(/^minecraft:/, "").replace(/\[.*$/, "")));
  for (let y = y0; y <= y1; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const cur = api.get(x, y, z);
        const ok = replace === "all" || (replace === "air" ? !cur || cur.id === "air" : !!cur && ids!.has(cur.id));
        if (ok) api.set(x, y, z, p.material);
      }
    }
  }
});
