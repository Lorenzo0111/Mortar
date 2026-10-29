import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";

export interface ReportBlock {
  properties?: Record<string, string[]>;
  states: { id: number; default?: boolean; properties?: Record<string, string> }[];
  definition?: { type?: string };
}

export interface ServerData {
  blocks: Record<string, ReportBlock>;
  /** Resolved block tags: tag name (without namespace) → block ids (without namespace). */
  tags: Record<string, string[]>;
  dataVersion: number;
  javaVersion?: number;
}

/** Returns the Java major version of `java` (or the given binary), or undefined if it cannot run. */
export function javaMajor(java: string): number | undefined {
  const res = spawnSync(java, ["-version"], { encoding: "utf8" });
  if (res.error || res.status !== 0) return undefined;
  const m = /version "(\d+)(?:\.(\d+))?/.exec(res.stderr + res.stdout);
  if (!m) return undefined;
  const major = Number(m[1]);
  return major === 1 ? Number(m[2]) : major;
}

/** The server download is a "bundler" jar; the real server jar sits inside it under META-INF/versions. */
function innerServerJar(bundler: Uint8Array): Uint8Array {
  const outer = unzipSync(bundler, { filter: (f) => f.name === "META-INF/versions.list" || f.name.startsWith("META-INF/versions/") });
  const list = outer["META-INF/versions.list"];
  if (!list) return bundler; // pre-1.18 jars are not bundled
  const line = strFromU8(list).trim().split("\n")[0]!;
  const path = line.split("\t")[2]!;
  const inner = outer[`META-INF/versions/${path}`];
  if (!inner) throw new Error(`bundled server jar ${path} not found`);
  return inner;
}

function readTags(jar: Uint8Array): Record<string, string[]> {
  const files = unzipSync(jar, { filter: (f) => /^data\/minecraft\/tags\/blocks?\/.+\.json$/.test(f.name) });
  const raw: Record<string, string[]> = {};
  for (const [name, data] of Object.entries(files)) {
    const tag = name.replace(/^data\/minecraft\/tags\/blocks?\//, "").replace(/\.json$/, "");
    const json = JSON.parse(strFromU8(data)) as { values: (string | { id: string })[] };
    raw[tag] = json.values.map((v) => (typeof v === "string" ? v : v.id));
  }
  const resolved: Record<string, string[]> = {};
  const resolve = (tag: string, seen: Set<string>): string[] => {
    if (resolved[tag]) return resolved[tag]!;
    if (seen.has(tag)) return [];
    seen.add(tag);
    const out = new Set<string>();
    for (const v of raw[tag] ?? []) {
      if (v.startsWith("#")) for (const b of resolve(strip(v.slice(1)), seen)) out.add(b);
      else out.add(strip(v));
    }
    return (resolved[tag] = [...out].sort());
  };
  for (const tag of Object.keys(raw).sort()) resolve(tag, new Set());
  return resolved;
}

export function strip(id: string): string {
  return id.startsWith("minecraft:") ? id.slice("minecraft:".length) : id;
}

/** Runs Mojang's data generator (`--reports`) and reads the block report, tags and data version. */
export async function runDataGenerator(serverJarPath: string, serverJar: Uint8Array, workDir: string, java: string, log: (m: string) => void): Promise<ServerData> {
  const out = await mkdtemp(join(tmpdir(), "mortar-datagen-"));
  try {
    log("running Mojang's data generator (--reports)");
    const res = spawnSync(java, ["-DbundlerMainClass=net.minecraft.data.Main", "-jar", serverJarPath, "--reports", "--output", out], {
      cwd: workDir,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    if (res.status !== 0) throw new Error(`data generator failed (exit ${res.status}):\n${res.stderr || res.stdout}`);
    const blocksRaw = JSON.parse(await readFile(join(out, "reports", "blocks.json"), "utf8")) as Record<string, ReportBlock>;
    const blocks: Record<string, ReportBlock> = {};
    for (const [id, b] of Object.entries(blocksRaw)) blocks[strip(id)] = b;

    const inner = innerServerJar(serverJar);
    const versionFile = unzipSync(inner, { filter: (f) => f.name === "version.json" })["version.json"];
    if (!versionFile) throw new Error("version.json not found in server jar");
    const version = JSON.parse(strFromU8(versionFile)) as { world_version: number; java_version?: number };
    const tags = readTags(inner);
    return { blocks, tags, dataVersion: version.world_version, javaVersion: version.java_version };
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}
