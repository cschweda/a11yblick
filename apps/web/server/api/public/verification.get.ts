import { core } from "../../utils/core";

// The score verification (design §15.6) for anyone: what was done to the
// scanner and what came of it (rule-map/verification.json), and the last
// comparison of the stored results with the ledger, in counts. What concerns
// the passes that people gave here is on /api/verification, for people who are signed in.
export default defineEventHandler(async () => {
  const { lib, accounts, auth } = await core();
  const { by, outside, breakages } = lib.loadVerification() ?? {};
  return { report: outside && breakages ? { by, outside, breakages } : null, record: lib.publicRecord(auth.recordCheck(accounts)) };
});
