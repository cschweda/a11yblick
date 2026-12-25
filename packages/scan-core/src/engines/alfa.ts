import { Worker } from "node:worker_threads";
import type { Page } from "playwright";
import * as deviceNative from "@siteimprove/alfa-device/native";
import * as domNative from "@siteimprove/alfa-dom/native";
import rules, { alfaVersion } from "@siteimprove/alfa-rules";
import { scanning } from "../../../../a11yblick.config.ts";
import type { EngineResult, EngineRun } from "../types.ts";
import { ruleIdOf } from "./alfa-rule-id.ts";
import type { Snapshot } from "./alfa-thread.ts";
import type { Engine, EngineRuleMeta } from "./engine.ts";

/** Threads that have finished a page and wait for the next: starting one loads all of Alfa. */
const idle: Worker[] = [];

/**
 * Alfa's own code for copying a page, unchanged, run while the page's style
 * sheets leave out the kinds of rule it does not know. Meeting one (Tailwind 4
 * writes `@property` into every sheet), it gives up the sheet or group it is
 * in, without a word, and judges the page as if that design were not there.
 * What is left out here is only what Alfa could not have read anyway.
 */
const copyPage = new Function("document", `return (async () => {
  const known = { __proto__: null, CSSFontFaceRule: 1, CSSImportRule: 1, CSSKeyframeRule: 1, CSSKeyframesRule: 1, CSSLayerBlockRule: 1, CSSLayerStatementRule: 1, CSSMediaRule: 1, CSSNamespaceRule: 1, CSSPageRule: 1, CSSStyleRule: 1, CSSSupportsRule: 1 };
  const undo = [];
  const show = (view) => {
    for (const kind of ["CSSStyleSheet", "CSSGroupingRule"]) {
      const on = view[kind] && view[kind].prototype;
      const own = on && Object.getOwnPropertyDescriptor(on, "cssRules");
      if (!own || !own.get || !own.configurable) continue;
      Object.defineProperty(on, "cssRules", { ...own, get() {
        const rules = own.get.call(this), kept = [];
        for (let i = 0; i < rules.length; i++) if (rules[i].constructor.name in known) kept.push(rules[i]);
        return kept;
      } });
      undo.push(() => Object.defineProperty(on, "cssRules", own));
    }
  };
  // Every frame of the same site has its own copy of these; one from elsewhere cannot be reached, by Alfa either.
  const each = (root) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) each(el.shadowRoot);
      let inner = null;
      try { inner = el.contentDocument; } catch {}
      if (inner && inner.defaultView) { show(inner.defaultView); each(inner); }
    }
  };
  try {
    if (document.defaultView) show(document.defaultView);
    each(document);
    return await (${domNative.Native.fromNode.toString()})(document);
  } finally {
    for (const back of undo) back();
  }
})()`) as (document: Document) => Promise<unknown>;

function start(): Worker {
  const thread = new Worker(new URL("./alfa-thread.ts", import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: scanning.limits.engineMemoryMb } });
  // A thread that ends while it waits is not used again.
  const gone = () => {
    const at = idle.indexOf(thread);
    if (at >= 0) idle.splice(at, 1);
  };
  thread.on("error", gone);
  thread.on("exit", gone);
  return thread;
}

function audit(snapshot: Snapshot, signal?: AbortSignal): Promise<EngineResult[]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("given up"));
    const thread = idle.pop() ?? start();
    // While it works it keeps the process alive; while it waits it does not.
    thread.ref();
    const settle = (reuse: boolean, then: () => void) => {
      thread.off("message", onMessage);
      thread.off("error", onError);
      thread.off("exit", onExit);
      signal?.removeEventListener("abort", onAbort);
      if (reuse) {
        thread.unref();
        idle.push(thread);
      } else void thread.terminate();
      then();
    };
    const onMessage = (answer: { results: EngineResult[]; heapMb: number } | { error: string }) =>
      // What a large page left behind would be held until the next one, on top
      // of all the scanner needs meanwhile: such a thread is let go.
      settle(!("error" in answer) && answer.heapMb < scanning.limits.engineKeepMb, () => ("error" in answer ? reject(new Error(answer.error)) : resolve(answer.results)));
    const onError = (error: unknown) => settle(false, () => reject(error instanceof Error ? error : new Error(String(error))));
    const onExit = () => settle(false, () => reject(new Error("Alfa's thread ended before it answered")));
    const onAbort = () => settle(false, () => reject(new Error("given up")));
    thread.on("message", onMessage);
    thread.on("error", onError);
    thread.on("exit", onExit);
    signal?.addEventListener("abort", onAbort);
    thread.postMessage(snapshot);
  });
}

export const alfaEngine: Engine = {
  id: "alfa",
  version: alfaVersion,

  rules(): EngineRuleMeta[] {
    return [...rules].map((rule) => {
      const criteria: string[] = [];
      const tags: string[] = [];
      for (const requirement of rule.requirements) {
        const json = requirement.toJSON() as { type: string; chapter?: string; name?: string };
        if (json.type === "criterion" && json.chapter) criteria.push(json.chapter);
        else if (json.type === "technique" && json.name) tags.push(`technique:${json.name}`);
        else tags.push(json.type);
      }
      for (const tag of rule.tags) {
        const json = tag.toJSON() as Record<string, unknown>;
        tags.push(`${json.type}:${json[String(json.type)] ?? ""}`);
      }
      return { engine: "alfa", ruleId: ruleIdOf(rule.uri), title: ruleIdOf(rule.uri), criteria, act: [], tags };
    });
  },

  async run(page: Page, signal?: AbortSignal): Promise<EngineRun> {
    const started = performance.now();
    // Alfa works on a snapshot: the page is serialized once, by Alfa's own
    // code, then audited in Node. No oracle is supplied, so questions come
    // back as cantTell.
    const handle = await page.evaluateHandle(() => window.document);
    const snapshot: Snapshot = {
      node: await handle.evaluate(copyPage),
      device: await (await page.evaluateHandle(() => window)).evaluate(deviceNative.Native.fromWindow),
      href: await page.evaluate(() => window.location.href),
    };
    await handle.dispose();
    const results = await audit(snapshot, signal);
    return { engine: "alfa", version: alfaVersion, durationMs: Math.round(performance.now() - started), results };
  },
};
