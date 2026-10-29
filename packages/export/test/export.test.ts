import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  decodeVarints, encodeVarints, nbt, readNbt, readSchem, toJson, writeLitematic, writeMcfunction, writeNbt, writeSchem,
  writeStructureNbt, type Compound, type Structure,
} from "../src/index.js";

/** 3×2×2: a stone floor, one oak stairs block on top, the rest unset. */
function sample(): Structure {
  const blocks = new Int32Array(12).fill(-1);
  for (let i = 0; i < 6; i++) blocks[i] = 0; // y = 0
  blocks[6 + 1] = 1; // x=1, z=0, y=1
  return {
    size: [3, 2, 2],
    palette: [{ id: "stone", props: {} }, { id: "oak_stairs", props: { facing: "east", half: "bottom", shape: "straight", waterlogged: "false" } }],
    blocks,
    blockEntities: [],
    markers: [{ name: "door", pos: [1, 1, 1] }],
    anchor: [1, 0, 1],
    mcVersion: "26.3",
    dataVersion: 5023,
    meta: { generator: "test", source: "build.tsx", hash: "sha256:abc" },
  };
}

describe("nbt", () => {
  it("round-trips every tag type", () => {
    const root = nbt.compound({
      b: nbt.byte(-3), s: nbt.short(300), i: nbt.int(-70000), l: nbt.long(1n << 40n), f: nbt.float(1.5), d: nbt.double(-2.25),
      str: nbt.string("héllo"), ba: nbt.byteArray(Uint8Array.from([1, 2, 255])), ia: nbt.intArray([1, -2]),
      la: nbt.longArray(BigInt64Array.from([-1n, 5n])), list: nbt.list("int", [nbt.int(1), nbt.int(2)]), empty: nbt.list("end", []),
      nested: nbt.compound({ x: nbt.int(1) }),
    });
    const back = readNbt(writeNbt(root, "root"));
    expect(back.name).toBe("root");
    expect(toJson(back.root)).toEqual(toJson(root));
  });

  it("encodes varints", () => {
    const values = [0, 1, 127, 128, 300, 16384, 2 ** 21];
    expect(Array.from(decodeVarints(encodeVarints(values), values.length))).toEqual(values);
  });
});

describe("schem (Sponge v3)", () => {
  it("round-trips palette, blocks, offset and metadata", () => {
    const s = sample();
    const r = readSchem(writeSchem(s, { fillEmpty: "air" }));
    expect(r.size).toEqual([3, 2, 2]);
    expect(r.dataVersion).toBe(5023);
    expect(r.offset).toEqual([-1, 0, -1]);
    expect(r.palette).toEqual(["minecraft:stone", "minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]", "minecraft:air"]);
    expect(Array.from(r.blocks)).toEqual([0, 0, 0, 0, 0, 0, 2, 1, 2, 2, 2, 2]);
    const mortar = toJson(r.metadata!.value.Mortar!) as Record<string, unknown>;
    expect(mortar).toMatchObject({ Version: 1, Source: "build.tsx", Hash: "sha256:abc", Markers: [{ Name: "door", Pos: [1, 1, 1] }] });
  });

  it("writes structure voids for unset positions when asked", () => {
    const r = readSchem(writeSchem(sample(), { fillEmpty: "structure_void" }));
    expect(r.palette[2]).toBe("minecraft:structure_void");
  });

  it("wraps everything in a Schematic compound (v3)", () => {
    const { root } = readNbt(gunzipSync(writeSchem(sample())));
    expect(Object.keys(root.value)).toEqual(["Schematic"]);
    expect(toJson((root.value.Schematic as Compound).value.Version!)).toBe(3);
  });
});

describe("other formats", () => {
  it("writes a vanilla structure without unset positions", () => {
    const { root } = readNbt(gunzipSync(writeStructureNbt(sample())));
    const json = toJson(root) as { size: number[]; blocks: unknown[]; palette: { Name: string }[] };
    expect(json.size).toEqual([3, 2, 2]);
    expect(json.blocks).toHaveLength(7);
    expect(json.palette.map((p) => p.Name)).toEqual(["minecraft:stone", "minecraft:oak_stairs"]);
  });

  it("packs litematic block states across long boundaries", () => {
    const { root } = readNbt(gunzipSync(writeLitematic(sample())));
    const region = Object.values((root.value.Regions as Compound).value)[0] as Compound;
    const longs = (region.value.BlockStates as { value: BigInt64Array }).value;
    const palette = toJson(region.value.BlockStatePalette!) as { Name: string }[];
    expect(palette[0]!.Name).toBe("minecraft:air");
    const bits = Math.max(2, Math.ceil(Math.log2(palette.length)));
    const u = new BigUint64Array(longs.buffer);
    const get = (i: number) => {
      const start = i * bits, a = start >> 6, b = ((i + 1) * bits - 1) >> 6, off = BigInt(start & 63), mask = (1n << BigInt(bits)) - 1n;
      if (a === b) return Number((u[a]! >> off) & mask);
      return Number(((u[a]! >> off) | (u[b]! << (64n - off))) & mask);
    };
    const names = Array.from({ length: 12 }, (_, i) => palette[get(i)]!.Name);
    expect(names.slice(0, 6).every((n) => n === "minecraft:stone")).toBe(true);
    expect(names[7]).toBe("minecraft:oak_stairs");
    expect(names[6]).toBe("minecraft:air");
  });

  it("merges mcfunction commands into fill boxes, relative to the anchor", () => {
    const text = writeMcfunction(sample());
    const commands = text.split("\n").filter((l) => l && !l.startsWith("#"));
    expect(commands).toEqual([
      "fill ~-1 ~ ~-1 ~1 ~ ~ minecraft:stone",
      "setblock ~ ~1 ~-1 minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]",
    ]);
  });
});
