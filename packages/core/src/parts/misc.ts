import { clockwise, DIRECTION_VECTORS, type Horizontal } from "@mortar-build/registry";
import { bresenham } from "../geometry.js";
import { defineHost, SIDES, sideToDirection, type Side, type Vec2, type Vec3 } from "../host.js";
import type { Material } from "../material.js";
import { ThemeContext } from "../theme.js";
import { wallSide } from "./walls.js";


export interface FloorProps {
  /** Minimum corner. Default [0, 0, 0]. */
  at?: Vec3;
  /** [width (x), depth (z)] in blocks. */
  size: Vec2;
  /** Default: the theme's floor. */
  material?: Material;
  /** A different material for the outer ring. */
  border?: Material;
}

/**
 * A one-block-thick floor.
 * @example <Floor size={[9, 7]} material="spruce_planks" border="stripped_spruce_log" />
 */
export const Floor = defineHost<FloorProps>("Floor", (p, api) => {
  const [ax, ay, az] = p.at ?? [0, 0, 0];
  const [w, d] = p.size;
  const material = p.material ?? api.context(ThemeContext).floor;
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1;
      const axis = x === 0 || x === w - 1 ? "z" : "x";
      if (edge && p.border) api.set(ax + x, ay, az + z, p.border, { axis });
      else api.set(ax + x, ay, az + z, material);
    }
  }
});

export interface PillarProps {
  /** Base position. Default [0, 0, 0]. */
  at?: Vec3;
  height: number;
  /** Default: the theme's trim. */
  material?: Material;
  /** Bottom block, e.g. a stone brick wall or chiseled block. */
  base?: Material;
  /** Top block. */
  capital?: Material;
}

/**
 * A vertical column, with optional base and capital.
 * @example <Pillar at={[0, 1, 0]} height={4} material="spruce_log" base="cobblestone_wall" />
 */
export const Pillar = defineHost<PillarProps>("Pillar", (p, api) => {
  const [x, y, z] = p.at ?? [0, 0, 0];
  const material = p.material ?? api.context(ThemeContext).trim;
  for (let i = 0; i < p.height; i++) {
    const m = i === 0 && p.base ? p.base : i === p.height - 1 && p.capital ? p.capital : material;
    api.set(x, y + i, z, m, { axis: "y" });
  }
});

export interface StaircaseProps {
  /** Position of the bottom step. Default [0, 0, 0]. */
  at?: Vec3;
  /** Direction the stairs go up towards. Default "back" (north). */
  direction?: Side;
  /** Number of steps (= height climbed). */
  steps: number;
  /** Width in blocks, extending to the right of the climbing direction. Default 1. */
  width?: number;
  /** A family with stairs ("oak", "stone_brick") or a stairs block. Default: the theme's wood. */
  material?: Material;
  /** Fill below each step with the family's full block. Default false. */
  solid?: boolean;
  /** Clear 3 blocks of headroom above each step. Default true. */
  headroom?: boolean;
}

/**
 * A straight staircase.
 * @example <Staircase at={[2, 1, 6]} direction="back" steps={4} material="spruce" />
 */
export const Staircase = defineHost<StaircaseProps>("Staircase", (p, api) => {
  const dirSide = p.direction ?? "back";
  if (!api.oneOf("direction", dirSide, SIDES)) return;
  const dir = sideToDirection(dirSide);
  const material = p.material ?? api.context(ThemeContext).wood;
  const stairs = api.part(material, "stairs");
  if (!stairs) return api.error(`no stairs block for material ${JSON.stringify(material)}`, `material="oak"`);
  const full = api.part(material, "full");
  const [x0, y0, z0] = p.at ?? [0, 0, 0];
  const [fx, , fz] = DIRECTION_VECTORS[dir];
  const [rx, , rz] = DIRECTION_VECTORS[clockwise(dir)];
  for (let i = 0; i < p.steps; i++) {
    for (let j = 0; j < (p.width ?? 1); j++) {
      const x = x0 + fx * i + rx * j;
      const z = z0 + fz * i + rz * j;
      const y = y0 + i;
      api.set(x, y, z, stairs, { facing: dir, half: "bottom" });
      if (p.solid && full) for (let k = y0; k < y; k++) api.set(x, k, z, full);
      if (p.headroom ?? true) for (let k = 1; k <= 3; k++) if (i + k < p.steps + 3) api.carve(x, y + k, z);
    }
  }
});

export interface LadderProps {
  /** Bottom position. Default [0, 0, 0]. */
  at?: Vec3;
  height: number;
  /** Direction the ladder faces (away from the wall it hangs on). */
  facing: Horizontal;
}

/**
 * A ladder against a wall.
 * @example <Ladder at={[1, 1, 1]} height={5} facing="south" />
 */
export const Ladder = defineHost<LadderProps>("Ladder", (p, api) => {
  if (!api.oneOf("facing", p.facing, ["north", "east", "south", "west"] as const)) return;
  const [x, y, z] = p.at ?? [0, 0, 0];
  for (let i = 0; i < p.height; i++) api.set(x, y + i, z, "ladder", { facing: p.facing });
});

export interface FenceProps {
  /** One corner of the fenced rectangle (its y is the fence's height). */
  from: Vec3;
  /** The opposite corner (inclusive). */
  to: Vec3;
  /** A wood family ("spruce"), a fence block, or a wall block ("cobblestone_wall"). Default: the theme's wood. */
  material?: Material;
  /** Side(s) with a centred gate. */
  gate?: Side | readonly Side[];
  /** Height in blocks. Default 1. */
  height?: number;
}

/**
 * A fence around a rectangle, with optional gates. Posts connect automatically.
 * @example <Fence from={[-2, 0, -2]} to={[12, 0, 10]} material="spruce" gate="front" />
 */
export const Fence = defineHost<FenceProps>("Fence", (p, api) => {
  const material = p.material ?? api.context(ThemeContext).wood;
  const fence = api.part(material, "fence") ?? api.part(material, "wall");
  if (!fence) return api.error(`no fence block for material ${JSON.stringify(material)}`, `material="oak"`);
  const gateBlock = api.part(material, "fence_gate");
  const x0 = Math.min(p.from[0], p.to[0]), x1 = Math.max(p.from[0], p.to[0]);
  const z0 = Math.min(p.from[2], p.to[2]), z1 = Math.max(p.from[2], p.to[2]);
  const y = p.from[1];
  const size: Vec2 = [x1 - x0 + 1, z1 - z0 + 1];
  const gates = new Set<string>();
  for (const side of p.gate === undefined ? [] : Array.isArray(p.gate) ? p.gate : [p.gate as Side]) {
    if (!api.oneOf("gate", side, SIDES)) continue;
    const s = wallSide(side, size);
    const [gx, gz] = s.at(Math.floor(s.length / 2));
    gates.add(`${gx},${gz},${s.axis}`);
  }
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
      const lx = x - x0, lz = z - z0;
      const gate = [...gates].find((g) => g.startsWith(`${lx},${lz},`));
      for (let h = 0; h < (p.height ?? 1); h++) {
        if (gate && h === 0 && gateBlock) api.set(x, y, z, gateBlock, { facing: gate.endsWith("x") ? "south" : "east" });
        else if (gate && h > 0) continue;
        else api.set(x, y + h, z, fence);
      }
    }
  }
});

export interface PathProps {
  /** Points [x, z] the path passes through, in order. */
  points: readonly Vec2[];
  /** Width in blocks. Default 1. */
  width?: number;
  /** Height of the path layer. Default 0. */
  y?: number;
  /** Default "dirt_path". Try pattern({ gravel: 2, dirt_path: 3, coarse_dirt: 1 }). */
  material?: Material;
}

/**
 * A path through a list of points.
 * @example <Path points={[[0, 0], [0, 10], [8, 14]]} width={3} />
 */
export const Path = defineHost<PathProps>("Path", (p, api) => {
  const material = p.material ?? "dirt_path";
  const w = p.width ?? 1;
  const lo = -Math.floor((w - 1) / 2);
  const done = new Set<string>();
  for (let i = 0; i + 1 < Math.max(2, p.points.length); i++) {
    const a = p.points[i]!;
    const b = p.points[i + 1] ?? a;
    for (const [x, , z] of bresenham([a[0], 0, a[1]], [b[0], 0, b[1]])) {
      for (let dx = lo; dx < lo + w; dx++) {
        for (let dz = lo; dz < lo + w; dz++) {
          const key = `${x + dx},${z + dz}`;
          if (done.has(key)) continue;
          done.add(key);
          api.set(x + dx, p.y ?? 0, z + dz, material);
        }
      }
    }
  }
});

export interface LightingProps {
  /** One corner of the lit area (its y is where lights go). */
  from: Vec3;
  /** Opposite corner (inclusive). */
  to: Vec3;
  /** Blocks between lights. Default 4. */
  spacing?: number;
  /** Default: the theme's light. */
  material?: Material;
  /** Hang lanterns from the ceiling above. Default false. */
  hanging?: boolean;
}

/**
 * Places lights on a grid, skipping positions that are already occupied.
 * @example <Lighting from={[1, 4, 1]} to={[7, 4, 5]} spacing={3} hanging />
 */
export const Lighting = defineHost<LightingProps>("Lighting", (p, api) => {
  const material = p.material ?? api.context(ThemeContext).light;
  const s = Math.max(1, p.spacing ?? 4);
  const x0 = Math.min(p.from[0], p.to[0]), x1 = Math.max(p.from[0], p.to[0]);
  const z0 = Math.min(p.from[2], p.to[2]), z1 = Math.max(p.from[2], p.to[2]);
  const ox = Math.floor(((x1 - x0) % s) / 2), oz = Math.floor(((z1 - z0) % s) / 2);
  for (let z = z0 + oz; z <= z1; z += s) {
    for (let x = x0 + ox; x <= x1; x += s) {
      const cur = api.get(x, p.from[1], z);
      if (cur && cur.id !== "air") continue;
      api.set(x, p.from[1], z, material, p.hanging ? { hanging: true } : undefined);
    }
  }
});

export interface ArchProps {
  /** Bottom-left corner of the opening. Default [0, 0, 0]. */
  at?: Vec3;
  /** Opening width. */
  width: number;
  /** Opening height at the centre (including the curved top). */
  height: number;
  /** Axis the arch's face runs along: "x" for an arch in a north/south wall. Default "x". */
  axis?: "x" | "z";
  /** Arch thickness around the opening. Default 1. */
  thickness?: number;
  /** Depth (through the wall). Default 1. */
  depth?: number;
  /** Default: the theme's trim. */
  material?: Material;
  /** Carve the opening. Default true. */
  carve?: boolean;
}

/**
 * A round-topped arch around an opening: gateways, bridges, cloisters.
 * @example <Arch at={[3, 1, 0]} width={3} height={4} material="stone_bricks" />
 */
export const Arch = defineHost<ArchProps>("Arch", (p, api) => {
  const axis = p.axis ?? "x";
  if (!api.oneOf("axis", axis, ["x", "z"] as const)) return;
  const [ax, ay, az] = p.at ?? [0, 0, 0];
  const material = p.material ?? api.context(ThemeContext).trim;
  const t = p.thickness ?? 1;
  const r = p.width / 2;
  const cu = (p.width - 1) / 2;
  const springY = Math.max(0, p.height - Math.ceil(r));
  const inOpening = (u: number, v: number, grow: number) => {
    if (u < -grow || u > p.width - 1 + grow || v < 0) return false;
    if (v < springY) return true;
    return Math.hypot(u - cu, v - springY + 0.5) <= r + grow - 0.3;
  };
  for (let v = 0; v < p.height + t + 1; v++) {
    for (let u = -t; u < p.width + t; u++) {
      const open = inOpening(u, v, 0);
      const ring = !open && inOpening(u, v, t);
      if (!open && !ring) continue;
      for (let k = 0; k < (p.depth ?? 1); k++) {
        const [x, z] = axis === "x" ? [ax + u, az + k] : [ax + k, az + u];
        if (open) { if (p.carve ?? true) api.carve(x, ay + v, z); }
        else api.set(x, ay + v, z, material);
      }
    }
  }
});
