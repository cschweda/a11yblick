import { core } from "../../utils/core";

// The trap pages and what each engine made of them (rule-map/traps.json),
// written by the release gate; and the real pages a superadmin chose to show
// (none until then): address, figures and requirements failed, nothing else.
//
// The real pages are worked out at most once every thirty seconds, as the
// summary is: anyone can ask for this, and it must not keep the database
// busy. A changed choice or a deleted site is seen at once.
let kept: { at: number; key: string; real: unknown } | null = null;

export default defineEventHandler(async () => {
  const { db, lib, accounts, auth } = await core();
  // Public with the summary, or not at all: someone signed in may not be allowed to see the page's site.
  const settings = auth.publicSettings(accounts);
  const chosen = settings.enabled ? settings.proofPages : [];
  const key = JSON.stringify([chosen, lib.liveSiteIds(db)]);
  if (!kept || kept.key !== key || Date.now() - kept.at > 30_000) kept = { at: Date.now(), key, real: lib.proofPages(db, chosen) };
  const proof = lib.loadProof() as { act?: unknown } | null;
  return { traps: lib.loadTraps(), act: proof?.act ?? null, real: kept.real };
});
