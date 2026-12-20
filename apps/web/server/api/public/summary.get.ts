import { core } from "../../utils/core";
import { fail } from "../../utils/http";

// The one address that answers without a session (when an admin has turned
// the public summary on): each chosen site's score, when it was last scanned
// and the score each time it was settled. publicSummary() decides what that
// is; nothing is added here.
//
// Counted at most once every thirty seconds, so the page cannot be used to
// keep the database busy. The copy is kept under the settings it was made
// from: a change to them, or turning the summary off, is seen at once.
let kept: { at: number; settings: string; value: unknown } | null = null;

export default defineEventHandler(async () => {
  const { db, lib, accounts, auth } = await core();
  const settings = auth.publicSettings(accounts);
  if (!settings.enabled) {
    kept = null;
    return fail(404, "Not found.");
  }
  const key = JSON.stringify(settings);
  if (!kept || kept.settings !== key || Date.now() - kept.at > 30_000) kept = { at: Date.now(), settings: key, value: lib.publicSummary(db, settings) };
  return kept.value;
});
