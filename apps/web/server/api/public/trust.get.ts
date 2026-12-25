import config from "../../../../../a11yblick.config.ts";
import { core } from "../../utils/core";

// What a visitor is told about the software: its version and what its test
// suite measured (rule-map/proof.json), and where the W3C's rule overrides an engine (rule-map/exceptions.json). Nothing counted from this instance's
// data is here; those figures are on /api/trust, for people who are signed in.
export default defineEventHandler(async () => {
  const { lib } = await core();
  return { version: config.instance.version, proof: lib.loadProof(), exceptions: lib.loadExceptions().exceptions };
});
