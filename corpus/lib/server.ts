import { createServer } from "node:http";
import type { Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".xhtml": "application/xhtml+xml; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".gif": "image/gif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".vtt": "text/vtt; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".pdf": "application/pdf",
};

// A 1x1 transparent GIF for any image a test page asks for that has no file.
const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export interface StaticServer {
  origin: string;
  close(): Promise<void>;
}

export interface ServeOptions {
  /** URL path prefix -> directory on disk; the longest prefix wins */
  mounts: Record<string, string>;
  /** exact URL path -> HTTP status to answer with (the file is still sent) */
  status?: Record<string, number>;
  /** exact URL path -> milliseconds to wait before answering (a slow API) */
  delay?: Record<string, number>;
  /** answer a missing .gif/.png/.jpg with a 1x1 image instead of 404 */
  placeholderImages?: boolean;
}

/** A local, loopback-only static file server for corpus pages. */
export async function serve(options: ServeOptions): Promise<StaticServer> {
  const mounts = Object.entries(options.mounts).sort((a, b) => b[0].length - a[0].length);
  const server: Server = createServer((request, response) => {
    void (async () => {
      const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
      const mount = mounts.find(([prefix]) => path.startsWith(prefix));
      const status = options.status?.[path] ?? 200;
      const delay = options.delay?.[path];
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (mount) {
        const root = normalize(mount[1]).replace(/[\\/]+$/, "");
        const file = normalize(join(root, path.slice(mount[0].length)));
        if (file === root || file.startsWith(root + sep)) {
          try {
            const body = await readFile(file);
            response.writeHead(status, { "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream" });
            response.end(body);
            return;
          } catch {
            // fall through to the placeholder or 404
          }
        }
      }
      if (options.placeholderImages && /\.(gif|png|jpe?g)$/i.test(path)) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(PIXEL);
        return;
      }
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("not found");
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server did not start");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
