import * as auth from "./auth.ts";
import { compareWithLedger, verifyLedger, type LedgerCheck, type LedgerComparison } from "./ledger.ts";
import type { Db } from "./open.ts";

/**
 * Verify the ledger against its checkpoints, compare what the scores are made
 * of with it, and keep the outcome in the accounts database, which the worker
 * cannot open (design §9.1). The ledger's newest entry is noted only when all is well.
 */
export async function checkRecord(db: Db, accounts: Db, breathe?: () => Promise<void>): Promise<{ check: auth.RecordCheck; ledger: LedgerCheck; compared: LedgerComparison }> {
  const last = auth.recordCheck(accounts);
  const ledger = verifyLedger(db, auth.ledgerCheckpoints(accounts));
  const compared = await compareWithLedger(db, breathe);
  // A result moved to a scan from before the ledger would escape it. Only retention, which shortens the ledger, adds to those.
  const least = ledger.first?.seq === 1 && last ? Math.min(last.leastBefore, compared.before) : compared.before;
  if (compared.before > least) {
    compared.differing += compared.before - least;
    compared.before = least;
    compared.ok = false;
  }
  const ok = ledger.ok && compared.ok;
  const check: auth.RecordCheck = { at: new Date().toISOString(), ok, entries: ledger.entries, ledgerOk: ledger.ok, pages: compared.pages, same: compared.same, before: compared.before, differing: compared.differing, leastBefore: least, alerted: !ok && last?.ok === false && last.alerted };
  if (ledger.ok) auth.ledgerCheckpoint(accounts, ledger.head);
  auth.keepRecordCheck(accounts, check);
  return { check, ledger, compared };
}
