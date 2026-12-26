import { FLOOR, HALF, HEIGHT, noise, SIDE } from "./terrain.js";

const AREA = SIDE * SIDE;
const CELLS = AREA * HEIGHT;
const STEP = [1, -1, AREA, -AREA, SIDE, -SIDE]; // east, west, up, down, south, north
const NORMAL = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The two axes across each face. */
const ACROSS = [[1, 2], [1, 2], [0, 2], [0, 2], [0, 1], [0, 1]];
const AXIS_STEP = [1, AREA, SIDE];
const WAVES = /leaves$|^(short_grass|tall_grass|fern|dandelion|poppy|cornflower|oxeye_daisy|azure_bluet|vine|seagrass)$|tulip$|sapling$/;
const THICK = /_stairs$|_slab$|^dirt_path$|^farmland$/;

/** Land is meshed in squares this wide, so the ones out of view are skipped. */
const CHUNK = 32;
const CHUNKS = Math.ceil(SIDE / CHUNK);
/** Solid faces, faces with holes (leaves, plants, doors) and tinted ones (glass, water): each is drawn its own way. */
export const KINDS = ["solid", "cut", "soft"];

/** Growing vertex storage in the layout the page's shader reads: 32 bytes a vertex. */
class Quads {
  constructor(quads = 4096) {
    this.n = 0;
    this.grow(quads);
  }
  grow(cap) {
    const buffer = new ArrayBuffer(cap * 128);
    if (this.buffer) new Uint8Array(buffer).set(new Uint8Array(this.buffer));
    this.buffer = buffer;
    this.cap = cap;
    this.f32 = new Float32Array(buffer);
    this.u16 = new Uint16Array(buffer);
    this.u8 = new Uint8Array(buffer);
    this.i8 = new Int8Array(buffer);
  }
  next() {
    if (this.n === this.cap) this.grow(this.cap * 2);
    return this.n++;
  }
  done() {
    // One array per attribute, so each reaches the GPU once in its own type.
    const n = this.n * 4;
    const out = { quads: this.n, position: new Float32Array(n * 3), normal: new Int8Array(n * 4), tile: new Uint16Array(n * 4), lit: new Uint8Array(n * 4), tint: new Uint8Array(n * 4) };
    for (let v = 0; v < n; v++) {
      for (let k = 0; k < 3; k++) out.position[v * 3 + k] = this.f32[v * 8 + k];
      for (let k = 0; k < 4; k++) {
        out.normal[v * 4 + k] = this.i8[v * 32 + 12 + k];
        out.tile[v * 4 + k] = this.u16[v * 16 + 8 + k];
        out.lit[v * 4 + k] = this.u8[v * 32 + 24 + k];
        out.tint[v * 4 + k] = this.u8[v * 32 + 28 + k];
      }
    }
    return out;
  }
}

export class World {
  constructor(models) {
    this.models = models;
    this.soft = new Set(models.soft);
    this.cut = new Set(models.cut);
    this.parts = models.parts.map(([g, ...layers]) => this.part(models.geoms[g], layers));
    this.states = [null];
    this.index = new Map([["", 0]]);
    this.clear();
  }

  clear() {
    this.grid = new Uint16Array(CELLS);
    this.owner = new Uint8Array(CELLS);
  }

  part(g, layers) {
    const quads = [];
    for (let i = 0; i < g.length; i += 24) {
      const layer = layers[g[i + 20]];
      quads.push({ p: g.slice(i, i + 12).map((v) => v / 16), uv: g.slice(i + 12, i + 20).map((v) => v * 256), layer, soft: this.soft.has(layer), cut: this.cut.has(layer) || g[i + 22] < 0, cull: g[i + 21], dir: g[i + 22], tint: g[i + 23] & 1, bright: g[i + 23] & 2 });
    }
    return quads;
  }

  stateId(name) {
    let i = this.index.get(name);
    if (i === undefined) {
      i = this.states.push(this.state(name)) - 1;
      this.index.set(name, i);
    }
    return i;
  }

  state(name) {
    const id = name.replace(/\[.*/, "");
    const props = Object.fromEntries((/\[(.*)\]/.exec(name)?.[1] ?? "").split(",").filter(Boolean).map((p) => p.split("=")));
    const b = this.models.blocks[id];
    const s = { id, sea: id === "sea", solid: false, dim: 0, light: 0, tint: [255, 255, 255], wave: WAVES.test(id) ? 1 : 0, pick: [], all: [] };
    if (s.sea) return { ...s, dim: 1 };
    if (!b) return s;
    const fits = (when) => Object.entries(when).every(([k, v]) => {
      if (k === "OR") return v.some(fits);
      if (k === "AND") return v.every(fits);
      return props[k] === undefined ? v === "false" || v === "none" : String(v).split("|").includes(props[k]);
    });
    if (b.t !== undefined) s.tint = [(b.t >> 16) & 255, (b.t >> 8) & 255, b.t & 255];
    if (b.l && props.lit !== "false") s.light = b.l;
    if (b.liquid) return { ...s, liquid: b.liquid, dim: 1 };
    if (b.v) {
      // The first variant whose named properties all match, else the first one.
      const v = b.v.find(([when]) => Object.entries(when).every(([k, x]) => props[k] === undefined || props[k] === x)) ?? b.v[0];
      s.pick = v[1].map((p) => this.parts[p]);
    } else s.all = b.m.filter(([when]) => fits(when)).map(([, a]) => this.parts[a[0]]);
    s.solid = !!b.s;
    s.dim = s.solid || THICK.test(id) ? 99 : /leaves$/.test(id) ? 1 : 0;
    return s;
  }

  at(x, y, z) {
    return x < -HALF || z < -HALF || x >= HALF || z >= HALF || y < -FLOOR || y >= HEIGHT - FLOOR ? -1 : x + HALF + (z + HALF) * SIDE + (y + FLOOR) * AREA;
  }

  set(x, y, z, name, owner = 0) {
    const i = this.at(x, y, z);
    if (i < 0) return;
    this.grid[i] = this.stateId(name);
    this.owner[i] = owner;
  }

  /** Spreads daylight and block light through the open cells, one level lost per block, as the game does. */
  relight() {
    const { grid, states } = this;
    const dim = Uint8Array.from(states, (s) => s?.dim ?? 0);
    const sky = (this.sky ??= new Uint8Array(CELLS)).fill(0);
    const lamp = (this.lamp ??= new Uint8Array(CELLS)).fill(0);
    for (let c = 0; c < AREA; c++) {
      let l = 15;
      for (let i = c + CELLS - AREA; i >= 0 && l > 0; i -= AREA) {
        const d = dim[grid[i]];
        l = d ? Math.max(0, l - d) : l;
        sky[i] = l;
      }
    }
    const spread = (light, seeds) => {
      for (let level = 15; level > 1; level--) {
        for (const i of seeds[level] ?? []) {
          if (light[i] !== level) continue;
          for (let d = 0; d < 6; d++) {
            const j = i + STEP[d];
            if (j < 0 || j >= CELLS) continue;
            const l = level - 1 - (dim[grid[j]] === 1 ? 1 : 0);
            if (dim[grid[j]] === 99 || light[j] >= l) continue;
            light[j] = l;
            (seeds[l] ??= []).push(j);
          }
        }
      }
    };
    const edge = [];
    for (let i = AREA; i < CELLS - AREA; i++) {
      const l = sky[i];
      if (l < 2) continue;
      for (const d of [0, 1, 4, 5]) {
        const j = i + STEP[d];
        if (sky[j] < l - 1 && dim[grid[j]] !== 99) { (edge[l] ??= []).push(i); break; }
      }
    }
    spread(sky, edge);
    const lamps = [];
    for (let i = 0; i < CELLS; i++) {
      const l = grid[i] && states[grid[i]].light;
      if (l) { lamp[i] = l; (lamps[l] ??= []).push(i); }
    }
    spread(lamp, lamps);
    // Stairs and slabs stop light but aren't dark themselves: they take the brightest neighbour's.
    for (let i = AREA; i < CELLS - AREA; i++) {
      if (dim[grid[i]] !== 99 || states[grid[i]].solid) continue;
      for (let d = 0; d < 6; d++) {
        const j = i + STEP[d];
        if (dim[grid[j]] === 99) continue;
        if (sky[j] > sky[i]) sky[i] = sky[j];
        if (lamp[j] > lamp[i]) lamp[i] = lamp[j];
      }
    }
  }

  /** Meshes the cells of each owner in `owners`: one { owner, chunk, solid, cut, soft } for a build, one per chunk for the land (0). */
  mesh(owners) {
    const { grid, owner, states, sky, lamp } = this;
    const wanted = new Set(owners);
    const out = new Map();
    const solid = Uint8Array.from(states, (s) => (s?.solid ? 1 : 0));
    const [ao, skyAt, lampAt] = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
    const SHADE = [0.5, 0.68, 0.84, 1];

    for (let i = AREA; i < CELLS - AREA; i++) {
      const g = grid[i];
      if (!g) continue;
      const who = owner[i];
      if (!wanted.has(who)) continue;
      const s = states[g];
      if (s.sea) continue;
      const cx = (i % SIDE) - HALF;
      const cz = (Math.floor(i / SIDE) % SIDE) - HALF;
      const cy = Math.floor(i / AREA) - FLOOR;
      if (cx <= -HALF || cz <= -HALF || cx >= HALF - 1 || cz >= HALF - 1) continue;
      const chunk = who ? 0 : Math.floor((cx + HALF) / CHUNK) + Math.floor((cz + HALF) / CHUNK) * CHUNKS;
      const key = who * 1000 + chunk;
      let target = out.get(key);
      if (!target) out.set(key, (target = { owner: who, chunk, solid: new Quads(1024), cut: new Quads(512), soft: new Quads(16) }));

      const emit = (q) => {
        if (q.cull >= 0) {
          const j = grid[i + STEP[q.cull]];
          if (solid[j] || (j === g && (q.soft || s.id.endsWith("glass")))) return;
        }
        // Light and shade at the face's corners, from the cells in front of it.
        const flat = q.dir < 0;
        if (flat) {
          skyAt.fill(sky[i]);
          lampAt.fill(lamp[i]);
          ao.fill(1);
        } else {
          const [a, b] = ACROSS[q.dir];
          const f = q.cull >= 0 ? i + STEP[q.dir] : i;
          const [sa, sb] = [AXIS_STEP[a], AXIS_STEP[b]];
          for (let k = 0; k < 4; k++) {
            const da = k & 1 ? sa : -sa;
            const db = k & 2 ? sb : -sb;
            const [j1, j2, j3] = [f + da, f + db, f + da + db];
            const [b1, b2, b3] = [solid[grid[j1]], solid[grid[j2]], solid[grid[j3]]];
            ao[k] = SHADE[b1 && b2 ? 0 : 3 - b1 - b2 - b3];
            let [n, u, v] = [1, sky[f], lamp[f]];
            if (!b1) { n++; u += sky[j1]; v += lamp[j1]; }
            if (!b2) { n++; u += sky[j2]; v += lamp[j2]; }
            if (!b3 && !(b1 && b2)) { n++; u += sky[j3]; v += lamp[j3]; }
            skyAt[k] = u / n;
            lampAt[k] = v / n;
          }
        }
        const m = q.soft ? target.soft : q.cut ? target.cut : target.solid;
        const at = m.next() * 32;
        const n = NORMAL[flat ? 2 : q.dir];
        const [a, b] = flat ? [0, 2] : ACROSS[q.dir];
        const shade = [0, 0, 0, 0];
        for (let v = 0; v < 4; v++) {
          const [u, w] = [q.p[v * 3 + a], q.p[v * 3 + b]].map((t) => Math.max(0, Math.min(1, t)));
          const mix = (c) => (c[0] * (1 - u) + c[1] * u) * (1 - w) + (c[2] * (1 - u) + c[3] * u) * w;
          shade[v] = mix(ao);
        }
        // Split the quad along the diagonal that keeps the shading even.
        const turn = shade[0] + shade[2] < shade[1] + shade[3] ? 1 : 0;
        const bright = q.bright || s.light > 6 ? 255 : flat && s.wave ? 1 : 0; // 1 marks plants, which cast no shadow
        for (let c = 0; c < 4; c++) {
          const v = (c + turn) % 4;
          const o = at + c * 8;
          const [x, y, z] = [q.p[v * 3], q.p[v * 3 + 1], q.p[v * 3 + 2]];
          m.f32[o] = cx + x;
          m.f32[o + 1] = cy + y;
          m.f32[o + 2] = cz + z;
          m.i8.set([n[0] * 127, n[1] * 127, n[2] * 127, 0], (o + 3) * 4);
          m.u16.set([q.uv[v * 2], q.uv[v * 2 + 1], q.layer, cy + FLOOR], (o + 4) * 2);
          const [u, w] = [q.p[v * 3 + a], q.p[v * 3 + b]].map((t) => Math.max(0, Math.min(1, t)));
          const mix = (e) => (e[0] * (1 - u) + e[1] * u) * (1 - w) + (e[2] * (1 - u) + e[3] * u) * w;
          m.u8.set([shade[v] * 255, mix(skyAt) * 17, mix(lampAt) * 17, bright], (o + 6) * 4);
          const sway = s.wave && (flat || s.id.startsWith("tall")) ? (y > 0.5 ? 255 : 0) : s.wave ? 90 : 0;
          m.u8.set(q.tint ? [...s.tint, sway] : [255, 255, 255, sway], (o + 7) * 4);
        }
      };

      if (s.liquid) {
        const [layer] = this.models[s.liquid];
        const top = states[grid[i + AREA]]?.liquid === s.liquid ? 1 : 0.875;
        for (let d = 0; d < 6; d++) {
          const j = grid[i + STEP[d]];
          if (states[j]?.liquid === s.liquid || (d !== 2 && solid[j])) continue;
          emit({ ...face(d, top), layer, soft: s.liquid === "water", cull: d === 2 && top < 1 ? -1 : d, dir: d, tint: 1 });
        }
        continue;
      }
      if (s.pick.length) for (const q of s.pick[s.pick.length > 1 ? Math.floor(noise(cx, cy + 31, cz) * s.pick.length) : 0]) emit(q);
      for (const p of s.all) for (const q of p) emit(q);
    }
    // A build that lost all its blocks still has to replace its old mesh.
    for (const o of owners) if (o && !out.has(o * 1000)) out.set(o * 1000, { owner: o, chunk: 0, solid: new Quads(1), cut: new Quads(1), soft: new Quads(1) });
    return [...out.values()].map((m) => ({ ...m, ...Object.fromEntries(KINDS.map((k) => [k, m[k].done()])) }));
  }
}

function face(d, h) {
  const p = [
    [1, h, 1, 1, 0, 1, 1, 0, 0, 1, h, 0], [0, h, 0, 0, 0, 0, 0, 0, 1, 0, h, 1], [0, h, 0, 0, h, 1, 1, h, 1, 1, h, 0],
    [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1], [0, h, 1, 0, 0, 1, 1, 0, 1, 1, h, 1], [1, h, 0, 1, 0, 0, 0, 0, 0, 0, h, 0],
  ][d];
  return { p, uv: [0, 0, 0, 4096, 4096, 4096, 4096, 0] };
}
