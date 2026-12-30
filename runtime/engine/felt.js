// What a play is like, measured: what answers the player, how much happens when, what the body of the player can do.

import { TICK } from "./engine.js";

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const CHANNELS = ["sound", "motion", "picture", "words"], WINDOW = 0.1;
/** Events of the engine that are no news to a player. */
const DULL = new Set(["arrived", "stuck", "bumped", "used", "clicked", "region", "level", "ended", "joined", "left", "stuckTo", "landed", "pressed", "keyed"]);

/** Listens to a game. One for a whole play: `felt` of the game tells it what is heard and seen, `tick` looks at what nobody tells. */
export class Felt {
  constructor(game) { this.g = game; this.now = 0; this.acts = []; this.out = []; this.news = []; this.seen = new Set(); this.path = []; this.was = null; game.felt = (what, who, text) => this.hear(what, who, text); this.look(true); }
  kind(name) { const e = this.g.byName.get(name); return e?.kind ?? String(name).replace(/\d+$/, ""); }
  act(name) { this.acts.push({ t: this.now, name }); }
  hear(what, who, text) {
    if (CHANNELS.includes(what)) { this.out.push([this.now, what]); return; } const g = this.g; let news = null;
    if (what === "sound" || what === "music") this.out.push([this.now, "sound"]); else if (what === "said" || what === "shown" || what === "asked") { this.out.push([this.now, "words"]); news = `${what} ${who ?? ""} ${text}`; } else if (what === "flash" || what === "fade") this.out.push([this.now, "picture"]);
    else if (what === "used") { this.act(`use ${this.kind(who)}`); news = `used ${this.kind(who)}`; } else if (what === "did") { this.act(`press ${who}`); news = `did ${who}`; } else if (what === "jump") this.act("jump"); else if (what === "pressed") { this.act(`press "${who}" of a panel`); news = `pressed ${who}`; } else if (what === "answer") { this.act("answer"); news = `answered ${who}`; }
    else if (what === "enter") news = `entered ${this.kind(text)}`; else if (what === "event") { if (who === "hurt" || who === "died") { const m = /\b(\w+)\b/.exec(String(text).replace(/^\W*thing\W*/, "")), k = m && g.byName.has(m[1]) ? this.kind(m[1]) : null; this.act(`${k ?? "somebody"} ${who === "hurt" ? "is hurt" : "dies"}`); } if (!DULL.has(who)) news = `event ${who}`; }
    if (news) { const first = !this.seen.has(news); this.seen.add(news); this.news.push({ t: this.now, first, what: news }); }
  }
  /** What nobody tells: numbers on the screen, open panels, lamps, the clip of the player. */
  look(first) {
    const g = this.g; let words = "", lit = "", open = ""; try { words = Object.values(g.huds()).map((h) => h.text).join("|"); } catch { /* said by the game itself */ } for (const e of g.lampsHere) lit += e.data.lit === false ? 0 : 1; open = g.panels.open.length; const now = { words, lit, open, clip: g.player?.clip ?? "" };
    if (!first && this.was) { if (now.words !== this.was.words) { this.out.push([this.now, "words"]); if (this.now - (this.said ?? -9) > 1.5) this.news.push({ t: this.now, first: false, what: "numbers on the screen" }); this.said = this.now; } if (now.open !== this.was.open) this.out.push([this.now, "words"]); if (now.lit !== this.was.lit) this.out.push([this.now, "picture"]); if (now.clip !== this.was.clip) this.out.push([this.now, "motion"]); } this.was = now;
  }
  tick() { this.look(false); this.now += TICK; const p = this.g.player?.pos; if (p && this.now >= (this.path.length ? this.path.at(-1)[0] : -1) + 0.5) this.path.push([this.now, p.x, p.z]); }
  /** For each thing the player does: how often, and what answered it within a tenth of a second. */
  answers() {
    const m = new Map(); let i = 0; for (const a of this.acts) { let q = m.get(a.name); if (!q) m.set(a.name, (q = { name: a.name, n: 0, sound: 0, motion: 0, picture: 0, words: 0, none: 0 })); q.n++; while (i < this.out.length && this.out[i][0] < a.t - TICK * 1.5) i++; const got = new Set(); for (let j = i; j < this.out.length && this.out[j][0] <= a.t + WINDOW + 1e-6; j++) got.add(this.out[j][1]); for (const c of got) q[c]++; if (!got.size) q.none++; } return [...m.values()].sort((a, b) => b.none / b.n - a.none / a.n || CHANNELS.filter((c) => a[c]).length - CHANNELS.filter((c) => b[c]).length || b.n - a.n);
  }
  told() {
    const l = this.answers(); if (!l.length) return "FEEDBACK: the player did nothing in this play that could be answered (use, a key of game.action, jump, a hit)";
    const w = Math.max(12, ...l.map((q) => q.name.length)), none = l.filter((q) => q.none), thin = l.filter((q) => !q.none && CHANNELS.filter((c) => q[c]).length === 1), deaf = l.filter((q) => !q.none && !q.sound && !thin.includes(q));
    return [`FEEDBACK within ${WINDOW} s of what happens to or by the player, over ${r1(this.now)} s`, `  ${"".padEnd(w)}  times  ${CHANNELS.map((c) => c.padEnd(7)).join("  ")}`, ...l.map((q) => `  ${q.name.padEnd(w)}  ${String(q.n).padStart(5)}  ${CHANNELS.map((c) => String(q[c] || "-").padEnd(7)).join("  ")}${q.none ? `  nothing at all${q.none < q.n ? ` ${q.none} times` : ""}` : ""}`), ...(none.length ? [`  NOTHING ANSWERS: ${none.map((q) => q.name).join(", ")}`] : []), ...(thin.length ? [`  one channel only: ${thin.map((q) => `${q.name} (${CHANNELS.find((c) => q[c])})`).join(", ")}`] : []), ...(deaf.length ? [`  without a sound: ${deaf.map((q) => q.name).join(", ")}`] : []), ...(!none.length && !thin.length && !deaf.length ? ["  every one of them is answered by a sound and by something else"] : [])].join("\n");
  }
  /** How much happens when, and the stretches in which nothing does. */
  pace() {
    const T = this.now, each = T <= 60 ? 2 : T <= 300 ? 5 : T <= 900 ? 15 : 30, n = Math.max(1, Math.ceil(T / each - 1e-6)), all = new Array(n).fill(0), fresh = new Array(n).fill(0), sign = (v) => (v ? (v > 9 ? "+" : String(v)) : "."), put = (t) => Math.min(n - 1, Math.floor(t / each)); for (const q of this.news) { all[put(q.t)]++; if (q.first) fresh[put(q.t)]++; }
    const gaps = (list) => { const t = [0, ...list.map((q) => q.t), T], l = []; for (let i = 1; i < t.length; i++) l.push([t[i] - t[i - 1], t[i - 1]]); return l.sort((a, b) => b[0] - a[0]); }, where = (t) => { const p = this.path.reduce((a, q) => (Math.abs(q[0] - t) < Math.abs(a[0] - t) ? q : a), this.path[0] ?? [0, 0, 0]); return this.path.length ? ` near (${r1(p[1])}, ${r1(p[2])})` : ""; }, quiet = gaps(this.news)[0], known = gaps(this.news.filter((q) => q.first))[0], first = this.news[0]; let far = 0; for (let i = 1; i < this.path.length; i++) far += Math.hypot(this.path[i][1] - this.path[i - 1][1], this.path[i][2] - this.path[i - 1][2]);
    return [`PACE of ${r1(T)} s, one sign for ${each} s: how much happened (used, said, shown, entered, events, numbers on the screen), "." nothing`, `  all        ${all.map(sign).join("")}`, `  first time ${fresh.map(sign).join("")}   (what had not happened before in this play)`, `  the first thing after ${first ? `${r1(first.t)} s: ${first.what}` : "never"}`, `  longest without anything: ${r1(quiet[0])} s from ${clock(quiet[1])}${where(quiet[1] + quiet[0] / 2)}`, `  longest without anything new: ${r1(known[0])} s from ${clock(known[1])}${where(known[1] + known[0] / 2)}`, ...(this.g.player ? [`  walked ${r1(far)} m`] : [])].join("\n");
  }
}

/** What the body of the player can do, and what follows from it for walls, gaps and ledges. */
export function metrics(g, GRAVITY) {
  const d = g.playerNow ?? g.playerDef; if (!d || !g.player) return "METRICS: nobody walks in this game"; const wide = d.body.r * 2, up = d.jump, air = up > 0 ? 2 * Math.sqrt((2 * up) / GRAVITY) : 0, leap = (v) => v * air, eye = d.view === "first" ? `eye at ${r2(d.eye)} m, ` : ""; const l = [
    `METRICS of the player (view ${d.view})`,
    `  body       ${r2(wide)} m wide, ${r2(d.body.tall)} m high, ${eye}reaches ${r2(d.reach)} m`,
    `  speed      walks ${r2(d.walk)} m/s, runs ${r2(d.run)} m/s: 10 s are ${r1(d.walk * 10)} m or ${r1(d.run * 10)} m`,
    `  up         steps to 0.35 m without a jump, slopes to ${r2(d.climb)} m per m`,
    up > 0 ? `  jump       ${r2(up)} m high, in the air for ${r2(air)} s; over a level gap of ${r1(leap(d.walk))} m walking, ${r1(leap(d.run))} m running` : "  jump       none",
    "  so build with",
    `    door or gap to walk through   ${r1(Math.max(wide * 1.7, wide + 0.4))} m wide or more, ${r1(d.body.tall + 0.3)} m high or more`,
    `    way for one                   ${r1(wide * 3)} m; for two who meet ${r1(wide * 5)} m; main way at least 1.5 times as wide as a side way`,
    ...(up > 0 ? [`    ledge to jump on              ${r1(up * 0.75)} m, at most ${r2(up * 0.9)} m; a wall that stops: ${r1(up + 0.6)} m or more`, `    gap everybody clears          ${r1(leap(d.run) * 0.6)} m; a hard one ${r1(leap(d.run) * 0.85)} m; one that stops: ${r1(leap(d.run) * 1.3)} m or more`] : ["    wall that stops               0.6 m or more"]),
    ...(d.view === "first" ? [`    cover that hides standing     ${r1(d.body.tall + 0.1)} m; one looks over ${r1(Math.max(0.3, d.eye - 0.35))} m`] : []),
  ]; return l.join("\n");
}
