import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { dirname, extname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { formatState, type Registry } from "@mortar-build/registry";
import type { Structure } from "@mortar-build/export";
import { buildMesh, type QuadMesh } from "./mesh.js";

/** What the viewer shows: a compiled structure, or the diagnostics of a failed build. */
export interface ViewerInput {
  title: string;
  mc: string;
  diagnostics: string[];
  structure?: Structure;
  registry?: Registry;
  /** Build statistics shown in the side panel. */
  stats?: { blocks: number; size: [number, number, number] };
  /** Directory source locations are relative to (for editor links). */
  cwd: string;
}

export interface ViewerOptions {
  /** Produces the current build; called on start and on every refresh(). */
  build: () => Promise<ViewerInput>;
  port?: number;
  host?: string;
}

export interface Viewer {
  url: string;
  /** Rebuilds and tells open pages to reload the model. */
  refresh(): Promise<void>;
  close(): Promise<void>;
}

/** Above this volume the dense block arrays (used for hover details) are left out of the model. */
const MAX_HOVER_VOLUME = 4_000_000;

const b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
const encodeMesh = (m: QuadMesh) => ({ positions: b64(m.positions), colors: b64(m.colors), dirs: b64(m.dirs), nodes: b64(m.nodes) });

/** Groups shown as toggles: the first two levels of each component path ("Village > House[1]"). */
function groupOf(path: string): string {
  if (!path || path === "(root)") return "(root)";
  return path.split(" > ").slice(0, 2).join(" > ");
}

export function encodeModel(input: ViewerInput): unknown {
  const s = input.structure;
  if (!s || !input.registry) return { ok: false, title: input.title, mc: input.mc, diagnostics: input.diagnostics };
  const mesh = buildMesh(s, input.registry);
  const nodes = s.nodes ?? [];
  const groups: string[] = [];
  const nodeGroup = nodes.map((n) => {
    const g = groupOf(n.path);
    let i = groups.indexOf(g);
    if (i < 0) i = groups.push(g) - 1;
    return i;
  });
  const volume = s.size[0] * s.size[1] * s.size[2];
  return {
    ok: true,
    title: input.title,
    mc: input.mc,
    diagnostics: input.diagnostics,
    size: s.size,
    stats: input.stats,
    cwd: input.cwd,
    palette: s.palette.map((p) => formatState(p, false)),
    blocks: volume <= MAX_HOVER_VOLUME ? b64(s.blocks) : null,
    blockNodes: volume <= MAX_HOVER_VOLUME && s.blockNodes ? b64(s.blockNodes) : null,
    nodes: nodes.map((n) => ({ path: n.path, loc: n.loc })),
    groups,
    nodeGroup,
    markers: s.markers,
    quads: mesh.quads,
    opaque: encodeMesh(mesh.opaque),
    translucent: encodeMesh(mesh.translucent),
  };
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json" };

/** Hostname of a Host header, without the port. */
function hostName(header: string | undefined): string {
  return (header ?? "").replace(/:\d+$/, "").toLowerCase();
}

/** Request path, or undefined when the request target is malformed. */
function pathOf(req: IncomingMessage): string | undefined {
  try {
    return new URL(req.url ?? "/", "http://localhost").pathname;
  } catch {
    return undefined;
  }
}

export async function startViewer(options: ViewerOptions): Promise<Viewer> {
  const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
  const threeRoot = dirname(dirname(createRequire(import.meta.url).resolve("three")));
  let model = JSON.stringify(encodeModel(await options.build()));
  let version = 1;
  const host = options.host ?? "127.0.0.1";
  // On loopback, only answer requests addressed to loopback: otherwise a web page could use DNS rebinding
  // to read the model, which includes source paths.
  const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
  const localOnly = loopback.has(host) || host === "::1";
  const clients = new Set<ServerResponse>();

  const sendFile = async (res: ServerResponse, root: string, rel: string) => {
    const file = join(root, rel);
    if (!file.startsWith(root + sep)) return notFound(res);
    try {
      const body = await readFile(file);
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      res.end(body);
    } catch {
      notFound(res);
    }
  };
  const notFound = (res: ServerResponse) => {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  };

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (localOnly && !loopback.has(hostName(req.headers.host))) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("forbidden");
      return;
    }
    const p = pathOf(req);
    if (p === undefined) {
      res.writeHead(400, { "content-type": "text/plain" });
      res.end("bad request");
    } else if (p === "/model.json") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(model);
    } else if (p === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
      res.write(`data: ${version}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
    } else if (p.startsWith("/vendor/three/")) {
      void sendFile(res, threeRoot, p.slice("/vendor/three/".length));
    } else {
      void sendFile(res, publicDir, p === "/" ? "index.html" : p.slice(1));
    }
  });

  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(options.port ?? 0, host, () => ok());
  });
  const addr = server.address() as AddressInfo;
  return {
    url: `http://${host.includes(":") ? `[${host}]` : host}:${addr.port}/`,
    async refresh() {
      model = JSON.stringify(encodeModel(await options.build()));
      version++;
      for (const c of clients) c.write(`data: ${version}\n\n`);
    },
    close() {
      for (const c of clients) c.end();
      const closed = new Promise<void>((ok) => server.close(() => ok()));
      server.closeAllConnections();
      return closed;
    },
  };
}
