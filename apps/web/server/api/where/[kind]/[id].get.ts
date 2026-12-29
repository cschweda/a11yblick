import { fail, siteOfRow } from "../../../utils/http";

const KINDS = ["issues", "pages", "scans"] as const;

// Which site an issue, a page or a scan belongs to, for its address. One the
// user may not see answers like one that does not exist.
export default defineEventHandler(async (event) => {
  const kind = KINDS.find((k) => k === getRouterParam(event, "kind"));
  if (!kind) return fail(404, "Not found.");
  const { siteId } = await siteOfRow(event, kind);
  return { siteId };
});
