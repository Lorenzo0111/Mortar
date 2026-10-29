import { formatDiagnostic, type Diagnostic, type Stats } from "@mortar-build/compiler";

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code: number) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const red = wrap(31);
export const yellow = wrap(33);
export const green = wrap(32);
export const dim = wrap(2);
export const bold = wrap(1);

export function printDiagnostics(diagnostics: Diagnostic[]): void {
  for (const d of diagnostics) {
    const line = formatDiagnostic(d);
    const out = d.severity === "error" ? red(line) : d.severity === "warning" ? yellow(line) : line;
    process.stderr.write(out + "\n");
  }
}

export function formatStats(stats: Stats): string {
  const [w, h, l] = stats.size;
  const top = stats.byBlock.slice(0, 8).map((b) => `${b.id} ×${b.count}`).join(", ");
  const more = stats.byBlock.length > 8 ? `, +${stats.byBlock.length - 8} more` : "";
  return `${w}×${h}×${l} (W×H×L), ${stats.blocks} blocks${stats.carved ? `, ${stats.carved} carved` : ""}, ${stats.palette} states\n  ${dim(top + more)}`;
}

export function summary(diagnostics: Diagnostic[]): string {
  const e = diagnostics.filter((d) => d.severity === "error").length;
  const w = diagnostics.filter((d) => d.severity === "warning").length;
  if (e === 0 && w === 0) return green("no problems");
  return [e ? red(`${e} error${e === 1 ? "" : "s"}`) : "", w ? yellow(`${w} warning${w === 1 ? "" : "s"}`) : ""].filter(Boolean).join(", ");
}
