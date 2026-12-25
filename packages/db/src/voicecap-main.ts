import { reports } from "./voicecap-fetch.ts";

// The reading of Voicecap's reports, in a process of its own (see
// voicecap-fetch.ts). The web app starts it, tells it on its standard input
// which reports it holds, and reads one line of JSON for each report.

const parts: Buffer[] = [];
for await (const part of process.stdin) parts.push(part as Buffer);
const held = JSON.parse(Buffer.concat(parts).toString("utf8")) as { address: string; shared: string }[];
const say = (line: unknown) => new Promise<void>((done) => process.stdout.write(`${JSON.stringify(line)}\n`, () => done()));
try {
  // One at a time: the next is not fetched before this one has been taken.
  for await (const report of reports({ env: process.env, held })) await say(report);
  await say({ is: "done" });
} catch (error) {
  await say({ is: "stopped", why: error instanceof Error ? error.message.slice(0, 200) : "it could not be read" });
  process.exitCode = 1;
}
