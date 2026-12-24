import { core } from "../../utils/core";

// The trap pages and what each engine made of them (rule-map/traps.json),
// written by the release gate; and the real pages a superadmin chose to show
// (none until then): address, figures and requirements failed, nothing else.
export default defineEventHandler(async () => {
  const { db, lib, accounts, auth } = await core();
  const proof = lib.loadProof() as { act?: unknown } | null;
  return { traps: lib.loadTraps(), act: proof?.act ?? null, real: lib.proofPages(db, auth.publicSettings(accounts).proofPages) };
});
