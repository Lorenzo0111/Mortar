import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { loadRegistry } from "@mortar-build/registry";
import type { Structure } from "@mortar-build/export";
import { render, renderPng, shapeOf, VIEWS } from "../src/index.js";

const reg = loadRegistry();

function tower(): Structure {
  const [w, h, l] = [3, 4, 3];
  const blocks = new Int32Array(w * h * l).fill(-1);
  for (let y = 0; y < h; y++) blocks[1 + 1 * w + y * w * l] = y === h - 1 ? 1 : 0;
  return {
    size: [w, h, l],
    palette: [{ id: "stone_bricks", props: {} }, { id: "glass", props: {} }],
    blocks, blockEntities: [], markers: [], anchor: [0, 0, 0], mcVersion: reg.version, dataVersion: reg.dataVersion, meta: { generator: "test" },
  };
}

describe("preview", () => {
  it("renders every view with the background around the build", () => {
    for (const view of VIEWS) {
      const img = render(tower(), reg, { view, size: 128, y: 1 });
      expect(img.width).toBeGreaterThan(0);
      expect(img.data.length).toBe(img.width * img.height * 4);
      expect(Array.from(img.data.subarray(0, 3))).toEqual([0xe8, 0xed, 0xf2]);
      const painted = img.data.some((v, i) => i % 4 === 0 && v !== 0xe8);
      expect(painted, view).toBe(true);
    }
  });

  it("is deterministic", () => {
    const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
    expect(hash(renderPng(tower(), reg, ["iso", "top"]))).toBe(hash(renderPng(tower(), reg, ["iso", "top"])));
  });

  it("gives partial blocks partial shapes", () => {
    expect(shapeOf({ id: "air", props: {} }, reg)).toEqual([]);
    expect(shapeOf({ id: "oak_slab", props: { type: "bottom" } }, reg)).toEqual([[0, 0, 0, 16, 8, 16]]);
    expect(shapeOf({ id: "oak_stairs", props: { facing: "north", half: "bottom" } }, reg)).toHaveLength(2);
    expect(shapeOf({ id: "oak_fence", props: { north: "true", east: "false", south: "false", west: "false" } }, reg)).toHaveLength(2);
  });
});
