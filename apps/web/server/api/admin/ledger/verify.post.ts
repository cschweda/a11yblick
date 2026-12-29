import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { readerOf, record } from "../../../utils/http";

// Recompute every hash in the ledger, compare it with the checkpoints the
// web app has kept where the worker cannot reach, and compare the results the
// scores are made of with it. Written to the audit log,
// with the result: "we checked, on this day, and it held" is itself evidence.
export default heavyHandler(async (event) => {
  const session = readerOf(event);
  const { db, lib, accounts, auth } = await core();
  const { ledger, compared } = await lib.checkRecord(db, accounts);
  // A site this reader may not see is counted, and not named.
  const seen = new Set(auth.visibleSites(accounts, session.user) ?? lib.siteIds(db));
  const check = { ...ledger, compared: { ...compared, differ: compared.differ.filter((d) => seen.has(d.siteId)) } };
  await record(event, "ledger.verified", null, { ok: check.ok && compared.ok, pagesCompared: compared.pages, pagesDiffering: compared.differing, entries: check.entries, head: check.head?.hash ?? null, brokenAt: check.brokenAt, checkpointMismatch: check.checkpointMismatch });
  return { ...check, at: new Date().toISOString() };
});
