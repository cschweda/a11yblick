import { createHash } from "node:crypto";

/** Which items a person was shown, in a few letters: a pass for many is taken only for exactly those. */
export const shownKey = (ids: number[]): string => createHash("sha256").update([...ids].sort((a, b) => a - b).join(",")).digest("hex").slice(0, 16);

/** Refuses a pass for items that are not the ones shown. Without `shown` (the program's own use) nothing is asked. */
export function sameAsShown(ids: number[], shown: string | undefined): void {
  if (shown !== undefined && shown !== shownKey(ids)) throw new Error("This list has changed since the page was opened. Load the page again to see it as it is.");
}
