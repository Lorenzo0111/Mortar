import { PLACES } from "./places.js";

/** The voxel world: x and z run from -HALF, y from -FLOOR. */
export const HALF = 112;
export const SIDE = HALF * 2;
export const FLOOR = 9;
export const HEIGHT = 80;
/** Cell the sea's top block sits in; its surface is 14/16 up. */
export const SEA = -2;

export const noise = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 1911520717);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise with features about `s` blocks across. */
const drift = (x, z, s, seed) => {
  const [i, j] = [Math.floor(x / s), Math.floor(z / s)];
  const f = (t) => t * t * (3 - 2 * t);
  const [u, v] = [f(x / s - i), f(z / s - j)];
  const n = (a, b) => noise(a, seed, b);
  return (n(i, j) * (1 - u) + n(i + 1, j) * u) * (1 - v) + (n(i, j + 1) * (1 - u) + n(i + 1, j + 1) * u) * v;
};

const ROADS = [
  [[15, 60], [17, 17], [-28, 18], [-36, 2], [-49, -20]],
  [[17, 17], [56, 17], [61, 30]],
  [[-28, 18], [-41, 32]],
  [[16, 24], [16, 41], [9, 43]],
  [[25, 17], [25, -14], [4, -30], [-8, -33]],
  [[25, -14], [40, -27], [58, -20], [64, -17]],
];
const toLine = (x, z, [ax, az], [bx, bz]) => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

/** Fills the world with the island. `boxes` are the plots of the original builds: [x0, z0, x1, z1]. */
export function buildLand(set, boxes) {
  const shore = new Float32Array(SIDE * SIDE);
  const plots = Object.values(boxes);
  const nearPlot = (x, z) => Math.min(...plots.map(([a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d))));
  const dry = Object.entries(boxes).filter(([n]) => n !== "pier").map(([, b]) => b);
  for (let i = 0; i < SIDE; i++) for (let j = 0; j < SIDE; j++) {
    const [x, z] = [i - HALF, j - HALF];
    const a = Math.atan2(z, x);
    let d = 80 + 5 * Math.sin(a * 3 + 1) + 4 * Math.sin(a * 5 + 2) + 2 * Math.sin(a * 11) - Math.hypot((x + 0.5) * 0.92, (z + 0.5) * 1.02);
    // Every build keeps solid ground around it.
    for (const [ax, az, bx, bz] of dry) d = Math.max(d, 8 - Math.hypot(Math.max(ax - x, 0, x - bx), Math.max(az - z, 0, z - bz)));
    d += (drift(x, z, 7, 3) - 0.5) * 3;
    shore[i + j * SIDE] = d;
    const r = noise(x, 1, z);
    if (d < 4 + 2 * drift(x, z, 5, 4)) {
      const top = d > 0 ? SEA : Math.max(-FLOOR + 1, SEA - Math.ceil(-d * 0.4));
      const bed = d < -4 && drift(x, z, 6, 5) > 0.62 ? "gravel" : "sand";
      for (let y = -FLOOR; y <= top; y++) set(x, y, z, y > top - 2 ? bed : "sandstone");
      for (let y = top + 1; y <= SEA; y++) set(x, y, z, "sea");
      if (d < -5 && top < SEA - 3 && r > 0.97) set(x, top + 1, z, "seagrass");
      continue;
    }
    const road = Math.min(...ROADS.flatMap((line) => line.slice(1).map((p, k) => toLine(x, z, line[k], p))));
    const plot = nearPlot(x, z);
    let top = "grass_block[snowy=false]";
    if (road < 1.3 + 0.8 * noise(x, 2, z) && plot > 0) top = r > 0.86 ? "gravel" : r > 0.72 ? "coarse_dirt" : "dirt_path";
    for (let y = -FLOOR; y < -1; y++) set(x, y, z, y > -4 ? "dirt" : "stone");
    set(x, -1, z, top);
    if (top[0] !== "g" || top === "gravel" || plot < 2.5) continue;
    const lush = drift(x, z, 11, 6);
    if (r < 0.05 + 0.34 * lush * lush) {
      if (noise(x, 9, z) > 0.9) {
        set(x, 0, z, "tall_grass[half=lower]");
        set(x, 1, z, "tall_grass[half=upper]");
      } else set(x, 0, z, "short_grass");
    } else if (r > 0.985 - 0.05 * drift(x, z, 9, 7)) set(x, 0, z, ["dandelion", "poppy", "cornflower", "oxeye_daisy", "azure_bluet"][Math.floor(drift(x, z, 14, 8) * 4.99)]);
  }
  for (let n = 0; n < 260; n++) {
    const x = Math.floor(noise(n, 11, 1) * 180) - 90;
    const z = Math.floor(noise(n, 12, 1) * 180) - 90;
    const d = shore[x + HALF + (z + HALF) * SIDE];
    const road = Math.min(...ROADS.flatMap((line) => line.slice(1).map((p, k) => toLine(x, z, line[k], p))));
    if (d < 9 || nearPlot(x, z) < 5 || road < 5 || noise(n, 13, 1) > 0.42) continue;
    tree(set, x, z, n);
  }
  return shore;
}

function tree(set, x, z, n) {
  const kind = noise(n, 14, 1) > 0.7 ? "birch" : "oak";
  const h = 4 + Math.floor(noise(n, 15, 1) * 3);
  for (let y = h - 2; y <= h + 1; y++) {
    const r = y < h ? 2 : 1;
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      const corner = Math.abs(i) === r && Math.abs(j) === r;
      if (corner && (y > h || noise(x + i, y + 20, z + j) > 0.45)) continue;
      set(x + i, y, z + j, `${kind}_leaves[persistent=true]`);
    }
  }
  for (let y = 0; y < h; y++) set(x, y, z, `${kind}_log[axis=y]`);
  set(x, -1, z, "dirt");
}

/** The plot each build takes up, from its size when the site was built. */
export const plotsOf = (builds) => Object.fromEntries(Object.entries(builds).map(([name, b]) => {
  const [x, z] = PLACES[name];
  return [name, [x + b.min[0], z + b.min[2], x + b.min[0] + b.size[0] - 1, z + b.min[2] + b.size[2] - 1]];
}));
