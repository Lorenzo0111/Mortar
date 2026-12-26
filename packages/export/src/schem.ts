import { gunzipSync, gzipSync } from "node:zlib";
import { nbt, readNbt, writeNbt, type Compound, type Tag } from "./nbt.js";
import { paletteStrings, type FillEmpty, type Structure } from "./structure.js";

export interface SchemOptions {
  /** What positions the build doesn't set become. "air" (default) works with any paste; "structure_void" is precise. */
  fillEmpty?: FillEmpty;
  /** Include the node source map in Metadata.Mortar. */
  sourceMap?: boolean;
}

export function encodeVarints(values: ArrayLike<number>): Uint8Array {
  let length = values.length;
  for (let i = 0; i < values.length; i++) for (let v = values[i]! >>> 7; v > 0; v >>>= 7) length++;
  const out = new Uint8Array(length);
  let pos = 0;
  for (let i = 0; i < values.length; i++) {
    let v = values[i]! >>> 0;
    while (v >= 0x80) {
      out[pos++] = (v & 0x7f) | 0x80;
      v >>>= 7;
    }
    out[pos++] = v;
  }
  return out;
}

export function decodeVarints(data: Uint8Array, count: number): Int32Array {
  const out = new Int32Array(count);
  let pos = 0;
  for (let i = 0; i < count; i++) {
    let v = 0, shift = 0, b: number;
    do {
      b = data[pos++]!;
      v |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80);
    out[i] = v;
  }
  return out;
}

function mortarMetadata(s: Structure, sourceMap: boolean): Compound {
  return nbt.compound({
    Version: nbt.int(1),
    Generator: nbt.string(s.meta.generator),
    Source: s.meta.source !== undefined ? nbt.string(s.meta.source) : undefined,
    Hash: s.meta.hash !== undefined ? nbt.string(s.meta.hash) : undefined,
    McVersion: nbt.string(s.mcVersion),
    Markers: nbt.list("compound", s.markers.map((m) => nbt.compound({ Name: nbt.string(m.name), Pos: nbt.intArray(m.pos) }))),
    SourceMap: sourceMap && s.nodes && s.blockNodes
      ? nbt.compound({
          Nodes: nbt.list("compound", s.nodes.map((n) => nbt.compound({ Id: nbt.int(n.id), Path: nbt.string(n.path), Loc: n.loc ? nbt.string(n.loc) : undefined }))),
          BlockNode: nbt.byteArray(encodeVarints(s.blockNodes.map((v) => v + 1))),
        })
      : undefined,
  });
}

/** Sponge Schematic v3 (gzipped NBT), as read by WorldEdit, FAWE and Axiom. */
export function writeSchem(s: Structure, options: SchemOptions = {}): Uint8Array {
  const [w, h, l] = s.size;
  const { names, empty } = paletteStrings(s, options.fillEmpty ?? "air");
  const data = new Int32Array(s.blocks.length);
  for (let i = 0; i < data.length; i++) data[i] = s.blocks[i]! < 0 ? empty : s.blocks[i]!;
  const palette: Record<string, Tag> = {};
  names.forEach((n, i) => (palette[n] = nbt.int(i)));
  const schematic = nbt.compound({
    Version: nbt.int(3),
    DataVersion: nbt.int(s.dataVersion),
    Metadata: nbt.compound({ Name: nbt.string(s.meta.source ?? "mortar build"), Mortar: mortarMetadata(s, !!options.sourceMap) }),
    Width: nbt.short(w),
    Height: nbt.short(h),
    Length: nbt.short(l),
    Offset: nbt.intArray([-s.anchor[0], -s.anchor[1], -s.anchor[2]]),
    Blocks: nbt.compound({
      Palette: nbt.compound(palette),
      Data: nbt.byteArray(encodeVarints(data)),
      BlockEntities: nbt.list("compound", s.blockEntities.map((be) => nbt.compound({ Pos: nbt.intArray(be.pos), Id: nbt.string(be.id), Data: be.data }))),
    }),
  });
  return gzipSync(writeNbt(nbt.compound({ Schematic: schematic })));
}

export interface ReadSchem {
  size: [number, number, number];
  offset: [number, number, number];
  dataVersion: number;
  palette: string[];
  blocks: Int32Array;
  metadata?: Compound;
}

/** Reads a Sponge v3 schematic (for round-trip tests and importing). */
export function readSchem(data: Uint8Array): ReadSchem {
  const { root } = readNbt(gunzipSync(data));
  const s = (root.value.Schematic ?? root) as Compound;
  const v = s.value;
  const num = (t: Tag | undefined) => (t && "value" in t && typeof t.value === "number" ? t.value : 0);
  const size: [number, number, number] = [num(v.Width), num(v.Height), num(v.Length)];
  const blocks = v.Blocks as Compound;
  const paletteTag = blocks.value.Palette as Compound;
  const palette: string[] = [];
  for (const [name, idx] of Object.entries(paletteTag.value)) palette[num(idx)] = name;
  const raw = blocks.value.Data as Extract<Tag, { type: "byteArray" }>;
  const offset = v.Offset?.type === "intArray" ? (Array.from(v.Offset.value) as [number, number, number]) : [0, 0, 0] as [number, number, number];
  return { size, offset, dataVersion: num(v.DataVersion), palette, blocks: decodeVarints(raw.value, size[0] * size[1] * size[2]), metadata: v.Metadata as Compound | undefined };
}

