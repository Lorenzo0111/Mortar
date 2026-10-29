import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Tests import workspace packages from source. Aliases (not export conditions) are used so that modules
// Node loads by itself at runtime — kits imported by example builds — still come from their dist builds.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@mortar-build\/jsx\/(jsx-runtime|jsx-dev-runtime)$/, replacement: src("packages/jsx/src/$1.ts") },
      { find: /^@mortar-build\/(registry|jsx|core|compiler|export|preview|viewer|cli|mcp)$/, replacement: src("packages/$1/src/index.ts") },
    ],
  },
  oxc: { jsx: { runtime: "automatic", importSource: "@mortar-build/jsx" } },
  test: {
    include: ["packages/*/test/**/*.test.{ts,tsx}", "kits/*/test/**/*.test.{ts,tsx}", "tools/*/test/**/*.test.ts", "examples/*.test.ts"],
    testTimeout: 30_000,
  },
});
