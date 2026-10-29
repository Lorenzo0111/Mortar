import { describe, expect, it } from "vitest";
import { formatState, loadRegistry, parseBlockSpec, rotateDirection, mirrorDirection, type BlockState } from "../src/index.js";

const reg = loadRegistry();
const state = (spec: string): BlockState => reg.resolve(spec).state!;

describe("registry data", () => {
  it("has the latest version with a data version", () => {
    expect(reg.version).toMatch(/^\d+\.\d+/);
    expect(reg.dataVersion).toBeGreaterThan(4000);
    expect(reg.blockIds.length).toBeGreaterThan(1000);
  });

  it("derives material families", () => {
    expect(reg.familyBlock("spruce", "stairs")).toBe("spruce_stairs");
    expect(reg.familyBlock("spruce", "full")).toBe("spruce_planks");
    expect(reg.familyBlock("stone_brick", "full")).toBe("stone_bricks");
    expect(reg.familyBlock("stone_brick", "wall")).toBe("stone_brick_wall");
    expect(reg.familyBlock("oak", "stripped_log")).toBe("stripped_oak_log");
    expect(reg.familyOf("dark_oak_slab")).toEqual(["dark_oak", "slab"]);
  });

  it("derives traits", () => {
    expect(reg.is("fullCube", "stone")).toBe(true);
    expect(reg.is("fullCube", "oak_stairs")).toBe(false);
    expect(reg.is("translucent", "glass")).toBe(true);
    expect(reg.is("gravity", "sand")).toBe(true);
    expect(reg.is("support", "torch")).toBe(true);
    expect(reg.is("doubleHalf", "oak_door")).toBe(true);
    expect(reg.is("panes", "glass_pane")).toBe(true);
    expect(reg.color("stone")?.[0]).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("resolve", () => {
  it("fills defaults in registry order", () => {
    expect(formatState(state("oak_stairs[facing=east]"))).toBe("minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]");
  });

  it("suggests close block IDs", () => {
    const { problems } = reg.resolve("stone_brick");
    expect(problems[0]!.severity).toBe("error");
    expect(problems[0]!.message).toContain('"stone_bricks"');
    expect(problems[0]!.fix).toBe("stone_bricks");
    expect(reg.resolve("oak_plank").problems[0]!.fix).toBe("oak_planks");
  });

  it("reports invalid properties and values", () => {
    expect(reg.resolve("oak_stairs[facng=east]").problems[0]!.fix).toBe("facing");
    expect(reg.resolve("oak_stairs[facing=up]").problems[0]!.message).toContain("Valid: north, south, west, east");
  });

  it("resolves renamed blocks with a warning", () => {
    const r = reg.resolve("grass");
    expect(r.state?.id).toBe("short_grass");
    expect(r.problems[0]!.severity).toBe("warning");
  });

  it("parses namespaced specs", () => {
    expect(parseBlockSpec("minecraft:stone")).toEqual({ id: "stone", props: {} });
    expect("error" in parseBlockSpec("stone[facing]")).toBe(true);
  });
});

describe("orientation", () => {
  it("rotates directions clockwise", () => {
    expect(rotateDirection("north", 1)).toBe("east");
    expect(rotateDirection("west", -1)).toBe("south");
    expect(mirrorDirection("east", "x")).toBe("west");
    expect(mirrorDirection("east", "z")).toBe("east");
  });

  it("rotates facing, axis, rotation and side flags", () => {
    expect(reg.rotate(state("oak_stairs[facing=north]"), 1).props.facing).toBe("east");
    expect(reg.rotate(state("oak_log[axis=x]"), 1).props.axis).toBe("z");
    expect(reg.rotate(state("oak_log[axis=y]"), 1).props.axis).toBe("y");
    expect(reg.rotate(state("oak_sign[rotation=0]"), 1).props.rotation).toBe("4");
    const fence = reg.rotate(state("oak_fence[north=true]"), 1);
    expect(fence.props.east).toBe("true");
    expect(fence.props.north).toBe("false");
  });

  it("rotates multi-word values (rails)", () => {
    expect(reg.rotate(state("rail[shape=north_east]"), 1).props.shape).toBe("south_east");
    expect(reg.rotate(state("rail[shape=ascending_north]"), 1).props.shape).toBe("ascending_east");
    expect(reg.rotate(state("rail[shape=north_south]"), 1).props.shape).toBe("east_west");
  });

  it("mirrors hinges and sign rotations", () => {
    expect(reg.mirror(state("oak_door[hinge=left,facing=east]"), "x").props).toMatchObject({ hinge: "right", facing: "west" });
    expect(reg.mirror(state("oak_sign[rotation=4]"), "x").props.rotation).toBe("12");
    expect(reg.mirror(state("oak_sign[rotation=0]"), "z").props.rotation).toBe("8");
  });

  it("is the identity after four rotations or two mirrors, for every block's default state", () => {
    for (const id of reg.blockIds) {
      const s = state(id);
      let r = s;
      for (let i = 0; i < 4; i++) r = reg.rotate(r, 1);
      expect(r.props, id).toEqual(s.props);
      expect(reg.mirror(reg.mirror(s, "x"), "x").props, id).toEqual(s.props);
      expect(reg.mirror(reg.mirror(s, "z"), "z").props, id).toEqual(s.props);
    }
  });
});

describe("versions", () => {
  const old = loadRegistry("1.21.4");

  it("keeps each version's own data", () => {
    expect(old.dataVersion).toBe(4189);
    expect(old.has("cinnabar_bricks")).toBe(false);
    expect(reg.has("cinnabar_bricks")).toBe(true);
    expect(old.resolve("cinnabar_bricks").problems[0]!.message).toContain("in Minecraft 1.21.4");
  });

  it("maps renamed blocks in both directions", () => {
    expect(old.resolve("iron_chain").state?.id).toBe("chain");
    expect(reg.resolve("chain").state?.id).toBe("iron_chain");
  });

  it("rejects versions that were never generated, with a hint", () => {
    expect(() => loadRegistry("1.8.9")).toThrow(/mortar-datagen 1.8.9/);
  });
});

describe("search", () => {
  it("finds blocks by words", () => {
    expect(reg.search("spruce stairs")[0]).toBe("spruce_stairs");
    expect(reg.search("lantern")).toContain("soul_lantern");
  });
});
