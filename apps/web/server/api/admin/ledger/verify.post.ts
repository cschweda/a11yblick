import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { readerOf, record } from "../../../utils/http";

// Recompute every hash in the ledger and compare it with the checkpoints the
// web app has kept where the worker cannot reach. Written to the audit log,
// with the result: "we checked, on this day, and it held" is itself evidence.
export default heavyHandler(async (event) => {
  readerOf(event);
  const { db, lib, accounts, auth } = await core();
  const check = lib.verifyLedger(db, auth.ledgerCheckpoints(accounts));
  if (check.ok) auth.ledgerCheckpoint(accounts, check.head);
  await record(event, "ledger.verified", null, { ok: check.ok, entries: check.entries, head: check.head?.hash ?? null, brokenAt: check.brokenAt, checkpointMismatch: check.checkpointMismatch });
  return { ...check, at: new Date().toISOString() };
});
