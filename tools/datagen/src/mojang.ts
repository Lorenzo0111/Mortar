import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const MANIFEST_URL = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

export interface ManifestVersion {
  id: string;
  type: "release" | "snapshot" | "old_beta" | "old_alpha";
  url: string;
  sha1: string;
  releaseTime: string;
}

export interface Manifest {
  latest: { release: string; snapshot: string };
  versions: ManifestVersion[];
}

export interface Download {
  url: string;
  sha1: string;
  size: number;
}

export interface VersionMeta {
  id: string;
  javaVersion?: { majorVersion: number };
  downloads: { server?: Download; client: Download };
}

export function cacheDir(version: string): string {
  const base = process.env.MORTAR_CACHE ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "mortar");
  return join(base, "datagen", version);
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} failed: ${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export function fetchManifest(): Promise<Manifest> {
  return fetchJson<Manifest>(MANIFEST_URL);
}

export async function resolveVersion(manifest: Manifest, query: string): Promise<{ entry: ManifestVersion; meta: VersionMeta }> {
  const id = query === "latest" ? manifest.latest.release : query === "snapshot" ? manifest.latest.snapshot : query;
  const entry = manifest.versions.find((v) => v.id === id);
  if (!entry) throw new Error(`Unknown Minecraft version "${query}". Run mortar-datagen --list to see available versions.`);
  const meta = await fetchJson<VersionMeta>(entry.url);
  return { entry, meta };
}

function sha1(data: Uint8Array): string {
  return createHash("sha1").update(data).digest("hex");
}

/** Downloads a file into the cache (once) and verifies its SHA-1. */
export async function downloadCached(dl: Download, dest: string, log: (msg: string) => void): Promise<Uint8Array> {
  if (existsSync(dest)) {
    const data = new Uint8Array(await readFile(dest));
    if (sha1(data) === dl.sha1) return data;
    log(`cached ${dest} has the wrong hash, downloading again`);
  }
  log(`downloading ${dl.url} (${(dl.size / 1e6).toFixed(1)} MB)`);
  const res = await fetch(dl.url);
  if (!res.ok) throw new Error(`GET ${dl.url} failed: ${res.status}`);
  const data = new Uint8Array(await res.arrayBuffer());
  const hash = sha1(data);
  if (hash !== dl.sha1) throw new Error(`SHA-1 mismatch for ${dl.url}: expected ${dl.sha1}, got ${hash}`);
  await mkdir(join(dest, ".."), { recursive: true });
  await writeFile(dest, data);
  return data;
}
