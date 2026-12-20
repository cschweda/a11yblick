import { core } from "../../utils/core";
import { fail } from "../../utils/http";

// The one address that answers without a session (when an admin has turned
// the public summary on): each chosen site's score, when it was last scanned
// and the score each time it was settled. publicSummary() decides what that
// is; nothing is added here. Counted at most once every thirty seconds, so
// the page cannot be used to keep the database busy.
let kept: { at: number; value: unknown } | null = null;

export default defineEventHandler(async () => {
  const { db, lib } = await core();
  if (!lib.publicSettings(db).enabled) {
    kept = null;
    return fail(404, "Not found.");
  }
  if (!kept || Date.now() - kept.at > 30_000) kept = { at: Date.now(), value: lib.publicSummary(db) };
  return kept.value;
});
