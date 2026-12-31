import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import config from "../a11yblick.config.ts";

const TECH = { text: "Technical", variant: "default" };

// docs.a11yblick.com. Its look is a11yblick.com's (apps/site/src/style.css);
// the pages under "Run it" are written from docs/*.md by scripts/pages.ts.
export default defineConfig({
  site: config.instance.homepageDocs,
  trailingSlash: "always",
  integrations: [
    starlight({
      title: "a11yblick docs",
      description: "How to use, understand, check and run a11yblick, the free and open-source accessibility scanner for websites.",
      favicon: "/favicon.svg",
      customCss: ["./src/styles/docs.css"],
      components: {
        SiteTitle: "./src/components/SiteTitle.astro",
        SocialIcons: "./src/components/Links.astro",
        ThemeProvider: "./src/components/ThemeProvider.astro",
        ThemeSelect: "./src/components/ThemeSwitch.astro",
        Footer: "./src/components/Footer.astro",
        Hero: "./src/components/Hero.astro",
      },
      head: [
        { tag: "meta", attrs: { property: "og:image", content: `${config.instance.homepageDocs}og-image.png` } },
        { tag: "link", attrs: { rel: "preload", href: "/fonts/archivo-black-latin-400-normal.woff2", as: "font", type: "font/woff2", crossorigin: "" } },
      ],
      lastUpdated: false,
      // Two halves: plain language first, for whoever reads a score; then the technical part.
      sidebar: [
        { label: "Start here", items: ["start/what-it-is", "start/for-managers", "start/for-auditors", "start/tour"] },
        { label: "Understand a score", items: ["scores/how-it-is-made", "scores/what-100-means", "scores/which-level", "scores/what-is-not-tested", "scores/when-it-changes"] },
        { label: "Use it", items: ["use/for-editors", "use/scans", "use/third-party", "use/files", "use/reports"] },
        { label: "Accounts", items: ["accounts/levels", "accounts/signing-in"] },
        { label: "Look something up", items: ["reference/questions", "reference/evidence", "reference/security", "reference/words"] },
        { label: "How it works inside", badge: TECH, items: ["develop/architecture", "develop/engines", "develop/formula", "develop/public-api"] },
        { label: "Test from a terminal or a pipeline", badge: TECH, items: ["develop/command-line", "develop/pull-requests"] },
        { label: "Run your own", badge: TECH, items: ["run/install", "run/updating", "run/backups", "run/firewalls", "run/upkeep", "run/monitoring", "run/troubleshooting", "run/without-the-maintainer"] },
      ],
    }),
  ],
});
