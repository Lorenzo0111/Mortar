#!/usr/bin/env node
/**
 * Generates the primitive reference from the TypeScript types and doc comments of @mortar-build/core
 * (and the kits), so it can't drift from the code:
 *   packages/core/reference.json   read by `mortar docs` and the MCP server
 *   packages/core/reference.md, docs/reference.md
 *   llms.txt, llms-full.txt
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import ts from "typescript";

const root = (() => {
  let dir = process.cwd();
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    if (dirname(dir) === dir) throw new Error("run inside the Mortar repository");
    dir = dirname(dir);
  }
  return dir;
})();

interface Prop {
  name: string;
  type: string;
  optional: boolean;
  doc: string;
}

interface Entry {
  name: string;
  group: string;
  kind: "component" | "function";
  summary: string;
  description: string;
  props: Prop[];
  signature?: string;
  examples: string[];
}

const GROUPS: Record<string, string> = {
  "geometry.ts": "Geometry",
  "walls.ts": "Parts",
  "roof.ts": "Parts",
  "misc.ts": "Parts",
  "theme.ts": "Themes",
  "material.ts": "Materials",
};
const TRANSFORMS = new Set(["Group", "Translate", "Rotate", "Mirror", "Union", "Subtract", "Intersect"]);
const MATERIAL_FUNCTIONS = new Set(["pattern", "gradient", "checker", "fam", "block"]);
const ORDER = ["Geometry", "Transforms", "Layout", "Parts", "Themes", "Materials", "kit-medieval"];

function jsDoc(node: ts.Node): { text: string; examples: string[] } {
  const docs = ts.getJSDocCommentsAndTags(node).filter(ts.isJSDoc);
  const doc = docs[docs.length - 1];
  if (!doc) return { text: "", examples: [] };
  const text = typeof doc.comment === "string" ? doc.comment : ts.getTextOfJSDocComment(doc.comment) ?? "";
  const examples = (doc.tags ?? [])
    .filter((t) => t.tagName.text === "example")
    .map((t) => (typeof t.comment === "string" ? t.comment : ts.getTextOfJSDocComment(t.comment) ?? "").trim());
  return { text: text.trim(), examples };
}

function propsOf(checker: ts.TypeChecker, type: ts.Type): Prop[] {
  return checker.getPropertiesOfType(type).map((sym) => {
    const decl = sym.valueDeclaration ?? sym.declarations?.[0];
    let typeText = decl && ts.isPropertySignature(decl) && decl.type ? decl.type.getText().replace(/\s+/g, " ") : checker.typeToString(checker.getTypeOfSymbol(sym));
    // Expand aliases of literal unions (RoofType → "gable" | "hip" | …) so the reference shows valid values.
    const resolved = checker.getNonNullableType(checker.getTypeOfSymbol(sym));
    if (/^[A-Z]\w*$/.test(typeText) && resolved.isUnion() && resolved.types.every((t) => t.isStringLiteral())) {
      typeText = resolved.types.map((t) => JSON.stringify((t as ts.StringLiteralType).value)).join(" | ");
    }
    return {
      name: sym.name,
      type: typeText,
      optional: (sym.flags & ts.SymbolFlags.Optional) !== 0,
      doc: ts.displayPartsToString(sym.getDocumentationComment(checker)).replace(/\s+/g, " ").trim(),
    };
  });
}

function collect(entryFile: string, group: (file: string, name: string) => string | undefined): Entry[] {
  const program = ts.createProgram([entryFile], {
    jsx: ts.JsxEmit.ReactJSX, jsxImportSource: "@mortar-build/jsx", module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext, target: ts.ScriptTarget.ES2023, strict: true, skipLibCheck: true,
    customConditions: ["mortar-src"],
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entryFile)!;
  const moduleSymbol = checker.getSymbolAtLocation(source)!;
  const entries: Entry[] = [];
  for (let sym of checker.getExportsOfModule(moduleSymbol)) {
    if (sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
    const decl = sym.valueDeclaration;
    if (!decl) continue;
    const file = basename(decl.getSourceFile().fileName);
    const g = group(file, sym.name);
    if (!g) continue;
    if (ts.isVariableDeclaration(decl) && decl.initializer && ts.isCallExpression(decl.initializer)) {
      const call = decl.initializer;
      if (call.expression.getText() !== "defineHost" || !call.typeArguments?.[0]) continue;
      const { text, examples } = jsDoc(decl.parent.parent);
      entries.push(entry(sym.name, g, "component", text, examples, propsOf(checker, checker.getTypeFromTypeNode(call.typeArguments[0]))));
    } else if (ts.isFunctionDeclaration(decl)) {
      const { text, examples } = jsDoc(decl);
      const isComponent = /^[A-Z]/.test(sym.name);
      const param = decl.parameters[0];
      if (isComponent) {
        const props = param ? propsOf(checker, checker.getTypeAtLocation(param)) : [];
        entries.push(entry(sym.name, g, "component", text, examples, props));
      } else if (MATERIAL_FUNCTIONS.has(sym.name)) {
        const sig = checker.getSignatureFromDeclaration(decl);
        const signature = `${sym.name}(${decl.parameters.map((p) => p.getText().replace(/\s+/g, " ")).join(", ")})${sig ? `: ${checker.typeToString(sig.getReturnType())}` : ""}`;
        entries.push({ ...entry(sym.name, g, "function", text, examples, []), signature });
      }
    }
  }
  return entries;
}

function entry(name: string, group: string, kind: Entry["kind"], text: string, examples: string[], props: Prop[]): Entry {
  const summary = text.split(/(?<=\.)\s/)[0] ?? "";
  return { name, group, kind, summary, description: text, props: props.filter((p) => p.name !== "key"), examples };
}

function defaultOf(doc: string): string {
  const m = /\bDefault:?\s+(.+?)(?:\.(?:\s|$)|;|$)/i.exec(doc) ?? /\(default:? ([^)]+)\)/i.exec(doc) ?? /\(([^)]*), the default\)/i.exec(doc);
  return m ? m[1]!.replace(/^:\s*/, "") : "";
}

function markdown(e: Entry): string {
  const title = e.kind === "component" ? `### <${e.name}>` : `### ${e.name}()`;
  const lines = [title, "", e.description, ""];
  if (e.signature) lines.push("```ts", e.signature, "```", "");
  if (e.props.length) {
    lines.push("| Prop | Type | Default | Description |", "|---|---|---|---|");
    for (const p of e.props) {
      const name = p.optional ? p.name : `**${p.name}**`;
      const type = "`" + p.type.replace(/\|/g, "\\|") + "`";
      lines.push(`| ${name} | ${type} | ${defaultOf(p.doc).replace(/\|/g, "\\|")} | ${p.doc.replace(/\|/g, "\\|")} |`);
    }
    lines.push("");
  }
  for (const ex of e.examples) lines.push("```tsx", ex, "```", "");
  return lines.join("\n");
}

const INTRO = `# Mortar primitive reference

Mortar is JSX for Minecraft builds: you describe a structure as code and the compiler turns it into a
\`.schem\` file for WorldEdit/FAWE/Axiom (or .nbt, .litematic, .mcfunction) plus preview images.

A build is a \`.tsx\` file whose default export is a component:

\`\`\`tsx
import { Door, Floor, Roof, Walls, Window } from "@mortar-build/core";

export default function Cottage() {
  return (
    <>
      <Floor size={[9, 7]} material="cobblestone" />
      <Walls at={[0, 1, 0]} size={[9, 7]} height={4} material="spruce_planks">
        <Door side="front" />
        <Window side="left" count={2} />
      </Walls>
      <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" />
    </>
  );
}
\`\`\`

## Conventions

- **Axes** match Minecraft: +X = east, +Y = up, +Z = south. The build's **front faces south**.
- **Sides**: \`front\` = south, \`back\` = north, \`left\` = west, \`right\` = east (left/right as seen looking at the front). Cardinal names work too.
- **Ranges are inclusive**: \`from={[0,0,0]} to={[6,3,8]}\` is 7×4×9, like \`/fill\`. **Sizes are counts**: \`size={[7, 9]}\`.
- **Positions** are relative to the parent; \`<Group at>\`/\`<Translate by>\` move everything inside.
- **Overlaps**: later siblings win. Separate components that overlap get a warning.
- **Materials** are a block ID with optional states (\`"oak_stairs[facing=east]"\`), a family part
  (\`{ family: "spruce", part: "stairs" }\`), \`pattern()\`/\`gradient()\`, or a function of the position.
  Primitives that need several shapes (roofs, stairs, doors, fences) take a **family name** like \`"spruce"\`, \`"dark_oak"\`, \`"stone_brick"\`.
- **Themes** give primitives their default materials: \`<Theme value={themes.medieval}>\`. Roles: wall, trim, roof, floor, accent, glass, wood, foundation, light.
- Block states are rotated and mirrored with \`<Rotate>\`/\`<Mirror>\`. Stair corners, fence/pane/wall connections and door/bed halves are fixed automatically.
- Use \`mortar blocks search <words>\` (or the \`mortar_blocks\` MCP tool) to find block IDs.
`;

function main() {
  const coreEntries = collect(join(root, "packages/core/src/index.ts"), (file, name) => {
    if (file === "structure.ts") return TRANSFORMS.has(name) ? "Transforms" : "Layout";
    if (file === "material.ts") return MATERIAL_FUNCTIONS.has(name) ? "Materials" : undefined;
    if (file === "theme.ts") return name === "Theme" ? "Themes" : undefined;
    return GROUPS[file];
  });
  const kitEntries = collect(join(root, "kits/medieval/src/index.tsx"), (file) => (file === "index.tsx" ? "kit-medieval" : undefined));
  const entries = [...coreEntries, ...kitEntries].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));

  const examplesDir = join(root, "examples");
  const examples = readdirSync(examplesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(examplesDir, d.name, "build.tsx")))
    .map((d) => {
      const source = readFileSync(join(examplesDir, d.name, "build.tsx"), "utf8");
      const m = /\/\*\*\s*([\s\S]*?)\*\/\s*export default/.exec(source);
      return { name: d.name, description: m ? m[1]!.replace(/^\s*\* ?/gm, "").trim() : "", source };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const sections: string[] = [INTRO];
  for (const g of ORDER) {
    const inGroup = entries.filter((e) => e.group === g);
    if (!inGroup.length) continue;
    sections.push(`## ${g === "kit-medieval" ? "Kit: @mortar-build/kit-medieval" : g}\n`);
    for (const e of inGroup) sections.push(markdown(e));
  }
  const full = sections.join("\n");
  const json = {
    intro: INTRO,
    entries: entries.map((e) => ({ name: e.name, group: e.group, summary: e.summary, markdown: markdown(e), props: e.props })),
    examples,
  };
  writeFileSync(join(root, "packages/core/reference.json"), JSON.stringify(json, null, 1) + "\n");
  writeFileSync(join(root, "packages/core/reference.md"), full);
  writeFileSync(join(root, "docs/reference.md"), full);

  const style = existsSync(join(root, "docs/style-guide.md")) ? readFileSync(join(root, "docs/style-guide.md"), "utf8") : "";
  const llms = [
    "# Mortar",
    "",
    "> JSX for Minecraft builds. Describe a structure as TSX; Mortar compiles it to a .schem file you paste with WorldEdit, plus preview images and diagnostics. Designed for AI agents first.",
    "",
    "Workflow: write build.tsx → `mortar build` (or the mortar_compile MCP tool) → fix diagnostics → `mortar preview` → `//schem load` + `//paste` in game.",
    "",
    "## Docs",
    "",
    "- [Full reference for LLMs](llms-full.txt): every primitive with props, types, defaults and an example",
    "- [Primitive reference](docs/reference.md)",
    "- [Style guide](docs/style-guide.md)",
    "- [Output format](docs/format.md)",
    "",
    "## Primitives",
    "",
    ...ORDER.flatMap((g) => {
      const inGroup = entries.filter((e) => e.group === g);
      return inGroup.length ? [`### ${g}`, ...inGroup.map((e) => `- ${e.kind === "component" ? `<${e.name}>` : `${e.name}()`}: ${e.summary}`), ""] : [];
    }),
  ].join("\n");
  writeFileSync(join(root, "llms.txt"), llms);
  const exampleText = examples.map((e) => `### Example: ${e.name}\n\n${e.description}\n\n\`\`\`tsx\n${e.source}\`\`\`\n`).join("\n");
  writeFileSync(join(root, "llms-full.txt"), [full, style, "## Examples\n", exampleText].filter(Boolean).join("\n"));
  // The agent skill bundles the same generated docs so it always matches the code.
  const skillRefs = join(root, "skills/mortar/references");
  if (existsSync(join(root, "skills/mortar"))) {
    mkdirSync(skillRefs, { recursive: true });
    writeFileSync(join(skillRefs, "reference.md"), full);
    if (style) writeFileSync(join(skillRefs, "style-guide.md"), style);
    writeFileSync(join(skillRefs, "examples.md"), `# Example builds\n\n${exampleText}`);
  }
  console.log(`docgen: ${entries.length} entries, ${examples.length} examples → packages/core/reference.json, docs/reference.md, llms.txt, llms-full.txt`);
}

main();
