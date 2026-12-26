// Prepares everything the landing page loads, into site/public/generated (ignored by git).
// Run `pnpm build` at the repo root first.
//
// Block models and textures are read from the Minecraft client jar, which is downloaded from Mojang once and kept in
// Mortar's cache. They belong to Mojang: never commit the generated files. Set MORTAR_TEXTURES to an unpacked resource
// pack to use its textures instead; blocks the pack doesn't cover fall back to the jar.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileBuild, formatDiagnostic } from "@mortar-build/compiler";
import { formatState, loadRegistry } from "@mortar-build/registry";
import { strFromU8, unzipSync } from "fflate";
import { PNG } from "pngjs";
import { cacheDir, downloadCached, fetchManifest, resolveVersion } from "../../tools/datagen/dist/mojang.js";
import { PLACES } from "../src/places.js";

const repo = join(import.meta.dirname, "..", "..");
const examples = join(repo, "examples");
const out = join(import.meta.dirname, "..", "public", "generated");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const save = (name, body) => {
  const data = body instanceof Uint8Array ? body : JSON.stringify(body);
  writeFileSync(join(out, name), data);
  console.log(`${name}: ${(data.length / 1024).toFixed(0)} kB`);
};

const registry = loadRegistry();
const mc = registry.version;
const jarPath = join(cacheDir(mc), "client.jar");
const jar = existsSync(jarPath)
  ? readFileSync(jarPath)
  : await resolveVersion(await fetchManifest(), mc).then(({ meta }) => downloadCached(meta.downloads.client, jarPath, console.log));
const files = unzipSync(jar, { filter: (f) => /^assets\/minecraft\/(blockstates\/|models\/block\/|textures\/(block\/|entity\/chest\/)).*(json|png)$/.test(f.name) });
const pack = process.env.MORTAR_TEXTURES;
const json = (path) => files[`assets/minecraft/${path}`] && JSON.parse(strFromU8(files[`assets/minecraft/${path}`]));
const png = (name) => {
  const rel = `assets/minecraft/textures/${name}.png`;
  const own = pack && join(pack, rel);
  const data = own && existsSync(own) ? readFileSync(own) : files[rel];
  return data && PNG.sync.read(Buffer.from(data));
};
const strip = (s) => s.replace(/^minecraft:/, "");

// ---- Textures: 16×16 tiles, stacked. ----
const tiles = [];
const tileInfo = []; // "opaque" | "cutout" | "translucent"
const tileOf = new Map();
function addTile(px) {
  let [clear, soft] = [false, false];
  let [r, g, b, n] = [0, 0, 0, 0];
  for (let i = 0; i < 1024; i += 4) {
    const a = px[i + 3];
    if (a < 250) clear = true;
    if (a > 25 && a < 235) soft = true;
    if (a > 25) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
  }
  // Clear pixels take the average colour, so distant mipmaps don't fade to black.
  for (let i = 0; i < 1024; i += 4) if (px[i + 3] <= 25 && n) px.set([r / n, g / n, b / n], i);
  tiles.push(px);
  tileInfo.push(soft ? "translucent" : clear ? "cutout" : "opaque");
  return tiles.length - 1;
}
/** Tile `frame` of an image, brought to 16×16 whatever the pack's resolution. */
function cut(img, frame = 0) {
  const px = new Uint8Array(1024);
  const s = img.width / 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const sum = [0, 0, 0, 0];
    const k = Math.max(1, Math.floor(s));
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const at = ((Math.min(img.height - 1, Math.floor(y * s) + j + frame * img.width)) * img.width + Math.min(img.width - 1, Math.floor(x * s) + i)) * 4;
      for (let c = 0; c < 4; c++) sum[c] += img.data[at + c];
    }
    px.set(sum.map((v) => v / (k * k)), (y * 16 + x) * 4);
  }
  return px;
}
function tile(ref) {
  const name = strip(ref);
  if (!tileOf.has(name)) {
    const img = png(name);
    tileOf.set(name, img ? addTile(cut(img)) : -1);
  }
  return tileOf.get(name);
}

// ---- Models: each becomes a list of quads with texture slots; blocks point at a list plus the tiles for its slots. ----
const DIRS = { east: 0, west: 1, up: 2, down: 3, south: 4, north: 5 };
const NORMAL = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const CORNERS = {
  north: ([x0, y0, z0, x1, y1]) => [[x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0]],
  south: ([x0, y0, , x1, y1, z1]) => [[x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1]],
  west: ([x0, y0, z0, , y1, z1]) => [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]],
  east: ([, y0, z0, x1, y1, z1]) => [[x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0]],
  up: ([x0, , z0, x1, y1, z1]) => [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]],
  down: ([x0, y0, z0, x1, , z1]) => [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]],
};
/** Where a point lands on the texture when it is projected straight onto a face. */
const project = (dir, [x, y, z]) => [[16 - z, 16 - y], [z, 16 - y], [x, z], [x, 16 - z], [x, 16 - y], [16 - x, 16 - y]][dir];
const rad = (d) => (d * Math.PI) / 180;
const spin = (p, axis, angle, [ox, oy, oz], scale = 1) => {
  let [x, y, z] = [p[0] - ox, p[1] - oy, p[2] - oz];
  const [c, s] = [Math.cos(rad(angle)), Math.sin(rad(angle))];
  if (axis === "x") [y, z] = [(y * c - z * s) * scale, (y * s + z * c) * scale];
  if (axis === "y") [x, z] = [(x * c + z * s) * scale, (-x * s + z * c) * scale];
  if (axis === "z") [x, y] = [(x * c - y * s) * scale, (x * s + y * c) * scale];
  return [x + ox, y + oy, z + oz];
};
const MID = [8, 8, 8];
const facingOf = (q) => {
  const [a, b, c] = q;
  const u = b.map((v, i) => v - a[i]);
  const v = c.map((w, i) => w - b[i]);
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return NORMAL.findIndex((m) => m.every((w, i) => Math.abs(w - n[i] / l) < 0.01));
};

const modelCache = new Map();
function model(ref, depth = 0) {
  const name = strip(ref);
  if (modelCache.has(name)) return modelCache.get(name);
  const m = json(`models/${name}.json`) ?? {};
  const parent = m.parent && depth < 32 && !m.parent.startsWith("builtin/") ? model(m.parent, depth + 1) : { textures: {} };
  const own = Object.fromEntries(Object.entries(m.textures ?? {}).map(([k, v]) => [k, typeof v === "string" ? v : v.sprite]));
  const r = { textures: { ...parent.textures, ...own }, elements: m.elements ?? parent.elements };
  modelCache.set(name, r);
  return r;
}

const geoms = [];
const geomIndex = new Map();
const parts = [];
const partIndex = new Map();
const round = (v) => Math.round(v * 1000) / 1000;
function bake({ textures, elements }, { x = 0, y = 0, z = 0, uvlock = false } = {}) {
  const slots = [];
  const quads = [];
  for (const el of elements ?? []) {
    const box = [...el.from, ...el.to];
    for (const [side, face] of Object.entries(el.faces ?? {})) {
      let ref = face.texture;
      for (let i = 0; i < 16 && (ref.startsWith("#") || textures[ref]); i++) ref = textures[ref.replace(/^#/, "")] ?? "";
      const layer = ref ? tile(ref) : -1;
      if (layer < 0) continue;
      let q = CORNERS[side](box);
      let uv;
      if (face.uv) {
        const [u0, v0, u1, v1] = face.uv;
        uv = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]];
      } else uv = q.map((p) => project(DIRS[side], p));
      const turn = (face.rotation ?? 0) / 90;
      uv = uv.map((_, i) => uv[(i + turn) % 4]);
      const r = el.rotation;
      if (r) {
        const o = r.origin ?? MID;
        if (r.axis) q = q.map((p) => spin(p, r.axis, r.angle, o, r.rescale ? 1 / Math.cos(rad(r.angle)) : 1));
        else for (const a of ["x", "y", "z"]) if (r[a]) q = q.map((p) => spin(p, a, r[a], o));
      }
      let cull = face.cullface ? NORMAL[DIRS[face.cullface === "bottom" ? "down" : face.cullface]] : null;
      const turnAll = (p, mid) => {
        if (x) p = spin(p, "x", -x, mid);
        if (y) p = spin(p, "y", -y, mid);
        if (z) p = spin(p, "z", -z, mid);
        return p;
      };
      if (x || y || z) {
        q = q.map((p) => turnAll(p, MID));
        if (cull) cull = turnAll(cull, [0, 0, 0]).map(Math.round);
      }
      const dir = facingOf(q);
      if (uvlock && dir >= 0) uv = q.map((p) => project(dir, p));
      let slot = slots.indexOf(layer);
      if (slot < 0) slot = slots.push(layer) - 1;
      const cullDir = cull ? NORMAL.findIndex((n) => n.every((v, i) => v === cull[i] + 0)) : -1;
      quads.push([...q.flat().map(round), ...uv.flat().map((v) => round(Math.min(16, Math.max(0, v)))), slot, cullDir, dir, (face.tintindex !== undefined ? 1 : 0) + (el.light_emission ? 2 : 0)]);
    }
  }
  const gk = JSON.stringify(quads);
  if (!geomIndex.has(gk)) geomIndex.set(gk, geoms.push(quads.flat()) - 1);
  const part = [geomIndex.get(gk), ...slots];
  const pk = part.join();
  if (!partIndex.has(pk)) partIndex.set(pk, parts.push(part) - 1);
  return partIndex.get(pk);
}

// Chests are drawn by game code rather than a model, so theirs is put together from the chest's texture sheet.
function chest(sheet) {
  const img = png(`entity/chest/${sheet}`) ?? png("entity/chest/normal");
  const s = img.width / 64;
  const pick = (rows) => {
    const px = new Uint8Array(1024);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const [sx, sy] = rows(Math.min(13, Math.max(0, x - 1)), y);
      const at = (Math.floor(sy * s) * img.width + Math.floor(sx * s)) * 4;
      px.set([img.data[at], img.data[at + 1], img.data[at + 2], 255], (y * 16 + x) * 4);
    }
    return addTile(px);
  };
  // Sheets hold the sides upside down: the lid's 5 rows, then the base's 10.
  const side = (u) => pick((x, y) => (y < 7 ? [u + x, 18 - Math.max(0, y - 2)] : [u + x, 42 - Math.min(9, y - 6)]));
  const t = { front: side(42), side: side(0), top: pick((x, y) => [28 + x, Math.min(13, Math.max(0, y - 1))]), lock: pick(() => [1, 2]) };
  const name = (k) => `chest:${sheet}:${k}`;
  for (const k of Object.keys(t)) tileOf.set(name(k), t[k]);
  const face = (k) => ({ texture: name(k) });
  return {
    textures: {},
    elements: [
      { from: [1, 0, 1], to: [15, 14, 15], faces: { north: face("front"), south: face("side"), east: face("side"), west: face("side"), up: face("top"), down: face("top") } },
      { from: [7, 7, 0], to: [9, 11, 1], faces: Object.fromEntries(["north", "east", "west", "up", "down"].map((d) => [d, face("lock")])) },
    ],
  };
}

const TURN = { north: 0, east: 90, south: 180, west: 270 };
const box = (from, to, texture) => ({ textures: { all: texture }, elements: [{ from, to, faces: Object.fromEntries(Object.keys(DIRS).map((d) => [d, { texture: "#all" }])) }] });
/** Blocks without a model: a plain shape in the block's own particle texture. */
function stand(id) {
  const state = json(`blockstates/${id}.json`);
  const first = state?.variants && Object.values(state.variants)[0];
  const ref = first && (Array.isArray(first) ? first[0] : first).model;
  let particle = ref && model(ref).textures.particle;
  if (/shulker_box$/.test(id)) particle = `block/${id}`;
  if (/banner$/.test(id)) particle = `block/${id.replace(/_wall_banner$|_banner$/, "")}_wool`;
  if (/_(head|skull)$/.test(id)) particle = "block/bone_block_side";
  if (!particle || !png(strip(particle))) return null;
  if (/_wall_banner$/.test(id)) return box([1, -14, 14.5], [15, 14, 15.5], particle);
  if (/banner$/.test(id)) return box([1, 2, 7.5], [15, 30, 8.5], particle);
  if (/_wall_(head|skull)$/.test(id)) return box([4, 4, 8], [12, 12, 16], particle);
  if (/_(head|skull)$/.test(id)) return box([4, 0, 4], [12, 8, 12], particle);
  if (id === "decorated_pot") return box([1, 0, 1], [15, 16, 15], particle);
  return box([0, 0, 0], [16, 16, 16], particle);
}

const TINTS = [
  [/^spruce_leaves$/, 0x619961], [/^birch_leaves$/, 0x80a755], [/leaves$|^vine$/, 0x59ae30], [/^lily_pad$/, 0x208030],
  [/water|cauldron|bubble/, 0x3f76e4], [/^redstone_wire$/, 0xd01000], [/stem$/, 0x8ab13c], [/^leaf_litter$/, 0xa17448], [/./, 0x86b84f],
];
/** Light level by block; blocks with a `lit` state only shine when it is true. */
const LIGHT = [
  [/^soul_(lantern|torch|wall_torch|campfire)$/, 10], [/^redstone_(wall_)?torch$/, 7], [/torch$|^end_rod$/, 14],
  [/lantern$|^glowstone$|^shroomlight$|froglight$|^beacon$|^lava$|campfire$|^redstone_lamp$|copper_bulb$|^conduit$|^light$|^fire$/, 15],
  [/furnace$|smoker$/, 13], [/candle(_cake)?$/, 9], [/^crying_obsidian$/, 10], [/^glow_lichen$|^enchanting_table$/, 7], [/^magma_block$/, 3], [/amethyst_cluster$/, 5],
];
const INVISIBLE = new Set(["air", "cave_air", "void_air", "structure_void", "barrier", "light", "moving_piston"]);

const blocks = {};
const missing = [];
for (const id of registry.blockIds) {
  if (INVISIBLE.has(id)) continue;
  const state = json(`blockstates/${id}.json`);
  const apply = (a) => {
    const list = Array.isArray(a) ? a : [a];
    return list.slice(0, 8).filter((v) => model(v.model).elements).map((v) => bake(model(v.model), v));
  };
  const b = {};
  if (id === "water" || id === "lava") {
    b.liquid = id;
  } else if (/chest$/.test(id)) {
    const m = chest(id === "ender_chest" ? "ender" : id === "trapped_chest" ? "trapped" : /copper/.test(id) ? id.replace(/^waxed_/, "").replace(/^(exposed|weathered|oxidized)_copper_chest$/, "copper_$1").replace(/^copper_chest$/, "copper") : "normal");
    b.v = Object.entries(TURN).map(([facing, y]) => [{ facing }, [bake(m, { y })]]);
  } else if (state?.variants) {
    b.v = Object.entries(state.variants).map(([k, a]) => [Object.fromEntries(k.split(",").filter(Boolean).map((p) => p.split("="))), apply(a)]).filter(([, a]) => a.length);
  } else if (state?.multipart) {
    b.m = state.multipart.map((p) => [p.when ?? {}, apply(p.apply)]).filter(([, a]) => a.length);
  }
  if (!b.liquid && !(b.v ?? b.m)?.length) {
    const m = stand(id);
    if (!m) { missing.push(id); continue; }
    delete b.m;
    b.v = /facing/.test(Object.keys(registry.info(id).props).join()) ? Object.entries(TURN).map(([facing, y]) => [{ facing }, [bake(m, { y })]]) : [[{}, [bake(m)]]];
  }
  const all = (b.v ?? b.m ?? []).flatMap(([, a]) => a);
  const solid = (p) => {
    const sides = new Set();
    const g = geoms[parts[p][0]];
    for (let i = 0; i < g.length; i += 24) {
      if (tileInfo[parts[p][1 + g[i + 20]]] !== "opaque" || g[i + 22] < 0 || g[i + 22] !== g[i + 21]) continue;
      const span = [0, 1, 2].map((a) => Math.max(g[i + a], g[i + 3 + a], g[i + 6 + a]) - Math.min(g[i + a], g[i + 3 + a], g[i + 6 + a]));
      if (span.filter((v) => v === 16).length === 2) sides.add(g[i + 22]);
    }
    return sides.size === 6;
  };
  if (b.v && all.length && all.every(solid)) b.s = 1; // hides whatever is behind it
  const glow = LIGHT.find(([re]) => re.test(id));
  if (glow) b.l = glow[1];
  if (all.some((p) => { const g = geoms[parts[p][0]]; for (let i = 23; i < g.length; i += 24) if (g[i] & 1) return true; return false; }) || b.liquid === "water") b.t = TINTS.find(([re]) => re.test(id))[1];
  // The tile that stands for the block in lists: its south side, or whatever it has.
  if (all.length) {
    const g = geoms[parts[all[0]][0]];
    let slot = g[20];
    for (let i = 0; i < g.length; i += 24) if (g[i + 22] === 4) { slot = g[i + 20]; break; }
    b.i = parts[all[0]][1 + slot];
  }
  blocks[id] = b;
}
if (missing.length) console.log(`no look for: ${missing.join(", ")}`);

/** All frames of an animated texture as consecutive tiles, in tint-free colour. */
const film = (name, max) => {
  const img = png(name);
  const n = Math.min(max, img.height / img.width);
  const from = tiles.length;
  for (let i = 0; i < n; i++) addTile(cut(img, i));
  return [from, n];
};
const water = film("block/water_still", 32);
const lava = film("block/lava_still", 20);
blocks.water.i = water[0];
blocks.lava.i = lava[0];

const data = new Uint8Array(tiles.length * 1024);
tiles.forEach((px, i) => data.set(px, i * 1024));
save("tiles.bin", data);
save("models.json", { mc, tiles: tiles.length, soft: tileInfo.flatMap((t, i) => (t === "translucent" ? [i] : [])), cut: tileInfo.flatMap((t, i) => (t === "cutout" ? [i] : [])), water, lava, geoms, parts, blocks });

// ---- The builds on the island. ----
const builds = {};
for (const name of Object.keys(PLACES)) {
  const path = join(examples, name, "build.tsx");
  const r = await compileBuild({ path, cwd: examples });
  if (!r.ok) throw new Error(`${name} failed to compile:\n${r.diagnostics.map(formatDiagnostic).join("\n")}`);
  const s = r.toStructure();
  builds[name] = {
    source: readFileSync(path, "utf8").trimEnd(), size: s.size, min: r.stats.bounds.min, count: r.stats.blocks,
    palette: s.palette.map((p) => formatState(p).replace(/^minecraft:/, "")),
    grid: Buffer.from(Int16Array.from(s.blocks).buffer).toString("base64"),
  };
}
save("builds.json", builds);

// ---- What the compiler needs to run in the page. ----
const dir = join(repo, "packages/registry/data");
const read = (p) => JSON.parse(readFileSync(join(dir, p), "utf8"));
const index = read("index.json");
index.versions = index.versions.filter((v) => v.id === mc);
save("registry.json", { "index.json": index, ...Object.fromEntries(["meta", "blocks", "families", "colors", "tags", "orientation", "traits"].map((f) => [`${mc}/${f}.json`, read(`${mc}/${f}.json`)])) });

// Props that take one of a few words, e.g. Roof.type, and block families: the editor offers these as choices.
const reference = JSON.parse(readFileSync(join(repo, "packages/core/reference.json"), "utf8"));
const choices = {};
for (const e of reference.entries) for (const row of e.markdown.split("\n")) {
  const m = /^\| \**(\w+)\** \| `(.+?)` \|/.exec(row);
  const words = m?.[2].split(" \\| ").filter((w) => /^"[\w-]+"$/.test(w)).map((w) => w.slice(1, -1));
  if (words?.length > 1) choices[`${e.name}.${m[1]}`] = words;
}
const families = Object.entries(registry.families).filter(([, f]) => f.stairs && f.slab).map(([name, f]) => [name, blocks[f.planks ?? f.full ?? f.base ?? f.stairs]?.i ?? blocks[f.stairs].i]);
save("catalog.json", { mc, blocks: registry.blockIds.filter((id) => blocks[id]).map((id) => [id, blocks[id].i]), families, choices, components: reference.entries.filter((e) => /^[A-Z]/.test(e.name)).map((e) => [e.name, e.summary]) });

// Social card: its URL is fixed in index.html, so it can't be a hashed asset.
copyFileSync(join(examples, "village", "preview.png"), join(out, "og.png"));
