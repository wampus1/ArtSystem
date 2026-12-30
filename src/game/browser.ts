// A browser without a window that shows the game and takes its picture. Driven over a pipe, with nothing to install:
// any Chrome, Chromium or Edge that is on the computer will do.

import { ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { ArtError } from "../core/errors.js";
import { serve } from "./site.js";

export function findBrowser(): string | null {
  const own = process.env.ARTSYSTEM_BROWSER ?? process.env.CHROME_PATH; if (own && existsSync(own)) return own; const local = process.env.LOCALAPPDATA ?? "", pf = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], local].filter(Boolean) as string[];
  const fixed = process.platform === "win32" ? pf.flatMap((p) => [join(p, "Google/Chrome/Application/chrome.exe"), join(p, "Microsoft/Edge/Application/msedge.exe"), join(p, "Chromium/Application/chrome.exe")]) : process.platform === "darwin" ? ["Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"].flatMap((n) => [`/Applications/${n}.app/Contents/MacOS/${n}`, join(homedir(), `Applications/${n}.app/Contents/MacOS/${n}`)]) : ["/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge", "/snap/bin/chromium"];
  for (const f of fixed) if (existsSync(f)) return f; if (process.platform !== "win32") for (const n of ["google-chrome", "chromium", "chrome", "microsoft-edge", "brave-browser"]) { const r = spawnSync("which", [n], { encoding: "utf8" }).stdout?.trim(); if (r) return r; }
  const pw = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === "win32" ? join(local, "ms-playwright") : process.platform === "darwin" ? join(homedir(), "Library/Caches/ms-playwright") : join(homedir(), ".cache/ms-playwright")); if (existsSync(pw)) for (const d of readdirSync(pw).filter((n) => /^chromium/.test(n)).sort().reverse()) for (const f of ["chrome-linux/chrome", "chrome-linux64/chrome", "chrome-linux/headless_shell", "chrome-win/chrome.exe", "chrome-win64/chrome.exe", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium"]) if (existsSync(join(pw, d, f))) return join(pw, d, f); return null;
}
export const NO_BROWSER = "no Chrome, Chromium or Edge found on this computer: pictures need one. Install one or set ARTSYSTEM_BROWSER to its path. Words, map, play, check and tune work without it";

class Browser {
  private id = 0; private open = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>(); private heard: ((m: any) => void)[] = []; dead = false; dir: string;
  constructor(private p: ChildProcess, dir: string) { this.dir = dir; let rest = ""; const out = p.stdio[4] as Readable; out.setEncoding("utf8"); out.on("data", (d: string) => { rest += d; let i; while ((i = rest.indexOf("\0")) >= 0) { const m = JSON.parse(rest.slice(0, i)); rest = rest.slice(i + 1); const q = this.open.get(m.id); if (q) { this.open.delete(m.id); if (m.error) q.no(new Error(m.error.message)); else q.ok(m.result); } else for (const h of this.heard) h(m); } }); const end = () => { if (this.dead) return; this.dead = true; for (const q of this.open.values()) q.no(new Error("the browser has ended")); this.open.clear(); rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }; p.on("exit", end); p.on("error", end); (p.stdio[3] as Writable).on("error", end); }
  send(method: string, params: any = {}, sessionId?: string): Promise<any> { return new Promise((ok, no) => { if (this.dead) return no(new Error("the browser has ended")); const id = ++this.id; this.open.set(id, { ok, no }); (this.p.stdio[3] as Writable).write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0"); }); }
  on(f: (m: any) => void) { this.heard.push(f); return () => { this.heard = this.heard.filter((q) => q !== f); }; }
  hold(yes: boolean) { for (const q of [this.p, ...(this.p.stdio.slice(3) as any[])]) yes ? q.ref?.() : q.unref?.(); }
  close() { this.p.kill(); }
}
let now: Browser | null = null, idle: NodeJS.Timeout | undefined;
async function browser(): Promise<Browser> {
  if (now && !now.dead) return now; const exe = findBrowser(); if (!exe) throw new ArtError(NO_BROWSER); const dir = mkdtempSync(join(tmpdir(), "artsystem-")), args = ["--headless=new", "--remote-debugging-pipe", `--user-data-dir=${dir}`, "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars", "--disable-extensions", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-proxy-server", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"];
  now = new Browser(spawn(exe, args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] }), dir); await now.send("Browser.getVersion"); return now;
}
/** Ends the browser at once (it ends by itself after a minute without work). */
export function closeBrowser() { clearTimeout(idle); now?.close(); now = null; }
process.on("exit", () => now?.close());

export interface Page { eval: (code: string) => Promise<any>; picture: () => Promise<Buffer>; shots: { name: string; png: Buffer; more: string }[]; log: string[] }
/** Pages open now: the browser is let go when the last one is done. */
let busy = 0;
/** Opens the game for tools and hands it to f. */
export async function withPage<T>(dir: string, o: { width?: number; height?: number; seed?: number; level?: string; secs?: number }, f: (p: Page) => Promise<T>): Promise<T> {
  clearTimeout(idle); const web = await serve(dir); let B: Browser; try { B = await browser(); } catch (e) { web.close(); throw e; } B.hold(true); busy++; const { targetId } = await B.send("Target.createTarget", { url: "about:blank" }), { sessionId: s } = await B.send("Target.attachToTarget", { targetId, flatten: true }), log: string[] = [], shots: Page["shots"] = []; const width = o.width ?? 960, height = o.height ?? 540; let timer: NodeJS.Timeout | undefined;
  const evaluate = async (expression: string) => { const r = await B.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, s); if (r.exceptionDetails) throw new ArtError(`in the browser: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; }, picture = async () => Buffer.from((await B.send("Page.captureScreenshot", { format: "png" }, s)).data, "base64");
  const off = B.on((m) => { if (m.sessionId !== s) return; if (m.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(m.params.type)) { const t = m.params.args.map((a: any) => a.value ?? a.description ?? "").join(" ").slice(0, 400); if (!/GPU stall|swiftshader/i.test(t) && !log.includes(t)) log.push(t); } else if (m.method === "Runtime.exceptionThrown") log.push(String(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 600)); else if (m.method === "Runtime.bindingCalled" && m.params.name === "shotNow") { const { name, more } = JSON.parse(m.params.payload); picture().then((png) => { shots.push({ name, png, more }); return evaluate("window.shotDone()"); }).catch((e) => log.push(String(e))); } });
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new ArtError(`the browser did not finish in ${o.secs ?? 100} s`, { hint: "a smaller picture, a shorter script, or a loop without an end in the code (game_play finds that)" })), (o.secs ?? 100) * 1000); });
  try { return await Promise.race([late, (async () => {
    await B.send("Runtime.enable", {}, s); await B.send("Page.enable", {}, s); await B.send("Runtime.addBinding", { name: "shotNow" }, s); await B.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, s); await B.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.toolShot = (name, more) => new Promise((ok) => { window.shotDone = ok; shotNow(JSON.stringify({ name, more })); });" }, s);
    const q = new URLSearchParams({ tool: "1", ...(o.seed !== undefined ? { seed: String(o.seed) } : {}), ...(o.level ? { level: o.level } : {}) }); await B.send("Page.navigate", { url: `${web.url}?${q}` }, s); await evaluate("new Promise((ok) => { const t = setInterval(() => { if (window.engine && (window.engine.ready || window.engine.error)) { clearInterval(t); ok(); } }, 20); })"); const err = await evaluate("window.engine.error"); if (err) throw new ArtError(`the game does not start in the browser: ${err}`); return f({ eval: evaluate, picture, shots, log });
  })()]); } catch (e) { if (log.length && e instanceof ArtError) e.message += `\nthe browser says: ${log.slice(0, 4).join("\n")}`; throw e; } finally { clearTimeout(timer); off(); web.close(); busy = Math.max(0, busy - 1); if (!B.dead) { await B.send("Target.closeTarget", { targetId }).catch(() => {}); if (!busy) { B.hold(false); clearTimeout(idle); idle = setTimeout(closeBrowser, 60000); idle.unref(); } } }
}
