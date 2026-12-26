/** Minimal NBT (Java edition, big-endian) writer and reader. */

export type Tag =
  | { type: "byte"; value: number }
  | { type: "short"; value: number }
  | { type: "int"; value: number }
  | { type: "long"; value: bigint }
  | { type: "float"; value: number }
  | { type: "double"; value: number }
  | { type: "byteArray"; value: Uint8Array }
  | { type: "string"; value: string }
  | { type: "list"; itemType: TagType; value: Tag[] }
  | { type: "compound"; value: Record<string, Tag> }
  | { type: "intArray"; value: Int32Array }
  | { type: "longArray"; value: BigInt64Array };

export type TagType = Tag["type"] | "end";
export type Compound = Extract<Tag, { type: "compound" }>;

const IDS: Record<TagType, number> = {
  end: 0, byte: 1, short: 2, int: 3, long: 4, float: 5, double: 6, byteArray: 7,
  string: 8, list: 9, compound: 10, intArray: 11, longArray: 12,
};
const TYPES = Object.fromEntries(Object.entries(IDS).map(([k, v]) => [v, k])) as Record<number, TagType>;

export const nbt = {
  byte: (value: number | boolean): Tag => ({ type: "byte", value: typeof value === "boolean" ? (value ? 1 : 0) : value }),
  short: (value: number): Tag => ({ type: "short", value }),
  int: (value: number): Tag => ({ type: "int", value }),
  long: (value: bigint | number): Tag => ({ type: "long", value: BigInt(value) }),
  float: (value: number): Tag => ({ type: "float", value }),
  double: (value: number): Tag => ({ type: "double", value }),
  string: (value: string): Tag => ({ type: "string", value }),
  byteArray: (value: Uint8Array): Tag => ({ type: "byteArray", value }),
  intArray: (value: Int32Array | number[]): Tag => ({ type: "intArray", value: value instanceof Int32Array ? value : Int32Array.from(value) }),
  longArray: (value: BigInt64Array): Tag => ({ type: "longArray", value }),
  list: (itemType: TagType, value: Tag[]): Tag => ({ type: "list", itemType: value.length === 0 ? (itemType ?? "end") : itemType, value }),
  compound: (value: Record<string, Tag | undefined>): Compound => ({
    type: "compound",
    value: Object.fromEntries(Object.entries(value).filter((e): e is [string, Tag] => e[1] !== undefined)),
  }),
};

/** Converts plain JSON-like data to NBT: integers → int, other numbers → double, arrays → lists. */
export function fromJson(value: unknown): Tag {
  if (typeof value === "boolean") return nbt.byte(value);
  if (typeof value === "number") return Number.isInteger(value) ? nbt.int(value) : nbt.double(value);
  if (typeof value === "bigint") return nbt.long(value);
  if (typeof value === "string") return nbt.string(value);
  if (Array.isArray(value)) {
    const items = value.map(fromJson);
    return nbt.list(items[0]?.type ?? "end", items);
  }
  if (value && typeof value === "object") {
    if ("type" in value && "value" in value) return value as Tag;
    return nbt.compound(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fromJson(v)])));
  }
  throw new TypeError(`cannot convert ${String(value)} to NBT`);
}

const encoder = new TextEncoder();

class Writer {
  /** Encoded compound keys: the same few names repeat for every block. */
  private keys = new Map<string, Uint8Array>();
  private buf = new Uint8Array(1024);
  private view = new DataView(this.buf.buffer);
  private pos = 0;

  private ensure(n: number) {
    if (this.pos + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.pos + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf);
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v: number) { this.ensure(1); this.view.setInt8(this.pos, v); this.pos += 1; }
  i16(v: number) { this.ensure(2); this.view.setInt16(this.pos, v); this.pos += 2; }
  u16(v: number) { this.ensure(2); this.view.setUint16(this.pos, v); this.pos += 2; }
  i32(v: number) { this.ensure(4); this.view.setInt32(this.pos, v); this.pos += 4; }
  i64(v: bigint) { this.ensure(8); this.view.setBigInt64(this.pos, BigInt.asIntN(64, v)); this.pos += 8; }
  f32(v: number) { this.ensure(4); this.view.setFloat32(this.pos, v); this.pos += 4; }
  f64(v: number) { this.ensure(8); this.view.setFloat64(this.pos, v); this.pos += 8; }
  bytes(b: Uint8Array) { this.ensure(b.length); this.buf.set(b, this.pos); this.pos += b.length; }
  str(s: string) { this.encoded(encoder.encode(s)); }
  key(s: string) {
    let b = this.keys.get(s);
    if (!b) this.keys.set(s, (b = encoder.encode(s)));
    this.encoded(b);
  }
  private encoded(b: Uint8Array) {
    if (b.length > 0xffff) throw new RangeError(`NBT strings are limited to 65535 bytes, got ${b.length}`);
    this.u16(b.length);
    this.bytes(b);
  }
  result() { return this.buf.slice(0, this.pos); }
}

function writePayload(w: Writer, tag: Tag): void {
  switch (tag.type) {
    case "byte": return w.u8(tag.value);
    case "short": return w.i16(tag.value);
    case "int": return w.i32(tag.value);
    case "long": return w.i64(tag.value);
    case "float": return w.f32(tag.value);
    case "double": return w.f64(tag.value);
    case "byteArray": w.i32(tag.value.length); return w.bytes(tag.value);
    case "string": return w.str(tag.value);
    case "list":
      w.u8(IDS[tag.value.length === 0 ? tag.itemType : tag.value[0]!.type]);
      w.i32(tag.value.length);
      for (const item of tag.value) writePayload(w, item);
      return;
    case "compound":
      for (const [name, child] of Object.entries(tag.value)) {
        w.u8(IDS[child.type]);
        w.key(name);
        writePayload(w, child);
      }
      return w.u8(0);
    case "intArray": w.i32(tag.value.length); for (const v of tag.value) w.i32(v); return;
    case "longArray": w.i32(tag.value.length); for (const v of tag.value) w.i64(v); return;
  }
}

/** Writes an uncompressed NBT document with a named root compound. */
export function writeNbt(root: Compound, rootName = ""): Uint8Array {
  const w = new Writer();
  w.u8(IDS.compound);
  w.str(rootName);
  writePayload(w, root);
  return w.result();
}

class Reader {
  private view: DataView;
  pos = 0;
  constructor(private buf: Uint8Array) {
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  u8() { return this.view.getUint8(this.pos++); }
  i8() { return this.view.getInt8(this.pos++); }
  i16() { const v = this.view.getInt16(this.pos); this.pos += 2; return v; }
  u16() { const v = this.view.getUint16(this.pos); this.pos += 2; return v; }
  i32() { const v = this.view.getInt32(this.pos); this.pos += 4; return v; }
  i64() { const v = this.view.getBigInt64(this.pos); this.pos += 8; return v; }
  f32() { const v = this.view.getFloat32(this.pos); this.pos += 4; return v; }
  f64() { const v = this.view.getFloat64(this.pos); this.pos += 8; return v; }
  bytes(n: number) { const b = this.buf.slice(this.pos, this.pos + n); this.pos += n; return b; }
  str() { return new TextDecoder().decode(this.bytes(this.u16())); }
}

function readPayload(r: Reader, type: TagType): Tag {
  switch (type) {
    case "byte": return { type, value: r.i8() };
    case "short": return { type, value: r.i16() };
    case "int": return { type, value: r.i32() };
    case "long": return { type, value: r.i64() };
    case "float": return { type, value: r.f32() };
    case "double": return { type, value: r.f64() };
    case "byteArray": return { type, value: r.bytes(r.i32()) };
    case "string": return { type, value: r.str() };
    case "list": {
      const itemType = TYPES[r.u8()]!;
      const n = r.i32();
      const value: Tag[] = [];
      for (let i = 0; i < n; i++) value.push(readPayload(r, itemType));
      return { type, itemType, value };
    }
    case "compound": {
      const value: Record<string, Tag> = {};
      for (;;) {
        const t = TYPES[r.u8()]!;
        if (t === "end") break;
        const name = r.str();
        value[name] = readPayload(r, t);
      }
      return { type, value };
    }
    case "intArray": { const n = r.i32(); const a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = r.i32(); return { type, value: a }; }
    case "longArray": { const n = r.i32(); const a = new BigInt64Array(n); for (let i = 0; i < n; i++) a[i] = r.i64(); return { type, value: a }; }
    case "end": throw new Error("unexpected end tag");
  }
}

/** Reads an uncompressed NBT document. */
export function readNbt(data: Uint8Array): { name: string; root: Compound } {
  const r = new Reader(data);
  if (r.u8() !== IDS.compound) throw new Error("NBT root is not a compound");
  const name = r.str();
  return { name, root: readPayload(r, "compound") as Compound };
}

/** Converts NBT to plain JSON-like values (for tests and debugging). */
export function toJson(tag: Tag): unknown {
  switch (tag.type) {
    case "compound": return Object.fromEntries(Object.entries(tag.value).map(([k, v]) => [k, toJson(v)]));
    case "list": return tag.value.map(toJson);
    case "byteArray": return Array.from(tag.value);
    case "intArray": return Array.from(tag.value);
    case "longArray": return Array.from(tag.value, (v) => v.toString());
    case "long": return tag.value.toString();
    default: return tag.value;
  }
}
