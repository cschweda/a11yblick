// The menu bar of a site: what is opened most stands in it, the rest in two
// menus, so that it always fits on one line.
export interface SiteLink {
  to: string;
  label: string;
  exact?: boolean;
}
export type SiteNavEntry = SiteLink | { label: string; links: SiteLink[] };

/** `base` is where the site’s screens are: sitePath(id). */
export function siteNav(base: string): SiteNavEntry[] {
  const at = (path: string, label: string): SiteLink => ({ to: `${base}/${path}`, label });
  return [
    { to: base, label: "Overview", exact: true },
    at("issues", "Issues"),
    at("review", "Needs review"),
    at("pages", "Pages"),
    at("files", "Files"),
    { label: "More results", links: [at("criteria", "Success criteria"), at("images", "Images of text"), at("others", "Third-party content")] },
    { label: "Records", links: [at("scans", "Scans"), at("record", "Record"), at("approvals", "Manual approvals"), at("notes", "Notes"), at("evidence", "For auditors")] },
    at("check", "Check a page"),
    at("settings", "Settings"),
  ];
}
