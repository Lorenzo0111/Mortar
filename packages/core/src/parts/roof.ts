import type { Horizontal } from "@mortar-build/registry";
import { defineHost, translate, type HostApi, type Vec2, type Vec3 } from "../host.js";
import type { Material, PartMap } from "../material.js";
import { ThemeContext } from "../theme.js";

export const ROOF_TYPES = ["gable", "hip", "flat", "shed", "pyramid", "dome"] as const;
export type RoofType = (typeof ROOF_TYPES)[number];

export interface RoofProps {
  /**
   * Position of the footprint's minimum corner, at the height of the first roof row.
   * Put it at the top of the walls: walls of height 4 starting at y=1 → at={[0, 5, 0]}.
   */
  at?: Vec3;
  /** Footprint the roof covers [width (x), depth (z)], usually the walls' size. Overhang is added around it. */
  size: Vec2;
  /** Roof shape. Pyramid is a hip roof on a square; dome is a hemisphere of the family's full block. */
  type: RoofType;
  /** A material family with stairs and slabs ("dark_oak", "stone_brick"), or explicit parts. Default: the theme's roof. */
  material?: string | PartMap;
  /** Blocks the roof extends past the footprint. Default 1. */
  overhang?: number;
  /** Rise per block: 0.5 (slabs), 1 (stairs) or 2 (steep). Default 1. */
  pitch?: 0.5 | 1 | 2;
  /** Direction the ridge runs, for gable and shed roofs. Default: along the longer side. */
  axis?: "x" | "z";
  /** Fills the triangular gable ends (gable and shed roofs). Default: the theme's wall; false for none. */
  fill?: Material | false;
  /** Ridge of a gable with an odd span: "slab" or "full". Default "slab". */
  ridge?: "slab" | "full";
}

interface Parts {
  stairs: string;
  slab: string;
  full: string;
}

function roofParts(api: HostApi, material: string | PartMap): Parts | undefined {
  const get = (part: "stairs" | "slab" | "full") => api.part(material as Material, part);
  const parts = { stairs: get("stairs"), slab: get("slab"), full: get("full") };
  const missing = Object.entries(parts).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length > 0) {
    api.error(
      `roof material ${JSON.stringify(material)} has no ${missing.join(" or ")}. Use a family with stairs and slabs, e.g. "spruce", "dark_oak", "stone_brick", "deepslate_tile".`,
      `material="dark_oak"`,
    );
    return undefined;
  }
  return parts as Parts;
}

/** Height of roof row `i` (0 = the eave row) and what to place there. */
function level(i: number, overhang: number, pitch: number): { y: number; under?: boolean; slab?: "bottom" | "top" } {
  const h = i - overhang;
  if (pitch === 0.5) return { y: Math.floor(h / 2), slab: ((h % 2) + 2) % 2 === 0 ? "bottom" : "top" };
  if (pitch === 2) return { y: 2 * h + 1, under: h >= 0 };
  return { y: h };
}

/**
 * A roof over a rectangular footprint. Stairs get the right facing and half; corners are shaped
 * automatically (inner and outer corners); odd spans get a slab ridge.
 * @example <Roof at={[0, 5, 0]} size={[9, 7]} type="gable" material="dark_oak" overhang={1} />
 */
export const Roof = defineHost<RoofProps>("Roof", (p, api) => {
  if (!api.oneOf("type", p.type, ROOF_TYPES)) return;
  const pitch = p.pitch ?? 1;
  if (!api.oneOf("pitch", String(pitch), ["0.5", "1", "2"] as const)) return;
  const theme = api.context(ThemeContext);
  const parts = roofParts(api, p.material ?? theme.roof);
  if (!parts) return;
  const [w, d] = p.size;
  if (w < 1 || d < 1) return api.error(`size must be at least [1, 1], got [${w}, ${d}]`);
  const o = p.overhang ?? 1;
  const at = p.at ?? [0, 0, 0];
  const fill = p.fill === false ? undefined : p.fill ?? theme.wall;
  const axis = p.axis ?? (w >= d ? "x" : "z");
  if (!api.oneOf("axis", axis, ["x", "z"] as const)) return;

  api.transformed(translate(at[0], at[1], at[2]), () => {
    // Work in (u, v): u runs along the ridge, v across it. Map back to (x, z) here.
    const swap = axis === "z";
    const [lu, lv] = swap ? [d, w] : [w, d];
    const toXZ = (u: number, v: number): [number, number] => (swap ? [v, u] : [u, v]);
    const vPlus: Horizontal = swap ? "east" : "south";
    const vMinus: Horizontal = swap ? "west" : "north";
    const uPlus: Horizontal = swap ? "south" : "east";
    const uMinus: Horizontal = swap ? "north" : "west";

    const stair = (u: number, v: number, i: number, facing: Horizontal) => {
      const [x, z] = toXZ(u, v);
      const lev = level(i, o, pitch);
      if (lev.slab) return api.set(x, lev.y, z, parts.slab, { type: lev.slab });
      api.set(x, lev.y, z, parts.stairs, { facing, half: "bottom" });
      if (lev.under) api.set(x, lev.y - 1, z, parts.full);
    };
    const cap = (u: number, v: number, i: number) => {
      const [x, z] = toXZ(u, v);
      const lev = level(i, o, pitch);
      if (lev.slab) return api.set(x, lev.y, z, parts.slab, { type: lev.slab });
      if (p.ridge === "full") api.set(x, lev.y, z, parts.full);
      else api.set(x, lev.y, z, parts.slab, { type: "bottom" });
      if (lev.under) api.set(x, lev.y - 1, z, parts.full);
    };
    /** Fills a wall plane under the roof, from y=0 up to just below roof row `i`. */
    const fillUnder = (u: number, v: number, i: number) => {
      if (!fill) return;
      const [x, z] = toXZ(u, v);
      const lev = level(i, o, pitch);
      const top = lev.y - (lev.under ? 2 : 1) + (lev.slab === "top" ? 1 : 0);
      for (let y = 0; y <= top; y++) api.set(x, y, z, fill);
    };

    switch (p.type) {
      case "gable": {
        const span = lv + 2 * o;
        for (let i = 0; i * 2 < span; i++) {
          const vLow = -o + i;
          const vHigh = lv - 1 + o - i;
          for (let u = -o; u < lu + o; u++) {
            if (vLow === vHigh) cap(u, vLow, i);
            else {
              stair(u, vLow, i, vPlus);
              stair(u, vHigh, i, vMinus);
            }
          }
          for (const u of [0, lu - 1]) {
            if (vLow >= 0 && vLow < lv) fillUnder(u, vLow, i);
            if (vHigh !== vLow && vHigh >= 0 && vHigh < lv) fillUnder(u, vHigh, i);
          }
        }
        break;
      }
      case "shed": {
        // Rises from the front (high v) to the back (low v).
        const span = lv + 2 * o;
        for (let i = 0; i < span; i++) {
          const v = lv - 1 + o - i;
          for (let u = -o; u < lu + o; u++) stair(u, v, i, vMinus);
          if (v >= 0 && v < lv) for (const u of [0, lu - 1]) fillUnder(u, v, i);
          if (v === 0) for (let u = 1; u < lu - 1; u++) fillUnder(u, v, i);
        }
        break;
      }
      case "hip":
      case "pyramid": {
        for (let k = 0; ; k++) {
          const u0 = -o + k, u1 = lu - 1 + o - k, v0 = -o + k, v1 = lv - 1 + o - k;
          if (u0 > u1 || v0 > v1) break;
          if (u0 === u1 || v0 === v1) {
            for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) cap(u, v, k);
            break;
          }
          for (let u = u0; u <= u1; u++) {
            stair(u, v0, k, vPlus);
            stair(u, v1, k, vMinus);
          }
          for (let v = v0 + 1; v < v1; v++) {
            stair(u0, v, k, uPlus);
            stair(u1, v, k, uMinus);
          }
        }
        break;
      }
      case "flat": {
        for (let u = -o; u < lu + o; u++) {
          for (let v = -o; v < lv + o; v++) {
            const [x, z] = toXZ(u, v);
            const inside = u >= 0 && u < lu && v >= 0 && v < lv;
            if (inside) api.set(x, 0, z, parts.full);
            else api.set(x, 0, z, parts.slab, { type: "top" });
          }
        }
        break;
      }
      case "dome": {
        const r = Math.min(w, d) / 2 + o - 0.5;
        const cx = (w - 1) / 2;
        const cz = (d - 1) / 2;
        const ri = Math.ceil(r);
        for (let y = 0; y <= ri; y++) {
          for (let x = Math.floor(cx - ri); x <= Math.ceil(cx + ri); x++) {
            for (let z = Math.floor(cz - ri); z <= Math.ceil(cz + ri); z++) {
              const dist = Math.hypot(x - cx, y, z - cz);
              if (dist <= r + 0.5 && dist > r - 0.5) api.set(x, y, z, parts.full);
            }
          }
        }
        break;
      }
    }
  });
});
