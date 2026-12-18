import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// The demo site: a small, invented library website with accessibility
// defects planted on purpose, and a list of exactly what was planted. It is
// what a fresh install scans first (the compose `demo` profile), what the
// worker's tests crawl, and what the production sentinel checks every week:
// a scanner that stops finding these has stopped working.
//
// Everything here is made up. No real organization, person or address.

export interface Planted {
  /** page path */
  page: string;
  /** canonical check id (rule-map/checks.json) */
  check: string;
  /** how many elements on the page have the defect */
  count: number;
  what: string;
}

interface PageDef {
  path: string;
  title: string;
  /** leave the lang attribute off <html> */
  noLang?: boolean;
  /** leave the <title> empty */
  noTitle?: boolean;
  body: string;
  /** listed in the sitemap (the others are reached only by links) */
  inSitemap?: boolean;
  planted?: Omit<Planted, "page">[];
}

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

const NAV = `<nav aria-label="Main"><ul>
  <li><a href="/">Home</a></li>
  <li><a href="/hours/">Hours and branches</a></li>
  <li><a href="/events/">Events</a></li>
  <li><a href="/catalog/">Catalog</a></li>
  <li><a href="/card/">Get a library card</a></li>
  <li><a href="/about/">About</a></li>
  <li><a href="/contact/">Contact</a></li>
</ul></nav>`;

// The footer is the same on every page, and so is its defect: a link whose
// only content is an image with no text alternative. One issue, one
// occurrence per page (design §8.1).
const FOOTER = (fixed: Set<string>) => `<footer>
  <p>Harbor County Library, a made-up library for testing.</p>
  <p><a href="/news/" class="feed">${fixed.has("link-name") ? '<img src="/img/feed.gif" alt="News feed" width="16" height="16">' : '<img src="/img/feed.gif" alt="" width="16" height="16">'}</a></p>
</footer>`;

const PAGES: PageDef[] = [
  {
    path: "/",
    title: "Harbor County Library",
    inSitemap: true,
    body: `<h1>Harbor County Library</h1>
<p>Books, classes and a quiet place to work, at four branches across the county.</p>
<img src="/img/reading-room.gif" width="320" height="180">
<h2>This week</h2>
<ul><li><a href="/events/">Story time and the seed swap</a></li><li><a href="/news/2026-winter-hours/">Winter hours start Monday</a></li></ul>`,
    planted: [{ check: "image-alt", count: 1, what: "the reading-room photograph has no text alternative" }],
  },
  {
    path: "/hours/",
    title: "Hours and branches",
    inSitemap: true,
    body: `<h1>Hours and branches</h1>
<table><caption>Opening hours</caption>
<tr><th scope="col">Branch</th><th scope="col">Weekdays</th><th scope="col">Saturday</th></tr>
<tr><th scope="row">Harbor Main</th><td>9 to 8</td><td>10 to 5</td></tr>
<tr><th scope="row">Mill Street</th><td>10 to 6</td><td>10 to 2</td></tr>
</table>
<p style="color:#9a9a9a;background:#ffffff">Closed on public holidays.</p>`,
    planted: [{ check: "color-contrast", count: 1, what: "the holiday note is light grey on white (2.8:1)" }],
  },
  {
    path: "/events/",
    title: "Events",
    inSitemap: true,
    body: `<h1>Events</h1>
<ul>
  <li><a href="/events/story-time/">Story time</a>, Tuesdays at 10</li>
  <li><a href="/events/seed-swap/">Seed swap</a>, first Saturday of the month</li>
</ul>
<p><a href="/events/calendar/?month=1">Calendar</a></p>
<p><a href="/files/events.pdf">This season's events (PDF)</a></p>`,
  },
  {
    path: "/events/story-time/",
    title: "Story time",
    inSitemap: true,
    body: `<h1>Story time</h1>
<p>Stories and songs for children under five and the adults who bring them.</p>
<button type="button" class="save"><img src="/img/star.gif" alt="" width="16" height="16"></button>`,
    planted: [{ check: "button-name", count: 1, what: "the save button contains only an image with an empty text alternative" }],
  },
  {
    // Reached only by a link from /events/: not in the sitemap.
    path: "/events/seed-swap/",
    title: "Seed swap",
    body: `<h1>Seed swap</h1>
<p>Bring seeds you saved, take seeds you need.</p>
<iframe src="/embed/map.html" width="320" height="180"></iframe>`,
    planted: [{ check: "frame-title", count: 1, what: "the embedded map frame has no title" }],
  },
  {
    path: "/catalog/",
    title: "Catalog",
    inSitemap: true,
    body: `<h1>Catalog</h1>
<form action="/catalog/" method="get" role="search">
  <input type="text" name="q">
  <button type="submit">Search</button>
</form>`,
    planted: [{ check: "form-label", count: 1, what: "the search field has no label" }],
  },
  {
    path: "/card/",
    title: "Get a library card",
    inSitemap: true,
    body: `<h1>Get a library card</h1>
<form action="/card/" method="post">
  <p><label for="name">Full name</label> <input id="name" name="name" autocomplete="name"></p>
  <p><label for="email">Email</label> <input id="email" name="email" type="email" autocomplete="email"></p>
  <p>Phone <input name="phone" type="tel"></p>
  <p><button type="submit">Apply</button></p>
</form>`,
    planted: [{ check: "form-label", count: 1, what: "the phone field has the word Phone beside it and no label" }],
  },
  {
    path: "/about/",
    title: "About",
    inSitemap: true,
    noLang: true,
    body: `<h1>About the library</h1>
<p>Founded in a converted boathouse, the library has served the county for a long time.</p>
<p><a href="/staff/">Staff area</a></p>`,
    planted: [{ check: "html-has-lang", count: 1, what: "the page does not say what language it is in" }],
  },
  {
    path: "/contact/",
    title: "",
    inSitemap: true,
    noTitle: true,
    body: `<h1>Contact</h1>
<p>Ask at any desk, or write to the library at its made-up address: 1 Harbor Road.</p>`,
    planted: [{ check: "page-title", count: 1, what: "the page has no title" }],
  },
  {
    path: "/news/",
    title: "News",
    inSitemap: true,
    body: `<h1>News</h1>
<ul><li><a href="/news/2026-winter-hours/">Winter hours start Monday</a></li></ul>`,
  },
  {
    // Not in the sitemap either.
    path: "/news/2026-winter-hours/",
    title: "Winter hours start Monday",
    body: `<h1>Winter hours start Monday</h1>
<p>From Monday every branch closes one hour earlier.</p>
<img src="/img/snow.gif" width="320" height="180">
<img src="/img/lamp.gif" width="320" height="180">`,
    planted: [{ check: "image-alt", count: 2, what: "two photographs have no text alternative" }],
  },
  {
    // Disallowed by robots.txt: a scanner that respects it never sees this.
    path: "/staff/",
    title: "Staff area",
    body: `<h1>Staff area</h1><img src="/img/rota.gif" width="10" height="10">`,
  },
];

export const TEMPLATE_DEFECT: Omit<Planted, "page"> = { check: "link-name", count: 1, what: "the footer's feed link contains only an image with an empty text alternative" };

/** The pages a scanner that respects robots.txt reaches. */
export const PUBLIC_PAGES = PAGES.filter((p) => p.path !== "/staff/").map((p) => p.path);
export const SITEMAP_PAGES = PAGES.filter((p) => p.inSitemap).map((p) => p.path);
export const DISALLOWED_PAGES = ["/staff/"];

/** Every planted defect, page by page, including the footer's on each page. */
export function planted(fixed: Iterable<string> = []): Planted[] {
  const done = new Set(fixed);
  const out: Planted[] = [];
  for (const page of PAGES) {
    if (page.path === "/staff/") continue;
    for (const p of page.planted ?? []) if (!done.has(`${page.path} ${p.check}`)) out.push({ page: page.path, ...p });
    if (!done.has("link-name")) out.push({ page: page.path, ...TEMPLATE_DEFECT });
  }
  return out;
}

export interface DemoOptions {
  port?: number;
  host?: string;
  /** the address the site is known by (for its sitemap); default: the request's Host */
  publicUrl?: string;
  /** serve no sitemap (a scanner must follow links) */
  noSitemap?: boolean;
  /**
   * Defects that have been "fixed": "<path> <check>" for one page's, or
   * "link-name" for the footer's on every page. Changeable while running.
   */
  fixed?: Set<string>;
  /** paths answered 404, as if the page had been taken down. Changeable while running. */
  removed?: Set<string>;
  /** answer every page with a firewall's challenge page */
  blocking?: { on: boolean };
  /** milliseconds to wait before answering a page */
  delayMs?: number;
}

export interface DemoSite {
  origin: string;
  port: number;
  fixed: Set<string>;
  removed: Set<string>;
  blocking: { on: boolean };
  /** page requests answered, by path */
  hits: Map<string, number>;
  close(): Promise<void>;
}

function render(page: PageDef, fixed: Set<string>): string {
  const fix = (check: string) => fixed.has(`${page.path} ${check}`);
  let body = page.body;
  if (fix("image-alt")) body = body.replace(/<img src="\/img\/(reading-room|snow|lamp)\.gif"/g, '<img alt="A photograph from the library" src="/img/$1.gif"');
  if (fix("color-contrast")) body = body.replace("color:#9a9a9a", "color:#444444");
  if (fix("button-name")) body = body.replace('<img src="/img/star.gif" alt=""', '<img src="/img/star.gif" alt="Save this event"');
  if (fix("frame-title")) body = body.replace("<iframe ", '<iframe title="Map of the branch" ');
  if (fix("form-label")) body = body.replace('<input type="text" name="q">', '<input type="text" name="q" aria-label="Search the catalog">').replace('<input name="phone" type="tel">', '<input name="phone" type="tel" aria-label="Phone">');
  const lang = page.noLang && !fix("html-has-lang") ? "" : ' lang="en"';
  const title = page.noTitle && !fix("page-title") ? "" : `${page.title || "Contact"} | Harbor County Library`;
  return `<!doctype html>
<html${lang}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; color: #1a1a1a; background: #ffffff; margin: 2rem; max-width: 46rem; }
  a { color: #0b4f9e; }
  nav ul { list-style: none; padding: 0; display: flex; gap: 1rem; flex-wrap: wrap; }
  table { border-collapse: collapse; } th, td { border: 1px solid #555; padding: .25rem .5rem; text-align: left; }
  footer { margin-top: 3rem; border-top: 1px solid #555; }
</style>
</head>
<body>
<a href="#main">Skip to the content</a>
<header>${NAV}</header>
<main id="main">
${body}
</main>
${FOOTER(fixed)}
</body>
</html>`;
}

const CHALLENGE = `<!doctype html><html lang="en"><head><title>Just a moment...</title></head><body><h1>Checking your browser before accessing the site</h1><div id="challenge-form"><p>Please enable JavaScript and cookies to continue.</p><div class="cf-browser-verification"></div></div></body></html>`;

export async function startDemoSite(options: DemoOptions = {}): Promise<DemoSite> {
  const fixed = options.fixed ?? new Set<string>();
  const removed = options.removed ?? new Set<string>();
  const blocking = options.blocking ?? { on: false };
  const hits = new Map<string, number>();
  const server: Server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? "/", "http://demo");
      const path = url.pathname;
      const origin = options.publicUrl?.replace(/\/$/, "") ?? `http://${request.headers.host}`;
      const send = (status: number, type: string, body: string | Buffer) => response.writeHead(status, { "content-type": type, "cache-control": "no-store" }).end(body);

      if (path === "/health") return send(200, "text/plain; charset=utf-8", "ok\n");
      if (path === "/robots.txt") return send(200, "text/plain; charset=utf-8", `User-agent: *\nDisallow: /staff/\n${options.noSitemap ? "" : `\nSitemap: ${origin}/sitemap.xml\n`}`);
      if (path === "/sitemap.xml") {
        if (options.noSitemap) return send(404, "text/plain; charset=utf-8", "no sitemap\n");
        const entries = SITEMAP_PAGES.filter((p) => !removed.has(p)).map((p) => `  <url><loc>${origin}${p}</loc></url>`);
        return send(200, "application/xml; charset=utf-8", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</urlset>\n`);
      }
      if (path.startsWith("/img/")) return send(200, "image/gif", PIXEL);
      if (path === "/files/events.pdf") return send(200, "application/pdf", "%PDF-1.4\n%%EOF\n");
      if (path === "/embed/map.html") return send(200, "text/html; charset=utf-8", `<!doctype html><html lang="en"><head><title>Map</title></head><body><p>A map would be here.</p></body></html>`);

      hits.set(path, (hits.get(path) ?? 0) + 1);
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      if (blocking.on) return send(403, "text/html; charset=utf-8", CHALLENGE);

      // A calendar whose every page links to the next month, without end: what
      // a crawl budget exists for.
      if (path === "/events/calendar/") {
        const month = Number(url.searchParams.get("month") ?? "1");
        return send(200, "text/html; charset=utf-8", render({ path, title: `Calendar, month ${month}`, body: `<h1>Calendar, month ${month}</h1><p><a href="/events/calendar/?month=${month + 1}">Next month</a></p>` }, fixed));
      }
      const page = PAGES.find((p) => p.path === path);
      if (!page || removed.has(path)) return send(404, "text/html; charset=utf-8", `<!doctype html><html lang="en"><head><title>Not found | Harbor County Library</title></head><body><main><h1>Not found</h1><p><a href="/">Home</a></p></main></body></html>`);
      return send(200, "text/html; charset=utf-8", render(page, fixed));
    })();
  });
  await new Promise<void>((resolve) => server.listen(options.port ?? 0, options.host ?? "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    origin: options.publicUrl?.replace(/\/$/, "") ?? `http://127.0.0.1:${port}`,
    port,
    fixed,
    removed,
    blocking,
    hits,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
