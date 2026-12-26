import {
  counterClockwise, directionAxis, DIRECTION_VECTORS, HORIZONTALS, isHorizontal, opposite,
  type BlockState, type Direction, type Horizontal, type Registry,
} from "@mortar-build/registry";
import { key, unkey, type BlockMap, type Palette } from "./blockmap.js";
import type { Diagnostic } from "./diagnostics.js";

interface Ctx {
  map: BlockMap;
  palette: Palette;
  reg: Registry;
}

function neighbor(k: number, dir: Direction): number {
  const [x, y, z] = unkey(k);
  const [dx, dy, dz] = DIRECTION_VECTORS[dir];
  return key(x + dx, y + dy, z + dz);
}

function stateAt(c: Ctx, k: number): BlockState | undefined {
  const i = c.map.states.get(k);
  return i === undefined ? undefined : c.palette.states[i];
}

function put(c: Ctx, k: number, state: BlockState, from: number): void {
  c.map.set(k, c.palette.intern(state), c.map.nodes.get(from) ?? 0, c.map.owners.get(from) ?? 0);
}

function update(c: Ctx, k: number, props: Record<string, string>): void {
  const s = stateAt(c, k)!;
  const info = c.reg.info(s.id)!;
  const next = { ...s.props };
  let changed = false;
  for (const [p, v] of Object.entries(props)) {
    if (info.props[p]?.includes(v) && next[p] !== v) {
      next[p] = v;
      changed = true;
    }
  }
  if (changed) c.map.states.set(k, c.palette.intern({ id: s.id, props: next }));
}

/** Places missing door/tall-plant halves and bed heads/feet. */
function completeMultiBlocks(c: Ctx): void {
  for (const [k, i] of [...c.map.states]) {
    const s = c.palette.states[i]!;
    if (c.reg.is("doubleHalf", s.id)) {
      const other = s.props.half === "lower" ? neighbor(k, "up") : neighbor(k, "down");
      if (!c.map.states.has(other)) put(c, other, { id: s.id, props: { ...s.props, half: s.props.half === "lower" ? "upper" : "lower" } }, k);
    } else if (c.reg.is("bed", s.id) && isHorizontal(s.props.facing ?? "")) {
      const facing = s.props.facing as Horizontal;
      const other = s.props.part === "foot" ? neighbor(k, facing) : neighbor(k, opposite(facing));
      if (!c.map.states.has(other)) put(c, other, { id: s.id, props: { ...s.props, part: s.props.part === "foot" ? "head" : "foot" } }, k);
    }
  }
}

/** Stair corner shapes, using Minecraft's own rule (StairBlock.getStairsShape). */
function stairShapes(c: Ctx): void {
  const changes: [number, string][] = [];
  const isStairs = (s: BlockState | undefined): s is BlockState => !!s && c.reg.is("stairs", s.id);
  for (const [k, i] of c.map.states) {
    const s = c.palette.states[i]!;
    if (!c.reg.is("stairs", s.id)) continue;
    const dir = s.props.facing as Horizontal;
    const half = s.props.half;
    const canTakeShape = (face: Horizontal) => {
      const o = stateAt(c, neighbor(k, face));
      return !isStairs(o) || o.props.facing !== dir || o.props.half !== half;
    };
    let shape = "straight";
    const front = stateAt(c, neighbor(k, dir));
    const back = stateAt(c, neighbor(k, opposite(dir)));
    if (isStairs(front) && front.props.half === half) {
      const d1 = front.props.facing as Horizontal;
      if (directionAxis(d1) !== directionAxis(dir) && canTakeShape(opposite(d1))) shape = d1 === counterClockwise(dir) ? "outer_left" : "outer_right";
    }
    if (shape === "straight" && isStairs(back) && back.props.half === half) {
      const d2 = back.props.facing as Horizontal;
      if (directionAxis(d2) !== directionAxis(dir) && canTakeShape(d2)) shape = d2 === counterClockwise(dir) ? "inner_left" : "inner_right";
    }
    if (s.props.shape !== shape) changes.push([k, shape]);
  }
  for (const [k, shape] of changes) update(c, k, { shape });
}

/** Fence, pane, bar and wall connections. */
function connections(c: Ctx): void {
  const { reg } = c;
  const solid = (s: BlockState) => reg.is("fullCube", s.id) && !reg.is("leaves", s.id);
  const gateConnects = (s: BlockState, dir: Horizontal) =>
    reg.is("fenceGates", s.id) && isHorizontal(s.props.facing ?? "") && directionAxis(s.props.facing as Horizontal) !== directionAxis(dir);
  const changes: [number, Record<string, string>][] = [];
  for (const [k, i] of c.map.states) {
    const s = c.palette.states[i]!;
    const fence = reg.is("fences", s.id);
    const pane = reg.is("panes", s.id);
    const wall = reg.is("walls", s.id);
    if (!fence && !pane && !wall) continue;
    const props: Record<string, string> = {};
    const connected: Horizontal[] = [];
    for (const dir of HORIZONTALS) {
      const n = stateAt(c, neighbor(k, dir));
      let joins = false;
      if (n) {
        if (fence) joins = (reg.is("fences", n.id) && (n.id === s.id || (reg.is("woodenFences", n.id) && reg.is("woodenFences", s.id)))) || gateConnects(n, dir) || solid(n);
        else if (pane) joins = reg.is("panes", n.id) || reg.is("walls", n.id) || solid(n);
        else joins = reg.is("walls", n.id) || reg.is("panes", n.id) || gateConnects(n, dir) || solid(n);
      }
      if (joins) connected.push(dir);
      if (wall) {
        const above = stateAt(c, neighbor(k, "up"));
        props[dir] = joins ? (above && solid(above) ? "tall" : "low") : "none";
      } else props[dir] = String(joins);
    }
    if (wall) {
      const straight = connected.length === 2 && directionAxis(connected[0]!) === directionAxis(connected[1]!);
      props.up = String(!straight);
    }
    changes.push([k, props]);
  }
  for (const [k, props] of changes) update(c, k, props);
}

function supportDirection(s: BlockState): Direction | undefined {
  if (s.id.includes("hanging")) return undefined;
  const facing = s.props.facing;
  if (s.props.face) {
    if (s.props.face === "floor") return "down";
    if (s.props.face === "ceiling") return "up";
    return facing && isHorizontal(facing) ? opposite(facing) : undefined;
  }
  if ((s.id.includes("wall_") || s.id === "ladder" || s.id === "tripwire_hook") && facing && isHorizontal(facing)) return opposite(facing);
  return "down";
}

/** Warnings for blocks that would pop off or fall when the build is pasted. */
function supportWarnings(c: Ctx): Diagnostic[] {
  const { reg } = c;
  const empty = (s: BlockState | undefined) => !s || reg.is("air", s.id) || reg.is("liquids", s.id);
  const unsupported = new Map<string, { count: number; pos: [number, number, number] }>();
  const falling = new Map<string, { count: number; pos: [number, number, number] }>();
  const add = (m: typeof unsupported, id: string, k: number) => {
    const e = m.get(id);
    if (e) e.count++;
    else m.set(id, { count: 1, pos: unkey(k) });
  };
  // The bottom layer rests on whatever terrain it is pasted onto, so only check above it.
  let minY = Infinity;
  for (const k of c.map.states.keys()) minY = Math.min(minY, unkey(k)[1]);
  for (const [k, i] of c.map.states) {
    const s = c.palette.states[i]!;
    const bottom = unkey(k)[1] === minY;
    if (reg.is("support", s.id) && !(bottom && supportDirection(s) === "down")) {
      const dir = supportDirection(s);
      if (dir && empty(stateAt(c, neighbor(k, dir)))) add(unsupported, s.id, k);
    }
    if (reg.is("gravity", s.id) && !bottom && empty(stateAt(c, neighbor(k, "down")))) add(falling, s.id, k);
  }
  const out: Diagnostic[] = [];
  for (const [id, e] of unsupported) {
    out.push({
      severity: "warning",
      code: "unsupported-block",
      message: `${e.count} ${id} block${e.count === 1 ? " has" : "s have"} nothing to attach to and will break when placed`,
      pos: e.pos,
      fix: "put a solid block behind or below it",
    });
  }
  for (const [id, e] of falling) {
    out.push({
      severity: "warning",
      code: "falling-block",
      message: `${e.count} ${id} block${e.count === 1 ? " is" : "s are"} over air and will fall`,
      pos: e.pos,
      fix: "put a solid block below it",
    });
  }
  return out;
}

export function postProcess(map: BlockMap, palette: Palette, reg: Registry): Diagnostic[] {
  const c: Ctx = { map, palette, reg };
  completeMultiBlocks(c);
  stairShapes(c);
  connections(c);
  return supportWarnings(c);
}
