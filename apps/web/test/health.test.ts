import { describe, expect, it } from "vitest";
import { judge, type Parts } from "../server/utils/verdict.ts";

const fine: Parts = { web: "working", database: "working", worker: "working", backup: "working", offsite: "working", disk: "working" };

describe("the one word for the whole", () => {
  it("is ok when every part is", () => {
    expect(judge(fine)).toEqual({ level: "ok", degraded: [] });
  });
  it("is down only when the database cannot be read, whatever else is wrong", () => {
    expect(judge({ ...fine, database: "down", worker: "down", backup: "late" }).level).toBe("down");
  });
  it("is degraded, with the part named, when scores can be read and something else is wrong", () => {
    expect(judge({ ...fine, worker: "down" })).toEqual({ level: "degraded", degraded: ["scanner"] });
    expect(judge({ ...fine, backup: "late", disk: "low" })).toEqual({ level: "degraded", degraded: ["backup", "disk"] });
  });
  it("is degraded when no backup ever worked and the last try failed, or their place cannot be read", () => {
    for (const backup of ["failing", "unknown"] as const) expect(judge({ ...fine, backup })).toEqual({ level: "degraded", degraded: ["backup"] });
  });
  it("is degraded when the copy in a second place is late or fails, and not when there is none or none is set up", () => {
    for (const offsite of ["late", "failing", "unknown"] as const) expect(judge({ ...fine, offsite })).toEqual({ level: "degraded", degraded: ["offsite"] });
    for (const offsite of ["none", "off"] as const) expect(judge({ ...fine, offsite }).level).toBe("ok");
  });
  it("takes a new install with no backup yet, or a disk it cannot measure, as no fault", () => {
    expect(judge({ ...fine, backup: "none", disk: "unknown" }).level).toBe("ok");
  });
});
