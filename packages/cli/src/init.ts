import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const TEMPLATES: Record<string, string> = {
  cottage: `import { Door, Floor, Lighting, Roof, Theme, themes, Walls, Window } from "@mortar-build/core";

/** A small cottage. Run \`mortar preview\` to see it, \`mortar build\` to get a .schem. */
export default function Cottage() {
  return (
    <Theme value={themes.medieval}>
      <Floor size={[9, 7]} />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="spruce_planks" frame>
        <Door side="front" />
        <Window side="front" count={2} shutters />
        <Window side="left" />
        <Window side="right" />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" fill="spruce_planks" />
      <Lighting from={[2, 4, 2]} to={[6, 4, 4]} spacing={4} hanging />
    </Theme>
  );
}
`,
  empty: `import { Box } from "@mortar-build/core";

export default function Build() {
  return <Box from={[0, 0, 0]} to={[6, 3, 6]} material="stone_bricks" hollow />;
}
`,
};

export const TEMPLATE_NAMES = Object.keys(TEMPLATES);

export function init(dir: string, template = "cottage"): string[] {
  const source = TEMPLATES[template];
  if (!source) throw new Error(`unknown template "${template}". Available: ${TEMPLATE_NAMES.join(", ")}`);
  const root = resolve(dir);
  mkdirSync(root, { recursive: true });
  const files: Record<string, string> = {
    "build.tsx": source,
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        target: "ES2022", module: "ESNext", moduleResolution: "Bundler", jsx: "react-jsx", jsxImportSource: "@mortar-build/jsx",
        strict: true, noEmit: true, skipLibCheck: true,
      },
      include: ["**/*.tsx", "**/*.ts"],
    }, null, 2) + "\n",
    "package.json": JSON.stringify({
      name: basename(root).toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "mortar-build",
      private: true,
      type: "module",
      scripts: { build: "mortar build", watch: "mortar watch", preview: "mortar preview" },
      dependencies: { "@mortar-build/core": "^0.1.0", "@mortar-build/jsx": "^0.1.0" },
      devDependencies: { "@mortar-build/cli": "^0.1.0" },
    }, null, 2) + "\n",
    "mortar.config.json": JSON.stringify({ entry: "build.tsx", out: "out", anchor: "center-bottom" }, null, 2) + "\n",
    ".gitignore": "node_modules/\nout/\n",
  };
  const written: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    const path = join(root, name);
    if (existsSync(path)) continue;
    writeFileSync(path, content);
    written.push(name);
  }
  return written;
}
