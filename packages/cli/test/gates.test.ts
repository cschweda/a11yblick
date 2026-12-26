// CI runs the gates on several machines and one decides (corpus/parts.ts).
// A check that did not run there must never look like one that passed.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PARTS, STEPS, outcomeOf, partOf, record } from "../../../corpus/parts.ts";

const folder = () => mkdtempSync(join(tmpdir(), "gates-"));
const workflow = readFileSync(new URL("../../../.github/workflows/ci.yml", import.meta.url), "utf8");

describe("the gates in parts", () => {
  it("puts every step in exactly one part", () => {
    expect(Object.values(PARTS).flat().sort()).toEqual([...STEPS].sort());
  });
  it("runs every part in CI, and no part that does not exist", () => {
    const listed = /part: \[([^\]]*)\]/.exec(workflow)?.[1]?.split(",").map((p) => p.trim());
    expect(listed?.sort()).toEqual(Object.keys(PARTS).sort());
  });
  it("decides from what each step wrote down", () => {
    const dir = folder();
    record(dir, "act", true);
    record(dir, "traps", false);
    expect(outcomeOf(dir, "act")).toBe("passed");
    expect(outcomeOf(dir, "traps")).toBe("failed");
  });
  it("does not take a step that left nothing, or nothing readable, for a pass", () => {
    const dir = folder();
    expect(outcomeOf(dir, "act")).toBe("did not run");
    writeFileSync(join(dir, "step-act.json"), "{");
    expect(outcomeOf(dir, "act")).toBe("did not run");
    writeFileSync(join(dir, "step-act.json"), '{"ok":"yes"}');
    expect(outcomeOf(dir, "act")).toBe("failed");
  });
  it("refuses a part it does not know", () => {
    expect(() => partOf(["--part", "tset"])).toThrow(/tset/);
    expect(() => partOf(["--part"])).toThrow();
    expect(partOf([])).toBeNull();
    expect(partOf(["--part", "act"])).toBe("act");
  });
});
