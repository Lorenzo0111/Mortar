import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadReference, reference } from "@mortar-build/cli";
import { compileBuild, formatDiagnostic, type FileCompileResult } from "@mortar-build/compiler";
import { themes } from "@mortar-build/core";
import { exportAs, FORMAT_EXTENSIONS, FORMATS } from "@mortar-build/export";
import { encodePng, render, VIEWS } from "@mortar-build/preview";
import { loadRegistry } from "@mortar-build/registry";
import { z } from "zod";

const INSTRUCTIONS = `Mortar compiles Minecraft builds written in JSX/TSX to .schem files (WorldEdit/FAWE/Axiom).
The loop: write build.tsx → mortar_compile (fix every diagnostic) → mortar_preview (look, iterate) → mortar_export → a human pastes it with //schem load + //paste.
Use mortar_docs before using a primitive you haven't used, and mortar_blocks to check block IDs. Never invent props.
Coordinates: +X east, +Y up, +Z south; the build's front faces south. Ranges (from/to) are inclusive; sizes are counts.`;

const PROMPT = (description: string) => `Build this in Minecraft with Mortar: ${description}

Work in this loop:
1. Read the reference with mortar_docs (start with Walls, Roof, Theme and pattern).
2. Write a build.tsx whose default export is a component. Import primitives from "@mortar-build/core".
3. Call mortar_compile with the source. Fix every error and warning, then compile again.
4. Call mortar_preview (views "iso" and "top") and look at the images critically: proportions, roof, openings, depth, materials.
5. Iterate until it looks good. Prefer depth in walls (pillars, frames, trims), pattern() mixes over flat materials, overhangs on roofs.
6. Call mortar_export to write the .schem and tell the user how to paste it: //schem load <name> then //paste.`;

export interface ServerOptions {
  /** Directory relative paths resolve from. Default: process.cwd(). */
  cwd?: string;
}

export function createServer(options: ServerOptions = {}): McpServer {
  const cwd = options.cwd ?? process.cwd();
  const handles = new Map<string, FileCompileResult>();
  const keep = (result: FileCompileResult) => {
    const id = randomUUID().slice(0, 8);
    handles.set(id, result);
    while (handles.size > 32) handles.delete(handles.keys().next().value!);
    return id;
  };
  const get = (handle: string) => {
    const result = handles.get(handle);
    if (!result) throw new Error(`unknown build handle "${handle}". Compile again with mortar_compile.`);
    return result;
  };

  const server = new McpServer({ name: "mortar", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool("mortar_compile", {
    title: "Compile a Mortar build",
    description: "Compiles build TSX (inline `source`, or a `path`) by running it as code on this machine, and returns diagnostics with source locations and fixes, block statistics, bounds and a handle for mortar_preview / mortar_export.",
    inputSchema: {
      source: z.string().optional().describe("TSX source of the build; its default export is the root component"),
      path: z.string().optional().describe("Path to a build file, instead of source"),
      mc: z.string().optional().describe("Target Minecraft version (default: latest)"),
      seed: z.number().int().optional().describe("Seed for pattern() and other random choices"),
      facing: z.enum(["north", "east", "south", "west"]).optional().describe("Rotate the whole build so its front faces this way"),
      preview: z.boolean().optional().describe("Also return an isometric preview image when the build compiles"),
    },
    // A build is ordinary code with full access to Node, so clients should not auto-approve it as read-only.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, async ({ source, path, mc, seed, facing, preview }) => {
    if (!source && !path) throw new Error("pass either source or path");
    const result = await compileBuild(path ? { path, cwd } : { source, cwd, filename: "build.tsx" }, { mc, seed, facing });
    const handle = result.ok ? keep(result) : undefined;
    const { size, blocks, carved, bounds, byBlock, palette } = result.stats;
    const text = [
      `ok: ${result.ok}${handle ? `\nhandle: ${handle}` : ""}`,
      `mc: ${result.mc}`,
      result.diagnostics.length ? `diagnostics:\n${result.diagnostics.map((d) => `- ${formatDiagnostic(d)}`).join("\n")}` : "diagnostics: none",
      result.ok ? `size (W×H×L): ${size.join("×")}, blocks: ${blocks}, carved: ${carved}, states: ${palette}, bounds: ${JSON.stringify(bounds)}` : "",
      result.ok ? `materials: ${byBlock.slice(0, 20).map((b) => `${b.id} ${b.count}`).join(", ")}` : "",
      result.markers.length ? `markers: ${result.markers.map((m) => `${m.name} ${m.pos.join(",")}`).join("; ")}` : "",
    ].filter(Boolean).join("\n");
    const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [{ type: "text", text }];
    if (result.ok && preview) {
      const png = encodePng(render(result.toStructure(), loadRegistry(result.mc), { view: "iso", size: 512 }));
      content.push({ type: "image", data: Buffer.from(png).toString("base64"), mimeType: "image/png" });
    }
    return { content, isError: !result.ok };
  });

  server.registerTool("mortar_preview", {
    title: "Render preview images",
    description: "Renders PNG previews of a compiled build. Views: iso (from the south-east, showing the front), iso-sw, iso-nw, iso-ne, top, front, back, left, right, slice (one Y layer; pass y).",
    inputSchema: {
      handle: z.string().describe("Handle from mortar_compile"),
      views: z.array(z.enum(VIEWS)).optional().describe('Default ["iso", "top"]'),
      size: z.number().int().min(64).max(2048).optional().describe("Largest image side in pixels (default 512)"),
      y: z.number().int().optional().describe("Layer for the slice view"),
    },
    annotations: { readOnlyHint: true },
  }, async ({ handle, views, size, y }) => {
    const result = get(handle);
    const structure = result.toStructure();
    const reg = loadRegistry(result.mc);
    const content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[] = [];
    for (const view of views ?? ["iso", "top"]) {
      const png = encodePng(render(structure, reg, { view, size: size ?? 512, y }));
      content.push({ type: "text", text: view === "slice" ? `slice at y=${y ?? 0}` : view });
      content.push({ type: "image", data: Buffer.from(png).toString("base64"), mimeType: "image/png" });
    }
    return { content };
  });

  server.registerTool("mortar_export", {
    title: "Export a build",
    description: "Writes a compiled build to a file: .schem (WorldEdit/FAWE/Axiom, default), .nbt (structure blocks, /place template), .litematic, .mcfunction or .json. Point path at a server's plugins/WorldEdit/schematics/ folder to paste it with //schem load <name>.",
    inputSchema: {
      handle: z.string(),
      path: z.string().describe("Output file path; the extension is added when missing"),
      format: z.enum(FORMATS).optional().describe("Default schem"),
      anchor: z.string().optional().describe("Point placed at the paster's position: min-corner (default), center-bottom, front-center, or a marker name"),
      fillEmpty: z.enum(["air", "structure_void"]).optional().describe("What unset positions become (default air)"),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  }, async ({ handle, path, format, anchor, fillEmpty }) => {
    const result = get(handle);
    const fmt = format ?? "schem";
    const ext = FORMAT_EXTENSIONS[fmt];
    const target = resolve(cwd, path.endsWith(ext) ? path : path + ext);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, exportAs(result.toStructure({ anchor }), fmt, { fillEmpty, extra: { stats: result.stats } }));
    const name = target.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
    const hint = fmt === "schem" ? ` Paste in game with: //schem load ${name}  then  //paste` : "";
    return { content: [{ type: "text", text: `Wrote ${target}.${hint}` }] };
  });

  server.registerTool("mortar_blocks", {
    title: "Look up blocks",
    description: "Searches block IDs in the registry and returns each match with its states (default in brackets) and material family.",
    inputSchema: {
      query: z.string().describe('Words to match, e.g. "spruce stairs" or "lantern"'),
      mc: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    annotations: { readOnlyHint: true },
  }, async ({ query, mc, limit }) => {
    const reg = loadRegistry(mc);
    const lines = reg.search(query, limit ?? 15).map((id) => {
      const info = reg.info(id)!;
      const states = Object.entries(info.props).map(([k, vs]) => `${k}=${vs.map((v) => (v === info.default[k] ? `[${v}]` : v)).join("|")}`).join(" ");
      const fam = reg.familyOf(id);
      return `${id}${states ? `  ${states}` : ""}${fam ? `  (family ${fam[0]}: ${fam[1]})` : ""}`;
    });
    return { content: [{ type: "text", text: lines.length ? lines.join("\n") : `no blocks match "${query}"` }] };
  });

  server.registerTool("mortar_docs", {
    title: "Primitive reference",
    description: "Returns the reference for a primitive (props, types, defaults, example), a group (Geometry, Transforms, Layout, Parts, Materials), or the whole reference when topic is omitted.",
    inputSchema: { topic: z.string().optional().describe('e.g. "Roof", "Walls", "pattern", "Layout"') },
    annotations: { readOnlyHint: true },
  }, async ({ topic }) => ({ content: [{ type: "text", text: reference(topic) }] }));

  server.registerResource("reference", "mortar://reference", { title: "Mortar primitive reference", mimeType: "text/markdown" }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "text/markdown", text: reference() }],
  }));
  server.registerResource("themes", "mortar://themes", { title: "Built-in themes", mimeType: "application/json" }, async (uri) => ({
    contents: [{
      uri: uri.href,
      mimeType: "application/json",
      text: JSON.stringify(Object.fromEntries(Object.entries(themes).map(([name, t]) => [name, Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === "function" ? "pattern(…)" : v]))])), null, 2),
    }],
  }));
  server.registerResource("examples", "mortar://examples", { title: "Example builds", mimeType: "text/markdown" }, async (uri) => {
    const text = (loadReference().examples ?? []).map((e) => `## ${e.name}\n\n${e.description}\n\n\`\`\`tsx\n${e.source}\`\`\`\n`).join("\n") || "No examples bundled.";
    return { contents: [{ uri: uri.href, mimeType: "text/markdown", text }] };
  });

  server.registerPrompt("build", {
    title: "Build something",
    description: "Teaches the write → compile → preview → export loop for a described build",
    argsSchema: { description: z.string().describe("What to build, e.g. a small medieval cottage with a chimney") },
  }, ({ description }) => ({ messages: [{ role: "user", content: { type: "text", text: PROMPT(description) } }] }));

  return server;
}
