import config from "../../../../a11yblick.config.ts";
import { core } from "../utils/core";
import { heavyHandler } from "../utils/heavy";
import { sessionOf } from "../utils/http";

// The "Can I trust this?" page. Two kinds of number, both read when asked:
// what this instance has done (counted from its database now, for the sites
// this person may see) and what the accuracy gates measured for the release
// that is running (rule-map/proof.json, written by `pnpm gates`).
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  return { at: new Date().toISOString(), version: config.instance.version, counts: lib.instanceCounts(db, auth.visibleSites(accounts, session.user)), proof: lib.loadProof() };
});
