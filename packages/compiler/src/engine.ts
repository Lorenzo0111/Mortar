import {
  applyTransform, compose, hash3, hashString, hostSpec, IDENTITY, isBlockState, isFamilyRef, rotation,
  type Bounds, type CsgMode, type HostApi, type Layer, type Material, type MaterialContext, type SetOptions, type Transform,
} from "@mortar-build/core";
import {
  componentName, isElement, providedContext, setContextReader, type Context, type MortarElement, type MortarNode, type SourceLocation,
} from "@mortar-build/jsx";
import { parseBlockSpec, suggest, type BlockState, type Registry, type StateInput } from "@mortar-build/registry";
import { BlockMap, inRange, key, Palette, unkey } from "./blockmap.js";
import type { Diagnostic } from "./diagnostics.js";
import type { SourceMapper } from "./sourcemap.js";

export interface EngineOptions {
  registry: Registry;
  seed: number;
  strictOverlap: boolean;
  maxBlocks: number;
  maxDepth: number;
  maxElements: number;
  mapper?: SourceMapper;
}

interface Sink {
  write(x: number, y: number, z: number, state: number, node: number, owner: number): void;
  read(x: number, y: number, z: number): number | undefined;
}

class BoundsSink implements Sink {
  bounds: Bounds | null = null;
  write(x: number, y: number, z: number): void {
    const b = this.bounds;
    if (!b) this.bounds = { min: [x, y, z], max: [x, y, z] };
    else {
      if (x < b.min[0]) b.min[0] = x; if (y < b.min[1]) b.min[1] = y; if (z < b.min[2]) b.min[2] = z;
      if (x > b.max[0]) b.max[0] = x; if (y > b.max[1]) b.max[1] = y; if (z > b.max[2]) b.max[2] = z;
    }
  }
  read(): undefined {
    return undefined;
  }
}

class MapSink implements Sink {
  constructor(readonly map: BlockMap, private engine: Engine, private checkOverlap: boolean) {}
  write(x: number, y: number, z: number, state: number, node: number, owner: number): void {
    if (!inRange(x, y, z)) return this.engine.outOfRange(x, y, z);
    const k = key(x, y, z);
    if (this.checkOverlap) this.engine.checkOverlap(this.map, k, state, owner);
    this.map.set(k, state, node, owner);
    if (this.map.size > this.engine.opts.maxBlocks) this.engine.tooBig();
  }
  read(x: number, y: number, z: number): number | undefined {
    return inRange(x, y, z) ? this.map.states.get(key(x, y, z)) : undefined;
  }
}

class LayerImpl implements Layer {
  constructor(readonly map: BlockMap) {}
  get size(): number {
    return this.map.size;
  }
}

interface Frame {
  transform: Transform;
  sink: Sink;
  contexts: Map<symbol, unknown>;
  path: string;
  owner: number;
  loc?: SourceLocation;
  depth: number;
  measuring: boolean;
}

class LimitError extends Error {}

export interface NodeInfo {
  id: number;
  path: string;
  loc?: SourceLocation;
}

export interface MarkerInfo {
  name: string;
  pos: [number, number, number];
  path: string;
}

export class Engine {
  readonly palette = new Palette();
  readonly map = new BlockMap();
  readonly diagnostics: Diagnostic[] = [];
  readonly nodes: NodeInfo[] = [];
  readonly markers: MarkerInfo[] = [];
  private nodeIds = new Map<string, number>();
  private diagKeys = new Set<string>();
  private resolveCache = new Map<string, number | null>();
  private overlaps = new Map<string, { count: number; pos: [number, number, number] }>();
  private elements = 0;
  readonly air: number;

  constructor(readonly opts: EngineOptions) {
    this.air = this.palette.intern({ id: "air", props: {} });
    this.nodeId("(root)");
  }

  get registry(): Registry {
    return this.opts.registry;
  }

  run(root: MortarNode, transform: Transform = IDENTITY): void {
    const frame: Frame = {
      transform,
      sink: new MapSink(this.map, this, this.opts.strictOverlap),
      contexts: new Map(),
      path: "",
      owner: 0,
      depth: 0,
      measuring: false,
    };
    try {
      this.walkChildren(root, frame);
    } catch (e) {
      if (!(e instanceof LimitError)) throw e;
    }
    for (const [pair, o] of this.overlaps) {
      const [a, b] = pair.split("\u0000");
      this.report(frame, {
        severity: "warning",
        code: "overlap",
        message: `<${b}> overlaps <${a}> at ${o.count} block${o.count === 1 ? "" : "s"}; the later one wins`,
        pos: o.pos,
        fix: "move one of them, or wrap intentional overlaps in a single component",
      }, true);
    }
  }

  nodeId(path: string, loc?: SourceLocation): number {
    let id = this.nodeIds.get(path);
    if (id === undefined) {
      id = this.nodes.length;
      this.nodes.push({ id, path, loc });
      this.nodeIds.set(path, id);
    }
    return id;
  }

  report(frame: Frame, d: Omit<Diagnostic, "path" | "loc"> & { loc?: Diagnostic["loc"] }, force = false): void {
    if (frame.measuring && !force) return;
    const diag: Diagnostic = { ...d, path: frame.path || undefined, loc: d.loc ?? frame.loc };
    const k = `${diag.severity}|${diag.code}|${diag.message}|${diag.path}`;
    if (this.diagKeys.has(k)) return;
    this.diagKeys.add(k);
    this.diagnostics.push(diag);
  }

  outOfRange(x: number, y: number, z: number): void {
    this.diagnostics.push({ severity: "error", code: "out-of-range", message: `block at ${x},${y},${z} is outside the supported range (±65535)` });
    throw new LimitError();
  }

  tooBig(): void {
    this.diagnostics.push({
      severity: "error",
      code: "too-many-blocks",
      message: `the build places more than ${this.opts.maxBlocks.toLocaleString("en")} blocks; stopped`,
      fix: "check for runaway loops or very large sizes, or raise maxBlocks",
    });
    throw new LimitError();
  }

  checkOverlap(map: BlockMap, k: number, state: number, owner: number): void {
    const prevOwner = map.owners.get(k);
    if (prevOwner === undefined || prevOwner === owner || state === this.air || map.states.get(k) === this.air) return;
    const a = this.nodes[prevOwner]!.path;
    const b = this.nodes[owner]!.path;
    if (a.startsWith(b) || b.startsWith(a)) return;
    const pair = `${a}\u0000${b}`;
    const o = this.overlaps.get(pair);
    if (o) o.count++;
    else this.overlaps.set(pair, { count: 1, pos: unkey(k) });
  }

  // ---- tree walking ----

  walkChildren(node: MortarNode, frame: Frame): void {
    const items: MortarElement<any>[] = [];
    const flatten = (n: MortarNode) => {
      if (n === null || n === undefined || typeof n === "boolean") return;
      if (Array.isArray(n)) for (const c of n as MortarNode[]) flatten(c);
      else if (isElement(n)) items.push(n);
      else {
        this.report(frame, {
          severity: "error",
          code: "invalid-child",
          message: `invalid child ${JSON.stringify(n)}: only elements can be children (text and numbers are not supported)`,
          fix: "remove the text, or wrap values in a component",
        });
      }
    };
    flatten(node);
    const counts = new Map<string, number>();
    for (const el of items) {
      const name = this.segmentName(el);
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const seen = new Map<string, number>();
    for (const el of items) {
      const name = this.segmentName(el);
      let segment: string | undefined;
      if (name) {
        const i = seen.get(name) ?? 0;
        seen.set(name, i + 1);
        segment = el.key !== null ? `${name}[${el.key}]` : counts.get(name)! > 1 ? `${name}[${i}]` : name;
      }
      this.walkElement(el, frame, segment);
    }
  }

  private segmentName(el: MortarElement<any>): string | undefined {
    if (providedContext(el.type)) return undefined;
    const name = componentName(el.type);
    if (name === "Fragment" || name.endsWith(".Consumer") || name === "Theme") return undefined;
    const custom = (el.props as { name?: unknown } | null)?.name;
    return typeof custom === "string" && hostSpec(el.type)?.name === "Group" ? custom : name;
  }

  private walkElement(el: MortarElement<any>, parent: Frame, segment: string | undefined): void {
    if (++this.elements > this.opts.maxElements) {
      this.diagnostics.push({ severity: "error", code: "too-many-elements", message: `more than ${this.opts.maxElements} elements; stopped` });
      throw new LimitError();
    }
    if (parent.depth > this.opts.maxDepth) {
      this.report(parent, { severity: "error", code: "too-deep", message: `component nesting deeper than ${this.opts.maxDepth}; is a component rendering itself?` });
      throw new LimitError();
    }
    const path = segment ? (parent.path ? `${parent.path} > ${segment}` : segment) : parent.path;
    const loc = el.loc ? this.mapLoc(el.loc) : parent.loc;
    const frame: Frame = { ...parent, path, loc, depth: parent.depth + 1 };
    const props = (el.props ?? {}) as Record<string, unknown>;

    const ctx = providedContext(el.type);
    if (ctx) {
      frame.contexts = new Map(parent.contexts);
      frame.contexts.set(ctx.id, props.value);
      return this.walkChildren(props.children as MortarNode, frame);
    }

    const host = hostSpec(el.type);
    if (host) {
      const api = new Api(this, frame, this.nodeId(path, loc));
      try {
        host.render(props, api);
      } catch (e) {
        if (e instanceof LimitError) throw e;
        this.report(frame, { severity: "error", code: "primitive-error", message: `<${host.name}> failed: ${errorMessage(e)}` });
      }
      return;
    }

    // A function component: it owns the blocks it renders (for overlap warnings).
    const name = componentName(el.type);
    if (segment && name !== "Fragment") frame.owner = this.nodeId(path, loc);
    let result: MortarNode;
    const prev = setContextReader(<T>(c: Context<T>) => (frame.contexts.has(c.id) ? (frame.contexts.get(c.id) as T) : c.defaultValue));
    try {
      result = el.type(props);
    } catch (e) {
      if (e instanceof LimitError) throw e;
      const where = this.opts.mapper?.locate(e);
      this.report(frame, {
        severity: "error",
        code: "component-error",
        message: `<${name}> threw: ${errorMessage(e)}`,
        loc: where ?? frame.loc,
      });
      return;
    } finally {
      setContextReader(prev);
    }
    this.walkChildren(result, frame);
  }

  private mapLoc(loc: SourceLocation): SourceLocation {
    return this.opts.mapper?.original(loc) ?? loc;
  }

  // ---- materials ----

  /** Resolves a material at a world position to a palette index (null: place nothing). */
  resolveMaterial(api: Api, material: Material | null | undefined, states: StateInput | undefined, soft: boolean, world: [number, number, number], local: [number, number, number], depth = 0): number | null {
    if (material === null || material === undefined) return null;
    if (typeof material === "function") {
      if (depth > 8) {
        api.error("material function nesting is too deep");
        return null;
      }
      const seed = this.opts.seed;
      const ctx: MaterialContext = {
        x: world[0], y: world[1], z: world[2], local, seed,
        random: (salt = 0) => hash3(world[0], world[1], world[2], seed, salt) / 4294967296,
      };
      let next: Material | null | undefined;
      try {
        next = material(ctx);
      } catch (e) {
        api.error(`material function threw: ${errorMessage(e)}`);
        return null;
      }
      return this.resolveMaterial(api, next, states, soft, world, local, depth + 1);
    }
    const t = api.transform;
    const cacheKey = `${typeof material === "string" ? material : JSON.stringify(material)}|${states ? JSON.stringify(states) : ""}|${soft ? 1 : 0}|${t.m.join(",")}`;
    const cached = this.resolveCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const state = this.resolveStatic(api, material, states, soft);
    const idx = state ? this.palette.intern(this.transformState(state, t)) : null;
    this.resolveCache.set(cacheKey, idx);
    return idx;
  }

  private resolveStatic(api: Api, material: Exclude<Material, Function>, states: StateInput | undefined, soft: boolean): BlockState | undefined {
    const reg = this.registry;
    let spec: string | BlockState;
    let extra: StateInput | undefined;
    if (typeof material === "string") spec = material;
    else if (isFamilyRef(material)) {
      const id = reg.familyBlock(material.family, material.part);
      if (!id) {
        const fam = reg.families[material.family];
        if (!fam) {
          const near = suggest(material.family, Object.keys(reg.families), 3);
          api.error(`unknown material family "${material.family}".${near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(", ")}?` : ""}`, near[0], "unknown-family");
        } else {
          api.error(`family "${material.family}" has no "${material.part}". It has: ${Object.keys(fam).join(", ")}.`, suggest(material.part, Object.keys(fam), 1)[0], "unknown-family-part");
        }
        return undefined;
      }
      spec = id;
      extra = material.states;
    } else if (isBlockState(material)) spec = material;
    else {
      api.error(`invalid material ${JSON.stringify(material)}: use a block ID ("stone"), a family part ({ family: "oak", part: "stairs" }), or pattern()`, undefined, "invalid-material");
      return undefined;
    }
    const { state, problems } = reg.resolve(spec, extra);
    for (const p of problems) {
      const code = p.message.startsWith("unknown block") ? "unknown-block" : p.message.includes("renamed") ? "renamed-block" : "invalid-state";
      if (p.severity === "error") api.error(p.message, p.fix, code);
      else api.warn(p.message, p.fix, code);
    }
    if (!state) return undefined;
    if (!states || Object.keys(states).length === 0) return state;
    const info = reg.info(state.id)!;
    const props = { ...state.props };
    for (const [k, v] of Object.entries(states)) {
      const value = String(v);
      const allowed = info.props[k];
      if (!allowed || !allowed.includes(value)) {
        if (soft) continue;
        const r = reg.resolve({ id: state.id, props: { [k]: value } });
        for (const p of r.problems) api.error(p.message, p.fix, "invalid-state");
        continue;
      }
      props[k] = value;
    }
    return { id: state.id, props };
  }

  transformState(state: BlockState, t: Transform): BlockState {
    const [a, b, c, d] = t.m;
    if (a === 1 && b === 0 && c === 0 && d === 1) return state;
    let s = state;
    let m: readonly number[] = t.m;
    if (a * d - b * c < 0) {
      s = this.registry.mirror(s, "x");
      m = [-a, b, -c, d];
    }
    for (let k = 0; k < 4; k++) {
      const r = rotation(k).m;
      if (r[0] === m[0] && r[1] === m[1] && r[2] === m[2] && r[3] === m[3]) return this.registry.rotate(s, k);
    }
    return s;
  }

  resolvePart(material: Material | undefined, part: string): string | undefined {
    if (material === undefined || typeof material === "function") return undefined;
    const reg = this.registry;
    if (typeof material === "string") {
      if (reg.families[material]) return reg.familyBlock(material, part);
      const parsed = parseBlockSpec(material);
      if ("error" in parsed || !reg.has(parsed.id)) return part === "full" ? material : undefined;
      const fam = reg.familyOf(parsed.id);
      if (fam && fam[1] === part) return material;
      if (parsed.id.endsWith(`_${part}`)) return material;
      if (fam) return reg.familyBlock(fam[0], part) ?? (part === "full" ? material : undefined);
      return part === "full" ? material : undefined;
    }
    if (isFamilyRef(material)) return reg.familyBlock(material.family, part);
    if (isBlockState(material)) return this.resolvePart(material.id, part);
    const value = (material as Record<string, Material | undefined>)[part];
    return typeof value === "string" ? value : undefined;
  }

  measure(frame: Frame, children: MortarNode): Bounds | null {
    const sink = new BoundsSink();
    this.walkChildren(children, { ...frame, transform: IDENTITY, sink, measuring: true });
    return sink.bounds;
  }

  layer(frame: Frame, children: MortarNode): LayerImpl {
    const map = new BlockMap();
    this.walkChildren(children, { ...frame, sink: new MapSink(map, this, false) });
    return new LayerImpl(map);
  }
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The HostApi given to each primitive while it renders. */
class Api implements HostApi {
  transform: Transform;
  private counter = 0;

  constructor(private engine: Engine, private frame: Frame, private node: number) {
    this.transform = frame.transform;
  }

  get registry(): Registry {
    return this.engine.registry;
  }
  get path(): string {
    return this.frame.path;
  }
  get seed(): number {
    return hashString(this.frame.path, this.engine.opts.seed);
  }

  random(salt: number | string = 0): number {
    const s = typeof salt === "string" ? hashString(salt) : salt;
    return hash3(this.counter++, 0, 0, this.seed, s) / 4294967296;
  }

  private current(): Frame {
    return this.transform === this.frame.transform ? this.frame : { ...this.frame, transform: this.transform };
  }

  set(x: number, y: number, z: number, material: Material | null | undefined, states?: StateInput, options?: SetOptions): void {
    if (material === null || material === undefined) return;
    const world = applyTransform(this.transform, x, y, z);
    if (this.frame.measuring) {
      this.frame.sink.write(world[0], world[1], world[2], 0, this.node, this.frame.owner);
      return;
    }
    const idx = this.engine.resolveMaterial(this, material, states, options?.soft ?? true, world, [x, y, z]);
    if (idx === null) return;
    this.frame.sink.write(world[0], world[1], world[2], idx, this.node, this.frame.owner);
  }

  carve(x: number, y: number, z: number): void {
    const [wx, wy, wz] = applyTransform(this.transform, x, y, z);
    this.frame.sink.write(wx, wy, wz, this.engine.air, this.node, this.frame.owner);
  }

  get(x: number, y: number, z: number): BlockState | undefined {
    const [wx, wy, wz] = applyTransform(this.transform, x, y, z);
    const i = this.frame.sink.read(wx, wy, wz);
    return i === undefined ? undefined : this.engine.palette.states[i];
  }

  resolve(material: Material, x = 0, y = 0, z = 0): BlockState | undefined {
    const world = applyTransform(this.transform, x, y, z);
    const idx = this.engine.resolveMaterial(this, material, undefined, true, world, [x, y, z]);
    return idx === null ? undefined : this.engine.palette.states[idx];
  }

  part(material: Material | undefined, part: string): string | undefined {
    return this.engine.resolvePart(material, part);
  }

  render(children: MortarNode): void {
    this.engine.walkChildren(children, this.current());
  }

  transformed(t: Transform, children: MortarNode | (() => void)): void {
    const next = compose(this.transform, t);
    if (typeof children === "function") {
      const prev = this.transform;
      this.transform = next;
      try {
        children();
      } finally {
        this.transform = prev;
      }
    } else {
      this.engine.walkChildren(children, { ...this.frame, transform: next });
    }
  }

  measure(children: MortarNode): Bounds | null {
    return this.engine.measure(this.current(), children);
  }

  layer(children: MortarNode): Layer {
    if (this.frame.measuring) {
      this.engine.walkChildren(children, this.current());
      return new LayerImpl(new BlockMap());
    }
    return this.engine.layer(this.current(), children);
  }

  commit(layers: Layer[], mode: CsgMode, options: { carve?: boolean } = {}): void {
    if (this.frame.measuring || layers.length === 0) return;
    const maps = layers.map((l) => (l as LayerImpl).map);
    const sink = this.frame.sink;
    const write = (m: BlockMap, k: number, state = m.states.get(k)!) => {
      const [x, y, z] = unkey(k);
      sink.write(x, y, z, state, m.nodes.get(k)!, m.owners.get(k)!);
    };
    if (mode === "union") {
      for (const m of maps) for (const k of m.states.keys()) write(m, k);
      return;
    }
    const [base, ...rest] = maps as [BlockMap, ...BlockMap[]];
    for (const k of base.states.keys()) {
      const hit = (m: BlockMap) => m.states.has(k);
      if (mode === "subtract") {
        if (rest.some(hit)) {
          if (options.carve ?? true) write(base, k, this.engine.air);
        } else write(base, k);
      } else if (rest.every(hit)) write(base, k);
    }
  }

  context<T>(ctx: Context<T>): T {
    return this.frame.contexts.has(ctx.id) ? (this.frame.contexts.get(ctx.id) as T) : ctx.defaultValue;
  }

  marker(name: string, x: number, y: number, z: number): void {
    const pos = applyTransform(this.transform, x, y, z);
    if (this.frame.measuring) return;
    // Reused components (e.g. several kit houses) give repeated names: entrance, entrance-2, entrance-3…
    let unique = name;
    for (let n = 2; this.engine.markers.some((m) => m.name === unique); n++) unique = `${name}-${n}`;
    this.engine.markers.push({ name: unique, pos, path: this.frame.path });
  }

  error(message: string, fix?: string, code = "invalid-prop"): void {
    this.engine.report(this.frame, { severity: "error", code, message: this.prefix(message), fix });
  }

  warn(message: string, fix?: string, code = "warning"): void {
    this.engine.report(this.frame, { severity: "warning", code, message: this.prefix(message), fix });
  }

  private prefix(message: string): string {
    const last = this.frame.path.split(" > ").pop() ?? "";
    const name = last.replace(/\[.*\]$/, "");
    return name ? `<${name}>: ${message}` : message;
  }

  oneOf<T extends string>(prop: string, value: unknown, allowed: readonly T[]): value is T {
    if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return true;
    const near = typeof value === "string" ? suggest(value, allowed, 1) : [];
    this.error(`${value === undefined ? `missing ${prop}` : `unknown ${prop} ${JSON.stringify(value)}`}. Valid: ${allowed.join(", ")}.`, near[0] ? `${prop}="${near[0]}"` : undefined);
    return false;
  }
}
