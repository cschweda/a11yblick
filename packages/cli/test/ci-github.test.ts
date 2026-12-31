import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript: the action runs it without a build
import { github } from "../../../ci/github.mjs";

let server: Server;
afterEach(() => new Promise((done) => server.close(done)));

/** A stand-in for GitHub that drops the first `drops` requests without an answer. */
async function start(drops: number, status = 200) {
  const seen: string[] = [];
  server = createServer((request, response) => {
    seen.push(request.method!);
    if (seen.length <= drops) return void request.socket.resetAndDestroy();
    response.writeHead(status, { "content-type": "application/json" }).end('{"ok":true}');
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { seen, env: { GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, GITHUB_REPOSITORY: "a/b", CI_TOKEN: "t" } };
}

describe("the action's requests to GitHub", () => {
  it("tries again when the connection was dropped", async () => {
    const { seen, env } = await start(2);
    expect(await github("/x", {}, env, 1)).toEqual({ ok: true });
    expect(seen).toHaveLength(3);
  });
  it("gives up in the end, and says why", async () => {
    const { seen, env } = await start(99);
    await expect(github("/x", {}, env, 1)).rejects.toThrow(/could not be reached/);
    expect(seen).toHaveLength(4);
  });
  it("never sends a new comment twice", async () => {
    const { seen, env } = await start(99);
    await expect(github("/x", { method: "POST", body: "{}" }, env, 1)).rejects.toThrow();
    expect(seen).toHaveLength(1);
  });
  it("takes a refusal for an answer", async () => {
    const { seen, env } = await start(0, 403);
    await expect(github("/x", {}, env, 1)).rejects.toThrow("GitHub answered 403 for /x");
    expect(seen).toHaveLength(1);
  });
});

describe("a preview that Netlify did not make", () => {
  it("is not waited for, and never taken for a pass", { timeout: 20_000 }, async () => {
    const status = { creator: { login: "netlify[bot]" }, context: "deploy/netlify", state: "success", description: "Deploy Preview canceled.", target_url: "https://app.netlify.com/projects/x/deploys/1" };
    server = createServer((_, response) => void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify([status])));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const env = { PATH: process.env.PATH, GITHUB_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, GITHUB_REPOSITORY: "a/b", GITHUB_SHA: "c", CI_TOKEN: "t", CI_LIVE: "https://example.org", CI_COMMENT: "false" };
    const said = await new Promise<string>((done) => {
      const run = spawn(process.execPath, [fileURLToPath(new URL("../../../ci/run.mjs", import.meta.url))], { env });
      let out = "";
      run.stdout.on("data", (chunk) => (out += String(chunk)));
      run.once("close", () => done(out));
    });
    expect(said).toContain("Accessibility was not checked: Netlify made no preview of this commit");
  });
});
