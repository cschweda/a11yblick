import { takeWorkerPlace } from "../src/index.ts";

// For queue.test.ts: a worker's place held by another process, until it is killed.
const leave = takeWorkerPlace(process.argv[2]!);
process.send!(leave !== null);
setInterval(() => leave, 1000);
