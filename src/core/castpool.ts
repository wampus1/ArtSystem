// Many poses of one sculpt at once, one thread per core. The caller waits: everything around it stays
// simple and synchronous. If threads can't be had, nothing is returned and the caller casts by itself.

import { availableParallelism } from "node:os";
import { isMainThread, MessageChannel, receiveMessageOnPort, Worker } from "node:worker_threads";
import type { CellInfo, Rendered3, Sculpt, SPose } from "./sculpt.js";

export interface CastJob { model: Sculpt; pose: SPose; light: string; info: [string, CellInfo][]; only?: string }

export function castAll(jobs: CastJob[]): (Rendered3 | undefined)[] {
  const out = new Array<Rendered3 | undefined>(jobs.length), n = Math.min(jobs.length, availableParallelism()); if (!isMainThread || n < 2 || jobs.length < 3) return out;
  const flag = new Int32Array(new SharedArrayBuffer(8)); // [0] = next job, [1] = messages sent
  const { port1, port2 } = new MessageChannel(), ends = Array.from({ length: n }, (_, k) => (k ? new MessageChannel() : { port1, port2 })), W: Worker[] = [];
  try {
    for (const e of ends) { const w = new Worker(new URL("./cast-worker.js", import.meta.url), { workerData: { jobs, flag, port: e.port2 }, transferList: [e.port2] }); w.on("error", () => {}); w.unref(); W.push(w); }
    let got = 0, quiet = 0; while (got < n + jobs.length && quiet < 30) { // every job, and one farewell per thread
      const at = Atomics.load(flag, 1); let any = false;
      for (const e of ends) for (let m = receiveMessageOnPort(e.port1); m; m = receiveMessageOnPort(e.port1)) { got++; any = true; const { k, r } = m.message as { k: number; r?: Rendered3 }; if (r) out[k] = r; }
      if (got >= n + jobs.length) break; quiet = any ? 0 : quiet + 1; if (!any) Atomics.wait(flag, 1, at, 2000);
    }
  } catch { /* the caller does the rest */ }
  for (const w of W) void w.terminate(); for (const e of ends) e.port1.close(); return out;
}
