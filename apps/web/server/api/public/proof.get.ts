import { core } from "../../utils/core";
import { keptAnswer } from "../../utils/kept";

// The trap pages and what each engine made of them (rule-map/traps.json),
// written by the release gate; and the real pages a superadmin chose to show
// (none until then): address, figures, requirements failed and a clean picture, nothing else.
//
// The real pages are worked out at most once every thirty seconds, as the
// summary is: anyone can ask for this, and it must not keep the database
// busy. A changed choice or a deleted site is seen at once.
const real = keptAnswer<unknown>();

export default defineEventHandler(async () => {
  const { db, lib, accounts, auth, shots } = await core();
  // Public with the summary, or not at all: someone signed in may not be allowed to see the page's site.
  const settings = auth.publicSettings(accounts);
  const chosen = settings.enabled ? settings.proofPages : [];
  const key = JSON.stringify([chosen, lib.liveSiteIds(db)]);
  const proof = lib.loadProof() as { act?: unknown } | null;
  return { traps: lib.loadTraps(), act: proof?.act ?? null, real: real(key, () => lib.proofPages(db, chosen, shots)) };
});
