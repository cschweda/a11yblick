import { alfaEngine } from "./alfa.ts";
import { axeEngine } from "./axe.ts";
import type { Engine } from "./engine.ts";

/** Both engines, always (AGENTS.md rule 6). There is no option to drop one. */
export const engines: readonly Engine[] = [alfaEngine, axeEngine];

export { alfaEngine, axeEngine };
export type { Engine, EngineRuleMeta } from "./engine.ts";
export { ruleKey } from "./engine.ts";
