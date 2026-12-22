import type { Page } from "playwright";
import type { EngineId, EngineRun } from "../types.ts";

/** What an engine says about one of its own rules. Input to the rule map. */
export interface EngineRuleMeta {
  engine: EngineId;
  ruleId: string;
  title: string;
  /** WCAG success criteria the engine itself declares, e.g. "1.1.1" */
  criteria: string[];
  /** ACT rule ids the engine itself declares (axe only; Alfa declares none) */
  act: string[];
  tags: string[];
}

/**
 * The one interface both engines sit behind (AGENTS.md: engine code stays
 * behind one interface). An engine reads the stabilized page; it must not
 * change it.
 */
export interface Engine {
  id: EngineId;
  version: string;
  /** every rule this engine could report, enabled or not */
  rules(): EngineRuleMeta[];
  /** `signal`: the page's time is over; stop work and reject. */
  run(page: Page, signal?: AbortSignal): Promise<EngineRun>;
}

export function ruleKey(engine: EngineId, ruleId: string): string {
  return `${engine}:${ruleId}`;
}
