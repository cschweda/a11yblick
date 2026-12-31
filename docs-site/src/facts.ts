// Every number these pages give, read from where the app itself reads it.
import config from "../../a11yblick.config.ts";
import coverage from "../../rule-map/coverage.json";
import proof from "../../rule-map/proof.json";
import { CURRENT_FORMULA, FORMULAS, FORMULA_EXAMPLES, FORMULA_EXAMPLE_NOTE, FORMULA_WHY, formulaDay } from "../../apps/web/app/utils/formulas.ts";

export const int = (n: number) => n.toLocaleString("en-US");
export const human = config.instance.what.human;
export { config, coverage, proof, CURRENT_FORMULA, FORMULAS, FORMULA_EXAMPLES, FORMULA_EXAMPLE_NOTE, FORMULA_WHY, formulaDay };
