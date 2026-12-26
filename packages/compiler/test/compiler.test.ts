import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Block, Box, Group, Mirror, Rotate } from "@mortar-build/core";
import { blockAt, toJsonDump } from "@mortar-build/export";
import { createElement as h } from "@mortar-build/jsx";
import { compile, compileBuild, formatDiagnostic, type CompileResult } from "../src/index.js";

const header = `import { Block, Box, Door, Fence, Floor, Group, Mirror, Roof, Rotate, Subtract, Walls, Window, Row, Stack, Repeat, Anchor, pattern } from "@mortar-build/core";\n`;

async function build(body: string, options = {}) {
  return compileBuild({ source: header + body, cwd: process.cwd(), filename: "build.tsx" }, options);
}

function blocks(r: CompileResult): string[] {
  const s = r.toStructure();
  const out: string[] = [];
  for (let y = 0; y < s.size[1]; y++) for (let z = 0; z < s.size[2]; z++) for (let x = 0; x < s.size[0]; x++) {
    const b = blockAt(s, x, y, z);
    if (b) out.push(`${x},${y},${z} ${b.id}${JSON.stringify(b.props)}`);
  }
  return out;
}

describe("compile", () => {
  it("builds a hollow box with a correctly facing door", async () => {
    const r = await build(`export default () => (
      <Walls size={[5, 5]} height={3} material="stone_bricks" corners={false}>
        <Door side="front" material="oak" />
      </Walls>
    );`);
    expect(r.ok).toBe(true);
    const s = r.toStructure();
    const lower = blockAt(s, 2, 0, 4)!;
    const upper = blockAt(s, 2, 1, 4)!;
    expect(lower).toMatchObject({ id: "oak_door", props: { facing: "north", half: "lower" } });
    expect(upper).toMatchObject({ id: "oak_door", props: { facing: "north", half: "upper" } });
    expect(r.stats.blocks).toBe(16 * 3);
  });

  it("rejects builds whose bounding box is too large to export", async () => {
    const r = await build(`export default () => <><Block at={[-60000, 0, -60000]} id="stone" /><Block at={[60000, 0, 60000]} id="stone" /></>;`);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.map((d) => d.code)).toContain("too-large");
  });

  it("locates errors in folders with special characters", async () => {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), "mortar-")));
    const dir = join(cwd, "my builds #1 100%20");
    mkdirSync(dir);
    writeFileSync(join(dir, "bad.tsx"), `export function Bad(): never {\n  throw new Error("boom");\n}\n`);
    writeFileSync(join(dir, "build.tsx"), `import { Bad } from "./bad";\nexport default () => <Bad />;\n`);
    const r = await compileBuild({ path: join(dir, "build.tsx"), cwd });
    expect(r.diagnostics[0]!.loc).toMatchObject({ file: join("my builds #1 100%20", "bad.tsx"), line: 2 });
  });

  it("is deterministic", async () => {
    const src = `export default () => <Box size={[6, 4, 6]} material={pattern({ stone: 1, andesite: 1, cobblestone: 1 })} />;`;
    const a = await build(src);
    const b = await build(src);
    expect(toJsonDump(a.toStructure())).toBe(toJsonDump(b.toStructure()));
    expect(a.hash).toBe(b.hash);
  });

  it("reports unknown blocks with location and suggestion", async () => {
    const r = await build(`export default () => <Box size={[2, 2, 2]} material="stone_brick" />;`);
    expect(r.ok).toBe(false);
    const d = r.diagnostics[0]!;
    expect(d.code).toBe("unknown-block");
    expect(d.loc).toMatchObject({ file: "build.tsx", line: 2 });
    expect(d.fix).toBe("stone_bricks");
    expect(formatDiagnostic(d)).toMatch(/^build\.tsx:2:\d+ {2}error: <Box>: unknown block "stone_brick"/);
  });

  it("reports invalid enum props with valid values", async () => {
    const r = await build(`export default () => <Roof size={[5, 5]} type="gabel" />;`);
    expect(r.diagnostics[0]!.message).toBe('<Roof>: unknown type "gabel". Valid: gable, hip, flat, shed, pyramid, dome.');
    expect(r.diagnostics[0]!.fix).toBe('type="gable"');
  });

  it("maps errors thrown in components to the source line", async () => {
    const r = await build(`function Broken(): any {\n  throw new Error("boom");\n}\nexport default () => <Broken />;`);
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]!.message).toContain("<Broken> threw: boom");
    expect(r.diagnostics[0]!.loc).toMatchObject({ file: "build.tsx", line: 3 });
  });

  it("reports syntax errors", async () => {
    const r = await build(`export default () => <Box size={[1, 1, 1]} ;`);
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]!.code).toBe("syntax-error");
  });

  it("errors on an empty build", async () => {
    const r = await build(`export default () => null;`);
    expect(r.diagnostics[0]!.code).toBe("empty-build");
  });

  it("warns when separate components overlap", async () => {
    const r = await build(`
      const A = () => <Box size={[3, 1, 3]} material="stone" />;
      const B = () => <Box at={[2, 0, 0]} size={[3, 1, 3]} material="dirt" />;
      export default () => <><A /><B /></>;`);
    const overlap = r.diagnostics.find((d) => d.code === "overlap");
    expect(overlap?.message).toContain("overlaps");
    expect(overlap?.message).toContain("3 blocks");
  });

  it("completes door halves and bed heads", async () => {
    const r = await build(`export default () => <>
      <Block at={[0, 0, 0]} id="stone" /><Block at={[0, 1, 0]} id="oak_door" />
      <Block at={[2, 0, 0]} id="red_bed[facing=south]" />
    </>;`);
    const s = r.toStructure();
    expect(blockAt(s, 0, 2, 0)).toMatchObject({ id: "oak_door", props: { half: "upper" } });
    expect(blockAt(s, 2, 0, 1)).toMatchObject({ id: "red_bed", props: { part: "head" } });
  });

  it("shapes hip roof corners and connects fences", async () => {
    const r = await build(`export default () => <>
      <Roof size={[5, 5]} type="hip" material="oak" overhang={0} />
      <Fence from={[0, 0, 8]} to={[3, 0, 10]} material="oak" />
    </>;`);
    const shapes = blocks(r).filter((b) => b.includes("oak_stairs")).map((b) => JSON.parse(b.split(" ")[1]!.slice("oak_stairs".length)).shape);
    expect(shapes.filter((s) => s.startsWith("outer")).length).toBe(8);
    const fences = r.toStructure().palette.filter((p) => p.id === "oak_fence");
    expect(fences.every((f) => ["north", "east", "south", "west"].filter((d) => f.props[d] === "true").length === 2)).toBe(true);
  });

  it("carves with Subtract", async () => {
    const r = await build(`export default () => <Subtract><Box size={[3, 3, 3]} material="stone" /><Box at={[1, 1, 0]} size={[1, 1, 3]} material="stone" /></Subtract>;`);
    expect(r.stats).toMatchObject({ blocks: 24, carved: 3 });
  });

  it("lays out children in a Row and a Stack", async () => {
    const r = await build(`export default () => <Row gap={1}><Box size={[2, 1, 1]} material="stone" /><Box size={[3, 1, 1]} material="dirt" /></Row>;`);
    expect(r.stats.size).toEqual([6, 1, 1]);
    const s = await build(`export default () => <Stack><Box size={[2, 2, 2]} material="stone" /><Box size={[1, 3, 1]} material="dirt" /></Stack>;`);
    expect(s.stats.size).toEqual([2, 5, 2]);
  });

  it("writes markers and uses them as anchors", async () => {
    const r = await build(`export default () => <><Box size={[5, 1, 5]} material="stone" /><Anchor name="door" at={[2, 1, 4]} /></>;`);
    expect(r.markers[0]).toMatchObject({ name: "door", pos: [2, 1, 4] });
    expect(r.toStructure({ anchor: "door" }).anchor).toEqual([2, 1, 4]);
    expect(r.toStructure({ anchor: "center-bottom" }).anchor).toEqual([2, 0, 2]);
  });

  it("compiles against an older Minecraft version", async () => {
    const r = await build(`export default () => <Box size={[2, 1, 1]} material="cinnabar_bricks" />;`, { mc: "1.21.4" });
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]!.message).toContain("in Minecraft 1.21.4");
    const ok = await build(`export default () => <Box size={[2, 1, 1]} material="stone" />;`, { mc: "1.21.4" });
    expect(ok.dataVersion).toBe(4189);
    expect(ok.toStructure().dataVersion).toBe(4189);
  });

  it("accepts a relative working directory", async () => {
    const r = await compileBuild({ source: header + `export default () => <Block id="stone" />;`, cwd: "." });
    expect(r.ok).toBe(true);
  });

  it("reads options exported by the build", async () => {
    const r = await build(`export const options = { seed: 7, facing: "east" as const };
      export default () => <Block id="oak_stairs[facing=south]" />;`);
    expect(r.toStructure().palette[0]!.props.facing).toBe("east");
  });
});

describe("transform properties", () => {
  const scene = h(Group, {
    children: [
      h(Box, { from: [0, 0, 0], to: [4, 2, 2], material: "stone_bricks" }),
      h(Block, { at: [1, 3, 0], id: "oak_stairs[facing=north]" }),
      h(Block, { at: [3, 3, 1], id: "oak_door[hinge=left,facing=east]" }),
      h(Block, { at: [0, 3, 2], id: "rail[shape=north_east]" }),
    ],
  });
  const base = compile(scene);

  it("rotating four times is the identity", () => {
    for (const turns of [4, -4, 8]) expect(blocks(compile(h(Rotate, { turns, children: scene })))).toEqual(blocks(base));
    const nested = h(Rotate, { turns: 1, children: h(Rotate, { turns: 1, children: h(Rotate, { turns: 1, children: h(Rotate, { turns: 1, children: scene }) }) }) });
    expect(blocks(compile(nested))).toEqual(blocks(base));
  });

  it("mirroring twice is the identity", () => {
    for (const axis of ["x", "z"] as const) {
      expect(blocks(compile(h(Mirror, { axis, children: h(Mirror, { axis, children: scene }) })))).toEqual(blocks(base));
    }
  });

  it("rotates block states with the geometry", () => {
    const r = compile(h(Rotate, { turns: 1, children: scene }));
    expect(r.stats.size).toEqual([base.stats.size[2], base.stats.size[1], base.stats.size[0]]);
    const stairs = r.toStructure().palette.find((p) => p.id === "oak_stairs")!;
    expect(stairs.props.facing).toBe("east");
  });

  it("bounds contain every block", () => {
    for (const turns of [0, 1, 2, 3]) {
      const r = compile(h(Rotate, { turns, children: scene }));
      const s = r.toStructure();
      expect(s.blocks.length).toBe(s.size[0] * s.size[1] * s.size[2]);
      expect([...s.blocks].filter((b) => b >= 0).length).toBe(r.stats.blocks + r.stats.carved);
    }
  });
});
