import type { Rebuild } from "@a11yblick/db";
import { fmtDate, roleWord } from "./format.ts";

/** What a rebuild that ended without a scan means for the site's visitors, in a sentence or two. */
export const siteAfter = (site: Rebuild["site"]): string =>
  site === "unchanged"
    ? "The site remains as it was before the rebuild. New or changed content and features are not live yet, because the rebuild did not finish."
    : site === "rebuilt"
      ? "The site was rebuilt and new content is live. Only the accessibility scan did not start."
      : "It is not confirmed that the new version is live. The site may still be as it was before the rebuild, without new or changed content and features.";

/** A ticket for the help desk that anyone can paste: which site, when, what happened and what it means. */
export function rebuildTicket(site: { name: string; baseUrl: string }, rebuild: Rebuild, timeZone: string): string {
  return [
    `Subject: ${rebuild.site === "rebuilt" ? "Scan did not start after a website rebuild" : rebuild.site === "unchanged" ? "Website rebuild failed" : "Website rebuild not confirmed"}: ${site.name}`,
    "",
    `Site: ${site.name}`,
    `Address: ${site.baseUrl}`,
    `Rebuild requested: ${fmtDate(rebuild.askedAt, timeZone)}`,
    `Requested by: ${rebuild.byName} (${rebuild.by})`,
    `Access level in a11yblick: ${roleWord(rebuild.byRole)}`,
    `Ended: ${fmtDate(rebuild.endedAt, timeZone)}`,
    `What happened: ${rebuild.why ?? "No reason was given."}`,
    "",
    siteAfter(rebuild.site),
    "",
    rebuild.site === "rebuilt" ? "Please start a scan of this site in a11yblick, or find out why it did not start." : "Please look at this site’s latest deploys on Netlify, correct the problem and rebuild the site.",
  ].join("\n");
}
