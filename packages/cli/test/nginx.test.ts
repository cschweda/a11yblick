import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The compression rules of deploy/nginx-site.conf.template, in a real Nginx.
// Needs one: `nginx` on the path, or A11YBLICK_TEST_NGINX=/path/to/nginx.
// Without it these are reported as skipped; config.test.ts reads the same
// rules from the template's text everywhere.
const nginx = [process.env.A11YBLICK_TEST_NGINX, "nginx"].find((bin) => {
  try {
    return bin && (execFileSync(bin, ["-v"], { stdio: "ignore" }), true);
  } catch {
    return false;
  }
});

const TYPES: Record<string, string> = { "/page": "text/html;charset=utf-8", "/api": "application/json", "/csv": "text/csv; charset=utf-8", "/live": "text/event-stream", "/picture": "image/jpeg" };

const freePort = async () => {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
};

// What a server's own nginx.conf may already say.
describe.runIf(nginx).each([
  ["says nothing", ""],
  ["compresses pages", "gzip on;"],
  ["compresses everything", "gzip on; gzip_proxied any; gzip_types *;"],
])("the Nginx template on a server whose nginx.conf %s", (_, own) => {
  let app: Server;
  let proxy: ChildProcess;
  let dir: string;
  let port: number;

  const encoding = (path: string, from?: string) =>
    new Promise<string | undefined>((done, no) => {
      const ask = request({ host: "127.0.0.1", port, path, headers: { "accept-encoding": "gzip", ...(from ? { "sec-fetch-site": from } : {}) } }, (res) => {
        res.resume();
        res.on("end", () => (res.statusCode === 200 ? done(res.headers["content-encoding"]) : no(new Error(`${path}: ${res.statusCode}`))));
      });
      ask.on("error", no);
      ask.end();
    });

  beforeAll(async () => {
    app = createServer((req, res) => {
      res.setHeader("content-type", TYPES[req.url!]!);
      res.end("a11yblick ".repeat(2000));
    }).listen(0, "127.0.0.1");
    await once(app, "listening");
    port = await freePort();
    dir = mkdtempSync(join(tmpdir(), "a11yblick-nginx-"));
    // The server block that answers on 443, with a local port and no certificate.
    const template = readFileSync(new URL("../../../deploy/nginx-site.conf.template", import.meta.url), "utf8");
    const site = template
      .slice(template.lastIndexOf("\nserver {"))
      .replace(/^\s*(listen \[|ssl_|http2 ).*$/gm, "")
      .replace("listen 443 ssl;", `listen 127.0.0.1:${port};`)
      .replace("A11YBLICK_DOMAIN", "localhost")
      .replace(/proxy_pass http:\/\/127\.0\.0\.1:\d+;/, `proxy_pass http://127.0.0.1:${(app.address() as AddressInfo).port};`);
    const temp = ["client_body", "proxy", "fastcgi", "uwsgi", "scgi"].map((n) => `${n}_temp_path ${dir}/${n};`).join(" ");
    const file = join(dir, "nginx.conf");
    writeFileSync(file, `daemon off; pid ${dir}/pid; error_log ${dir}/error.log; events {} http { access_log off; ${temp} ${own}\n${site}\n}`);
    proxy = spawn(nginx!, ["-e", `${dir}/error.log`, "-c", file], { stdio: "ignore" });
    for (let tries = 0; ; tries++) {
      try {
        await encoding("/page");
        break;
      } catch (error) {
        if (tries > 50) throw error;
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  });

  afterAll(async () => {
    if (proxy && proxy.exitCode === null) {
      const gone = new Promise((r) => proxy.once("exit", r));
      proxy.kill();
      await gone;
    }
    app?.close();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it("never compresses the answer to a request from another site, or from a browser that does not say", async () => {
    for (const from of ["cross-site", "same-site", undefined]) {
      for (const path of Object.keys(TYPES)) expect(await encoding(path, from), `${path} ${from}`).toBeUndefined();
    }
  });

  it("compresses pages, answers and CSV files the app or the person asked for, and nothing else", async () => {
    for (const from of ["same-origin", "none"]) {
      for (const path of ["/page", "/api", "/csv"]) expect(await encoding(path, from), `${path} ${from}`).toBe("gzip");
      for (const path of ["/live", "/picture"]) expect(await encoding(path, from), `${path} ${from}`).toBeUndefined();
    }
  });
});
