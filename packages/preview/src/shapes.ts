import type { BlockState, Registry } from "@mortar-build/registry";

/** An axis-aligned box inside a block cell, in 1/16ths: [x0, y0, z0, x1, y1, z1]. */
export type Box16 = readonly [number, number, number, number, number, number];

const FULL: Box16 = [0, 0, 0, 16, 16, 16];
const INVISIBLE = new Set(["air", "cave_air", "void_air", "structure_void", "barrier", "light"]);

const panelFor = (facing: string | undefined, t: number): Box16 => {
  switch (facing) {
    case "north": return [0, 0, 16 - t, 16, 16, 16];
    case "south": return [0, 0, 0, 16, 16, t];
    case "west": return [16 - t, 0, 0, 16, 16, 16];
    case "east": return [0, 0, 0, t, 16, 16];
    default: return FULL;
  }
};

function connectorArms(s: BlockState, post: number, arm: number, height: number, armHeight = height): Box16[] {
  const lo = 8 - post / 2, hi = 8 + post / 2;
  const alo = 8 - arm / 2, ahi = 8 + arm / 2;
  const boxes: Box16[] = [[lo, 0, lo, hi, height, hi]];
  const on = (v: string | undefined) => v !== undefined && v !== "false" && v !== "none";
  if (on(s.props.north)) boxes.push([alo, 0, 0, ahi, armHeight, lo]);
  if (on(s.props.south)) boxes.push([alo, 0, hi, ahi, armHeight, 16]);
  if (on(s.props.west)) boxes.push([0, 0, alo, lo, armHeight, ahi]);
  if (on(s.props.east)) boxes.push([hi, 0, alo, 16, armHeight, ahi]);
  return boxes;
}

/** Approximate shape of a block state for previews. Empty for invisible blocks. */
export function shapeOf(s: BlockState, reg: Registry): Box16[] {
  const id = s.id;
  if (INVISIBLE.has(id)) return [];
  if (reg.is("fullCube", id) || reg.is("liquids", id)) return [FULL];
  if (reg.is("slabs", id)) return s.props.type === "top" ? [[0, 8, 0, 16, 16, 16]] : s.props.type === "double" ? [FULL] : [[0, 0, 0, 16, 8, 16]];
  if (reg.is("stairs", id)) {
    const top = s.props.half === "top";
    const base: Box16 = top ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16];
    const [y0, y1] = top ? [0, 8] : [8, 16];
    const step: Record<string, Box16> = {
      north: [0, y0, 0, 16, y1, 8], south: [0, y0, 8, 16, y1, 16], west: [0, y0, 0, 8, y1, 16], east: [8, y0, 0, 16, y1, 16],
    };
    return [base, step[s.props.facing ?? "north"] ?? step.north!];
  }
  if (reg.is("fences", id)) return connectorArms(s, 4, 2, 16, 15);
  if (reg.is("walls", id)) return connectorArms(s, 8, 6, s.props.up === "false" ? 14 : 16, 14);
  if (reg.is("panes", id)) return connectorArms(s, 2, 2, 16);
  if (reg.is("fenceGates", id)) {
    return s.props.facing === "east" || s.props.facing === "west" ? [[7, 3, 0, 9, 15, 16]] : [[0, 3, 7, 16, 15, 9]];
  }
  if (reg.is("doors", id)) {
    const open = s.props.open === "true";
    const facing = s.props.facing;
    const side = open ? ({ north: "east", east: "south", south: "west", west: "north" } as Record<string, string>)[facing ?? "north"] : facing;
    return [panelFor(side, 3)];
  }
  if (reg.is("trapdoors", id)) {
    if (s.props.open === "true") return [panelFor(s.props.facing, 3)];
    return s.props.half === "top" ? [[0, 13, 0, 16, 16, 16]] : [[0, 0, 0, 16, 3, 16]];
  }
  if (id === "ladder" || id.endsWith("wall_sign") || id.endsWith("wall_banner")) return [panelFor(s.props.facing, 2)];
  if (/carpet$|pressure_plate$|^moss_carpet$|^rail$|_rail$|^redstone_wire$|^lily_pad$/.test(id)) return [[0, 0, 0, 16, 1, 16]];
  if (id === "snow") return [[0, 0, 0, 16, 2 * Number(s.props.layers ?? 1), 16]];
  if (/lantern$/.test(id)) return [[5, s.props.hanging === "true" ? 1 : 0, 5, 11, s.props.hanging === "true" ? 10 : 9, 11]];
  if (/torch$/.test(id)) return [[7, 0, 7, 9, 10, 9]];
  if (/(^|_)bed$/.test(id)) return [[0, 0, 0, 16, 9, 16]];
  if (/chest$/.test(id)) return [[1, 0, 1, 15, 14, 15]];
  if (/(_|^)button$|lever$|tripwire/.test(id)) return [[6, 0, 6, 10, 2, 10]];
  if (/_head$|_skull$|candle/.test(id)) return [[4, 0, 4, 12, 8, 12]];
  if (/flower|sapling|tulip|orchid|allium|bluet|daisy|poppy|dandelion|cornflower|lily_of|_rose|grass$|fern$|dead_bush|mushroom$|_fungus$|_roots$|sugar_cane|wheat|carrots|potatoes|beetroots|sweet_berry|_sprouts$/.test(id)) {
    return [[3, 0, 3, 13, 13, 13]];
  }
  if (id.endsWith("_sign") || id.endsWith("_banner")) return [[7, 0, 7, 9, 16, 9]];
  if (/chain$|end_rod$|lightning_rod$/.test(id)) return [[7, 0, 7, 9, 16, 9]];
  if (/flower_pot|potted_/.test(id)) return [[5, 0, 5, 11, 6, 11]];
  return [FULL];
}

/** Whether a block hides the faces of its neighbours. */
export function occludes(s: BlockState, reg: Registry): boolean {
  return reg.is("fullCube", s.id) && !reg.is("translucent", s.id);
}
