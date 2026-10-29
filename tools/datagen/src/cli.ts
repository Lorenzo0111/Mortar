#!/usr/bin/env node
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { analyzeClientJar } from "./client.js";
import { deriveFamilies, deriveOrientation, deriveTraits, toBlockData } from "./derive.js";
import { cacheDir, downloadCached, fetchManifest, resolveVersion, type Manifest } from "./mojang.js";
import { javaMajor, runDataGenerator } from "./server.js";
import { generateTypes } from "./types.js";

const GENERATOR = "mortar-datagen 0.1.0";

interface RegistryIndex {
  latest: string;
  versions: { id: string; dataVersion: number; releaseTime: string }[];
}

const HELP = `mortar-datagen — generate Mortar registry data from Mojang's data generator

Usage:
  mortar-datagen latest            newest release
  mortar-datagen <version>         a specific version (e.g. 26.3, 1.21.4)
  mortar-datagen --check           exit 1 if a newer release exists than the newest we have
  mortar-datagen --list            versions we have vs versions available

Options:
  --java <path>     Java binary to run the generator with (default: java)
  --registry <dir>  registry package directory (default: packages/registry in this repo)
  --strict          exit 2 when the self-check reports unknown orientation properties
`;

function findRepoRoot(): string {
  let dir = process.cwd();
  while (dir !== dirname(dir)) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    dir = dirname(dir);
  }
  return process.cwd();
}

async function readIndex(registry: string): Promise<RegistryIndex> {
  const path = join(registry, "data", "index.json");
  if (!existsSync(path)) return { latest: "", versions: [] };
  return JSON.parse(await readFile(path, "utf8")) as RegistryIndex;
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value, null, 1) + "\n");
}

function newerRelease(manifest: Manifest, index: RegistryIndex): string | undefined {
  const latest = manifest.latest.release;
  return index.versions.some((v) => v.id === latest) ? undefined : latest;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      check: { type: "boolean" },
      list: { type: "boolean" },
      java: { type: "string", default: "java" },
      registry: { type: "string" },
      strict: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  const log = (m: string) => process.stderr.write(`[datagen] ${m}\n`);
  const registry = resolve(values.registry ?? join(findRepoRoot(), "packages", "registry"));
  const index = await readIndex(registry);
  const manifest = await fetchManifest();

  if (values.check) {
    const newer = newerRelease(manifest, index);
    if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, `version=${newer ?? ""}\n`, { flag: "a" });
    if (newer) {
      console.log(`New release available: ${newer} (newest we have: ${index.latest || "none"})`);
      return 1;
    }
    console.log(`Up to date (${index.latest}).`);
    return 0;
  }
  if (values.list) {
    const have = new Set(index.versions.map((v) => v.id));
    console.log(`Generated: ${[...have].join(", ") || "none"}`);
    const releases = manifest.versions.filter((v) => v.type === "release").slice(0, 15);
    console.log("Available releases (newest 15):");
    for (const v of releases) console.log(`  ${have.has(v.id) ? "✓" : " "} ${v.id}  (${v.releaseTime.slice(0, 10)})`);
    console.log(`Latest snapshot: ${manifest.latest.snapshot}`);
    return 0;
  }

  const query = positionals[0] ?? "latest";
  const { entry, meta } = await resolveVersion(manifest, query);
  const version = entry.id;
  log(`Minecraft ${version}`);
  if (!meta.downloads.server) throw new Error(`${version} has no server download, so the data generator cannot run`);

  const required = meta.javaVersion?.majorVersion;
  const have = javaMajor(values.java!);
  if (have === undefined) throw new Error(`Could not run "${values.java}". Install Java ${required ?? 21}+ or pass --java <path>.`);
  if (required && have < required) throw new Error(`Minecraft ${version} needs Java ${required}, but "${values.java}" is Java ${have}. Pass --java <path> to a newer JDK.`);

  const cache = cacheDir(version);
  const serverPath = join(cache, "server.jar");
  const serverJar = await downloadCached(meta.downloads.server, serverPath, log);
  const clientJar = await downloadCached(meta.downloads.client, join(cache, "client.jar"), log);

  const server = await runDataGenerator(serverPath, serverJar, cache, values.java!, log);
  const blocks = toBlockData(server.blocks);
  log(`${Object.keys(blocks).length} blocks, ${Object.keys(server.tags).length} block tags, data version ${server.dataVersion}`);

  log("deriving colours and shapes from the client jar (textures are not stored)");
  const client = analyzeClientJar(clientJar, blocks);
  const { rules, unknown } = deriveOrientation(blocks);
  const families = deriveFamilies(blocks, server.tags, client.fullCube);
  const traits = deriveTraits(blocks, server.tags, client);

  const out = join(registry, "data", version);
  await writeJson(join(out, "meta.json"), {
    version,
    dataVersion: server.dataVersion,
    javaVersion: required ?? server.javaVersion,
    releaseTime: entry.releaseTime,
    generator: GENERATOR,
    blockCount: Object.keys(blocks).length,
  });
  await writeJson(join(out, "blocks.json"), blocks);
  await writeJson(join(out, "orientation.json"), rules);
  await writeJson(join(out, "families.json"), families);
  await writeJson(join(out, "traits.json"), traits);
  await writeJson(join(out, "colors.json"), client.colors);
  await writeJson(join(out, "tags.json"), server.tags);
  await writeJson(join(out, "selfcheck.json"), { unknown });

  const versions = index.versions.filter((v) => v.id !== version);
  versions.push({ id: version, dataVersion: server.dataVersion, releaseTime: entry.releaseTime });
  versions.sort((a, b) => a.releaseTime.localeCompare(b.releaseTime));
  const latest = versions[versions.length - 1]!.id;
  await writeJson(join(registry, "data", "index.json"), { latest, versions });
  if (latest === version) {
    await mkdir(join(registry, "src", "generated"), { recursive: true });
    await writeFile(join(registry, "src", "generated", "blocks.ts"), generateTypes(version, blocks));
    log("regenerated TypeScript block types");
  }

  log(`wrote ${out}`);
  if (unknown.length > 0) {
    console.log(`\nSelf-check: ${unknown.length} propert${unknown.length === 1 ? "y looks" : "ies look"} orientation-related but no rule applies:`);
    for (const u of unknown) console.log(`  ${u.block}.${u.property} = ${u.values.join("|")}`);
    console.log("A human should check these (see tools/datagen/src/derive.ts).");
    if (values.strict) return 2;
  } else {
    console.log("Self-check: every orientation-looking property is classified.");
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(`mortar-datagen: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(3);
  },
);
