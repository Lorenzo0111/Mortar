import { compile } from "@mortar-build/compiler";
import * as core from "@mortar-build/core";
import { exportAs } from "@mortar-build/export";
import * as jsx from "@mortar-build/jsx";
import * as jsxDevRuntime from "@mortar-build/jsx/jsx-dev-runtime";
import * as jsxRuntime from "@mortar-build/jsx/jsx-runtime";
import * as medieval from "@mortar-build/kit-medieval";
import * as registry from "@mortar-build/registry";
import { transform } from "sucrase";
import { provide } from "./shims/fs.js";

const MODULES = {
  "@mortar-build/core": core, "@mortar-build/jsx": jsx, "@mortar-build/jsx/jsx-dev-runtime": jsxDevRuntime, "@mortar-build/jsx/jsx-runtime": jsxRuntime,
  "@mortar-build/kit-medieval": medieval, "@mortar-build/registry": registry,
};
const FILE = "build.tsx";
export { provide };

const problem = (message, loc, fix) => ({ ok: false, diagnostics: [{ severity: "error", code: "load-error", message, loc, fix }] });

/** Compiles a build's source the way `mortar build` does. */
export function compileSource(source) {
  let code;
  try {
    ({ code } = transform(source, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", jsxImportSource: "@mortar-build/jsx", production: false, filePath: FILE }));
  } catch (e) {
    return problem(e.message.replace(/^Error transforming [^:]+: /, "").replace(/ \(\d+:\d+\)$/, ""), e.loc && { file: FILE, line: e.loc.line, column: e.loc.column });
  }
  const module = { exports: {} };
  const load = (id) => {
    if (MODULES[id]) return MODULES[id];
    throw new Error(`"${id}" isn’t available on this page. You can import from @mortar-build/core and @mortar-build/kit-medieval.`);
  };
  try {
    new Function("require", "module", "exports", code)(load, module, module.exports);
  } catch (e) {
    return problem(e.message);
  }
  const { default: root, options = {} } = module.exports;
  if (root === undefined) return problem("build.tsx has no default export", undefined, "export default function Build() { return <Box size={[5, 5, 5]} />; }");
  try {
    return compile(root, { seed: options.seed, facing: options.facing, source: FILE, maxBlocks: 250_000 });
  } catch (e) {
    return problem(e.message);
  }
}

export const schem = (result) => exportAs(result.toStructure(), "schem");
export const stateName = (s) => registry.formatState(s).replace(/^minecraft:/, "");
