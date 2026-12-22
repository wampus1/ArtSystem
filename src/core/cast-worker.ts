import { MessagePort, workerData } from "node:worker_threads";
import type { CastJob } from "./castpool.js";
import { CellInfo, renderSculpt } from "./sculpt.js";
const { jobs, flag, port } = workerData as { jobs: CastJob[]; flag: Int32Array; port: MessagePort }, say = (m: unknown) => { port.postMessage(m); Atomics.add(flag, 1, 1); Atomics.notify(flag, 1); };
for (let k = Atomics.add(flag, 0, 1); k < jobs.length; k = Atomics.add(flag, 0, 1)) { const j = jobs[k], info = new Map<string, CellInfo>(j.info); try { say({ k, r: renderSculpt(j.model, j.pose, j.light, (c) => info.get(c)!, j.only) }); } catch { say({ k }); } }
say({ k: -1 });
