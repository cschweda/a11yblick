import { core } from "../../../utils/core";
import { fail } from "../../../utils/http";
import { publicAnswer } from "../../../utils/public-summary";

// One site's own public page (design §10.5): what the summary says of it, taken
// from the summary itself, so the two cannot differ and nothing more is read.
// A site that is not on the summary answers as one that does not exist.
export default defineEventHandler(async (event) => {
  const { lib } = await core();
  return lib.publicSitePage(await publicAnswer(), getRouterParam(event, "site") ?? "") ?? fail(404, "Not found.");
});
