import { blockAt, type Structure } from "@mortar-build/export";
import type { BlockState, Registry } from "@mortar-build/registry";
import pngjs from "pngjs";
import { occludes, shapeOf, type Box16 } from "./shapes.js";

const { PNG } = pngjs;

export const VIEWS = ["iso", "iso-sw", "iso-nw", "iso-ne", "top", "front", "back", "left", "right", "slice"] as const;
export type View = (typeof VIEWS)[number];

export interface RenderOptions {
  view?: View;
  /** Largest image side in pixels. Default 512. */
  size?: number;
  /** Layer for the "slice" view. Default 0. */
  y?: number;
  /** Background colour, "#rrggbb". */
  background?: string;
  /** Darken block edges when blocks are large enough. Default true. */
  outline?: boolean;
}

export interface Image {
  width: number;
  height: number;
  /** RGBA. */
  data: Uint8Array;
}

const DEG = Math.PI / 180;

interface Camera {
  c: [number, number, number];
  r: [number, number, number];
  u: [number, number, number];
}

function camera(view: View): Camera {
  const iso: Record<string, number> = { iso: 45, "iso-sw": -45, "iso-nw": -135, "iso-ne": 135 };
  const flat: Record<string, number> = { front: 0, back: 180, left: -90, right: 90 };
  let yaw = 0, pitch = 0;
  if (view in iso) { yaw = iso[view]!; pitch = 30; }
  else if (view in flat) yaw = flat[view]!;
  else if (view === "top") pitch = 90;
  const y = yaw * DEG, p = pitch * DEG;
  return {
    c: [Math.cos(p) * Math.sin(y), Math.sin(p), Math.cos(p) * Math.cos(y)],
    r: [Math.cos(y), 0, -Math.sin(y)],
    u: [-Math.sin(p) * Math.sin(y), Math.cos(p), -Math.sin(p) * Math.cos(y)],
  };
}

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function fallbackColor(id: string): [number, number, number] {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return [96 + (h & 95), 96 + ((h >> 8) & 95), 96 + ((h >> 16) & 95)];
}

interface Look {
  top: [number, number, number];
  side: [number, number, number];
  alpha: number;
}

function lookOf(s: BlockState, reg: Registry, cache: Map<BlockState, Look>): Look {
  let l = cache.get(s);
  if (!l) {
    const c = reg.color(s.id);
    l = c
      ? { top: parseHex(c[0]), side: parseHex(c[1]), alpha: c[2] < 0.6 && reg.is("translucent", s.id) || reg.is("liquids", s.id) ? Math.max(0.4, c[2]) : 1 }
      : { top: fallbackColor(s.id), side: fallbackColor(s.id), alpha: 1 };
    cache.set(s, l);
  }
  return l;
}

// Face normals: +x, -x, +y, -y, +z, -z
const NORMALS: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const SHADE = [0.7, 0.7, 1, 0.55, 0.84, 0.84];

function faceCorners(b: Box16, f: number, x: number, y: number, z: number): [number, number, number][] {
  const [x0, y0, z0, x1, y1, z1] = [x + b[0] / 16, y + b[1] / 16, z + b[2] / 16, x + b[3] / 16, y + b[4] / 16, z + b[5] / 16];
  switch (f) {
    case 0: return [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]];
    case 1: return [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]];
    case 2: return [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]];
    case 3: return [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    case 4: return [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    default: return [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]];
  }
}

/** Is the face of box `b` (face f) on the cell boundary, where a neighbour can hide it? */
function onBoundary(b: Box16, f: number): boolean {
  return [b[3] === 16, b[0] === 0, b[4] === 16, b[1] === 0, b[5] === 16, b[2] === 0][f]!;
}

interface Canvas {
  w: number;
  h: number;
  rgb: Float32Array;
  depth: Float32Array;
  face: Int32Array;
}

function fillTriangle(cv: Canvas, p: [number, number, number][], color: [number, number, number], alpha: number, faceId: number) {
  const [a, b, c] = p as [[number, number, number], [number, number, number], [number, number, number]];
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const maxX = Math.min(cv.w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const maxY = Math.min(cv.h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-9) return;
  const eps = -1e-4 * Math.abs(area);
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      let w0 = (b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px);
      let w1 = (c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px);
      let w2 = (a[0] - px) * (b[1] - py) - (a[1] - py) * (b[0] - px);
      if (area < 0) { w0 = -w0; w1 = -w1; w2 = -w2; }
      const s = Math.abs(area);
      if (w0 < eps || w1 < eps || w2 < eps) continue;
      const d = (w0 * a[2] + w1 * b[2] + w2 * c[2]) / s;
      const i = y * cv.w + x;
      if (d <= cv.depth[i]! + 1e-5) continue;
      if (alpha >= 1) {
        cv.depth[i] = d;
        cv.face[i] = faceId;
        cv.rgb[i * 3] = color[0]; cv.rgb[i * 3 + 1] = color[1]; cv.rgb[i * 3 + 2] = color[2];
      } else {
        cv.rgb[i * 3] = cv.rgb[i * 3]! * (1 - alpha) + color[0] * alpha;
        cv.rgb[i * 3 + 1] = cv.rgb[i * 3 + 1]! * (1 - alpha) + color[1] * alpha;
        cv.rgb[i * 3 + 2] = cv.rgb[i * 3 + 2]! * (1 - alpha) + color[2] * alpha;
      }
    }
  }
}

function renderSlice(s: Structure, reg: Registry, opts: RenderOptions, bg: [number, number, number]): Image {
  const [w, h, l] = s.size;
  const y = Math.max(0, Math.min(h - 1, opts.y ?? 0));
  const cell = Math.max(2, Math.min(32, Math.floor((opts.size ?? 512) / Math.max(w, l, 1))));
  const pad = cell;
  const width = w * cell + 2 * pad, height = l * cell + 2 * pad;
  const data = new Uint8Array(width * height * 4);
  const cache = new Map<BlockState, Look>();
  for (let i = 0; i < width * height; i++) data.set([...bg, 255], i * 4);
  for (let z = 0; z < l; z++) {
    for (let x = 0; x < w; x++) {
      const st = blockAt(s, x, y, z);
      const below = y > 0 ? blockAt(s, x, y - 1, z) : undefined;
      let color: [number, number, number];
      if (st && shapeOf(st, reg).length) color = lookOf(st, reg, cache).top;
      else if (below && shapeOf(below, reg).length) color = lookOf(below, reg, cache).top.map((c, i) => c * 0.3 + bg[i]! * 0.7) as [number, number, number];
      else color = st ? [250, 250, 250] : bg;
      for (let py = 0; py < cell; py++) {
        for (let px = 0; px < cell; px++) {
          const grid = cell >= 6 && (px === 0 || py === 0);
          const i = ((pad + z * cell + py) * width + pad + x * cell + px) * 4;
          const k = grid ? 0.85 : 1;
          data[i] = color[0] * k; data[i + 1] = color[1] * k; data[i + 2] = color[2] * k; data[i + 3] = 255;
        }
      }
    }
  }
  return { width, height, data };
}

/** Renders one view of a structure. Deterministic: the same structure always gives the same pixels. */
export function render(s: Structure, reg: Registry, opts: RenderOptions = {}): Image {
  const view = opts.view ?? "iso";
  const bg = parseHex(opts.background ?? "#e8edf2");
  if (view === "slice") return renderSlice(s, reg, opts, bg);
  const size = opts.size ?? 512;
  const cam = camera(view);
  const [w, h, l] = s.size;
  const dot = (p: [number, number, number], v: [number, number, number]) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const cx of [0, w]) for (const cy of [0, h]) for (const cz of [0, l]) {
    const p: [number, number, number] = [cx, cy, cz];
    const sx = dot(p, cam.r), sy = -dot(p, cam.u);
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  }
  const pad = 16;
  const scale = Math.max(0.5, (size - 2 * pad) / Math.max(maxX - minX, maxY - minY, 1));
  const width = Math.max(1, Math.ceil((maxX - minX) * scale + 2 * pad));
  const height = Math.max(1, Math.ceil((maxY - minY) * scale + 2 * pad));
  const cv: Canvas = { w: width, h: height, rgb: new Float32Array(width * height * 3), depth: new Float32Array(width * height).fill(-Infinity), face: new Int32Array(width * height).fill(-1) };
  for (let i = 0; i < width * height; i++) { cv.rgb[i * 3] = bg[0]; cv.rgb[i * 3 + 1] = bg[1]; cv.rgb[i * 3 + 2] = bg[2]; }
  const project = (p: [number, number, number]): [number, number, number] => [
    (dot(p, cam.r) - minX) * scale + pad,
    (-dot(p, cam.u) - minY) * scale + pad,
    dot(p, cam.c),
  ];

  const cache = new Map<BlockState, Look>();
  const shapes = new Map<BlockState, Box16[]>();
  const shapeFor = (st: BlockState) => { let sh = shapes.get(st); if (!sh) shapes.set(st, (sh = shapeOf(st, reg))); return sh; };
  const occ = new Map<BlockState, boolean>();
  const occluder = (x: number, y: number, z: number) => {
    const st = blockAt(s, x, y, z);
    if (!st) return false;
    let o = occ.get(st);
    if (o === undefined) occ.set(st, (o = occludes(st, reg)));
    return o;
  };
  const visible = NORMALS.map((n) => dot(n, cam.c) > 1e-6);
  const translucent: { quad: [number, number, number][]; color: [number, number, number]; alpha: number; depth: number }[] = [];
  let faceId = 0;
  for (let y = 0; y < h; y++) {
    for (let z = 0; z < l; z++) {
      for (let x = 0; x < w; x++) {
        const st = blockAt(s, x, y, z);
        if (!st) continue;
        const boxes = shapeFor(st);
        if (boxes.length === 0) continue;
        const look = lookOf(st, reg, cache);
        for (const b of boxes) {
          for (let f = 0; f < 6; f++) {
            faceId++;
            if (!visible[f]) continue;
            const n = NORMALS[f]!;
            if (onBoundary(b, f) && occluder(x + n[0], y + n[1], z + n[2])) continue;
            if (look.alpha < 1 && onBoundary(b, f)) {
              const nb = blockAt(s, x + n[0], y + n[1], z + n[2]);
              if (nb && nb.id === st.id) continue;
            }
            const base = f === 2 || f === 3 ? look.top : look.side;
            // Seen from straight above, height is invisible; darken lower surfaces so slopes read.
            const k = SHADE[f]! * (view === "top" ? 0.55 + (0.45 * (y + b[4] / 16)) / h : 1);
            const color: [number, number, number] = [base[0] * k, base[1] * k, base[2] * k];
            const quad = faceCorners(b, f, x, y, z).map(project);
            if (look.alpha < 1) {
              translucent.push({ quad, color, alpha: look.alpha, depth: quad.reduce((sum, q) => sum + q[2], 0) / 4 });
              continue;
            }
            fillTriangle(cv, [quad[0]!, quad[1]!, quad[2]!], color, 1, faceId);
            fillTriangle(cv, [quad[0]!, quad[2]!, quad[3]!], color, 1, faceId);
          }
        }
      }
    }
  }
  // Edges: darken pixels where the visible face changes, once blocks are big enough to read.
  if ((opts.outline ?? true) && scale >= 6) {
    const dark = new Uint8Array(width * height);
    for (let yy = 0; yy < height - 1; yy++) {
      for (let xx = 0; xx < width - 1; xx++) {
        const i = yy * width + xx;
        const f = cv.face[i]!;
        if (f < 0) continue;
        if (cv.face[i + 1] !== f || cv.face[i + width] !== f) dark[i] = 1;
      }
    }
    for (let i = 0; i < dark.length; i++) if (dark[i]) for (let k = 0; k < 3; k++) cv.rgb[i * 3 + k] = cv.rgb[i * 3 + k]! * 0.78;
  }
  translucent.sort((a, b) => a.depth - b.depth);
  for (const t of translucent) {
    fillTriangle(cv, [t.quad[0]!, t.quad[1]!, t.quad[2]!], t.color, t.alpha, -1);
    fillTriangle(cv, [t.quad[0]!, t.quad[2]!, t.quad[3]!], t.color, t.alpha, -1);
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = Math.round(cv.rgb[i * 3]!);
    data[i * 4 + 1] = Math.round(cv.rgb[i * 3 + 1]!);
    data[i * 4 + 2] = Math.round(cv.rgb[i * 3 + 2]!);
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

/** Places images side by side. */
export function sheet(images: Image[], gap = 8, background = "#e8edf2"): Image {
  const bg = parseHex(background);
  const width = images.reduce((s, im) => s + im.width, 0) + gap * Math.max(0, images.length - 1);
  const height = Math.max(...images.map((im) => im.height));
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...bg, 255], i * 4);
  let ox = 0;
  for (const im of images) {
    for (let y = 0; y < im.height; y++) data.set(im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4), (y * width + ox) * 4);
    ox += im.width + gap;
  }
  return { width, height, data };
}

export function encodePng(image: Image): Uint8Array {
  const png = new PNG({ width: image.width, height: image.height });
  png.data = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  return new Uint8Array(PNG.sync.write(png, { colorType: 6 }));
}

/** Decodes a PNG to RGBA pixels (for comparing renders independently of PNG compression). */
export function decodePng(data: Uint8Array): Image {
  const png = PNG.sync.read(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
}

/** Renders one or more views to a PNG (several views are placed side by side). */
export function renderPng(s: Structure, reg: Registry, views: View[] = ["iso"], opts: Omit<RenderOptions, "view"> = {}): Uint8Array {
  const images = views.map((view) => render(s, reg, { ...opts, view }));
  return encodePng(images.length === 1 ? images[0]! : sheet(images, 8, opts.background));
}
