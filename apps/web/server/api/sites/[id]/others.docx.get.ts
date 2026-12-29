import { instance } from "../../../../../../a11yblick.config.ts";
import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { appAddress, helpDesk, helpNote } from "../../../utils/help";
import { fail, num, record, siteOf, text } from "../../../utils/http";

// The report on third-party content as a Word document, to attach to an
// e-mail to whoever made the content (design §10.6).
export default heavyHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { db, lib, shots } = await core();
  const host = text(getQuery(event).from, 253) || undefined;
  const content = num(getQuery(event).content);
  const file = lib.othersLetter(db, siteId, shots, { host, content, scannedAt: lib.lastScanAt(db, siteId), timeZone: instance.timeZone, app: `${appAddress()}/`, help: helpDesk(), helpNote: helpNote() });
  if (!file) return fail(404, "There is no such content on this site.");
  await record(event, "export", `site:${siteId}`, { file: "third-party-content.docx" });
  setResponseHeaders(event, { "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Content-Disposition": `attachment; filename="${file.filename}"` });
  return file.data;
});
