import { core } from "../../../../utils/core";
import { fail, num, record, siteOf } from "../../../../utils/http";

// Look at one file again now: it may have been replaced (design §17.2). Its
// server is asked first, then the File Auditor, in line with every other file.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const file = num(getRouterParam(event, "file")) || 0;
  if (!lib.checkFileAgain(db, siteId, file)) return fail(404, "No page of this site shows a link to that file any more.");
  await record(event, "file.check", `site:${siteId}`, { file });
  return { ok: true };
});
