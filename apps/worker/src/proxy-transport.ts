import { request as httpRequest } from "node:http";
import type { IncomingMessage } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { connect as tlsConnect } from "node:tls";
import { USER_AGENT } from "@a11yblick/scan-core";
import type { SitemapAnswer, SitemapTransport } from "@a11yblick/scan-core";

// How the worker's own requests (sitemaps, robots.txt) leave the container:
// through the egress proxy, like the browser's. The worker's network has no
// other way out, and the proxy decides what may be reached (design §10.1).

const HEADERS = { "user-agent": USER_AGENT, accept: "application/xml,text/xml,text/plain,*/*", "accept-encoding": "gzip, identity" };

function answer(response: IncomingMessage): SitemapAnswer {
  return {
    status: response.statusCode ?? 0,
    location: response.headers.location ?? null,
    contentLength: Number(response.headers["content-length"] ?? 0),
    body: response,
    cancel: () => response.destroy(),
  };
}

/**
 * `trust` is for tests only: a certificate authority to accept besides the
 * system's, so a test can stand in for a site.
 */
export function proxyTransport(proxyUrl: string, trust?: { ca: string }): SitemapTransport {
  const proxy = new URL(proxyUrl);
  const proxyHost = proxy.hostname;
  const proxyPort = Number(proxy.port || 3128);
  return (url, signal) =>
    new Promise<SitemapAnswer>((resolve, reject) => {
      const target = new URL(url);
      if (target.protocol === "http:") {
        // Plain HTTP: the proxy is sent the whole address.
        const request = httpRequest({ host: proxyHost, port: proxyPort, method: "GET", path: target.toString(), headers: { ...HEADERS, host: target.host }, signal }, (response) => {
          if (response.headers["x-a11yblick-egress"] === "blocked") {
            response.destroy();
            reject(new Error("refused by the egress proxy"));
          } else resolve(answer(response));
        });
        request.on("error", reject);
        request.end();
        return;
      }
      // HTTPS: a tunnel through the proxy, then TLS to the site inside it.
      const authority = `${target.hostname}:${target.port || 443}`;
      const tunnel = httpRequest({ host: proxyHost, port: proxyPort, method: "CONNECT", path: authority, headers: { host: authority }, signal });
      tunnel.on("error", reject);
      tunnel.on("connect", (response, socket) => {
        if (response.statusCode !== 200) {
          socket.destroy();
          reject(new Error(response.statusCode === 403 ? "refused by the egress proxy" : `the egress proxy answered ${response.statusCode}`));
          return;
        }
        // The request must use the tunnel and nothing else. Node ignores a
        // `createConnection` option whenever an agent is in play (and
        // `agent: false` means "a new default agent"), and that agent opens
        // its own connection: a name lookup the worker's network cannot
        // answer. An agent whose only way to connect is the tunnel cannot
        // do that.
        const agent = new HttpsAgent({ keepAlive: false });
        agent.createConnection = () => tlsConnect({ socket, servername: target.hostname, ...(trust ? { ca: trust.ca } : {}) });
        const request = httpsRequest(
          { host: target.hostname, port: Number(target.port || 443), method: "GET", path: `${target.pathname}${target.search}`, headers: { ...HEADERS, host: target.host }, signal, agent },
          (inner) => resolve(answer(inner)),
        );
        request.on("error", reject);
        request.end();
      });
      tunnel.end();
    });
}
