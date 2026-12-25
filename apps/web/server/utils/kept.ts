import { fail } from "./http";

/**
 * An answer anyone can ask for, worked out at most once every thirty seconds
 * and as soon as `key` changes, so that asking cannot keep the database busy.
 * One that could not be worked out is kept as long: failing costs as much.
 */
export function keptAnswer<T>(seconds = 30): (key: string, make: () => T) => T {
  let kept: { at: number; key: string; answer: { value: T } | null } | null = null;
  return (key, make) => {
    if (!kept || kept.key !== key || Date.now() - kept.at > seconds * 1000) {
      kept = { at: Date.now(), key, answer: null };
      try {
        kept.answer = { value: make() };
      } catch (error) {
        console.error(error);
      }
      kept.at = Date.now();
    }
    return kept.answer ? kept.answer.value : fail(503, "This could not be read. Try again in a minute.");
  };
}
