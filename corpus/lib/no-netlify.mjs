// Loaded before the web app where it is tested: Netlify is never asked, and
// its badge says that a build is running and the live version is of January 2, 2026.
const ask = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url).startsWith("https://api.netlify.com/api/v1/sites/")
    ? new Response(JSON.stringify({ published_deploy: { published_at: "2026-01-02T15:04:05Z" } }))
    : String(url).startsWith("https://api.netlify.com/") ? new Response("<svg/>", { headers: { "content-disposition": `inline; filename="badge-${process.env.TEST_BADGE ?? "building"}.svg"` } }) : ask(url, init);
