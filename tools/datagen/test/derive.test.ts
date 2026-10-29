import { describe, expect, it } from "vitest";
import { classifyProperty, deriveFamilies, deriveOrientation } from "../src/derive.js";

describe("datagen derivation", () => {
  it("classifies orientation properties by name and values", () => {
    expect(classifyProperty("facing", ["north", "south", "west", "east"])).toBe("direction");
    expect(classifyProperty("facing", ["north", "east", "south", "west", "up", "down"])).toBe("direction");
    expect(classifyProperty("vertical_direction", ["up", "down"])).toBeUndefined();
    expect(classifyProperty("axis", ["x", "y", "z"])).toBe("axis");
    expect(classifyProperty("rotation", Array.from({ length: 16 }, (_, i) => String(i)))).toBe("rotation16");
    expect(classifyProperty("north", ["true", "false"])).toBe("side");
    expect(classifyProperty("shape", ["north_south", "east_west", "ascending_east"])).toBe("words");
    expect(classifyProperty("hinge", ["left", "right"])).toBe("hand");
    expect(classifyProperty("half", ["top", "bottom"])).toBeUndefined();
  });

  it("flags orientation-looking properties it can't classify", () => {
    const { unknown } = deriveOrientation({ odd: { props: { spin: ["clockwise", "counterclockwise"] }, default: {} } });
    expect(unknown).toEqual([{ block: "odd", property: "spin", values: ["clockwise", "counterclockwise"] }]);
  });

  it("groups families by naming patterns", () => {
    const ids = ["spruce_planks", "spruce_stairs", "spruce_slab", "spruce_wall_sign", "stripped_spruce_log", "stone_bricks", "stone_brick_stairs", "stone_brick_wall", "melon_stem", "melon"];
    const blocks = Object.fromEntries(ids.map((id) => [id, { props: {}, default: {} }]));
    const fams = deriveFamilies(blocks, {}, new Set());
    expect(fams.spruce).toEqual({ planks: "spruce_planks", stairs: "spruce_stairs", slab: "spruce_slab", wall_sign: "spruce_wall_sign", stripped_log: "stripped_spruce_log", full: "spruce_planks" });
    expect(fams.stone_brick).toEqual({ stairs: "stone_brick_stairs", wall: "stone_brick_wall", full: "stone_bricks" });
    expect(fams.melon).toBeUndefined();
  });
});
