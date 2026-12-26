import { isAbsolute, relative, resolve } from "node:path";
import type { SourceLocation } from "@mortar-build/jsx";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_INDEX = new Map([...B64].map((ch, i) => [ch, i]));

type Segment = [genCol: number, src: number, line: number, col: number];

function decodeMappings(mappings: string): Segment[][] {
  const lines: Segment[][] = [];
  let src = 0, line = 0, col = 0;
  for (const lineStr of mappings.split(";")) {
    const segs: Segment[] = [];
    let genCol = 0;
    for (const seg of lineStr.split(",")) {
      if (!seg) continue;
      const vals: number[] = [];
      let value = 0, shift = 0;
      for (const ch of seg) {
        const digit = B64_INDEX.get(ch)!;
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else {
          vals.push(value & 1 ? -(value >>> 1) : value >>> 1);
          value = 0;
          shift = 0;
        }
      }
      genCol += vals[0]!;
      if (vals.length >= 4) {
        src += vals[1]!;
        line += vals[2]!;
        col += vals[3]!;
        segs.push([genCol, src, line, col]);
      }
    }
    lines.push(segs);
  }
  return lines;
}

/** Maps positions in the bundled build back to the user's source files. */
export class SourceMapper {
  private lines: Segment[][];
  private sources: string[];

  constructor(map: { sources: string[]; mappings: string }, private bundleName: string, private cwd: string, mapDir: string) {
    this.lines = decodeMappings(map.mappings);
    // esbuild writes sources relative to the map, with reserved characters percent-encoded.
    this.sources = map.sources.map((s) => relative(cwd, resolve(mapDir, decodeURIComponent(s))) || s);
  }

  /** Normalizes a JSX source location (already in original coordinates) to a cwd-relative path. */
  original(loc: SourceLocation): SourceLocation {
    const file = isAbsolute(loc.file) ? relative(this.cwd, loc.file) : loc.file;
    return { file, line: loc.line, column: loc.column };
  }

  /** Bundle line/column (1-based line, 0-based column) → original. */
  map(line: number, column: number): SourceLocation | undefined {
    const segs = this.lines[line - 1];
    if (!segs || segs.length === 0) return undefined;
    let best = segs[0]!;
    for (const s of segs) if (s[0] <= column) best = s;
    return { file: this.sources[best[1]] ?? "?", line: best[2] + 1, column: best[3] + 1 };
  }

  /** Finds the first stack frame inside the user's build and maps it to the original source. */
  locate(error: unknown): SourceLocation | undefined {
    const stack = error instanceof Error ? error.stack ?? "" : "";
    const escaped = this.bundleName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = new RegExp(`${escaped}:(\\d+):(\\d+)`).exec(stack);
    return m ? this.map(Number(m[1]), Number(m[2]) - 1) : undefined;
  }
}
