import { describe, expect, it } from "vitest";
import { compareEngines } from "../src/engine-compare.ts";
import { loadRuleMap } from "../src/index.ts";
import { merge } from "../src/merge.ts";
import { FILE_NAME_CHECK, isFileName, ownFindings } from "../src/own.ts";
import { scorePage } from "../src/score.ts";
import { map as small, noTrust, result, tree } from "./helpers.ts";

const map = { ...small, checks: { ...small.checks, [FILE_NAME_CHECK]: { title: "File name", act: [], criteria: ["1.1.1"], editorial: "always" as const, rules: [] } } };
const image = (attrs: [string, string][], path = "/html[1]/body[1]/img[1]") =>
  (["alfa:sia-r2", "axe:image-alt"] as const).map((k) => { const [engine, rule] = k.split(":") as ["alfa" | "axe", string]; return result(engine, rule, "passed", path, { snippetTree: tree("img", attrs), snippet: "<img>", landmark: "main" }); });

describe("a description that is a file name", () => {
  it("knows a file name from words", () => {
    for (const name of ["Mock Trial Flyer.jpg", "Flyer - Annual Family Violence  Council FY26.JPG", "IMG_2043.jpeg", "a.png", " poster.webp ", "Memory Cafe 5.29.25.jpg"]) expect(isFileName(name), name).toBe(true);
    for (const words of ["", "Mock trial training flyer", "Details at 5 p.m.", "How to open a .png", "The .jpg format explained", "Visit example.org", "Chart of jpg", ".jpg", "Download map.png", "Annual report.pdf"]) expect(isFileName(words), words).toBe(false);
  });

  it("fails 1.1.1 where both engines passed the image", () => {
    const results = image([["src", "x.webp"], ["alt", "Mock Trial Flyer.jpg"]]);
    const findings = [...merge(results, map, noTrust).findings, ...ownFindings(results, map)];
    const own = findings.filter((f) => f.check === FILE_NAME_CHECK);
    expect(own).toHaveLength(1); // one image, one finding, though two engines saw it
    expect(own[0]).toMatchObject({ outcome: "failed", label: "own-check", foundBy: [], engines: { alfa: "none", axe: "none" }, criteria: ["1.1.1"], level: "A", scored: true });
    expect(own[0]!.fingerprint).toBeTruthy();
    const score = scorePage(findings, map);
    expect(score.criteria.find((c) => c.criterion === "1.1.1")!.outcome).toBe("failed");
    expect(score.score).toBe(0);
    // Each engine's own figure stays what that engine reported.
    const row = compareEngines(results, findings, score.criteria, map).find((r) => r.criterion === "1.1.1")!;
    expect([row.alfa.outcome, row.axe.outcome, row.reconciled]).toEqual(["passed", "passed", "failed"]);
    expect(row.identical).toBe(false);
    expect(row.differences.map((d) => d.kind)).toEqual(["own-check"]);
  });

  it("leaves words, decoration and other elements alone", () => {
    for (const attrs of [[["alt", "Mock trial flyer. Details below."]], [["alt", ""]], [["src", "a.png"]], [["alt", "a.png"], ["role", "presentation"]], [["title", "a.png"], ["alt", "A chart"]]] as [string, string][][]) expect(ownFindings(image(attrs), map)).toEqual([]);
    expect(ownFindings([result("axe", "color-contrast", "passed", "/html[1]/p[1]", { snippetTree: tree("p", [["alt", "a.png"]]) })], map)).toEqual([]);
  });

  it("counts a PDF's name only where the image itself is a PDF, which no visitor can see", () => {
    for (const src of ["https://example.org/uploads/Training_Flyer_c4af.pdf", "/a/Flyer.PDF?v=2", "flyer.pdf#page=1"]) expect(ownFindings(image([["src", src], ["alt", "Training Flyer.pdf"]]), map), src).toHaveLength(1);
    // An icon that links to a document may fairly be named after it.
    for (const src of ["/icons/pdf.svg", "/thumb.png?of=report.pdf"]) expect(ownFindings(image([["src", src], ["alt", "Annual report.pdf"]]), map), src).toEqual([]);
    expect(ownFindings(image([["alt", "Annual report.pdf"]]), map)).toEqual([]);
    expect(ownFindings(image([["src", "flyer.pdf"], ["alt", "Training on May 9, College of DuPage"]]), map)).toEqual([]);
    expect(ownFindings(image([["src", "flyer.pdf"], ["alt", "Download flyer.pdf"]]), map)).toEqual([]);
  });

  it("goes by the name a screen reader uses: aria-label before alt", () => {
    expect(ownFindings(image([["alt", "a.png"], ["aria-label", "Agency logo"]]), map)).toEqual([]);
    expect(ownFindings(image([["alt", "a.png"], ["aria-labelledby", "caption"]]), map)).toEqual([]);
    expect(ownFindings(image([["alt", "Agency logo"], ["aria-label", "logo.svg"]]), map)).toHaveLength(1);
  });

  it("is in the rule map, as a11yblick's own", () => {
    expect(loadRuleMap().checks[FILE_NAME_CHECK]).toMatchObject({ criteria: ["1.1.1"], editorial: "always", rules: [] });
  });
});
