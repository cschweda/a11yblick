import config from "../../../../../../a11yblick.config.ts";
import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { attempt, fail, record, siteOf } from "../../../utils/http";

// Scan again the pages a pasted list names, as one scan through the queue
// (design §6.3). Only pages the site already has: what is not one of them is
// said back and not scanned.
export default defineEventHandler(async (event) => {
  const { siteId, session } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const pasted = typeof body.pages === "string" ? body.pages : "";
  const { pages: most, characters } = config.crawl.rescanPaste;
  if (!pasted.trim()) return fail(400, "Paste at least one page address.");
  if (pasted.length > characters) return fail(400, `That list is too long. Paste at most ${most} addresses at a time.`);
  mayAsk(event);
  const { db, lib } = await core();
  const { urls, setAside, unknown } = lib.pagesNamed(db, siteId, pasted);
  if (urls.length > most) return fail(400, `That is ${urls.length} pages. Paste at most ${most} at a time.`);
  const left = { setAside: setAside.slice(0, most), unknown: unknown.slice(0, most).map((word) => word.slice(0, 300)) };
  if (urls.length === 0) return { ok: true, pages: 0, merged: false, waitingFor: null, ...left };
  const result = await attempt(() => lib.requestScan(db, siteId, { type: "urls", trigger: "user", by: session.user.email, urls }));
  if (result.news) await record(event, "scan.requested", `site:${siteId}`, { type: "urls", pages: urls.length });
  return { ok: true, pages: urls.length, merged: result.merged, waitingFor: result.waitingFor, ...left };
});
