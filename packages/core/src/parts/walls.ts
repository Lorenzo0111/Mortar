import { createContext, createElement, type MortarNode } from "@mortar-build/jsx";
import { DIRECTION_VECTORS, type Horizontal } from "@mortar-build/registry";
import { defineHost, SIDES, sideToDirection, translate, type HostApi, type Side, type Vec2, type Vec3 } from "../host.js";
import type { Material } from "../material.js";
import { ThemeContext } from "../theme.js";

interface WallInfo {
  size: Vec2;
  height: number;
}

const WallContext = createContext<WallInfo | null>(null, "Walls", { key: "mortar.context.walls" });

/** One side of a rectangular wall ring, seen from outside: u runs left → right along the wall. */
export interface WallSide {
  dir: Horizontal;
  length: number;
  /** Position of the u-th block along this wall (u = 0 at the left end seen from outside). */
  at(u: number): [number, number];
  outward: Horizontal;
  inward: Horizontal;
  /** Axis the wall runs along (for logs and beams). */
  axis: "x" | "z";
}

export function wallSide(side: Side, size: Vec2): WallSide {
  const [w, d] = size;
  const dir = sideToDirection(side);
  switch (dir) {
    case "south": return { dir, length: w, at: (u) => [u, d - 1], outward: "south", inward: "north", axis: "x" };
    case "north": return { dir, length: w, at: (u) => [w - 1 - u, 0], outward: "north", inward: "south", axis: "x" };
    case "west": return { dir, length: d, at: (u) => [0, u], outward: "west", inward: "east", axis: "z" };
    case "east": return { dir, length: d, at: (u) => [w - 1, d - 1 - u], outward: "east", inward: "west", axis: "z" };
  }
}

function resolveOptional(value: Material | boolean | undefined, fallback: Material): Material | undefined {
  if (value === undefined || value === false) return undefined;
  return value === true ? fallback : value;
}

export interface WallsProps {
  /** Minimum corner. Default [0, 0, 0]. */
  at?: Vec3;
  /** Outer footprint [width (x), depth (z)] in blocks, corners included. */
  size: Vec2;
  height: number;
  /** Default: the theme's wall material. */
  material?: Material;
  /** Corner columns: a material, true for the theme's trim, or false. Default true. */
  corners?: Material | boolean;
  /** Horizontal beams along the top and bottom rows: a material, true for the theme's trim, or false. Default false. */
  frame?: Material | boolean;
  /** Openings: <Door> and <Window> elements. */
  children?: MortarNode;
}

/**
 * A rectangular ring of walls with openings as children. Openings carve the wall and place
 * correctly oriented blocks. Sides: front = south, back = north, left = west, right = east
 * (left/right as seen looking at the front).
 * @example
 * <Walls size={[9, 7]} height={4}>
 *   <Door side="front" />
 *   <Window side="left" count={2} />
 * </Walls>
 */
export const Walls = defineHost<WallsProps>("Walls", (p, api) => {
  const [w, d] = p.size;
  if (w < 2 || d < 2) return api.error(`size must be at least [2, 2], got [${w}, ${d}]`);
  const theme = api.context(ThemeContext);
  const material = p.material ?? theme.wall;
  const corners = resolveOptional(p.corners ?? true, theme.trim);
  const frame = resolveOptional(p.frame, theme.trim);
  const at = p.at ?? [0, 0, 0];
  api.transformed(translate(at[0], at[1], at[2]), () => {
    for (let y = 0; y < p.height; y++) {
      for (const side of ["north", "south", "west", "east"] as const) {
        const s = wallSide(side, p.size);
        for (let u = 0; u < s.length; u++) {
          const [x, z] = s.at(u);
          const corner = (x === 0 || x === w - 1) && (z === 0 || z === d - 1);
          if (corner) {
            if (side === "north" || side === "south") api.set(x, y, z, corners ?? frame ?? material, { axis: corners ? "y" : s.axis });
          } else if (frame && (y === 0 || y === p.height - 1)) {
            api.set(x, y, z, frame, { axis: s.axis });
          } else {
            api.set(x, y, z, material);
          }
        }
      }
    }
    api.render(createElement(WallContext.Provider, { value: { size: p.size, height: p.height }, children: p.children }));
  });
});

function wallFor(api: HostApi, name: string): WallInfo | undefined {
  const wall = api.context(WallContext);
  if (!wall) api.error(`<${name}> must be inside <Walls>`, `<Walls size={[9, 7]} height={4}><${name} side="front" /></Walls>`);
  return wall ?? undefined;
}

export interface DoorProps {
  /** Wall side. Default "front". */
  side?: Side;
  /** Blocks from the left end of the wall (seen from outside). Default: centred. */
  offset?: number;
  /** 1, or 2 for double doors. Default 1. */
  width?: 1 | 2;
  /** Height of the door's bottom above the wall base. Default 0. */
  y?: number;
  /** Door material: a wood family ("spruce"), or a door block. Default: the theme's wood. */
  material?: Material;
  open?: boolean;
}

/**
 * A door in the enclosing <Walls>: carves a 2-high opening and places both door halves, facing in.
 * @example <Door side="front" width={2} material="dark_oak" />
 */
export const Door = defineHost<DoorProps>("Door", (p, api) => {
  const wall = wallFor(api, "Door");
  if (!wall) return;
  const side = p.side ?? "front";
  if (!api.oneOf("side", side, SIDES)) return;
  const s = wallSide(side, wall.size);
  const width = p.width ?? 1;
  if (!api.oneOf("width", String(width), ["1", "2"] as const)) return;
  const offset = p.offset ?? Math.floor((s.length - width) / 2);
  if (offset < 1 || offset + width > s.length - 1) {
    api.warn(`door at offset ${offset} overlaps a corner of a ${s.length}-block wall`);
  }
  const door = api.part(p.material ?? api.context(ThemeContext).wood, "door");
  if (!door) return api.error(`no door block for material ${JSON.stringify(p.material)}`, `material="oak"`);
  const y = p.y ?? 0;
  for (let i = 0; i < width; i++) {
    const [x, z] = s.at(offset + i);
    const hinge = width === 2 && i === 1 ? "right" : "left";
    const states = { facing: s.inward, hinge, open: p.open ?? false };
    api.set(x, y, z, door, { ...states, half: "lower" });
    api.set(x, y + 1, z, door, { ...states, half: "upper" });
  }
});

export interface WindowProps {
  /** Wall side. Default "front". */
  side?: Side;
  /** Number of windows, spread evenly along the wall. Default 1. */
  count?: number;
  /** Width of each window. Default 1. */
  width?: number;
  /** Height of each window. Default 2. */
  height?: number;
  /** Height of the window's bottom above the wall base. Default 1. */
  sill?: number;
  /** Blocks from the left end of the wall (seen from outside) for a single window. Default: centred. */
  offset?: number;
  /** Fill material. Default: the theme's glass. */
  material?: Material;
  /** Open trapdoor shutters on both sides, outside: true for the theme's wood, or a wood family / trapdoor. */
  shutters?: Material | boolean;
}

/**
 * Windows in the enclosing <Walls>. Glass panes connect to each other automatically.
 * @example <Window side="left" count={2} width={2} shutters />
 */
export const Window = defineHost<WindowProps>("Window", (p, api) => {
  const wall = wallFor(api, "Window");
  if (!wall) return;
  const side = p.side ?? "front";
  if (!api.oneOf("side", side, SIDES)) return;
  const s = wallSide(side, wall.size);
  const theme = api.context(ThemeContext);
  const count = p.count ?? 1;
  const width = p.width ?? 1;
  const height = p.height ?? 2;
  const sill = p.sill ?? 1;
  const glass = p.material ?? theme.glass;
  const inner = s.length - 2;
  if (count * width > inner) return api.error(`${count} window(s) of width ${width} don't fit in a wall with ${inner} free blocks`);
  if (sill + height > wall.height) api.warn(`window top (${sill + height}) is above the wall height (${wall.height})`);
  const shutter = p.shutters ? api.part(p.shutters === true ? theme.wood : p.shutters, "trapdoor") : undefined;
  const [ox, oz] = [DIRECTION_VECTORS[s.outward][0], DIRECTION_VECTORS[s.outward][2]];
  for (let n = 0; n < count; n++) {
    const start = count === 1 && p.offset !== undefined ? p.offset : 1 + Math.round(((n + 0.5) * inner) / count - width / 2);
    for (let i = 0; i < width; i++) {
      const [x, z] = s.at(start + i);
      for (let y = sill; y < sill + height; y++) api.set(x, y, z, glass);
    }
    if (shutter) {
      for (const u of [start - 1, start + width]) {
        const [x, z] = s.at(u);
        for (let y = sill; y < sill + height; y++) {
          api.set(x + ox, y, z + oz, shutter, { facing: s.outward, open: true, half: "top" });
        }
      }
    }
  }
});

