import { core } from "../../../utils/core";
import { adminOf, attempt, fail, record, siteOf } from "../../../utils/http";
import { signIn } from "../../../utils/site-password";

// The password a site stands behind: an admin enters, changes or removes it. It is tried before it is kept, never sent back, and never written in the audit log.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId, site } = await siteOf(event, "edit");
  const given: unknown = await readBody(event);
  const body = (given && typeof given === "object" ? given : {}) as Record<string, unknown>;
  const { db, lib, accounts, auth } = await core();
  if (body.remove === true) {
    if (!auth.sitePassword(accounts, siteId)) return { ok: true, on: false };
    // A scan under way still reads the site from the inside: what it finds must not pass for public.
    if (lib.siteStatus(db, siteId).current || lib.scannerAtWork(db, siteId)) return fail(409, "A scan of this site is running, or has not quite ended. Remove the password when it has finished. If you have just cancelled it, try again in a minute.");
    auth.endSitePassword(accounts, siteId);
    await record(event, "site.password-removed", `site:${siteId}`);
  } else {
    const password = typeof body.password === "string" ? body.password : "";
    if (!password || password.length > auth.SITE_PASSWORD_LONGEST) return fail(400, `Enter the site’s password, ${auth.SITE_PASSWORD_LONGEST} characters at most.`);
    const kept = { password, origin: new URL(site.base_url).origin };
    // The address the admin saw beside the field, so that the password goes nowhere they have not read (design §17.4).
    if (body.origin !== kept.origin) return fail(409, "The address of this site is not the one this screen showed. Nothing was sent or saved. Open the settings again, and check the address.");
    // The scan database, which holds the site's address, is one the scanner can write to.
    const before = auth.sitePassword(accounts, siteId);
    if (before && before.origin !== kept.origin) return fail(409, `The password that is saved is for ${before.origin}, and this site’s address is now ${kept.origin}. Nothing was sent or saved. If the new address is right, remove the password first, and then enter it again.`);
    const got = await signIn(kept);
    if (got.is === "open") return fail(400, "This site opens without a password at the moment. Nothing was saved.");
    if (got.is === "refused") return fail(400, "The site did not accept this password. Nothing was saved.");
    if (got.is === "later") return fail(400, `${got.why} Nothing was saved.`);
    const linksEnded = await attempt(() => auth.setSitePassword(accounts, siteId, kept));
    await record(event, "site.password-set", `site:${siteId}`, { sentTo: kept.origin, ...(linksEnded ? { linksEnded } : {}) });
  }
  lib.syncPasses(db, auth.sitesWithPassword(accounts));
  lib.markProofPages(db, auth.publicSettings(accounts).proofPages);
  return { ok: true, on: auth.sitePassword(accounts, siteId) !== null };
});
