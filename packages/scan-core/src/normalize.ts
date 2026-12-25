import { ruleKey } from "./engines/engine.ts";
import { maskMessage, renderSnippet, shorten } from "./redact.ts";
import { levelOf } from "./rule-map.ts";
import type { RuleMap } from "./rule-map.ts";
import type { EngineResult, NormalizedResult, SnippetNode } from "./types.ts";

/** A stored snippet is for reading; the longest on record is under 4,000 characters. */
const SNIPPET_MAX = 10_000;

/** What the page agent returned for one engine target. */
export interface Resolution {
  path: string | null;
  snippet?: SnippetNode;
  landmark?: string;
  inContent?: boolean | null;
  /** nothing at all is in the element */
  empty?: boolean;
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
    snippet: resolution?.snippet ? shorten(renderSnippet(resolution.snippet), SNIPPET_MAX) : null,
    snippetTree: resolution?.snippet ?? null,
    landmark: resolution?.landmark ?? null,
    inContent: resolution?.inContent ?? null,
    message: maskMessage(result.message),
  };
  if (result.impact) out.impact = result.impact;
  if (frame) out.frame = frame;
  if (resolution?.empty && result.outcome === "failed") out.empty = true;
  return out;
}
