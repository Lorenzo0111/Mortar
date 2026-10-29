import { strFromU8, unzipSync } from "fflate";
import pngjs from "pngjs";
import type { BlockData } from "./derive.js";
import { strip } from "./server.js";

const { PNG } = pngjs;

/** Per block: [top colour, side colour, opacity 0–1]. Derived locally from the client jar; textures are never stored. */
export type ColorTable = Record<string, [string, string, number]>;

interface Face { texture: string; tintindex?: number }
interface Element { from: number[]; to: number[]; faces?: Record<string, Face> }
type TextureRef = string | { sprite: string; force_translucent?: boolean };
interface Model { parent?: string; textures?: Record<string, TextureRef>; elements?: Element[] }
type Variant = { model: string } | { model: string }[];
interface BlockState {
  variants?: Record<string, Variant>;
  multipart?: { when?: Record<string, unknown>; apply: Variant }[];
}

const TINTS: [RegExp, number][] = [
  [/^spruce_leaves$/, 0x619961],
  [/^birch_leaves$/, 0x80a755],
  [/^(water|bubble_column)$/, 0x3f76e4],
  [/^lily_pad$/, 0x208030],
  [/^redstone_wire$/, 0x9a0000],
  [/(grass|fern|sugar_cane)/, 0x91bd59],
  [/./, 0x77ab2f],
];

export interface ClientData {
  colors: ColorTable;
  fullCube: Set<string>;
  translucent: Set<string>;
}

export function analyzeClientJar(jar: Uint8Array, blocks: Record<string, BlockData>): ClientData {
  const files = unzipSync(jar, {
    filter: (f) =>
      f.name.startsWith("assets/minecraft/blockstates/") ||
      f.name.startsWith("assets/minecraft/models/block/") ||
      (f.name.startsWith("assets/minecraft/textures/block/") && f.name.endsWith(".png")),
  });
  const json = <T>(path: string): T | undefined => {
    const f = files[path];
    return f ? (JSON.parse(strFromU8(f)) as T) : undefined;
  };
  const modelCache = new Map<string, { textures: Record<string, string>; elements?: Element[] }>();
  const resolveModel = (ref: string, depth = 0): { textures: Record<string, string>; elements?: Element[] } => {
    const name = strip(ref).replace(/^block\//, "");
    const cached = modelCache.get(name);
    if (cached) return cached;
    const m = json<Model>(`assets/minecraft/models/block/${name}.json`) ?? {};
    const parent = m.parent && depth < 32 && !m.parent.startsWith("builtin/") ? resolveModel(m.parent, depth + 1) : { textures: {} };
    const own: Record<string, string> = {};
    for (const [k, v] of Object.entries(m.textures ?? {})) own[k] = typeof v === "string" ? v : v.sprite;
    const result = { textures: { ...parent.textures, ...own }, elements: m.elements ?? parent.elements };
    modelCache.set(name, result);
    return result;
  };
  const texCache = new Map<string, { rgb: [number, number, number]; opacity: number; cutout: boolean } | undefined>();
  const texture = (ref: string, textures: Record<string, string>) => {
    let t = ref;
    for (let i = 0; i < 16 && t.startsWith("#"); i++) t = textures[t.slice(1)] ?? "";
    if (!t || t.startsWith("#")) return undefined;
    const name = strip(t).replace(/^block\//, "");
    if (texCache.has(name)) return texCache.get(name);
    const data = files[`assets/minecraft/textures/block/${name}.png`];
    let result: { rgb: [number, number, number]; opacity: number; cutout: boolean } | undefined;
    if (data) {
      const png = PNG.sync.read(Buffer.from(data));
      const size = Math.min(png.width, png.height); // animated textures: first frame only
      let r = 0, g = 0, b = 0, a = 0, n = 0, partial = false;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < png.width; x++) {
          const i = (y * png.width + x) * 4;
          const alpha = png.data[i + 3]! / 255;
          n++;
          if (alpha < 1) partial = true;
          if (alpha === 0) continue;
          r += png.data[i]! * alpha; g += png.data[i + 1]! * alpha; b += png.data[i + 2]! * alpha; a += alpha;
        }
      }
      result = a > 0 ? { rgb: [r / a, g / a, b / a], opacity: a / n, cutout: partial } : undefined;
    }
    texCache.set(name, result);
    return result;
  };

  const colors: ColorTable = {};
  const fullCube = new Set<string>();
  const translucent = new Set<string>();
  for (const [id, block] of Object.entries(blocks)) {
    const state = json<BlockState>(`assets/minecraft/blockstates/${id}.json`);
    if (!state) continue;
    const models = pickModels(state, block.default);
    if (models.length === 0) continue;
    const resolved = models.map((m) => resolveModel(m));
    const main = resolved[0]!;
    const isCube = models.length === 1 && main.elements?.length === 1 &&
      main.elements[0]!.from.every((v) => v === 0) && main.elements[0]!.to.every((v) => v === 16);
    const faceOf = (dir: string): Face | undefined => {
      for (const m of resolved) for (const el of m.elements ?? []) if (el.faces?.[dir]) return el.faces[dir];
      return undefined;
    };
    const tint = (face: Face | undefined) => (face?.tintindex !== undefined ? TINTS.find(([re]) => re.test(id))![1] : undefined);
    const shade = (face: Face | undefined, fallbacks: string[]) => {
      const refs = [face?.texture, ...fallbacks.map((f) => `#${f}`)].filter((x): x is string => !!x);
      for (const ref of refs) {
        const tex = texture(ref, main.textures);
        if (!tex) continue;
        const t = tint(face) ?? (face ? undefined : id === "water" ? 0x3f76e4 : undefined);
        const rgb = t === undefined ? tex.rgb : tex.rgb.map((c, i) => (c * ((t >> (16 - 8 * i)) & 0xff)) / 255);
        return { hex: hex(rgb as [number, number, number]), tex };
      }
      return undefined;
    };
    const top = shade(faceOf("up"), ["top", "end", "all", "texture", "particle"]);
    const side = shade(faceOf("north") ?? faceOf("south"), ["side", "all", "texture", "particle"]) ?? top;
    if (!top || !side) continue;
    const opacity = Math.round(Math.min(top.tex.opacity, side.tex.opacity) * 100) / 100;
    colors[id] = [top.hex, side.hex, opacity];
    if (isCube) fullCube.add(id);
    if (isCube && (top.tex.cutout || side.tex.cutout)) translucent.add(id);
  }
  return { colors, fullCube, translucent };
}

function pickModels(state: BlockState, defaults: Record<string, string>): string[] {
  const first = (v: Variant) => (Array.isArray(v) ? v[0]!.model : v.model);
  if (state.variants) {
    for (const [key, v] of Object.entries(state.variants)) {
      if (key === "" || key.split(",").every((kv) => { const [k, val] = kv.split("="); return defaults[k!] === val; })) return [first(v)];
    }
    const any = Object.values(state.variants)[0];
    return any ? [first(any)] : [];
  }
  const out: string[] = [];
  for (const part of state.multipart ?? []) if (!part.when || matches(part.when, defaults)) out.push(first(part.apply));
  if (out.length === 0 && state.multipart?.[0]) out.push(first(state.multipart[0].apply));
  return out;
}

function matches(when: Record<string, unknown>, props: Record<string, string>): boolean {
  if (Array.isArray(when.OR)) return (when.OR as Record<string, unknown>[]).some((w) => matches(w, props));
  if (Array.isArray(when.AND)) return (when.AND as Record<string, unknown>[]).every((w) => matches(w, props));
  return Object.entries(when).every(([k, v]) => String(v).split("|").includes(props[k] ?? ""));
}

function hex(rgb: [number, number, number]): string {
  return "#" + rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0")).join("");
}
