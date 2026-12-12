// Tiny expression language for relational values. Values are numbers or 2D points.
//   12   -2.5   (3,4)   head.w*1.3   canvas.bottom_center+(0,-2)   body.top-1   (head.left, body.top)
// References are dotted names resolved by the caller (node.property or node.point).
// Parsed ASTs are cached by source string; evaluation is a cheap tree walk.

import { ArtError } from "./errors.js";

export type Val = number | [number, number];

export type Expr =
  | { t: "num"; v: number }
  | { t: "ref"; name: string }
  | { t: "pt"; x: Expr; y: Expr }
  | { t: "neg"; e: Expr }
  | { t: "bin"; op: "+" | "-" | "*" | "/"; a: Expr; b: Expr }
  | { t: "call"; fn: string; args: Expr[] };

const cache = new Map<string, Expr>();

export function parseExpr(src: string): Expr {
  const hit = cache.get(src);
  if (hit) return hit;
  let i = 0;
  const s = src.replace(/\s+/g, "");
  const peek = () => s[i];
  const err = (msg: string) => new ArtError(`bad expression "${src}": ${msg}`, { hint: 'examples: 12, (3,4), head.w*1.3, canvas.bottom_center+(0,-2)' });
  function primary(): Expr {
    const c = peek();
    if (c === "-") { i++; return { t: "neg", e: primary() }; }
    if (c === "+") { i++; return primary(); }
    if (c === "(") {
      i++;
      const a = sum();
      if (peek() === ",") { i++; const b = sum(); if (peek() !== ")") throw err("expected )"); i++; return { t: "pt", x: a, y: b }; }
      if (peek() !== ")") throw err("expected )");
      i++;
      return a;
    }
    const num = /^\d+(\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (num) { i += num[0].length; return { t: "num", v: parseFloat(num[0]) }; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*/.exec(s.slice(i));
    if (id) {
      i += id[0].length;
      if (peek() === "(" && /^(min|max|round|floor|ceil|mid|abs)$/.test(id[0])) {
        i++;
        const args: Expr[] = [];
        if (peek() !== ")") { args.push(sum()); while (peek() === ",") { i++; args.push(sum()); } }
        if (peek() !== ")") throw err("expected ) after function arguments");
        i++;
        return { t: "call", fn: id[0], args };
      }
      return { t: "ref", name: id[0] };
    }
    throw err(c === undefined ? "unexpected end" : `unexpected "${c}" at ${i}`);
  }
  function product(): Expr {
    let a = primary();
    while (peek() === "*" || peek() === "/") { const op = s[i++] as "*" | "/"; a = { t: "bin", op, a, b: primary() }; }
    return a;
  }
  function sum(): Expr {
    let a = product();
    while (peek() === "+" || peek() === "-") { const op = s[i++] as "+" | "-"; a = { t: "bin", op, a, b: product() }; }
    return a;
  }
  const e = sum();
  if (i !== s.length) throw err(`unexpected "${s.slice(i)}"`);
  cache.set(src, e);
  return e;
}

export function refsOf(e: Expr, out: string[] = []): string[] {
  switch (e.t) {
    case "ref": out.push(e.name); break;
    case "pt": refsOf(e.x, out); refsOf(e.y, out); break;
    case "neg": refsOf(e.e, out); break;
    case "bin": refsOf(e.a, out); refsOf(e.b, out); break;
    case "call": e.args.forEach((a) => refsOf(a, out)); break;
  }
  return out;
}

export function evalExpr(e: Expr, ref: (name: string) => Val): Val {
  switch (e.t) {
    case "num": return e.v;
    case "ref": return ref(e.name);
    case "pt": {
      const x = evalExpr(e.x, ref), y = evalExpr(e.y, ref);
      if (typeof x !== "number" || typeof y !== "number") throw new ArtError("point components must be numbers", { hint: "use head.center_x rather than head.center inside (x,y)" });
      return [x, y];
    }
    case "neg": { const v = evalExpr(e.e, ref); return typeof v === "number" ? -v : [-v[0], -v[1]]; }
    case "call": {
      const vs = e.args.map((a) => evalExpr(a, ref));
      if (e.fn === "mid") {
        if (vs.length !== 2) throw new ArtError("mid(a,b) takes two values");
        return lerp(vs[0], vs[1]);
      }
      const nums = vs.map((v) => { if (typeof v !== "number") throw new ArtError(`${e.fn}() takes numbers`); return v; });
      switch (e.fn) {
        case "min": return Math.min(...nums);
        case "max": return Math.max(...nums);
        case "round": return Math.round(nums[0]);
        case "floor": return Math.floor(nums[0]);
        case "ceil": return Math.ceil(nums[0]);
        case "abs": return Math.abs(nums[0]);
      }
      throw new ArtError(`unknown function ${e.fn}`);
    }
    case "bin": {
      const a = evalExpr(e.a, ref), b = evalExpr(e.b, ref);
      if (typeof a === "number" && typeof b === "number") {
        switch (e.op) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return a / b; }
      }
      if (e.op === "+" || e.op === "-") {
        if (typeof a === "number" || typeof b === "number") throw new ArtError(`can't ${e.op === "+" ? "add" : "subtract"} a number and a point`, { hint: "offset points with a point: body.top_left+(0,-2)" });
        return e.op === "+" ? [a[0] + b[0], a[1] + b[1]] : [a[0] - b[0], a[1] - b[1]];
      }
      if (typeof a !== "number" && typeof b === "number") return e.op === "*" ? [a[0] * b, a[1] * b] : [a[0] / b, a[1] / b];
      if (typeof a === "number" && typeof b !== "number" && e.op === "*") return [a * b[0], a * b[1]];
      throw new ArtError("can't multiply two points");
    }
  }
}

function lerp(a: Val, b: Val): Val {
  if (typeof a === "number" && typeof b === "number") return (a + b) / 2;
  if (typeof a !== "number" && typeof b !== "number") return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  throw new ArtError("mid() needs two numbers or two points");
}

export function evalNumber(src: string, ref: (name: string) => Val): number {
  const v = evalExpr(parseExpr(src), ref);
  if (typeof v !== "number") throw new ArtError(`expected a number, got a point from "${src}"`);
  return v;
}

export function evalPoint(src: string, ref: (name: string) => Val): [number, number] {
  const v = evalExpr(parseExpr(src), ref);
  if (typeof v === "number") throw new ArtError(`expected a point like (x,y), got the number ${v} from "${src}"`);
  return v;
}
