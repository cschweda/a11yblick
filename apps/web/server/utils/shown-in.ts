import { fail } from "./http";

/** Which items the person was shown: a pass for many is taken only for exactly those, so it must say. */
export function shownIn(body: Record<string, unknown>): string {
  if (typeof body.shown !== "string" || !/^[0-9a-f]{16}$/.test(body.shown)) return fail(400, "This page is from an older version. Load it again, and look at the list before you pass it.");
  return body.shown;
}
