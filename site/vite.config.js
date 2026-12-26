import { join } from "node:path";
import { defineConfig } from "vite";

const repo = join(import.meta.dirname, "..");
const shim = (name) => join(import.meta.dirname, "src/shims", `${name}.js`);

/** Lets Mortar's compiler run in the page: the few places it touches Node get browser versions. */
const mortarInBrowser = () => ({
  name: "mortar-in-browser",
  enforce: "pre",
  resolveId(id, from) {
    if (id === "node:fs") return shim("fs");
    if (id === "node:zlib") return shim("zlib");
    if (id === "./load.js" && /packages[\\/]compiler[\\/]dist/.test(from ?? "")) return shim("load");
  },
  // The registry finds its data next to its own file; in the page, src/shims/fs.js answers for any address.
  transform(code, id) {
    if (/packages[\\/]registry[\\/]dist[\\/]registry\.js$/.test(id)) return code.replace('new URL("../data/", import.meta.url)', 'new URL("https://mortar.invalid/data/")');
  },
});

export default defineConfig({
  base: "./", // works under /Mortar/ on GitHub Pages and at the root of a custom domain
  plugins: [mortarInBrowser()],
  // Warnings name components, so minifying must not rename them.
  worker: { format: "es", rolldownOptions: { output: { keepNames: true, codeSplitting: { groups: [{ name: "runtime", test: /rolldown[\\/]runtime/ }] } } }, plugins: () => [mortarInBrowser()] },
  // Listed up front, so the first edit in `pnpm dev` doesn't reload the page.
  optimizeDeps: { include: ["sucrase", "fflate"], exclude: ["@mortar-build/compiler", "@mortar-build/core", "@mortar-build/export", "@mortar-build/jsx", "@mortar-build/registry", "@mortar-build/kit-medieval"] },
  server: { fs: { allow: [repo] } },
  build: { chunkSizeWarningLimit: 900 },
});
