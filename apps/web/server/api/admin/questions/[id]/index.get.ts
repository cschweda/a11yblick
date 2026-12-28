import { core } from "../../../../utils/core";
import { heavyHandler } from "../../../../utils/heavy";
import { fail, num, readerOf } from "../../../../utils/http";

const SHOWN = 10;

// One of the auditor's questions about one site: the answer, and the first
// of its rows. The download has them all.
export default heavyHandler(async (event) => {
  readerOf(event);
  const { db, lib } = await core();
  const siteId = num(getQuery(event).site);
  const answer = siteId === undefined ? null : lib.answerQuestion(db, siteId, getRouterParam(event, "id") ?? "");
  if (!answer) return fail(404, "Not found.");
  return { ...answer, rows: answer.rows.slice(0, SHOWN), total: answer.rows.length };
});
