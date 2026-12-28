import { core } from "../../../../utils/core";
import { sendCsv } from "../../../../utils/csv";
import { heavyHandler } from "../../../../utils/heavy";
import { fail, num, readerOf, record } from "../../../../utils/http";

// Every row of the answer to one of the auditor's questions, as a file.
export default heavyHandler(async (event) => {
  readerOf(event);
  const { db, lib } = await core();
  const siteId = num(getQuery(event).site);
  const id = getRouterParam(event, "id") ?? "";
  const file = siteId === undefined ? null : lib.exportAnswer(db, siteId, id);
  if (!file) return fail(404, "Not found.");
  await record(event, "export", `site:${siteId}`, { file: `question-${id}` });
  return sendCsv(event, file);
});
