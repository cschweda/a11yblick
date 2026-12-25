import { core } from "../../../../utils/core";
import { fail, idParam } from "../../../../utils/http";
import { sendHomePicture } from "../../../../utils/picture";

// The clean picture of a page on the public Proof page: for a page a
// superadmin chose, while the public pages are on, and for no other. The
// choice is read from the accounts database, which the scanner cannot reach
// (design §10.5). Nothing of the scan is drawn on it.
export default defineEventHandler(async (event) => {
  const { db, lib, accounts, auth, shots } = await core();
  const id = idParam(event);
  const settings = auth.publicSettings(accounts);
  const page = db.prepare("select site_id as siteId, url from pages where id = ?").get(id) as { siteId: number; url: string } | undefined;
  const chosen = settings.enabled && page ? settings.proofPages.filter((p) => p.siteId === page.siteId && p.url === page.url) : [];
  // By the same rule as the page itself: one its site no longer scans is not shown.
  if (!chosen[0] || lib.onProof(db, chosen[0].siteId, chosen[0].url) === null) return fail(404, "Not found.");
  return sendHomePicture(event, lib.readProofPicture(db, shots, id));
});
