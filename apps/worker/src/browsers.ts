import config from "../../../a11yblick.config.ts";
import { readFileSync, readdirSync, readlinkSync } from "node:fs";
import { chromium } from "playwright";
import type { Browser, LaunchOptions } from "playwright";

// How the worker's Chromium is started (design §10.1): its sandbox on, all
// of its traffic through the egress proxy, WebRTC unable to go around the
// proxy. It is replaced every few hundred pages so that whatever a page
// leaked goes with it.

export interface BrowserSettings {
  /** the egress proxy; without it Chromium connects directly (local use only) */
  proxy?: string;
  /** Chromium's own sandbox. On in the container; `--no-sandbox` is never passed there. */
  sandbox: boolean;
}

export function launchOptions(settings: BrowserSettings): LaunchOptions {
  return {
    // Playwright turns the sandbox off unless told otherwise.
    chromiumSandbox: settings.sandbox,
    // `<-loopback>`: even loopback addresses go to the proxy (and are refused there).
    ...(settings.proxy ? { proxy: { server: settings.proxy, bypass: "<-loopback>" } } : {}),
    args: [
      // WebRTC may only use the proxied route: no direct UDP to anywhere.
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  };
}

export class Browsers {
  private current: { browser: Browser; pages: number; inFlight: number; retired: boolean } | null = null;
  private launching: Promise<void> | null = null;
  private closed = false;
  launched = 0;

  private readonly settings: BrowserSettings;
  /** pages one browser serves before it is replaced */
  private readonly recycleEvery: number;
  private readonly launch: (options: LaunchOptions) => Promise<Browser>;

  constructor(settings: BrowserSettings, recycleEvery: number = config.scanning.recycleBrowserEvery, launch: (options: LaunchOptions) => Promise<Browser> = (options) => chromium.launch(options)) {
    this.settings = settings;
    this.recycleEvery = recycleEvery;
    this.launch = launch;
  }

  /** Run `work` with a browser. The browser is replaced between pages, never under one. */
  async use<T>(work: (browser: Browser) => Promise<T>): Promise<T> {
    if (this.closed) throw new Error("the browsers are closed");
    for (;;) {
      if (this.launching) await this.launching;
      const slot = this.current;
      if (slot && !slot.retired && slot.pages < this.recycleEvery && slot.browser.isConnected()) {
        slot.pages++;
        slot.inFlight++;
        try {
          return await work(slot.browser);
        } finally {
          slot.inFlight--;
          if (slot.retired && slot.inFlight === 0) await slot.browser.close().catch(() => {});
        }
      }
      if (!this.launching) {
        this.launching = (async () => {
          const old = this.current;
          if (old) {
            old.retired = true;
            if (old.inFlight === 0) await old.browser.close().catch(() => {});
          }
          const browser = await this.launch(launchOptions(this.settings));
          this.launched++;
          this.current = { browser, pages: 0, inFlight: 0, retired: false };
        })().finally(() => {
          this.launching = null;
        });
      }
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.launching) await this.launching.catch(() => {});
    await this.current?.browser.close().catch(() => {});
    this.current = null;
  }
}

export interface SandboxReport {
  /** true: proved on; false: proved off; null: could not be checked on this platform */
  active: boolean | null;
  detail: string;
}

/**
 * Is Chromium's sandbox really on? Asked of the kernel, not of Chromium: on
 * Linux every renderer process of a sandboxed Chromium runs under a seccomp
 * filter (`Seccomp: 2` in /proc/<pid>/status) and was not started with
 * `--no-sandbox`. Call it while a page is open.
 */
export function sandboxReport(): SandboxReport {
  if (process.platform !== "linux") return { active: null, detail: `not checked on ${process.platform}; the check reads /proc and applies in the container` };
  // What is looked for is what only Chromium's own sandbox produces. "Under a
  // seccomp filter" is not enough: in a container every process is under the
  // container's filter, sandbox or no sandbox. A sandboxed renderer is in a
  // user namespace of its own (the namespace sandbox) and carries one seccomp
  // filter more than this process does (the seccomp-bpf sandbox).
  const field = (status: string, name: string) => new RegExp(`^${name}:\\s*(.*)$`, "m").exec(status)?.[1]?.trim();
  const ownNamespace = readlinkSync("/proc/self/ns/user");
  const ownFilters = Number(field(readFileSync("/proc/self/status", "utf8"), "Seccomp_filters") ?? Number.NaN);
  if (!Number.isFinite(ownFilters)) return { active: false, detail: "this kernel does not report Seccomp_filters, so the sandbox cannot be proved (Linux 5.9 or later is needed)" };
  const renderers: { pid: string; problems: string[] }[] = [];
  for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
    try {
      // Chromium rewrites a renderer's command line into one string.
      const args = readFileSync(`/proc/${pid}/cmdline`, "utf8").split(/[\0 ]+/);
      if (!args.includes("--type=renderer")) continue;
      const problems: string[] = [];
      if (args.includes("--no-sandbox")) problems.push("started with --no-sandbox");
      let namespace = "";
      try {
        namespace = readlinkSync(`/proc/${pid}/ns/user`);
      } catch {
        namespace = "unreadable";
      }
      if (namespace === ownNamespace || namespace === "unreadable") problems.push(namespace === "unreadable" ? "its user namespace could not be read" : "not in a user namespace of its own");
      const filters = Number(field(readFileSync(`/proc/${pid}/status`, "utf8"), "Seccomp_filters") ?? Number.NaN);
      if (!(filters > ownFilters)) problems.push(`no seccomp filter of its own (${filters}, the container's ${ownFilters})`);
      renderers.push({ pid, problems });
    } catch {
      // the process ended while we looked
    }
  }
  if (renderers.length === 0) return { active: false, detail: "no Chromium renderer process was found to check" };
  const bad = renderers.filter((r) => r.problems.length);
  if (bad.length) return { active: false, detail: `${bad.length} of ${renderers.length} renderer processes are not sandboxed (${bad.map((r) => `pid ${r.pid}: ${r.problems.join(", ")}`).join("; ")})` };
  return { active: true, detail: `${renderers.length} renderer process${renderers.length === 1 ? "" : "es"}, each in its own user namespace and under its own seccomp filter` };
}
