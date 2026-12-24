import { core } from "../../utils/core";

// The trap pages and what each engine made of them (rule-map/traps.json),
// written by the release gate. Nothing of this instance's data is here.
export default defineEventHandler(async () => {
  const { lib } = await core();
  const proof = lib.loadProof() as { act?: unknown } | null;
  return { traps: lib.loadTraps(), act: proof?.act ?? null };
});
