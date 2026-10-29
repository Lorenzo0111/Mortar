import { createContext, createElement, useContext, type MortarNode } from "@mortar-build/jsx";
import { pattern, type Material } from "./material.js";

/**
 * Semantic material roles. Primitives read their role from the theme when no material is given,
 * so a whole build can be restyled by swapping the theme.
 */
export interface ThemeValue {
  /** Main wall material. */
  wall: Material;
  /** Corners, frames and beams (logs work well). */
  trim: Material;
  /** Roof material family, e.g. "dark_oak" or "stone_brick" (needs stairs and slabs). */
  roof: string;
  floor: Material;
  /** Details: pillars, window sills. */
  accent: Material;
  /** Window fill. Glass panes connect automatically. */
  glass: Material;
  /** Wood family for doors, fences, trapdoors, e.g. "spruce". */
  wood: string;
  /** Foundations and plinths. */
  foundation: Material;
  /** Light source used by <Lighting>. */
  light: Material;
}

export const themes = {
  /** Oak and cobblestone: the vanilla starter look. */
  plain: {
    wall: "oak_planks",
    trim: "oak_log",
    roof: "oak",
    floor: "oak_planks",
    accent: "stripped_oak_log",
    glass: "glass_pane",
    wood: "oak",
    foundation: "cobblestone",
    light: "lantern",
  },
  /** Stone bricks, spruce and dark oak. */
  medieval: {
    wall: pattern({ stone_bricks: 6, cracked_stone_bricks: 2, mossy_stone_bricks: 1, cobblestone: 1 }),
    trim: "spruce_log",
    roof: "dark_oak",
    floor: "spruce_planks",
    accent: "stripped_spruce_log",
    glass: "glass_pane",
    wood: "spruce",
    foundation: pattern({ cobblestone: 3, mossy_cobblestone: 1, andesite: 1 }),
    light: "lantern",
  },
  /** Spruce walls on a stone base. */
  nordic: {
    wall: "spruce_planks",
    trim: "stripped_spruce_log",
    roof: "spruce",
    floor: "spruce_planks",
    accent: "dark_oak_planks",
    glass: "glass_pane",
    wood: "spruce",
    foundation: pattern({ stone_bricks: 3, cobblestone: 2, andesite: 1 }),
    light: "lantern",
  },
  /** Sandstone and acacia. */
  desert: {
    wall: pattern({ smooth_sandstone: 5, sandstone: 3, cut_sandstone: 1 }),
    trim: "chiseled_sandstone",
    roof: "smooth_sandstone",
    floor: "cut_sandstone",
    accent: "acacia_planks",
    glass: "glass_pane",
    wood: "acacia",
    foundation: "sandstone",
    light: "lantern",
  },
  /** Concrete, quartz and glass. */
  modern: {
    wall: "white_concrete",
    trim: "light_gray_concrete",
    roof: "polished_andesite",
    floor: "smooth_quartz",
    accent: "gray_concrete",
    glass: "glass_pane",
    wood: "birch",
    foundation: "polished_andesite",
    light: "sea_lantern",
  },
} satisfies Record<string, ThemeValue>;

export const ThemeContext = createContext<ThemeValue>(themes.plain, "Theme", { key: "mortar.context.theme" });

/** Provides material roles to everything inside it. Partial themes inherit the rest from the enclosing theme. */
export function Theme(props: { value: Partial<ThemeValue>; children?: MortarNode }): MortarNode {
  const parent = useContext(ThemeContext);
  return createElement(ThemeContext.Provider, { value: { ...parent, ...props.value }, children: props.children });
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}
