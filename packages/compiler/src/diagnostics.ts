export interface Location {
  file: string;
  line: number;
  column: number;
}

export interface Diagnostic {
  severity: "error" | "warning" | "info";
  /** Stable machine-readable code, e.g. "unknown-block". */
  code: string;
  message: string;
  /** Where in the source, when known. */
  loc?: Location;
  /** Component path, e.g. "Village > House[2] > Roof". */
  path?: string;
  /** Suggested fix: a replacement value or an example. */
  fix?: string;
  /** Example position in build coordinates, for block-level problems. */
  pos?: [number, number, number];
}

export function formatLocation(loc: Location | undefined): string {
  return loc ? `${loc.file}:${loc.line}:${loc.column}` : "";
}

/** One line per diagnostic, written for humans and LLMs: location, cause, fix. */
export function formatDiagnostic(d: Diagnostic): string {
  const where = d.loc ? `${formatLocation(d.loc)}  ` : "";
  const path = d.path ? ` (in ${d.path})` : "";
  const fix = d.fix ? ` Fix: ${d.fix}` : "";
  const pos = d.pos ? ` at ${d.pos.join(",")}` : "";
  return `${where}${d.severity}: ${d.message}${pos}${path}${fix}`;
}
