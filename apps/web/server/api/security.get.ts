import record from "../../../../security/audits.json";
import { core } from "../utils/core";
import { heavyHandler } from "../utils/heavy";
import { sessionOf } from "../utils/http";

// The security audits (security/audits.json, built into the app). For people
// who are signed in: the same record is in the README and on a11yblick.com.
// Beside each, and only here, the scores of the sites this person may see, as
// they stood when the audit's fixes were done: read from the score history.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  const live = lib.liveSiteIds(db);
  // null: an admin, who sees every site.
  const mine = auth.visibleSites(accounts, session.user);
  const ids = mine ? live.filter((id) => mine.includes(id)) : live;
  const audits = [...record.audits].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number);
  return { between: record.between, audits: audits.map((a) => ({ ...a, sites: a.fixedAt ? lib.scoresAt(db, ids, a.fixedAt) : [] })) };
});
