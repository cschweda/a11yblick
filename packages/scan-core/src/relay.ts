import { connect, createServer } from "node:net";
import type { Socket } from "node:net";

// One page's way to the egress proxy (design §10.1). Every page is given its
// own, so that:
//
//   - one page can hold only so many connections, and what it takes is not
//     taken from the pages scanned beside it;
//   - it is known when a page was refused a connection for a reason that is
//     the scanner's and not the page's: the proxy was full, or not there. A
//     page that did not get everything it asked for may be missing a part,
//     and what is wrong with that part would be reported as fixed. Such a
//     page is never `scanned` (AGENTS.md rule 3).
//
// It passes bytes on and reads nothing but the first line of an answer.

export interface Relay {
  url: string;
  /** connections the page asked for past its share, and did not get */
  readonly turnedAway: number;
  /** connections lost because the proxy was full or could not be reached */
  readonly lost: number;
  /** connections in hand */
  open(): number;
  close(): Promise<void>;
}

/** What the egress proxy says when it is full: a 503 with its own header. A site's own 503 has no such header. */
const FULL = /^HTTP\/1\.1 503 [\s\S]*\r\nx-a11yblick-egress:/i;
const TUNNEL = /^HTTP\/1\.1 200 Connection Established/;

export async function startRelay(proxy: string, most: number): Promise<Relay> {
  const to = new URL(proxy);
  const host = to.hostname.replace(/^\[|\]$/g, "");
  const port = Number(to.port || 80);
  const held = new Set<Socket>();
  let turnedAway = 0;
  let lost = 0;
  const server = createServer((client) => {
    client.on("error", () => {});
    if (held.size >= most) {
      turnedAway++;
      client.destroy();
      return;
    }
    held.add(client);
    const upstream = connect({ host, port });
    let connected = false;
    upstream.once("connect", () => (connected = true));
    upstream.on("error", () => {
      if (!connected) lost++;
      client.destroy();
    });
    // Until a tunnel is open the answers are the proxy's; in a tunnel they are the site's.
    const watch = (chunk: Buffer) => {
      const head = chunk.subarray(0, 1024).toString("latin1");
      if (FULL.test(head)) lost++;
      else if (TUNNEL.test(head)) upstream.off("data", watch);
    };
    upstream.on("data", watch);
    upstream.on("close", () => client.destroy());
    client.on("close", () => {
      held.delete(client);
      upstream.destroy();
    });
    client.pipe(upstream);
    upstream.pipe(client);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    get turnedAway() {
      return turnedAway;
    },
    get lost() {
      return lost;
    },
    open: () => held.size,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of held) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
