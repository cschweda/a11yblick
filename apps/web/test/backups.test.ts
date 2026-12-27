import { describe, expect, it } from "vitest";
import type { NightlyReport } from "@a11yblick/db";
import { BackupKeeper } from "../server/utils/backups.ts";

// Who starts the nightly backup and who hears of it when it fails. What a
// backup is, is tested with the code that takes it (packages/db/test).

/** A stand-in for the folder of backups: what is due, and what was last noted there. */
function folder() {
  const state = { due: true, failure: null as NightlyReport["failure"], started: 0, raised: [] as string[] };
  let end: (outcome: { ok: boolean; reason: string }) => void = () => {};
  const keeper = new BackupKeeper({
    due: () => state.due,
    failure: () => state.failure,
    noteFailure: (reason) => void (state.failure = { at: new Date().toISOString(), reason }),
    run: () => {
      state.started++;
      return new Promise((resolve) => (end = resolve));
    },
    alert: (reason) => ({ kind: "backup-failed", message: `It failed: ${reason}` }),
    raise: (alert) => void state.raised.push(`${alert.kind}: ${alert.message}`),
  });
  return { state, keeper, finish: (ok: boolean, reason = "") => end({ ok, reason }) };
}

describe("the nightly backup's keeper", () => {
  it("starts one when it is due, and only one at a time", async () => {
    const { state, keeper, finish } = folder();
    state.due = false;
    await keeper.look();
    expect(state.started).toBe(0);
    state.due = true;
    const first = keeper.look();
    await keeper.look();
    expect(state.started).toBe(1);
    finish(true);
    await first;
    expect(state.raised).toEqual([]);
  });

  it("starts one that a person asks for although none is due, and still only one at a time", async () => {
    const { state, keeper, finish } = folder();
    state.due = false;
    const first = keeper.look(true);
    expect(keeper.running).toBe(true);
    await keeper.look(true);
    expect(state.started).toBe(1);
    finish(true);
    await first;
    expect(keeper.running).toBe(false);
  });

  it("raises one alert when backups begin to fail, not one for every try", async () => {
    const { state, keeper, finish } = folder();
    for (let i = 0; i < 3; i++) {
      const run = keeper.look();
      state.failure = { at: new Date(2026, 0, 1, i).toISOString(), reason: "disk full" }; // as the program notes it
      finish(false, "exit 1");
      await run;
    }
    expect(state.raised).toHaveLength(1);
    expect(state.raised[0]).toMatch(/^backup-failed: .*disk full/);
    // One that works ends it; the next failure is news again.
    state.failure = null;
    const run = keeper.look();
    state.failure = { at: new Date().toISOString(), reason: "disk full again" };
    finish(false);
    await run;
    expect(state.raised).toHaveLength(2);
  });

  it("notes the failure itself when the program was stopped before it could", async () => {
    const { state, keeper, finish } = folder();
    const run = keeper.look();
    finish(false, "it was stopped after 30 minutes");
    await run;
    expect(state.failure?.reason).toBe("it was stopped after 30 minutes");
    expect(state.raised[0]).toMatch(/stopped after 30 minutes/);
  });
});
