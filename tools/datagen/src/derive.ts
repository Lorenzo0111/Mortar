import type { ReportBlock } from "./server.js";

/** How a block state property changes under rotation and mirroring. */
export type OrientationRule =
  | "direction" //  every value is a direction word (facing, vertical_direction…)
  | "axis" //       x / y / z
  | "rotation16" // 0–15 (signs, banners, skulls)
  | "side" //       the property *name* is a horizontal direction (fence north=true…)
  | "words" //      values combine direction words with other tokens (rail shape, jigsaw orientation)
  | "hand"; //      values contain left/right (door hinge, chest type, stair shape): swapped by mirroring

export interface BlockData {
  props: Record<string, string[]>;
  default: Record<string, string>;
}

export interface Traits {
  fullCube: string[];
  translucent: string[];
  gravity: string[];
  support: string[];
  doubleHalf: string[];
  bed: string[];
  stairs: string[];
  slabs: string[];
  fences: string[];
  woodenFences: string[];
  fenceGates: string[];
  walls: string[];
  panes: string[];
  doors: string[];
  trapdoors: string[];
  leaves: string[];
  logs: string[];
  liquids: string[];
  air: string[];
}

const HORIZONTAL = new Set(["north", "east", "south", "west"]);
const DIRECTIONS = new Set(["north", "east", "south", "west", "up", "down"]);

export function toBlockData(blocks: Record<string, ReportBlock>): Record<string, BlockData> {
  const out: Record<string, BlockData> = {};
  for (const id of Object.keys(blocks).sort()) {
    const b = blocks[id]!;
    const def = b.states.find((s) => s.default) ?? b.states[0]!;
    out[id] = { props: b.properties ?? {}, default: def.properties ?? {} };
  }
  return out;
}

export function classifyProperty(name: string, values: string[]): OrientationRule | undefined {
  if (values.length > 0 && values.every((v) => DIRECTIONS.has(v))) {
    return values.some((v) => HORIZONTAL.has(v)) ? "direction" : undefined;
  }
  if (name === "axis" && values.every((v) => v === "x" || v === "y" || v === "z")) return "axis";
  if (name === "rotation" && values.length === 16 && values.every((v, i) => v === String(i))) return "rotation16";
  if (HORIZONTAL.has(name)) return "side";
  if (name === "up" || name === "down") return undefined;
  const tokens = values.flatMap((v) => v.split("_"));
  if (tokens.some((t) => HORIZONTAL.has(t))) return "words";
  if (tokens.some((t) => t === "left" || t === "right")) return "hand";
  return undefined;
}

/** Looks like it carries orientation but no rule applies: a human should look at it. */
function looksOriented(name: string, values: string[]): boolean {
  const words = [...name.split("_"), ...values.flatMap((v) => v.split("_"))];
  return words.some((w) => HORIZONTAL.has(w) || w === "left" || w === "right" || w === "clockwise" || w === "counterclockwise");
}

export function deriveOrientation(blocks: Record<string, BlockData>): {
  rules: Record<string, Record<string, OrientationRule>>;
  unknown: { block: string; property: string; values: string[] }[];
} {
  const rules: Record<string, Record<string, OrientationRule>> = {};
  const unknown: { block: string; property: string; values: string[] }[] = [];
  for (const [id, b] of Object.entries(blocks)) {
    for (const [prop, values] of Object.entries(b.props)) {
      const rule = classifyProperty(prop, values);
      if (rule) (rules[id] ??= {})[prop] = rule;
      else if (looksOriented(prop, values)) unknown.push({ block: id, property: prop, values });
    }
  }
  return { rules, unknown };
}

// Longest suffixes first so "oak_wall_sign" is a wall_sign and not a sign of "oak_wall".
const PARTS = [
  "wall_hanging_sign", "hanging_sign", "wall_sign", "sign",
  "stained_glass_pane", "stained_glass", "glazed_terracotta", "concrete_powder", "concrete", "terracotta",
  "wall_banner", "banner", "shulker_box", "candle", "wool", "carpet", "bed",
  "pressure_plate", "fence_gate", "trapdoor", "door", "button", "stairs", "slab", "wall", "fence",
  "planks", "log", "wood", "stem", "hyphae", "leaves", "sapling", "shelf",
].sort((a, b) => b.length - a.length);

/** Parts whose membership is double-checked against a block tag, when that tag exists. */
const PART_TAGS: Record<string, string> = {
  stairs: "stairs", slab: "slabs", wall: "walls", fence: "fences", fence_gate: "fence_gates", door: "doors",
  trapdoor: "trapdoors", button: "buttons", leaves: "leaves", log: "logs", sapling: "saplings",
};

export type Family = Record<string, string>;

export function deriveFamilies(blocks: Record<string, BlockData>, tags: Record<string, string[]>, fullCube: Set<string>): Record<string, Family> {
  const tagSets = new Map<string, Set<string>>();
  const inTag = (tag: string, id: string) => {
    const values = tags[tag];
    if (!values) return true;
    let s = tagSets.get(tag);
    if (!s) tagSets.set(tag, (s = new Set(values)));
    return s.has(id);
  };
  const families: Record<string, Family> = {};
  for (const id of Object.keys(blocks)) {
    for (const part of PARTS) {
      if (!id.endsWith(`_${part}`)) continue;
      let base = id.slice(0, -part.length - 1);
      let name = part;
      if (PART_TAGS[part] && !inTag(PART_TAGS[part]!, id)) break;
      if ((part === "stem" || part === "hyphae") && !blocks[`${base}_planks`]) break;
      if (part === "stem") name = "log";
      if (part === "hyphae") name = "wood";
      if (base.startsWith("stripped_")) {
        base = base.slice("stripped_".length);
        name = `stripped_${name}`;
      }
      (families[base] ??= {})[name] = id;
      break;
    }
  }
  for (const [base, fam] of Object.entries(families)) {
    for (const cand of [`${base}_planks`, `${base}s`, base, `${base}_block`]) {
      if (blocks[cand] && (fullCube.size === 0 || fullCube.has(cand))) {
        fam.full = cand;
        break;
      }
    }
    if (Object.keys(fam).length < 2 && !fam.full) delete families[base];
  }
  return Object.fromEntries(Object.entries(families).sort(([a], [b]) => a.localeCompare(b)));
}

const GRAVITY = /(^|_)(sand|gravel|concrete_powder|anvil)$|^dragon_egg$|^scaffolding$|^pointed_dripstone$/;
const SUPPORT_NAMES = /torch|^ladder$|^lever$|carpet|tripwire|redstone_wire|^repeater$|^comparator$|sapling|^short_grass$|^tall_grass$|fern$|^dead_bush$|^lily_pad$|_mushroom$|_fungus$|_roots$|^sugar_cane$|_coral(_fan)?$|^snow$/;
const SUPPORT_TAGS = ["doors", "buttons", "pressure_plates", "rails", "saplings", "flowers", "small_flowers", "crops", "wool_carpets", "all_signs", "banners", "candles"];

export function deriveTraits(blocks: Record<string, BlockData>, tags: Record<string, string[]>, model: { fullCube: Set<string>; translucent: Set<string> }): Traits {
  const ids = Object.keys(blocks);
  const tag = (t: string) => new Set(tags[t] ?? []);
  const supportTagged = new Set(SUPPORT_TAGS.flatMap((t) => tags[t] ?? []));
  const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort();
  const fences = tag("fences");
  const walls = tag("walls");
  return {
    fullCube: sorted(model.fullCube),
    translucent: sorted(model.translucent),
    gravity: sorted(ids.filter((id) => GRAVITY.test(id))),
    support: sorted(ids.filter((id) => supportTagged.has(id) || SUPPORT_NAMES.test(id))),
    doubleHalf: sorted(ids.filter((id) => { const v = blocks[id]!.props.half; return !!v && v.length === 2 && v.includes("upper") && v.includes("lower"); })),
    bed: sorted(ids.filter((id) => { const v = blocks[id]!.props.part; return !!v && v.includes("head") && v.includes("foot"); })),
    stairs: sorted(tag("stairs")),
    slabs: sorted(tag("slabs")),
    fences: sorted(fences),
    woodenFences: sorted(tag("wooden_fences")),
    fenceGates: sorted(tag("fence_gates")),
    walls: sorted(walls),
    panes: sorted(ids.filter((id) => /(_pane|_bars)$/.test(id) && !!blocks[id]!.props.north && !fences.has(id) && !walls.has(id))),
    doors: sorted(tag("doors")),
    trapdoors: sorted(tag("trapdoors")),
    leaves: sorted(tag("leaves")),
    logs: sorted(tag("logs")),
    liquids: sorted(ids.filter((id) => id === "water" || id === "lava")),
    air: sorted(ids.filter((id) => /(^|_)air$/.test(id))),
  };
}
