import { createHash } from "node:crypto";

/**
 * What a person was shown, in a few letters: the items, each with what of it
 * the verdict rests on. A pass for many is taken only for exactly that.
 */
export function shownKey(parts: Iterable<string>): string {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(`${part.length}:${part},`);
  return hash.digest("hex").slice(0, 16);
}

/** Refuses a pass for anything but what was shown. Without `shown` (the program's own use) nothing is asked. */
export function sameAsShown(now: string, shown: string | undefined): void {
  if (shown !== undefined && shown !== now) throw new Error("This list has changed since the page was opened. Load the page again to see it as it is.");
}
