/** Minecraft axes: +X = east, +Y = up, +Z = south. */
export type Direction = "north" | "east" | "south" | "west" | "up" | "down";
export type Horizontal = "north" | "east" | "south" | "west";
export type MirrorAxis = "x" | "z";

export const HORIZONTALS: readonly Horizontal[] = ["north", "east", "south", "west"];

export const DIRECTION_VECTORS: Record<Direction, readonly [number, number, number]> = {
  north: [0, 0, -1],
  east: [1, 0, 0],
  south: [0, 0, 1],
  west: [-1, 0, 0],
  up: [0, 1, 0],
  down: [0, -1, 0],
};

export function isHorizontal(d: string): d is Horizontal {
  return d === "north" || d === "east" || d === "south" || d === "west";
}

export function isDirection(d: string): d is Direction {
  return isHorizontal(d) || d === "up" || d === "down";
}

/** Rotates clockwise (seen from above) by `turns` quarter turns; up/down are unchanged. */
export function rotateDirection<D extends Direction>(d: D, turns: number): D {
  if (!isHorizontal(d)) return d;
  const t = ((turns % 4) + 4) % 4;
  return HORIZONTALS[(HORIZONTALS.indexOf(d) + t) % 4] as D;
}

/** Mirrors across a plane: axis "x" flips east/west, axis "z" flips north/south. */
export function mirrorDirection<D extends Direction>(d: D, axis: MirrorAxis): D {
  if (axis === "x") return (d === "east" ? "west" : d === "west" ? "east" : d) as D;
  return (d === "north" ? "south" : d === "south" ? "north" : d) as D;
}

export function opposite<D extends Direction>(d: D): D {
  const o: Record<Direction, Direction> = { north: "south", south: "north", east: "west", west: "east", up: "down", down: "up" };
  return o[d] as D;
}

export function clockwise(d: Horizontal): Horizontal {
  return rotateDirection(d, 1);
}

export function counterClockwise(d: Horizontal): Horizontal {
  return rotateDirection(d, 3);
}

export function directionAxis(d: Direction): "x" | "y" | "z" {
  return d === "east" || d === "west" ? "x" : d === "up" || d === "down" ? "y" : "z";
}
