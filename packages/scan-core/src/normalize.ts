import { ruleKey } from "./engines/engine.ts";
import { maskText, renderSnippet } from "./redact.ts";
import { levelOf } from "./rule-map.ts";
import type { RuleMap } from "./rule-map.ts";
import type { EngineResult, NormalizedResult, SnippetNode } from "./types.ts";

/** What the page agent returned for one engine target. */
export interface Resolution {
  path: string | null;
  snippet?: SnippetNode;
  landmark?: string;
  inContent?: boolean | null;
}

/**
 * Engine result + node identity + rule map -> the normalized shape of design
 * §5.5. A rule the map does not know keeps `check: null`: it is stored and
 * reported, and can never reach the score.
 */
export function normalize(result: EngineResult, resolution: Resolution | null, map: RuleMap, frame?: string | null): NormalizedResult {
  const info = map.rules[ruleKey(result.engine, result.ruleId)];
  const criteria = info ? info.criteria : [];
  const out: NormalizedResult = {
    engine: result.engine,
    ruleId: result.ruleId,
    check: info ? info.check : null,
    outcome: result.outcome,
    criteria,
    level: levelOf(map, criteria),
    nodePath: resolution?.path ?? null,
    hasTarget: result.target !== null,
    snippet: resolution?.snippet ? renderSnippet(resolution.snippet) : null,
    snippetTree: resolution?.snippet ?? null,
    landmark: resolution?.landmark ?? null,
    inContent: resolution?.inContent ?? null,
    message: maskText(result.message),
  };
  if (result.impact) out.impact = result.impact;
  if (frame) out.frame = frame;
  return out;
}
