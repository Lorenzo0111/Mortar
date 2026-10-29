import { formatState } from "@mortar-build/registry";
import { indexOf, type Structure } from "./structure.js";

/** A sparse, readable JSON view of a structure for debugging, diffs and agents. Not an exchange format. */
export function toJsonDump(s: Structure, extra: Record<string, unknown> = {}): string {
  const blocks: [number, number, number, number][] = [];
  const [w, h, l] = s.size;
  for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    const i = s.blocks[indexOf(s, x, y, z)]!;
    if (i >= 0) blocks.push([x, y, z, i]);
  }
  const body = {
    mc: s.mcVersion,
    dataVersion: s.dataVersion,
    size: s.size,
    anchor: s.anchor,
    palette: s.palette.map((p) => formatState(p, false)),
    markers: s.markers,
    ...extra,
    blocks,
  };
  // One block per line keeps diffs readable.
  return JSON.stringify(body, null, 1).replace(/\[\n\s+(-?\d+),\n\s+(-?\d+),\n\s+(-?\d+),\n\s+(-?\d+)\n\s+\]/g, "[$1,$2,$3,$4]") + "\n";
}
