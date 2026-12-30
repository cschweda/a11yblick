import { request as httpRequest } from "node:http";
import type { IncomingMessage } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { connect as tlsConnect } from "node:tls";
import type { TLSSocket } from "node:tls";
import { crawl as crawlConfig } from "../../../a11yblick.config.ts";
import { ProxyAway, USER_AGENT } from "@a11yblick/scan-core";
import type { SitemapAnswer, SitemapTransport } from "@a11yblick/scan-core";

// How the worker's own requests (sitemaps, robots.txt) leave the container:
// through the egress proxy, like the browser's. The worker's network has no
// other way out, and the proxy decides what may be reached (design §10.1).

const HEADERS = { "user-agent": USER_AGENT, accept: "application/xml,text/xml,text/plain,*/*", "accept-encoding": "gzip, identity" };
// The size of a file is its own, not that of a packed copy.
const headersFor = (method: "GET" | "HEAD", cookie?: string) => ({ ...HEADERS, ...(method === "HEAD" ? { "accept-encoding": "identity" } : {}), ...(cookie ? { cookie } : {}) });
/** The proxy itself could not be reached: told from an error of the site by where it happened, never by its words. */
const away = (reject: (error: Error) => void) => (error: Error) => reject((error as NodeJS.ErrnoException).code === "ECONNREFUSED" ? new ProxyAway(error.message) : error);

function answer(response: IncomingMessage): SitemapAnswer {
  return {
    status: response.statusCode ?? 0,
    location: response.headers.location ?? null,
    contentLength: Number(response.headers["content-length"] ?? 0),
    type: response.headers["content-type"] ?? null,
    packed: /\S/.test((response.headers["content-encoding"] ?? "").replace(/identity/gi, "")),
    modified: response.headers["last-modified"] ?? null,
    body: response,
    cancel: () => response.destroy(),
  };
}

interface Way {
  proxyHost: string;
  proxyPort: number;
  /** a certificate authority to accept besides the system's (tests) */
  ca?: string;
}

/** An encrypted connection to the site through the proxy's tunnel, once its handshake is done. */
function secureTunnel(target: URL, way: Way, signal: AbortSignal): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const authority = `${target.hostname}:${target.port || 443}`;
    const tunnel = httpRequest({ host: way.proxyHost, port: way.proxyPort, method: "CONNECT", path: authority, headers: { host: authority }, signal });
    tunnel.on("error", away(reject));
    tunnel.on("connect", (response, socket) => {
      if (response.statusCode !== 200) {
        socket.destroy();
        const said = `the egress proxy answered ${response.statusCode}`;
        reject(response.statusCode === 503 ? new ProxyAway(said) : new Error(response.statusCode === 403 ? "refused by the egress proxy" : said));
        return;
      }
      const secure = tlsConnect({ socket, servername: target.hostname, ...(way.ca ? { ca: way.ca } : {}) });
      const giveUp = () => secure.destroy(signal.reason instanceof Error ? signal.reason : new Error("stopped"));
      if (signal.aborted) giveUp();
      signal.addEventListener("abort", giveUp, { once: true });
      secure.once("close", () => signal.removeEventListener("abort", giveUp));
      secure.on("error", reject);
      // Not before: Node drops a connection that has something to read when a
      // request is given to it, and the site's part of the handshake counts.
      secure.once("secureConnect", () => resolve(secure));
    });
    tunnel.end();
  });
}

/** One request inside the tunnel. */
async function ask(target: URL, way: Way, signal: AbortSignal, method: "GET" | "HEAD", cookie?: string): Promise<SitemapAnswer> {
  const secure = await secureTunnel(target, way, signal);
  return new Promise((resolve, reject) => {
    // The request must use the tunnel and nothing else. Node ignores a
    // `createConnection` option whenever an agent is in play (and
    // `agent: false` means "a new default agent"), and that agent opens
    // its own connection: a name lookup the worker's network cannot
    // answer. An agent whose only way to connect is the tunnel cannot
    // do that.
    const agent = new HttpsAgent({ keepAlive: false });
    agent.createConnection = () => secure;
    const request = httpsRequest(
      { host: target.hostname, port: Number(target.port || 443), method, path: `${target.pathname}${target.search}`, headers: { ...headersFor(method, cookie), host: target.host }, signal, agent },
      (inner) => resolve(answer(inner)),
    );
    request.on("error", reject);
    request.end();
  });
}

/**
 * `trust` is for tests only: a certificate authority to accept besides the
 * system's, so a test can stand in for a site.
 */
export function proxyTransport(proxyUrl: string, trust?: { ca: string }): SitemapTransport {
  const proxy = new URL(proxyUrl);
  const way: Way = { proxyHost: proxy.hostname, proxyPort: Number(proxy.port || 3128), ...(trust ? { ca: trust.ca } : {}) };
  return async (url, signal, method = "GET", cookie) => {
    const target = new URL(url);
    if (target.protocol === "http:") {
      // Plain HTTP: the proxy is sent the whole address.
      return new Promise<SitemapAnswer>((resolve, reject) => {
        const request = httpRequest({ host: way.proxyHost, port: way.proxyPort, method, path: target.toString(), headers: { ...headersFor(method, cookie), host: target.host }, signal }, (response) => {
          if (response.headers["x-a11yblick-egress"] === "blocked") {
            response.destroy();
            reject(new Error("refused by the egress proxy"));
          } else resolve(answer(response));
        });
        request.on("error", away(reject));
        request.end();
      });
    }
    // A connection cut before any answer is opened again at once: asking for
    // a file twice changes nothing on the site.
    for (let left = crawlConfig.cutConnectionTries; ; left--) {
      try {
        return await ask(target, way, signal, method, cookie);
      } catch (error) {
        if (left <= 1 || signal.aborted || (error as NodeJS.ErrnoException).code !== "ECONNRESET") throw error;
      }
    }
  };
}
