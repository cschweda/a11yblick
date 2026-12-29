// The parts of scan-core that need no engine and no browser: the rule map, the
// score, redaction and addresses. What only reads results (the database
// library, and through it the web app and most commands) imports this, as
// "@a11yblick/scan-core/light"; the index would load Alfa and axe-core with it.
// Everything here is the index's own, from the same files, so a process that
// loads both has one copy of each. Nothing that imports an engine may be added:
// packages/db/test/light.test.ts checks.
export { ratio, FORMULA_VERSION } from "./score.ts";
export { maskText, shorten } from "./redact.ts";
export { loadExceptions } from "./exceptions.ts";
export { loadRuleMap, loadProof, loadTraps, loadVerification, scoredCriteria, notTestable, levelOf, RULE_MAP_DIR } from "./rule-map.ts";
export { lowTrustWhy } from "./engine-compare.ts";
export { normalizeUrl, inScope } from "./sitemap.ts";
export type { FileFacts } from "./sitemap.ts";
export { isPrivateAddress } from "@a11yblick/net-policy";
