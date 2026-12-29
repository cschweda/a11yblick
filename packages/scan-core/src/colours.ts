import { randomUUID } from "node:crypto";
import type { Page } from "playwright";
import config from "../../../a11yblick.config.ts";
import { checkColours } from "./answers.ts";
import { COLOUR_PAIR_CHECK, LINK_TYPEFACE_CHECK, askPerson, ownFailure } from "./own.ts";
import { agent } from "./render.ts";
import type { RuleMap } from "./rule-map.ts";
import type { Finding } from "./types.ts";

// Two faults of colour that neither engine reports (design §5.18), found when
// the scores were verified on December 29, 2026. A colour set without the
// other is a failure the W3C documents (F24), and is scored. A link that
// differs from its sentence in colour and typeface only is put to a person:
// both engines take any other typeface for a mark that can be seen.

/** What is wrong with the page's colours, beside what the engines found. */
export async function lookAtColours(page: Page, found: Finding[], map: RuleMap, contentSelector: string): Promise<Finding[]> {
  try {
    const { sided, links } = checkColours(await agent(page, "colours", config.scanning.colours.maxLinks, contentSelector), config.scanning.colours.maxLinks);
    // What an engine failed, or asks about itself, is not asked about again.
    const known = new Set(found.filter((f) => f.outcome !== "passed" && f.criteria.includes("1.4.1")).map((f) => f.nodePath));
    return [sided ? ownFailure(sided.at, map, COLOUR_PAIR_CHECK) : null, ...links.filter((at) => !known.has(at.path!)).map((at) => askPerson(at, map, LINK_TYPEFACE_CHECK))].filter((f) => f !== null);
  } catch {
    // Nobody knows: the page as a whole is asked about, and a pass covers this visit alone.
    const at = { path: "/html[1]", snippet: { t: "html", a: [], c: [] }, landmark: "none", inContent: null };
    return ([COLOUR_PAIR_CHECK, LINK_TYPEFACE_CHECK] as const).flatMap((check) => {
      const question = askPerson(at, map, check);
      return question ? [{ ...question, evidence: randomUUID().replaceAll("-", "") }] : [];
    });
  }
}
