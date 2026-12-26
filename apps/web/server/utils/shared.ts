import type { H3Event } from "h3";
import type { ImageReport, OthersReport } from "@a11yblick/db";
import { core } from "./core";
import { fail } from "./http";
import { keptAnswer } from "./kept";

/** What a shared link gives (design §10.6). Its fields are listed one by one in test/access.test.ts. */
export interface SharedAnswer {
  report: "images" | "others";
  site: { name: string; address: string };
  /** when the last scan was completed */
  scannedAt: string | null;
  expiresAt: string;
  /** pages in the report */
  pages: number;
  images: ImageReport["images"] | null;
  others: Pick<OthersReport, "sources" | "noFailure"> | null;
}

// Counted at most once every thirty seconds for each link, so that a link
// cannot be used to keep the database busy.
const kept = new Map<number, ReturnType<typeof keptAnswer<SharedAnswer>>>();

/** The report the link in the address opens. The link is looked up each time, so one that is turned off closes at once. */
export async function sharedAnswer(event: H3Event): Promise<SharedAnswer> {
  const { db, lib, accounts, auth, shots } = await core();
  const shared = auth.sharedReportFor(accounts, getRouterParam(event, "token"));
  const site = shared && lib.liveSiteIds(db).includes(shared.siteId) ? lib.getSite(db, shared.siteId) : null;
  if (!shared || !site) return fail(404, "This link does not work.");
  if (!kept.has(shared.id)) kept.set(shared.id, keptAnswer<SharedAnswer>());
  return kept.get(shared.id)!(`${site.name} ${site.base_url}`, () => {
    const images = shared.report === "images" ? lib.imageReport(db, shared.siteId, shots) : null;
    const others = shared.report === "others" ? lib.othersReport(db, shared.siteId, shots) : null;
    return {
      report: shared.report,
      site: { name: site.name, address: site.base_url },
      scannedAt: lib.lastScanAt(db, shared.siteId),
      expiresAt: shared.expiresAt,
      pages: images?.pages ?? others!.pages,
      images: images?.images ?? null,
      others: others && { sources: others.sources, noFailure: others.noFailure },
    };
  });
}
