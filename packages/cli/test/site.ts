import { createServer } from "node:http";
import type { Server } from "node:http";

// A small site that tests can change between scans: pages can be edited,
// taken away, or made to answer with an error.

const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export interface PageSpec {
  /** HTTP status to answer with (default 200) */
  status?: number;
  /** the template's footer logo has no alt text: the same defect on every page that has it */
  templateDefect?: boolean;
  /** a second logo with the same defect */
  secondLogo?: boolean;
  /** a form field with no label, in the page's own content */
  unlabeledField?: boolean;
  /** extra paragraphs above the footer, to move elements without changing them */
  paragraphs?: number;
  /** the page keeps changing its DOM, so it never settles */
  restless?: boolean;
}

export function html(title: string, spec: PageSpec): string {
  const logo = `<img src="${PIXEL}" width="40" height="40">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;color:#1a1a1a;background:#fff;margin:2rem}a{color:#0b3d91}</style></head>
<body><header><a href="/">Example Agency</a></header>
<main><h1>${title}</h1><p>About ${title.toLowerCase()}.</p>
${Array.from({ length: spec.paragraphs ?? 0 }, (_, i) => `<p>More about this, part ${i + 1}.</p>`).join("")}
${spec.unlabeledField ? `<form><input type="text" name="q"><button type="submit">Search</button></form>` : ""}
${spec.restless ? `<p id="tick">0</p><script>setInterval(function () { var t = document.getElementById("tick"); t.textContent = String(Number(t.textContent) + 1); t.setAttribute("data-n", t.textContent); }, 60);</script>` : ""}
</main>
<footer><p>Example Agency</p>${spec.templateDefect ? logo : ""}${spec.secondLogo ? `<p>${logo}</p>` : ""}</footer></body></html>`;
}

export interface TestSite {
  origin: string;
  pages: Map<string, PageSpec>;
  /** paths listed in /sitemap.xml; default: every page */
  listed: string[] | null;
  url(path: string): string;
  close(): Promise<void>;
}

export async function testSite(initial: Record<string, PageSpec>): Promise<TestSite> {
  const pages = new Map(Object.entries(initial));
  const site: TestSite = { origin: "", pages, listed: null, url: (path) => `${site.origin}${path}`, close: async () => {} };
  const server: Server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/sitemap.xml") {
      const paths = site.listed ?? [...pages.keys()];
      response.writeHead(200, { "content-type": "application/xml" });
      response.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>${site.origin}${p}</loc></url>`).join("")}</urlset>`);
      return;
    }
    const spec = pages.get(path);
    if (!spec) {
      response.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      response.end("<!doctype html><html lang=en><title>Not found</title><h1>Not found</h1>");
      return;
    }
    response.writeHead(spec.status ?? 200, { "content-type": "text/html; charset=utf-8" });
    response.end(html(path === "/" ? "Home" : path.slice(1, 2).toUpperCase() + path.slice(2), spec));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  site.origin = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  site.close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return site;
}
