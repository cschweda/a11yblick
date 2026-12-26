import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, siteOf } from "../../../utils/http";
import { noteSite } from "../../../utils/notes";
import { readingsOf } from "../../../utils/voicecap";

const SHOWN = 10;

// The auditor's questions about one site, all answered, to print or to read
// on screen. For anyone who may see the site: an auditor given a sign-in
// too. It downloads nothing; each figure leads to the screen behind it.
export default heavyHandler(async (event) => {
  const { site: row, siteId } = await siteOf(event);
  const { db, lib, accounts, auth } = await core();
  // All from one reading of the site: the answers and the figures beside them are of the same moment.
  const all = lib.readSite(db, siteId, (read) => {
    const found = lib.siteEvidence(db, siteId, read);
    if (!found) return null;
    const { site, score, engines, firstScanAt, lastScanAt, scansCompleted, ledger } = found;
    const answers = lib.QUESTIONS.map(({ id }) => {
      const answer = lib.answerQuestion(db, siteId, id, new Date(), read)!;
      return { ...answer, rows: answer.rows.slice(0, SHOWN), total: answer.rows.length };
    });
    return { at: new Date().toISOString(), noted: auth.siteNotes(accounts, noteSite(row)).length, site, score, engines, firstScanAt, lastScanAt, scansCompleted, ledger: { ...ledger, head: lib.ledgerHeadFor(db, siteId) }, answers, cross: lib.crossFigures(db, siteId, read), readings: readingsOf(lib.siteReadings(db, siteId, read)) };
  });
  return all ?? fail(404, "Not found.");
});
