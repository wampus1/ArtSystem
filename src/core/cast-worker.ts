import { MessagePort, parentPort } from "node:worker_threads";
import type { CastJob } from "./castpool.js";
import { BandJob, castBands, CellInfo, renderSculpt } from "./sculpt.js";
/** Takes jobs until none is left. */
function poses({ jobs, flag, port }: { jobs: CastJob[]; flag: Int32Array; port: MessagePort }) {
  for (let k = Atomics.add(flag, 0, 1); k < jobs.length; k = Atomics.add(flag, 0, 1)) { const j = jobs[k], info = new Map<string, CellInfo>(j.info); let r; try { r = renderSculpt(j.model, j.pose, j.light, (c) => info.get(c)!, j.only); } catch { /* the caller finds out why */ } port.postMessage({ k, r }); Atomics.add(flag, 1, 1); Atomics.notify(flag, 1); }
  port.close();
}
parentPort!.on("message", (m: { band?: BandJob; poses?: Parameters<typeof poses>[0] }) => { if (m.band) { try { castBands(m.band); } catch { /* the caller casts what stays open */ } } else if (m.poses) poses(m.poses); });
