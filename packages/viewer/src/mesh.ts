import { blockAt, type Structure } from "@mortar-build/export";
import { occludes, shapeOf, type Box16 } from "@mortar-build/preview";
import type { BlockState, Registry } from "@mortar-build/registry";

/** Quads ready for the browser: 4 corners per quad, one colour, direction and source node per quad. */
export interface QuadMesh {
  positions: Float32Array;
  colors: Uint8Array;
  /** Face direction per quad: 0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z. */
  dirs: Uint8Array;
  /** Source-map node per quad (-1 without a source map). */
  nodes: Int32Array;
}

export interface BuildMesh {
  opaque: QuadMesh;
  translucent: QuadMesh;
  quads: number;
}

const AXIS = [0, 0, 1, 1, 2, 2] as const;
const SIGN = [1, -1, 1, -1, 1, -1] as const;
const NORMALS: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

interface Look {
  top: [number, number, number];
  side: [number, number, number];
  translucent: boolean;
}

function hex(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lookOf(s: BlockState, reg: Registry): Look {
  const c = reg.color(s.id);
  if (!c) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.id.length; i++) h = Math.imul(h ^ s.id.charCodeAt(i), 0x01000193) >>> 0;
    const rgb: [number, number, number] = [96 + (h & 95), 96 + ((h >> 8) & 95), 96 + ((h >> 16) & 95)];
    return { top: rgb, side: rgb, translucent: false };
  }
  return { top: hex(c[0]), side: hex(c[1]), translucent: (c[2] < 0.6 && reg.is("translucent", s.id)) || reg.is("liquids", s.id) };
}

class QuadBuffer {
  private pos: number[] = [];
  private col: number[] = [];
  private dir: number[] = [];
  private node: number[] = [];

  add(corners: [number, number, number][], color: [number, number, number], dir: number, node: number) {
    for (const c of corners) this.pos.push(c[0], c[1], c[2]);
    this.col.push(color[0], color[1], color[2]);
    this.dir.push(dir);
    this.node.push(node);
  }

  get count(): number {
    return this.dir.length;
  }

  done(): QuadMesh {
    return { positions: Float32Array.from(this.pos), colors: Uint8Array.from(this.col), dirs: Uint8Array.from(this.dir), nodes: Int32Array.from(this.node) };
  }
}

/** Corners of a quad on the plane `axis = at`, spanning [u0,u1]×[v0,v1], wound so its normal points along `dir`. */
function quad(dir: number, at: number, u0: number, u1: number, v0: number, v1: number): [number, number, number][] {
  const axis = AXIS[dir]!;
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  const make = (a: number, b: number): [number, number, number] => {
    const p: [number, number, number] = [0, 0, 0];
    p[axis] = at;
    p[u] = a;
    p[v] = b;
    return p;
  };
  const cs = [make(u0, v0), make(u1, v0), make(u1, v1), make(u0, v1)];
  return SIGN[dir]! > 0 ? cs : cs.reverse();
}

function isFull(boxes: Box16[]): boolean {
  return boxes.length === 1 && boxes[0]!.every((v, i) => v === (i < 3 ? 0 : 16));
}

/**
 * Meshes a structure for the web viewer. Full cubes are greedy-meshed (coplanar faces with the same colour
 * and source node merge into one quad); partial blocks emit their boxes. Hidden faces are culled.
 */
export function buildMesh(s: Structure, reg: Registry): BuildMesh {
  const [w, h, l] = s.size;
  const looks = s.palette.map((p) => lookOf(p, reg));
  const shapes = s.palette.map((p) => shapeOf(p, reg));
  const occ = s.palette.map((p) => occludes(p, reg));
  const full = shapes.map(isFull);
  const nodeAt = (i: number) => (s.blockNodes ? s.blockNodes[i]! : -1);
  const idx = (x: number, y: number, z: number) => x + z * w + y * w * l;
  const paletteAt = (x: number, y: number, z: number) =>
    x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= l ? -1 : s.blocks[idx(x, y, z)]!;
  const opaque = new QuadBuffer();
  const translucent = new QuadBuffer();
  const dims = [w, h, l];

  // Greedy meshing of full-cube faces, one slice at a time.
  for (let dir = 0; dir < 6; dir++) {
    const axis = AXIS[dir]!;
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    const [du, dv] = [dims[u]!, dims[v]!];
    const n = NORMALS[dir]!;
    const keys = new Map<string, number>();
    const keyInfo: { color: [number, number, number]; node: number; translucent: boolean }[] = [];
    const mask = new Int32Array(du * dv);
    for (let k = 0; k < dims[axis]!; k++) {
      mask.fill(-1);
      for (let b = 0; b < dv; b++) {
        for (let a = 0; a < du; a++) {
          const p = [0, 0, 0];
          p[axis] = k;
          p[u] = a;
          p[v] = b;
          const pi = paletteAt(p[0]!, p[1]!, p[2]!);
          if (pi < 0 || !full[pi]) continue;
          const ni = paletteAt(p[0]! + n[0], p[1]! + n[1], p[2]! + n[2]);
          if (ni >= 0 && occ[ni]) continue;
          const look = looks[pi]!;
          if (look.translucent && ni >= 0 && s.palette[ni]!.id === s.palette[pi]!.id) continue;
          const color = dir === 2 || dir === 3 ? look.top : look.side;
          const node = nodeAt(idx(p[0]!, p[1]!, p[2]!));
          const key = `${color.join(",")}|${node}|${look.translucent ? 1 : 0}`;
          let ki = keys.get(key);
          if (ki === undefined) {
            ki = keyInfo.length;
            keys.set(key, ki);
            keyInfo.push({ color, node, translucent: look.translucent });
          }
          mask[a + b * du] = ki;
        }
      }
      for (let b = 0; b < dv; b++) {
        for (let a = 0; a < du; ) {
          const ki = mask[a + b * du]!;
          if (ki < 0) {
            a++;
            continue;
          }
          let wa = 1;
          while (a + wa < du && mask[a + wa + b * du] === ki) wa++;
          let hb = 1;
          grow: while (b + hb < dv) {
            for (let i = 0; i < wa; i++) if (mask[a + i + (b + hb) * du] !== ki) break grow;
            hb++;
          }
          for (let j = 0; j < hb; j++) for (let i = 0; i < wa; i++) mask[a + i + (b + j) * du] = -1;
          const info = keyInfo[ki]!;
          const at = k + (SIGN[dir]! > 0 ? 1 : 0);
          (info.translucent ? translucent : opaque).add(quad(dir, at, a, a + wa, b, b + hb), info.color, dir, info.node);
          a += wa;
        }
      }
    }
  }

  // Partial blocks: each box face, culling faces on the cell boundary that a neighbour hides.
  for (let y = 0; y < h; y++) {
    for (let z = 0; z < l; z++) {
      for (let x = 0; x < w; x++) {
        const pi = paletteAt(x, y, z);
        if (pi < 0 || full[pi] || shapes[pi]!.length === 0) continue;
        const look = looks[pi]!;
        const node = nodeAt(idx(x, y, z));
        for (const box of shapes[pi]!) {
          const lo = [x + box[0] / 16, y + box[1] / 16, z + box[2] / 16];
          const hi = [x + box[3] / 16, y + box[4] / 16, z + box[5] / 16];
          for (let dir = 0; dir < 6; dir++) {
            const axis = AXIS[dir]!;
            const onEdge = SIGN[dir]! > 0 ? box[axis + 3] === 16 : box[axis] === 0;
            const n = NORMALS[dir]!;
            if (onEdge) {
              const ni = paletteAt(x + n[0], y + n[1], z + n[2]);
              if (ni >= 0 && occ[ni]) continue;
            }
            const u = (axis + 1) % 3;
            const v = (axis + 2) % 3;
            const at = SIGN[dir]! > 0 ? hi[axis]! : lo[axis]!;
            const color = dir === 2 || dir === 3 ? look.top : look.side;
            (look.translucent ? translucent : opaque).add(quad(dir, at, lo[u]!, hi[u]!, lo[v]!, hi[v]!), color, dir, node);
          }
        }
      }
    }
  }
  return { opaque: opaque.done(), translucent: translucent.done(), quads: opaque.count + translucent.count };
}
