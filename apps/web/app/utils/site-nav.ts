// The menu bar of a site: what is opened most stands in it, the rest in two
// menus, so that it always fits on one line.
export interface SiteLink {
  to: string;
  label: string;
  exact?: boolean;
}
export type SiteNavEntry = SiteLink | { label: string; links: SiteLink[] };

export function siteNav(id: number): SiteNavEntry[] {
  const at = (path: string, label: string): SiteLink => ({ to: `/sites/${id}/${path}`, label });
  return [
    { to: `/sites/${id}`, label: "Overview", exact: true },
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
