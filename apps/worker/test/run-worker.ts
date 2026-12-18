// A worker in its own process, for the test that kills one mid-scan.
//   node run-worker.ts <database> <delay between page starts, ms>
import { openDb } from "@a11yblick/db";
import { Worker } from "../src/index.ts";

const db = openDb(process.argv[2]!);
const worker = new Worker({ db, browser: { sandbox: false }, concurrency: 2, net: { allowPrivateHosts: true }, log: () => {} });
await worker.run(200);
