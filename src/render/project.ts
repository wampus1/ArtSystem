import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
/** The nearest folder upward that holds `mark` (a project's root). */
export function rootWith(dir: string, mark: string): string | null { for (let d = resolve(dir); ; d = dirname(d)) { if (existsSync(join(d, mark))) return d; if (dirname(d) === d) return null; } }
