import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { askFile } from "../src/index.ts";

const asked: string[] = [];
const server = createServer((request, response) => {
  asked.push(`${request.method} ${request.url}`);
  const send = (status: number, headers: Record<string, string> = {}) => response.writeHead(status, headers).end(request.method === "HEAD" ? undefined : "x");
  const pdf = { "content-type": "application/pdf", "content-length": "1", "last-modified": "Mon, 14 Dec 2026 21:15:51 GMT" };
  if (request.url === "/a.pdf") send(200, pdf);
  else if (request.url === "/moved.pdf") send(302, { location: "/a.pdf" });
  else if (request.url === "/round.pdf") send(302, { location: "/round.pdf" });
  else if (request.url === "/no-head.pdf") request.method === "HEAD" ? send(404) : send(200, pdf);
  else if (request.url === "/html-head.pdf") request.method === "HEAD" ? send(200, { "content-type": "text/html" }) : send(200, pdf);
  else if (request.url === "/drops-head.pdf") request.method === "HEAD" ? request.socket.destroy() : send(200, pdf);
  else if (request.url === "/packed.pdf") send(200, { ...pdf, "content-encoding": "gzip" });
  else if (request.url === "/page.pdf") send(200, { "content-type": "text/html; charset=UTF-8", "last-modified": "Mon, 14 Dec 2026 21:15:51 GMT" });
  else if (request.url === "/odd.pdf") send(200, { "content-type": "application/pdf", "last-modified": "Thu, 01 Jan 1970 00:00:00 GMT" });
  else if (request.url === "/closed.pdf") send(403);
  else send(404);
});
let origin = "";
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
const ask = (path: string) => askFile(origin + path, { allowPrivateHosts: true });

describe("asking a server about a file", () => {
  it("gives its size and date without fetching it", async () => {
    expect(await ask("/a.pdf")).toEqual({ answer: "file", httpStatus: 200, size: 1, modifiedAt: "2026-12-14T21:15:51.000Z", problem: null });
    expect(asked).toEqual(["HEAD /a.pdf"]);
  });
  it("follows a redirect, but not for ever", async () => {
    expect((await ask("/moved.pdf")).answer).toBe("file");
    expect(await ask("/round.pdf")).toMatchObject({ answer: "unknown", problem: "too many redirects" });
  });
  it("asks the ordinary way before it calls a file missing", async () => {
    for (const path of ["/no-head.pdf", "/html-head.pdf", "/drops-head.pdf"]) expect((await ask(path)).answer, path).toBe("file");
    expect(await ask("/none.pdf")).toMatchObject({ answer: "missing", httpStatus: 404 });
  });
  it("tells a web page in the file's place from the file", async () => {
    expect(await ask("/page.pdf")).toMatchObject({ answer: "page", size: null, modifiedAt: null });
  });
  it("does not call a refusal a missing file, nor 1970 a date", async () => {
    expect(await ask("/closed.pdf")).toMatchObject({ answer: "unknown", httpStatus: 403 });
    expect((await ask("/odd.pdf")).modifiedAt).toBeNull();
  });
  it("does not take the length of a packed copy for the file's size", async () => {
    expect(await ask("/packed.pdf")).toMatchObject({ answer: "file", size: null });
  });
  it("does not believe a size no file has", async () => {
    const fetch = async () => new Response(null, { status: 200, headers: { "content-type": "application/pdf", "content-length": "99999999999999999999" } });
    expect(await askFile("https://files.test/huge.pdf", { fetch: fetch as never, lookup: async () => ["93.184.216.34"] })).toMatchObject({ answer: "file", size: null });
  });
  it("does not reach into the server's own network", async () => {
    const before = asked.length;
    expect((await askFile(`${origin}/a.pdf`)).answer).toBe("unknown");
    expect((await askFile("http://files.test/a.pdf", { lookup: async () => ["10.0.0.1"] })).answer).toBe("unknown");
    expect(asked.length).toBe(before);
  });
});
