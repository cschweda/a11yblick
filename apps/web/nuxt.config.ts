// a11yblick's web app: Nuxt 4 + Nuxt UI v4 (design §11).
import { execFileSync } from "node:child_process";
import config from "../../a11yblick.config.ts";

/** What git says of the newest commit. The image is built without git: there, rebuild.sh hands both over (NUXT_PUBLIC_COMMIT, NUXT_PUBLIC_COMMITTED_AT). */
function newestCommit(format: string): string {
  try {
    return execFileSync("git", ["log", "-1", `--format=${format}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  modules: ["@nuxt/ui"],
  css: ["~/assets/css/main.css"],
  // Archivo is served from this server (the @fontsource package); nothing is
  // fetched from a font service, at build time or in the browser.
  ui: { fonts: false },
  // Dark by default (design §11.1); the choice is saved per user.
  colorMode: { preference: "dark", fallback: "dark", storage: "cookie", storageKey: "a11yblick-theme" },
  // "About" became "Technical details".
  routeRules: { "/about": { redirect: "/technical" } },
  devtools: { enabled: false },
  telemetry: false,
  app: {
    head: {
      htmlAttrs: { lang: "en" },
      title: "a11yblick",
      meta: [
        { name: "robots", content: "noindex, nofollow" },
        { name: "referrer", content: "same-origin" },
      ],
      link: [{ rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    },
  },
  // Icons come from the bundle, never from a network service.
  icon: { serverBundle: "local", fallbackToApi: false },
  nitro: {
    // The app's own scripts and styles are compressed once, at build time,
    // and sent so whatever proxy is in front. They hold no data. Pages and
    // answers are left to the proxy: they hold the session's CSRF token (see
    // deploy/nginx-site.conf.template).
    compressPublicAssets: { gzip: true, brotli: true },
    // The workspace packages (@a11yblick/db and what it uses) run as they
    // are, as TypeScript, from the workspace: they read files that sit
    // beside them (migrations, the rule map), which a bundle would lose.
    // See server/utils/core.ts.
    experimental: { asyncContext: false },
  },
  // Read by pages: the address of the project's own site, linked in the bar at the end of every screen, the version a printed sheet names, and the commit it was built from.
  runtimeConfig: { public: { version: config.instance.version, commit: newestCommit("%H"), committedAt: newestCommit("%cI"), what: config.instance.what, notFiles: config.instance.notFiles, homepage: config.instance.homepage, homepageDocs: config.instance.homepageDocs, repository: config.instance.repository, sourceBranch: config.instance.sourceBranch } },
  typescript: { strict: true },
  // One issue, one page and one scan stand under their site too (/sites/library/issues/12), so that every address says
  // which site it is about. The addresses without it lead there (app/middleware/site.global.ts).
  hooks: {
    "pages:extend"(pages) {
      for (const kind of ["issues", "pages", "scans"]) {
        const one = pages.find((page) => page.path === `/${kind}/:id()`);
        if (!one) throw new Error(`no screen for one of the ${kind}`);
        pages.push({ ...one, name: `sites-${kind}-one`, path: `/sites/:site()/${kind}/:id()` });
      }
    },
  },
  // Dev server: this machine only.
  devServer: { host: "localhost", port: config.ports.web.dev },
});
