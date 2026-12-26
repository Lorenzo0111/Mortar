import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { readSchem } from "@mortar-build/export";
import { createServer } from "../src/index.js";

type Content = { type: string; text?: string; data?: string };

async function connect(cwd: string) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer({ cwd }).connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  return client;
}

describe("MCP server", () => {
  it("runs the compile → preview → export loop", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mortar-mcp-"));
    const client = await connect(dir);
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["mortar_compile", "mortar_preview", "mortar_export", "mortar_blocks", "mortar_docs"]);

    const bad = await client.callTool({ name: "mortar_compile", arguments: { source: `import { Roof } from "@mortar-build/core";\nexport default () => <Roof size={[5, 5]} type="gabel" />;` } });
    expect(bad.isError).toBe(true);
    expect((bad.content as Content[])[0]!.text).toContain('unknown type "gabel". Valid: gable');

    const good = await client.callTool({ name: "mortar_compile", arguments: { source: `import { Box } from "@mortar-build/core";\nexport default () => <Box size={[4, 3, 4]} material="stone_bricks" hollow />;`, preview: true } });
    const content = good.content as Content[];
    const handle = /handle: (\w+)/.exec(content[0]!.text!)![1]!;
    expect(content[1]!.type).toBe("image");

    const preview = await client.callTool({ name: "mortar_preview", arguments: { handle, views: ["iso", "top"] } });
    expect((preview.content as Content[]).filter((c) => c.type === "image")).toHaveLength(2);

    await client.callTool({ name: "mortar_export", arguments: { handle, path: "box", anchor: "center-bottom" } });
    expect(readSchem(readFileSync(join(dir, "box.schem"))).size).toEqual([4, 3, 4]);

    const blocks = await client.callTool({ name: "mortar_blocks", arguments: { query: "lantern" } });
    expect((blocks.content as Content[])[0]!.text).toContain("hanging=");
    const docs = await client.callTool({ name: "mortar_docs", arguments: { topic: "Walls" } });
    expect((docs.content as Content[])[0]!.text).toContain("### <Walls>");
    await client.close();
  });

  it("does not present compiling as read-only", async () => {
    const client = await connect(tmpdir());
    const compile = (await client.listTools()).tools.find((t) => t.name === "mortar_compile")!;
    expect(compile.annotations?.readOnlyHint).toBe(false);
    await client.close();
  });

  it("keeps build logs out of the stdio protocol", async () => {
    const errors: Error[] = [];
    const client = new Client({ name: "test", version: "0" });
    client.onerror = (e) => errors.push(e);
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, "..", "dist", "cli.js")], stderr: "ignore" }));
    const r = await client.callTool({ name: "mortar_compile", arguments: { source: `import { Box } from "@mortar-build/core";\nconsole.log("noise");\nexport default () => <Box size={[2, 2, 2]} material="stone" />;` } });
    expect((r.content as Content[])[0]!.text).toContain("ok: true");
    expect(errors).toEqual([]);
    await client.close();
  });

  it("exposes resources and the build prompt", async () => {
    const client = await connect(tmpdir());
    const uris = (await client.listResources()).resources.map((r) => r.uri);
    expect(uris).toEqual(["mortar://reference", "mortar://themes", "mortar://examples"]);
    const prompt = await client.getPrompt({ name: "build", arguments: { description: "a lighthouse" } });
    expect(JSON.stringify(prompt.messages)).toContain("a lighthouse");
    await client.close();
  });
});
