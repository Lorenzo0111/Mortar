import { formatState, type BlockState } from "@mortar-build/registry";

const OFF = 1 << 16;
const SPAN = 1 << 17;
export const COORD_LIMIT = OFF - 1;

export function key(x: number, y: number, z: number): number {
  return ((x + OFF) * SPAN + (y + OFF)) * SPAN + (z + OFF);
}

export function unkey(k: number): [number, number, number] {
  const z = (k % SPAN) - OFF;
  const rest = Math.floor(k / SPAN);
  const y = (rest % SPAN) - OFF;
  const x = Math.floor(rest / SPAN) - OFF;
  return [x, y, z];
}

export function inRange(x: number, y: number, z: number): boolean {
  return Math.abs(x) <= COORD_LIMIT && Math.abs(y) <= COORD_LIMIT && Math.abs(z) <= COORD_LIMIT;
}

/** Interned block states, shared by every map in one compilation. */
export class Palette {
  readonly states: BlockState[] = [];
  readonly names: string[] = [];
  private index = new Map<string, number>();

  intern(state: BlockState): number {
    const name = formatState(state);
    let i = this.index.get(name);
    if (i === undefined) {
      i = this.states.length;
      this.states.push(state);
      this.names.push(name);
      this.index.set(name, i);
    }
    return i;
  }
}

/** Sparse position → block map, with the node and owner that placed each block. */
export class BlockMap {
  readonly states = new Map<number, number>();
  readonly nodes = new Map<number, number>();
  readonly owners = new Map<number, number>();

  get size(): number {
    return this.states.size;
  }

  set(k: number, state: number, node: number, owner: number): void {
    this.states.set(k, state);
    this.nodes.set(k, node);
    this.owners.set(k, owner);
  }

  delete(k: number): void {
    this.states.delete(k);
    this.nodes.delete(k);
    this.owners.delete(k);
  }

  copyFrom(other: BlockMap, k: number): void {
    this.set(k, other.states.get(k)!, other.nodes.get(k)!, other.owners.get(k)!);
  }
}
