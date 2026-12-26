import { request } from "node:http";
import { describe, expect, it } from "vitest";
import type { Structure } from "@mortar-build/export";
import { loadRegistry, type BlockState } from "@mortar-build/registry";
import { buildMesh, startViewer, type ViewerInput } from "../src/index.js";

const reg = loadRegistry();

function structure(size: [number, number, number], palette: BlockState[], fill: (x: number, y: number, z: number) => number): Structure {
  const [w, h, l] = size;
  const blocks = new Int32Array(w * h * l);
  for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) blocks[x + z * w + y * w * l] = fill(x, y, z);
  return { size, palette, blocks, blockEntities: [], markers: [], anchor: [0, 0, 0], mcVersion: reg.version, dataVersion: reg.dataVersion, meta: { generator: "test" } };
}

describe("buildMesh", () => {
  it("greedy-merges coplanar faces of full cubes", () => {
    const m = buildMesh(structure([4, 1, 3], [{ id: "stone", props: {} }], () => 0), reg);
    expect(m.quads).toBe(6);
    expect(m.translucent.dirs.length).toBe(0);
  });

  it("culls faces between blocks and keeps different materials apart", () => {
    const m = buildMesh(structure([2, 1, 1], [{ id: "stone", props: {} }, { id: "dirt", props: {} }], (x) => x), reg);
    // 2 cubes: the shared x faces are hidden, the other 4 sides cannot merge across materials.
    expect(m.quads).toBe(2 + 4 * 2);
  });

  it("emits boxes for partial blocks and puts glass in the translucent mesh", () => {
    const m = buildMesh(structure([2, 1, 1], [{ id: "oak_slab", props: { type: "bottom" } }, { id: "glass", props: {} }], (x) => x), reg);
    expect(m.opaque.dirs.length).toBe(6);
    expect(m.translucent.dirs.length).toBeGreaterThan(0);
  });
});

describe("viewer server", () => {
  it("serves the page, three.js and the model, and pushes reloads", async () => {
    let n = 1;
    const build = async (): Promise<ViewerInput> => ({
      title: "test",
      mc: reg.version,
      diagnostics: [],
      structure: structure([n, 1, 1], [{ id: "stone", props: {} }], () => 0),
      registry: reg,
      cwd: "/tmp",
    });
    const viewer = await startViewer({ build });
    try {
      const page = await fetch(viewer.url);
      expect(await page.text()).toContain("importmap");
      expect((await fetch(new URL("vendor/three/build/three.module.js", viewer.url))).status).toBe(200);
      expect((await fetch(new URL("vendor/three/examples/jsm/controls/OrbitControls.js", viewer.url))).status).toBe(200);
      expect((await fetch(new URL("vendor/three/../../package.json", viewer.url))).status).toBe(404);
      const model = (await (await fetch(new URL("model.json", viewer.url))).json()) as { ok: boolean; size: number[] };
      expect(model).toMatchObject({ ok: true, size: [1, 1, 1] });

      const events = await fetch(new URL("events", viewer.url));
      const reader = events.body!.getReader();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe("data: 1\n\n");
      n = 3;
      await viewer.refresh();
      expect(new TextDecoder().decode((await reader.read()).value)).toBe("data: 2\n\n");
      await reader.cancel();
      const next = (await (await fetch(new URL("model.json", viewer.url))).json()) as { size: number[] };
      expect(next.size).toEqual([3, 1, 1]);
    } finally {
      await viewer.close();
    }
  });

  it("rejects foreign hosts and survives malformed requests", async () => {
    const viewer = await startViewer({ build: async () => ({ title: "x", mc: reg.version, diagnostics: [], cwd: "/tmp" }) });
    const { port } = new URL(viewer.url);
    const status = (path: string, host: string) => new Promise<number | undefined>((ok, fail) => {
      request({ host: "127.0.0.1", port, path, headers: { host } }, (res) => { res.resume(); ok(res.statusCode); }).on("error", fail).end();
    });
    try {
      expect(await status("/model.json", "evil.example")).toBe(403);
      expect(await status("//", `localhost:${port}`)).toBe(400);
      expect(await status("/model.json", `localhost:${port}`)).toBe(200);
    } finally {
      await viewer.close();
    }
  });

  it("reports a failed build instead of a model", async () => {
    const viewer = await startViewer({ build: async () => ({ title: "x", mc: reg.version, diagnostics: ["build.tsx:1:1  error: boom"], cwd: "/tmp" }) });
    try {
      const model = await (await fetch(new URL("model.json", viewer.url))).json();
      expect(model).toMatchObject({ ok: false, diagnostics: ["build.tsx:1:1  error: boom"] });
    } finally {
      await viewer.close();
    }
  });
});
