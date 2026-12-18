import { createServer } from "node:http";
import { openDb } from "@a11yblick/db";

// Stands where the web app will (Phase 3) so that the compose stack, its
// networks and `rebuild.sh` can be built and tested now. It opens the
// database (running migrations, as the web app does on start) and answers
// /health. It shows nothing and accepts nothing.

const db = openDb(process.env.A11YBLICK_DB ?? "/data/a11yblick.db");
const server = createServer((request, response) => {
  if (request.url === "/health") {
    let ok = true;
    let worker: string | null = null;
    try {
      const row = db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined;
      worker = row?.heartbeat_at ?? null;
    } catch {
      ok = false;
    }
    response.writeHead(ok ? 200 : 503, { "content-type": "application/json" }).end(JSON.stringify({ ok, database: ok, workerHeartbeat: worker }) + "\n");
    return;
  }
  response.writeHead(200, { "content-type": "text/plain; charset=utf-8" }).end("a11yblick: the web app is not built yet (Phase 3).\n");
});
server.listen(Number(process.env.PORT ?? 3000), "0.0.0.0", () => process.stdout.write("web placeholder listening\n"));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.close(() => process.exit(0)));
