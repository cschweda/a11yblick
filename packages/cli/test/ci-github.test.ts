import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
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
