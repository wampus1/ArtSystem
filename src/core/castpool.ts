// Threads that cast sculpts, one per core. They are started when the first slow picture comes and stay for the
// next ones. The caller takes part in the work and waits for the rest: everything around it stays simple and
// synchronous. If threads can't be had, the caller simply does all of it by itself.

import { availableParallelism } from "node:os";
import { isMainThread, MessageChannel, receiveMessageOnPort, Worker } from "node:worker_threads";
import { BandJob, CellInfo, helpers, Rendered3, renderSculpt, Sculpt, SPose } from "./sculpt.js";

export interface CastJob { model: Sculpt; pose: SPose; light: string; info: [string, CellInfo][]; only?: string }

const team: Worker[] = []; let off = !isMainThread || process.env.ARTSYSTEM_THREADS === "1";
/** Everyone but the caller. */
function crew(): Worker[] {
  if (off) return []; const n = Math.min(8, (+(process.env.ARTSYSTEM_THREADS ?? 0) || availableParallelism())) - 1;
  try { while (team.length < n) { const w = new Worker(new URL("./cast-worker.js", import.meta.url)); const gone = () => { const k = team.indexOf(w); if (k >= 0) team.splice(k, 1); off = true; }; w.on("error", gone); w.unref(); team.push(w); } } catch { off = true; }
  return team;
}
helpers.call = (job: BandJob) => { const l = crew(); for (const w of l) w.postMessage({ band: job }); return l.length > 0; };

/** Many poses at once. What could not be cast is left undefined: the caller asks again and gets the reason. */
export function castAll(jobs: CastJob[]): (Rendered3 | undefined)[] {
  const out = new Array<Rendered3 | undefined>(jobs.length); if (jobs.length < 2) return out; const l = crew(); if (!l.length) return out;
  const flag = new Int32Array(new SharedArrayBuffer(8)), ends = l.map(() => new MessageChannel()); // [0] = next job, [1] = jobs answered by others
  l.forEach((w, k) => w.postMessage({ poses: { jobs, flag, port: ends[k].port2 } }, [ends[k].port2]));
  const own = helpers.call; helpers.call = undefined; let mine = 0, got = 0;
  try { for (let k = Atomics.add(flag, 0, 1); k < jobs.length; k = Atomics.add(flag, 0, 1)) { const j = jobs[k], info = new Map(j.info); mine++; try { out[k] = renderSculpt(j.model, j.pose, j.light, (c) => info.get(c)!, j.only); } catch { /* told later */ } } } finally { helpers.call = own; }
  for (let quiet = 0; mine + got < jobs.length && quiet < 20;) { const at = Atomics.load(flag, 1); let any = false; for (const e of ends) for (let m = receiveMessageOnPort(e.port1); m; m = receiveMessageOnPort(e.port1)) { got++; any = true; const { k, r } = m.message as { k: number; r?: Rendered3 }; if (r) out[k] = r; } if (mine + got >= jobs.length) break; quiet = any ? 0 : quiet + 1; if (!any) Atomics.wait(flag, 1, at, 1000); }
  for (const e of ends) e.port1.close(); return out;
}
