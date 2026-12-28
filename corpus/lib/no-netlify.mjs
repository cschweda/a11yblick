// Loaded before the web app where it is tested: Netlify is never asked, and
// its badge says that a build is running.
const ask = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url).startsWith("https://api.netlify.com/") ? new Response("<svg/>", { headers: { "content-disposition": `inline; filename="badge-${process.env.TEST_BADGE ?? "building"}.svg"` } }) : ask(url, init);
