/** Damerau–Levenshtein (optimal string alignment) distance. */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array<number>(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0]![j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[m]![n]!;
}

/**
 * Ranks candidates by similarity to `query`. Combines edit distance with shared `_`-separated words,
 * so "stone_brick" finds "stone_bricks" and "plank_oak" finds "oak_planks".
 */
export function suggest(query: string, candidates: Iterable<string>, limit = 3): string[] {
  const q = query.toLowerCase();
  const qWords = q.split(/[_\s]+/).filter(Boolean);
  const scored: [number, string][] = [];
  for (const c of candidates) {
    const dist = editDistance(q, c);
    const cWords = c.split("_");
    let shared = 0;
    for (const w of qWords) if (cWords.some((cw) => cw === w || cw.startsWith(w) || w.startsWith(cw))) shared++;
    const wordScore = qWords.length ? shared / Math.max(qWords.length, cWords.length) : 0;
    const score = dist / Math.max(q.length, c.length) - wordScore * 0.6 + (c.includes(q) ? -0.3 : 0);
    scored.push([score, c]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || a[1].localeCompare(b[1]));
  return scored.filter(([s]) => s < 0.55).slice(0, limit).map(([, c]) => c);
}
