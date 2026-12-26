// Owns the voxel world: builds the island, compiles edits and sends meshes to the page.
import { KINDS, World } from "./mesher.js";
import { PLACES } from "./places.js";
import { buildLand, HEIGHT, FLOOR, plotsOf, SEA } from "./terrain.js";

const names = Object.keys(PLACES);
let base = "";
let world = null;
let originals = null;
const builds = {};
const results = new Map();
const json = async (name) => {
  const r = await fetch(`${base}${name}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r.json();
};
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** A build's lowest layer replaces the ground, so floors are level with the grass, as when you paste one in the game. */
function place(name) {
  const b = builds[name];
  const [px, pz, py = -1] = PLACES[name];
  const owner = names.indexOf(name) + 1;
  const [w, h, l] = b.size;
  let y0 = py + b.min[1];
  if (name === "pier") {
    // The pier brings its own water: line it up with the sea's, and leave the water to the sea.
    const wet = b.palette.map((p) => p.startsWith("water"));
    let top = -1;
    b.grid.forEach((p, k) => p >= 0 && wet[p] && (top = Math.floor(k / (w * l))));
    if (top >= 0) y0 = SEA - top;
  }
  for (let k = 0, y = 0; y < h; y++) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++, k++) {
    const p = b.grid[k];
    if (p < 0) continue;
    const id = b.palette[p];
    if (id === "air" && y + y0 < 0) continue;
    if (name === "pier" && id.startsWith("water")) continue;
    world.set(px + b.min[0] + x, y0 + y, pz + b.min[2] + z, id === "air" ? "" : id, id === "air" ? 0 : owner);
  }
  // Grass doesn't grow through floors.
  if (y0 < 0) for (let z = 0; z < l; z++) for (let x = 0; x < w; x++) {
    if (b.grid[x + z * w] < 0 || h < 2 || b.grid[x + z * w + w * l] >= 0) continue;
    const i = world.at(px + b.min[0] + x, y0 + 1, pz + b.min[2] + z);
    if (i >= 0 && world.owner[i] === 0) world.grid[i] = 0;
  }
  b.box = [px + b.min[0], y0, pz + b.min[2], px + b.min[0] + w, y0 + h, pz + b.min[2] + l];
}

function rebuild() {
  world.clear();
  const shore = buildLand((x, y, z, name) => world.set(x, y, z, name), plotsOf(originals));
  for (const name of names) place(name);
  world.relight();
  return shore;
}

const sent = new Map();
/** Sends the meshes that changed since last time; the land comes in chunks, so an edit resends only those around it. */
function send(type, owners, extra = {}) {
  const meshes = [];
  const transfer = [];
  for (const m of world.mesh(owners)) {
    const buffers = KINDS.flatMap((k) => ["position", "normal", "tile", "lit", "tint"].map((a) => m[k][a].buffer));
    const name = m.owner ? names[m.owner - 1] : `land ${m.chunk}`;
    if (!m.owner) {
      let hash = 7;
      for (const b of buffers) for (const w of new Uint32Array(b)) hash = (Math.imul(hash, 31) + w) | 0;
      if (sent.get(name) === hash) continue;
      sent.set(name, hash);
    }
    meshes.push({ ...m, name });
    transfer.push(...buffers);
  }
  postMessage({ type, meshes, boxes: Object.fromEntries(names.map((n) => [n, builds[n].box])), ...extra }, transfer);
}

let compiler = null;
const ready = () => (compiler ??= Promise.all([import("./compile.js"), json("registry.json")]).then(([m, data]) => {
  m.provide(data);
  return m;
}).catch((e) => {
  compiler = null; // try again with the next edit
  throw new Error(`The compiler didn’t load, so the island can’t change. Reload the page. (${e.message})`);
}));

const look = (b) => `${b.size}|${b.min}|${Array.from(b.grid, (p) => (p < 0 ? "" : b.palette[p])).join()}`;

/** Compiles `source` as `name`. Only a build without errors reaches the world. */
async function edit(name, source) {
  const c = await ready();
  const r = c.compileSource(source);
  let same = false;
  if (r.ok) {
    results.set(name, r);
    const s = r.toStructure();
    const old = builds[name];
    builds[name] = { size: s.size, min: r.stats.bounds.min, palette: s.palette.map(c.stateName), grid: s.blocks };
    same = look(old) === look(builds[name]);
  }
  return { ok: r.ok, diagnostics: r.diagnostics.slice(0, 20), stats: r.stats, same, tall: r.ok && r.stats.size[1] > HEIGHT - FLOOR };
}

const jobs = {
  async start({ base: b, edits }) {
    base = b;
    const [models, data] = await Promise.all([json("models.json"), json("builds.json")]);
    world = new World(models);
    originals = data;
    for (const [name, d] of Object.entries(data)) builds[name] = { ...d, grid: new Int16Array(bytes(d.grid).buffer) };
    for (const [name, source] of Object.entries(edits ?? {})) await edit(name, source);
    const shore = rebuild();
    send("world", [0, ...names.keys(), names.length], { shore, water: models.water, lava: models.lava, info: Object.fromEntries(names.map((n) => [n, { source: data[n].source, count: data[n].count, size: data[n].size }])) });
  },
  async warm() {
    await ready();
  },
  async edit({ name, source, id }) {
    const report = await edit(name, source);
    if (!report.ok) return postMessage({ type: "report", name, id, ...report });
    rebuild();
    send("edited", [0, names.indexOf(name) + 1], { name, id, ...report });
  },
  async schem({ name, source, id }) {
    const c = await ready();
    if (!results.has(name)) await edit(name, source);
    postMessage({ type: "schem", name, id, data: c.schem(results.get(name)) });
  },
};

// One job at a time; of the edits waiting, only the newest matters.
const queue = [];
let busy = false;
// The compiler's chunk may import this file for shared helpers. Should a browser run it a second time, that copy has no
// island, so it must not take over the messages.
self.onmessage ??= async ({ data }) => {
  if (data.type === "edit") for (let i = queue.length; i--; ) if (queue[i].type === "edit" && queue[i].name === data.name) queue.splice(i, 1);
  queue.push(data);
  if (busy) return;
  busy = true;
  while (queue.length) {
    const job = queue.shift();
    try {
      await jobs[job.type](job);
    } catch (e) {
      postMessage({ type: "failed", job: job.type, id: job.id, message: e.message });
    }
  }
  busy = false;
};
