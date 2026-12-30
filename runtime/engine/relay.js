// The meeting place for games that several people play over the net. Every machine runs the whole game; what goes over the
// wire is what each one pressed. This hands everybody the same presses for the same tick, keeps the clock, and knows
// nothing of the game. No packages: it speaks the little of the WebSocket protocol that is needed here.
//
//   attach(server, { most: 8 })          to any http server; people meet at ws://HOST/room/NAME

import { createHash } from "node:crypto";

const TICKS = 2, RATE = 60, BIG = 24e6, SMALL = 16e3, DEEP = 6;
/** One line to one person. */
class Line {
  constructor(sock) { this.sock = sock; this.buf = Buffer.alloc(0); this.parts = []; this.alive = Date.now(); this.max = SMALL; this.on = null; this.gone = null; this.shut = false; sock.setNoDelay(true); sock.on("data", (d) => { try { this.read(d); } catch { this.end(); } }); for (const e of ["close", "error", "end"]) sock.on(e, () => this.end()); }
  read(d) {
    this.alive = Date.now(); this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; for (;;) { const b = this.buf; if (b.length < 2) return; const fin = b[0] & 128, op = b[0] & 15; let n = b[1] & 127, at = 2; if (!(b[1] & 128)) return this.end(); if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; } else if (n === 127) { if (b.length < 10) return; n = Number(b.readBigUInt64BE(2)); at = 10; } if (n > this.max) return this.end(); if (b.length < at + 4 + n) return; const m = b.subarray(at, at + 4), p = Buffer.from(b.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) p[i] ^= m[i & 3]; this.buf = b.subarray(at + 4 + n);
      if (op === 8) return this.end(); if (op === 9) { this.raw(p, 10); continue; } if (op === 10) continue; this.parts.push(p); if (this.parts.reduce((s, q) => s + q.length, 0) > this.max) return this.end(); if (fin) { const t = Buffer.concat(this.parts).toString("utf8"); this.parts = []; this.on?.(JSON.parse(t)); } }
  }
  raw(p, op = 1) { if (this.shut) return; const n = p.length, h = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : Buffer.alloc(10); if (n >= 65536) { h[0] = 128 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); } this.sock.write(Buffer.concat([h, p])); if (this.sock.writableLength > BIG) this.end(); }
  text(t) { this.raw(Buffer.from(t, "utf8")); }
  send(o) { this.text(JSON.stringify(o)); }
  end() { if (this.shut) return; this.shut = true; this.sock.destroy(); this.gone?.(); }
}
const add = (a, b) => { const o = { ...a, ...b }; if (a.l && b.l) o.l = [+(a.l[0] + b.l[0]).toFixed(3), +(a.l[1] + b.l[1]).toFixed(3)]; if (a.p && b.p) o.p = [...a.p, ...b.p]; if (a.a && b.a) o.a = [...a.a, ...b.a]; return o; };

class Room {
  constructor(name, most, drop) { this.name = name; this.most = most; this.drop = drop; this.seats = new Map(); this.tick = 0; this.log = []; this.news = []; this.sums = new Map(); this.seed = 1 + Math.floor(Math.random() * 1e6); this.keep = null; this.t0 = Date.now(); this.wants = new Set(); this.clock = setInterval(() => this.beat(), 8); }
  /** The one who has been here longest: his world counts. */
  get host() { return this.seats.values().next().value; }
  come(line, hello) {
    if (this.seats.size >= this.most) { line.send({ t: "full", most: this.most }); line.end(); return; } let id = 0; const used = new Set([...this.seats.keys(), ...this.news.filter((n) => n[0] === "out").map((n) => n[1])]); while (used.has(id)) id++; const first = !this.seats.size, S = { id, line, name: String(hello.name ?? "").replace(/[\u0000-\u001f<>]/g, "").slice(0, 24), queue: [], idle: 0, pause: 2000, asked: 0 }; if (first) this.keep = hello.keep && typeof hello.keep === "object" ? hello.keep : null;
    line.max = first ? BIG : SMALL * 4; line.send({ t: "hello", id, seed: this.seed, tick: this.tick, keep: this.keep, first }); for (let i = 0; i < this.log.length; i += 600) line.text(`{"t":"log","l":[${this.log.slice(i, i + 600).join(",")}]}`); line.send({ t: "now" }); this.seats.set(id, S); this.news.push(["in", id, S.name]); line.on = (m) => this.hear(S, m); line.gone = () => this.leave(S);
  }
  leave(S) { this.seats.delete(S.id); this.wants.delete(S); if (!this.seats.size) { clearInterval(this.clock); this.drop(); return; } this.news.push(["out", S.id]); this.host.line.max = BIG; }
  hear(S, m) {
    if (!m || typeof m !== "object") return; if (m.t === "i" && Array.isArray(m.l)) { for (const q of m.l.slice(0, 120)) S.queue.push(q && typeof q === "object" ? q : {}); S.idle = 0; while (S.queue.length > DEEP + 2) { const a = S.queue.shift(), b = S.queue[0]; b.q = add(a.q ?? a, b.q ?? b); b.n = (a.n ?? 1) + (b.n ?? 1); } return; }
    if (m.t === "sum" && Array.isArray(m.v)) { let R = this.sums.get(m.f); if (!R) { this.sums.set(m.f, (R = new Map())); for (const k of this.sums.keys()) if (k < m.f - 1200) this.sums.delete(k); } R.set(S, m.v); const h = R.get(this.host); if (h) for (const [q, v] of R) if (q !== this.host && !same(h, v)) this.repair(q); return; }
    if (m.t === "want") { S.asked = 0; this.repair(S); return; } if (m.t === "state" && S === this.host && m.s) { const from = m.f / TICKS; for (const q of this.wants) q.line.text(`{"t":"state","f":${Number(m.f)},"s":${JSON.stringify(m.s)},"l":[${this.log.slice(from).join(",")}]}`); this.wants.clear(); }
  }
  /** Somebody's world is another one: he gets the first one's. Seldom, if it does not help. */
  repair(S) { const now = Date.now(); if (S === this.host || now < S.asked) return; S.asked = now + S.pause; S.pause = Math.min(30000, S.pause * 1.6); this.wants.add(S); this.host.line.send({ t: "give" }); }
  beat() {
    const due = Math.floor(((Date.now() - this.t0) * RATE) / 1000); if (due - this.tick > RATE * 2) this.t0 = Date.now() - (this.tick * 1000) / RATE; while (this.tick + TICKS <= due) { const l = []; for (let k = 0; k < TICKS; k++) { const row = []; for (const S of this.seats.values()) { const q = S.queue.shift(); if (!q) { if (++S.idle === 30) row.push([S.id, 0, { m: [0, 0], h: "" }]); continue; } const n = q.n ?? 1, i = q.q ?? q; row.push(Object.keys(i).length ? [S.id, n, i] : n === 1 ? [S.id] : [S.id, n]); } l.push(row); } const t = JSON.stringify(this.news.length ? [l, this.news] : [l]); this.news = []; this.log.push(t); this.tick += TICKS; for (const S of this.seats.values()) S.line.text(t); }
    if (Date.now() % 5000 < 9) for (const S of this.seats.values()) { if (Date.now() - S.line.alive > 20000) S.line.end(); else S.line.raw(Buffer.alloc(0), 9); }
  }
}
const same = (a, b) => a.length === b.length && a.every((v, i) => (i === 1 || i === 2 ? Math.abs(v - b[i]) < 0.05 : v === b[i]));

/** Lets people meet at /room/NAME of an http server. local: only pages of this machine. */
export function attach(server, { most = 8, rooms = 200, local = false } = {}) {
  const R = new Map(); server.on("upgrade", (q, sock) => { sock.on("error", () => sock.destroy()); const m = /^(?:.*)\/room\/([\w-]{1,40})(?:\?.*)?$/.exec(q.url ?? ""), key = q.headers["sec-websocket-key"], host = q.headers.host ?? "", from = q.headers.origin; let ok = !!m && !!key && String(q.headers.upgrade).toLowerCase() === "websocket"; if (ok && from) { try { ok = new URL(from).host === host; } catch { ok = false; } } if (ok && local) ok = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host); if (!ok || (!R.has(m[1]) && R.size >= rooms)) { sock.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n"); return; }
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64")}\r\n\r\n`); const line = new Line(sock); line.max = BIG / 4; const late = setTimeout(() => line.end(), 8000); line.on = (h) => { clearTimeout(late); if (h?.t !== "hello") return line.end(); let r = R.get(m[1]); if (!r) R.set(m[1], (r = new Room(m[1], most, () => R.delete(m[1])))); r.come(line, h); }; });
  return { rooms: R, close: () => { for (const r of R.values()) { clearInterval(r.clock); for (const S of [...r.seats.values()]) S.line.end(); } } };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".glb": "model/gltf-binary", ".png": "image/png", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
/** Hands out a finished game (the folder `game build` makes) and lets people play it together. */
export async function host(dir, { port = 8080, most = 8, address = "0.0.0.0", say = console.log } = {}) {
  const [{ createServer }, { networkInterfaces }, fs, path] = await Promise.all([import("node:http"), import("node:os"), import("node:fs"), import("node:path")]), root = path.resolve(dir);
  const server = createServer((q, a) => { let p; try { p = decodeURIComponent((q.url ?? "/").split("?")[0]); } catch { a.writeHead(400).end(); return; } if (q.method !== "GET" && q.method !== "HEAD") { a.writeHead(405).end(); return; } if (p === "/" && !/[?&](room|solo)\b/.test(q.url)) { a.writeHead(302, { location: "/?room=main" }).end(); return; } const f = path.resolve(root, `.${path.sep}${p === "/" ? "index.html" : p}`); if (!f.startsWith(root + path.sep) || p.includes("\0") || p.split("/").some((s) => s.startsWith(".")) || f.endsWith("server.mjs")) { a.writeHead(404).end(); return; } fs.stat(f, (e, s) => { if (e || !s.isFile()) { a.writeHead(404).end(); return; } const tag = `"${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}"`, h = { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream", etag: tag, "cache-control": "no-cache" }; if (q.headers["if-none-match"] === tag) { a.writeHead(304, h).end(); return; } a.writeHead(200, { ...h, "content-length": s.size }); if (q.method === "HEAD") a.end(); else fs.createReadStream(f).on("error", () => a.destroy()).pipe(a); }); });
  const hub = attach(server, { most }); await new Promise((ok, no) => { server.once("error", no); server.listen(port, address, ok); }); const n = server.address().port, l = ["localhost", ...(address === "0.0.0.0" ? Object.values(networkInterfaces()).flat().filter((i) => i.family === "IPv4" && !i.internal).map((i) => i.address) : [])]; say(`${l.map((h) => `http://${h}:${n}/`).join("   ")}\nup to ${most} in a room; ?room=NAME opens another one, &name=WHO says who one is, ?solo plays alone`); return { server, port: n, hub, close: () => { hub.close(); server.closeAllConnections?.(); server.close(); } };
}
