import { afterEach, beforeEach, expect, it, vi } from "vitest";
import config from "../../../a11yblick.config.ts";
import { keepRecordChecked } from "../server/utils/record-check.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("raises what differs once, whoever asked for the comparison, and again only after all was well", () => {
  const check = (ok: boolean) => ({ at: new Date().toISOString(), ok, entries: 9, ledgerOk: true, pages: 5, same: ok ? 5 : 4, before: 0, differing: ok ? 0 : 1, leastBefore: 0, alerted: false });
  let kept = check(true);
  const raised: string[] = [];
  const auth = { recordCheck: () => kept, keepRecordCheck: (_db: unknown, now: typeof kept) => void (kept = now) };
  const end = keepRecordChecked({ auth, accounts: {}, files: { library: "/nowhere/index.ts", db: "", accounts: "" }, raise: (a: { kind: string }) => raised.push(a.kind), say: () => {} } as never);
  const look = () => vi.advanceTimersByTime(config.recordCheck.firstAfterSeconds * 1000 + 1);
  look();
  expect(raised).toEqual([]);
  kept = check(false); // as from "Check every entry now"
  look();
  look();
  expect(raised).toEqual(["record-differs"]);
  kept = check(true);
  look();
  kept = check(false);
  look();
  expect(raised).toEqual(["record-differs", "record-differs"]);
  end();
});
