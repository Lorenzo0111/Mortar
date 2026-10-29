import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { runInThisContext } from "node:vm";
import * as core from "@mortar-build/core";
import * as jsx from "@mortar-build/jsx";
import * as jsxDevRuntime from "@mortar-build/jsx/jsx-dev-runtime";
import * as jsxRuntime from "@mortar-build/jsx/jsx-runtime";
import * as registry from "@mortar-build/registry";
import { build, type Message } from "esbuild";
import type { Diagnostic } from "./diagnostics.js";
import { SourceMapper } from "./sourcemap.js";

/** Modules shared with the build, so contexts and primitives are the same instances the compiler knows. */
const SHARED: Record<string, unknown> = {
  "@mortar-build/core": core,
  "@mortar-build/jsx": jsx,
  "@mortar-build/jsx/jsx-runtime": jsxRuntime,
  "@mortar-build/jsx/jsx-dev-runtime": jsxDevRuntime,
  "@mortar-build/registry": registry,
};

export interface BuildOptions {
  /** Target Minecraft version. */
  mc?: string;
  seed?: number;
  anchor?: string;
  facing?: "north" | "east" | "south" | "west";
}

export interface LoadedBuild {
  /** The default export: a component or an element. */
  root: unknown;
  /** `export const options = { … }` from the build file. */
  options: BuildOptions;
  /** "sha256:…" of the bundled code. */
  hash: string;
  /** Files the build depends on (for watch mode). */
  files: string[];
  mapper?: SourceMapper;
  diagnostics: Diagnostic[];
  /** Name used in metadata. */
  source: string;
}

export interface LoadInput {
  /** Path to build.tsx (or .ts/.jsx/.js). */
  path?: string;
  /** Source code, when there is no file (e.g. from an agent). */
  source?: string;
  /** File name to report for `source`. Default "build.tsx". */
  filename?: string;
  /** Directory imports in `source` resolve from. Default: cwd. */
  resolveDir?: string;
  cwd?: string;
}

function toDiagnostic(m: Message, severity: "error" | "warning", cwd: string): Diagnostic {
  const loc = m.location ? { file: relative(cwd, resolve(cwd, m.location.file)) || m.location.file, line: m.location.line, column: m.location.column + 1 } : undefined;
  return { severity, code: severity === "error" ? "syntax-error" : "bundle-warning", message: m.text, loc, fix: m.notes[0]?.text };
}

/** Bundles a build with esbuild (in memory) and evaluates it. */
export async function loadBuild(input: LoadInput): Promise<LoadedBuild> {
  const cwd = resolve(input.cwd ?? process.cwd());
  const entryPath = input.path ? resolve(cwd, input.path) : join(resolve(cwd, input.resolveDir ?? "."), input.filename ?? "build.tsx");
  const source = input.path ? relative(cwd, entryPath) : input.filename ?? "build.tsx";
  const bundleName = `${entryPath}.mortar-bundle.js`;
  const empty = { root: undefined, options: {}, hash: "", files: [], diagnostics: [] as Diagnostic[], source };

  let result;
  try {
    result = await build({
      ...(input.path
        ? { entryPoints: [entryPath] }
        : { stdin: { contents: input.source ?? "", sourcefile: entryPath, resolveDir: dirname(entryPath), loader: "tsx" as const } }),
      bundle: true,
      write: false,
      format: "cjs",
      platform: "node",
      target: "node20",
      jsx: "automatic",
      jsxDev: true,
      jsxImportSource: "@mortar-build/jsx",
      external: ["@mortar-build/*"],
      sourcemap: "external",
      outfile: bundleName,
      metafile: true,
      logLevel: "silent",
      absWorkingDir: cwd,
    });
  } catch (e) {
    const err = e as { errors?: Message[]; warnings?: Message[] };
    if (!err.errors) throw e;
    return { ...empty, diagnostics: [...err.errors.map((m) => toDiagnostic(m, "error", cwd)), ...(err.warnings ?? []).map((m) => toDiagnostic(m, "warning", cwd))] };
  }
  const diagnostics = result.warnings.map((m) => toDiagnostic(m, "warning", cwd));
  const js = result.outputFiles.find((f) => f.path.endsWith(".js"))!.text;
  const mapFile = result.outputFiles.find((f) => f.path.endsWith(".map"));
  const mapper = mapFile ? new SourceMapper(JSON.parse(mapFile.text), bundleName, cwd, dirname(bundleName)) : undefined;
  const files = Object.keys(result.metafile.inputs).filter((f) => !f.startsWith("<")).map((f) => resolve(cwd, f));
  const hash = `sha256:${createHash("sha256").update(js).digest("hex")}`;

  // Resolve from the build first; then from the running tool (CLI / MCP server), which ships the kits,
  // so a lone build.tsx can use them without installing anything.
  const requires = [createRequire(entryPath), ...(process.argv[1] ? [createRequire(resolve(process.argv[1]))] : []), createRequire(import.meta.url)];
  const requireShim = (id: string): unknown => {
    if (Object.hasOwn(SHARED, id)) return SHARED[id];
    for (const req of requires.slice(0, -1)) {
      try {
        return req(id);
      } catch (e) {
        if ((e as { code?: string }).code !== "MODULE_NOT_FOUND") throw e;
      }
    }
    return requires[requires.length - 1]!(id);
  };
  const module = { exports: {} as Record<string, unknown> };
  try {
    const fn = runInThisContext(`(function (require, module, exports, __filename, __dirname) {\n${js}\n})`, { filename: bundleName, lineOffset: -1 }) as (...args: unknown[]) => void;
    fn(requireShim, module, module.exports, entryPath, dirname(entryPath));
  } catch (e) {
    const loc = mapper?.locate(e);
    diagnostics.push({ severity: "error", code: "load-error", message: `the build threw while loading: ${e instanceof Error ? e.message : String(e)}`, loc });
    return { ...empty, hash, files, mapper, diagnostics };
  }
  const exp = module.exports;
  const root = exp.default ?? exp.build;
  // esbuild names anonymous default exports "<file>_default"; show them as "Build" in component paths.
  if (typeof root === "function" && (!root.name || /(^|_)default$/.test(root.name)) && !(root as { displayName?: string }).displayName) {
    (root as { displayName?: string }).displayName = "Build";
  }
  if (root === undefined) {
    diagnostics.push({
      severity: "error",
      code: "no-default-export",
      message: `${source} has no default export`,
      fix: "export default function Build() { return <Box size={[5, 5, 5]} /> }",
    });
  }
  const options = (exp.options ?? {}) as BuildOptions;
  return { root, options, hash, files, mapper, diagnostics, source };
}
