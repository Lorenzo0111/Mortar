import { formatState, type BlockState } from "@mortar-build/registry";
import type { Compound } from "./nbt.js";

export interface Marker {
  name: string;
  pos: [number, number, number];
}

export interface SourceNode {
  id: number;
  path: string;
  loc?: string;
}

/**
 * A compiled build, in local coordinates (min corner = 0,0,0). This is the in-memory block map the
 * exporters and the preview read; it is not a file format.
 */
export interface Structure {
  /** [width (x), height (y), length (z)]. */
  size: [number, number, number];
  /** Distinct block states. */
  palette: BlockState[];
  /** Palette index per position, -1 where the build doesn't set anything. Index = x + z*W + y*W*L. */
  blocks: Int32Array;
  blockEntities: { pos: [number, number, number]; id: string; data?: Compound }[];
  markers: Marker[];
  /** Local position that lands on the paster's position. */
  anchor: [number, number, number];
  mcVersion: string;
  dataVersion: number;
  /** Optional source map: node per position (-1 = none). */
  nodes?: SourceNode[];
  blockNodes?: Int32Array;
  meta: { generator: string; source?: string; hash?: string };
}

export function indexOf(s: Structure, x: number, y: number, z: number): number {
  return x + z * s.size[0] + y * s.size[0] * s.size[2];
}

export function blockAt(s: Structure, x: number, y: number, z: number): BlockState | undefined {
  if (x < 0 || y < 0 || z < 0 || x >= s.size[0] || y >= s.size[1] || z >= s.size[2]) return undefined;
  const i = s.blocks[indexOf(s, x, y, z)]!;
  return i < 0 ? undefined : s.palette[i];
}

export type FillEmpty = "air" | "structure_void";

/** Palette as canonical strings, with an entry for empty positions appended. */
export function paletteStrings(s: Structure, fillEmpty: FillEmpty): { names: string[]; empty: number } {
  const names = s.palette.map((p) => formatState(p));
  const emptyName = `minecraft:${fillEmpty}`;
  let empty = names.indexOf(emptyName);
  if (empty < 0) {
    empty = names.length;
    names.push(emptyName);
  }
  return { names, empty };
}

export function anchorPosition(s: Structure, anchor: string | undefined): [number, number, number] {
  const [w, , l] = s.size;
  switch (anchor ?? "min-corner") {
    case "min-corner": return [0, 0, 0];
    case "center-bottom": return [Math.floor(w / 2), 0, Math.floor(l / 2)];
    case "front-center": return [Math.floor(w / 2), 0, l];
    default: {
      const m = s.markers.find((mk) => mk.name === anchor);
      if (!m) {
        const valid = ["min-corner", "center-bottom", "front-center", ...s.markers.map((mk) => mk.name)];
        throw new Error(`unknown anchor "${anchor}". Valid: ${valid.join(", ")}`);
      }
      return m.pos;
    }
  }
}
