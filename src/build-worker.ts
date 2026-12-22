import { parentPort, workerData } from "node:worker_threads";
import { buildOne, Job } from "./workflow.js";
parentPort!.postMessage(buildOne(workerData as Job));
