import { createRequire } from "node:module";
import { suggest } from "@mortar-build/registry";

export interface ReferenceEntry {
  name: string;
  group: string;
  summary: string;
  markdown: string;
}

export interface Reference {
  intro: string;
  entries: ReferenceEntry[];
  /** Example builds (source included), from examples/. */
  examples?: { name: string; description: string; source: string }[];
}

let cached: Reference | undefined;

/** The primitive reference generated from core's types and doc comments (tools/docgen). */
export function loadReference(): Reference {
  if (!cached) {
    try {
      cached = createRequire(import.meta.url)("@mortar-build/core/reference.json") as Reference;
    } catch {
      cached = { intro: "Reference not generated yet: run `pnpm run docs` in the Mortar repository.\n", entries: [] };
    }
  }
  return cached;
}

/** The whole reference, or one entry (case-insensitive), as Markdown. */
export function reference(topic?: string): string {
  const ref = loadReference();
  if (!topic) return [ref.intro, ...ref.entries.map((e) => e.markdown)].join("\n");
  const t = topic.replace(/^<|\/?>$/g, "").toLowerCase();
  const hit = ref.entries.find((e) => e.name.toLowerCase() === t);
  if (hit) return hit.markdown;
  const group = ref.entries.filter((e) => e.group.toLowerCase() === t);
  if (group.length) return group.map((e) => e.markdown).join("\n");
  const near = suggest(t, ref.entries.map((e) => e.name.toLowerCase()), 3);
  const index = ref.entries.map((e) => `- ${e.name}: ${e.summary}`).join("\n");
  return `No reference entry "${topic}".${near.length ? ` Did you mean ${near.join(", ")}?` : ""}\n\n${index}\n`;
}
