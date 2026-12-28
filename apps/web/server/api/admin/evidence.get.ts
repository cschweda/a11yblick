import { core } from "../../utils/core";
import { heavyHandler } from "../../utils/heavy";
import { num, readerOf } from "../../utils/http";

// Answers for auditors: what the instance holds, and (for one site) when it
// was scanned, every score, every scan. Read from the database when asked.
export default heavyHandler(async (event) => {
  readerOf(event);
  const { db, lib, accounts, auth } = await core();
  const head = lib.ledgerHead(db);
  const first = db.prepare("select min(at) as at, count(*) as n from scan_ledger").get() as { at: string | null; n: number };
  const siteId = num(getQuery(event).site);
  return {
    at: new Date().toISOString(),
    sites: lib.publicSites(db, []).map((s) => ({ id: s.id, name: s.name, address: s.baseUrl })),
    ledger: { entries: first.n, since: first.at, head, years: lib.LEDGER_YEARS, checkpoints: auth.ledgerCheckpoints(accounts).length },
    questions: lib.QUESTIONS,
    site: siteId !== undefined ? lib.siteEvidence(db, siteId) : null,
  };
});
