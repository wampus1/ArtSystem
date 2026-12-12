// Errors are written for a model to act on: what was wrong, what was expected,
// the closest valid alternatives, and (where possible) a corrected example.

export interface ArtErrorInfo {
  hint?: string;
  suggestions?: string[];
  line?: number;
}

export class ArtError extends Error {
  hint?: string;
  suggestions?: string[];
  line?: number;
  constructor(message: string, info: ArtErrorInfo = {}) {
    super(message);
    this.hint = info.hint;
    this.suggestions = info.suggestions;
    this.line = info.line;
  }
  format(): string {
    let s = this.message;
    if (this.suggestions && this.suggestions.length) s += ` — did you mean ${this.suggestions.map((x) => `"${x}"`).join(" or ")}?`;
    if (this.hint) s += ` (${this.hint})`;
    return s;
  }
}

/** Optimal string alignment distance (Levenshtein + adjacent transposition). */
export function editDistance(a: string, b: string): number {
  const n = a.length, m = b.length;
  if (!n) return m;
  if (!m) return n;
  const d: number[][] = Array.from({ length: n + 1 }, (_, i) => { const r = new Array(m + 1).fill(0); r[0] = i; return r; });
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[n][m];
}

/** Up to `max` close candidates: small edit distance, or prefix/suffix containment. */
export function suggest(input: string, candidates: Iterable<string>, max = 3): string[] {
  const lower = input.toLowerCase();
  const scored: [string, number][] = [];
  for (const c of new Set(candidates)) {
    const cl = c.toLowerCase();
    let s = editDistance(lower, cl);
    if (cl.endsWith("." + lower) || cl.endsWith(lower) || cl.startsWith(lower)) s = Math.min(s, 1);
    const limit = Math.max(1, Math.floor(Math.max(lower.length, 2) / 3));
    if (s <= limit) scored.push([c, s]);
  }
  scored.sort((x, y) => x[1] - y[1] || x[0].length - y[0].length || x[0].localeCompare(y[0]));
  return scored.slice(0, max).map((x) => x[0]);
}
