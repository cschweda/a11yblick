// The bar at the foot of every window: the same parts, in the same order, in
// the app (components/BottomBar.vue), signed in or not, and on a11yblick.com
// (apps/site/src/build.ts, public/bar.js). Decided December 29, 2026, by the owner.
//
// The version and the status are asked of the running app once a minute, so a
// page left open does not go on showing old ones.
export const BAR_LABEL = "About this app";
export const BAR_EVERY_MS = 60_000;
export const STATUS_WORDS = { ok: "Operational", degraded: "Degraded", down: "Outage", unknown: "Checking" } as const;
export type StatusLevel = keyof typeof STATUS_WORDS;

export interface BarLink {
  label: string;
  href: string;
}
/** What stands after the version, the last commit and the status. */
export const barLinks = (homepage: string, docs: string, repository: string, security = `${homepage}security/`): BarLink[] => [
  { label: "Documentation", href: docs },
  { label: "Changelog", href: `${homepage}whats-new/` },
  { label: "Security", href: security },
  { label: "GitHub", href: repository },
];
