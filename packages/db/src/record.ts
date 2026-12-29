import * as auth from "./auth.ts";
import { compareWithLedger, verifyLedger, type LedgerCheck, type LedgerComparison } from "./ledger.ts";
import type { Db } from "./open.ts";

/**
 * Verify the ledger against its checkpoints, compare what the scores are made
 * of with it, and keep the outcome in the accounts database, which the worker
 * cannot open (design §9.1). The ledger's newest entry is noted only when all is well.
 */
export async function checkRecord(db: Db, accounts: Db, breathe?: () => Promise<void>): Promise<{ check: auth.RecordCheck; ledger: LedgerCheck; compared: LedgerComparison }> {
  const ledger = verifyLedger(db, auth.ledgerCheckpoints(accounts));
  const compared = await compareWithLedger(db, breathe);
  const check: auth.RecordCheck = { at: new Date().toISOString(), ok: ledger.ok && compared.ok, entries: ledger.entries, ledgerOk: ledger.ok, pages: compared.pages, same: compared.same, before: compared.before, differing: compared.differing };
  if (ledger.ok) auth.ledgerCheckpoint(accounts, ledger.head);
  auth.keepRecordCheck(accounts, check);
  return { check, ledger, compared };
}
