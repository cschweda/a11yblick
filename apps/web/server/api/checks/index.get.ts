import { core } from "../../utils/core";
import { editorOf } from "../../utils/http";

/** The checks this person asked for of pages that belong to no site. Nobody else's. */
export default defineEventHandler(async (event) => {
  const session = editorOf(event);
  const { db, lib } = await core();
  return { checks: lib.recentPageChecks(db, session.user.email) };
});
