import type { Module } from "./index.ts";

/**
 * A module that does almost nothing, for proving the contract: it reports
 * how many elements the page has and how many findings need review. Set
 * A11YBLICK_DUMMY_MODULE=throw (or =hang) to make it misbehave on purpose.
 */
export const dummyModule: Module = {
  id: "dummy",
  version: "0.0.0",
  api: 1,
  async run({ page, signal }) {
    const mode = process.env.A11YBLICK_DUMMY_MODULE;
    if (mode === "throw") throw new Error("the dummy module was told to throw");
    if (mode === "hang") await new Promise((resolve) => signal.addEventListener("abort", resolve));
    return [
      { code: "dummy.elements", message: `The page has ${page.elements ?? 0} elements.`, data: { elements: page.elements ?? 0 } },
      { code: "dummy.review", message: `${page.findings.filter((f) => f.outcome === "needsReview").length} findings need review.` },
    ];
  },
};
