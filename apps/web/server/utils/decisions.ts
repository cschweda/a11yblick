import type { H3Event } from "h3";
import config from "../../../../a11yblick.config.ts";
import { adminOf, fail, sessionOf } from "./http";

// How many decisions an account has made in the last minute.
const made = new Map<number, number[]>();

const asked = new Map<number, number[]>();

function paced(event: H3Event, by: Map<number, number[]>, most: number, words: string): void {
  const id = sessionOf(event).user.id;
  const now = Date.now();
  const recent = (by.get(id) ?? []).filter((at) => now - at < 60_000);
  if (recent.length >= most) {
    setResponseHeader(event, "Retry-After", Math.ceil((recent[0]! + 60_000 - now) / 1000));
    fail(429, words);
  }
  by.set(id, [...recent, now]);
}

/** Call before a decision is written: past the limit it is refused, and nothing is. */
export const mayDecide = (event: H3Event): void => paced(event, made, config.instance.decisionsPerMinute, "That is more decisions in a minute than one person makes. Wait a moment and go on.");

/** The same for asking for a scan or a rebuild, cancelling one, or resuming one. */
export const mayAsk = (event: H3Event): void => paced(event, asked, config.instance.asksPerMinute, "That is more requests in a minute than one person makes. Wait a moment and go on.");

/** Taking back every pass of a kind takes back other people's too: an admin's (design §10.2). Call it with what was asked. */
export function mayTakeAllBack(event: H3Event, verdict: "pass" | "unreviewed"): void {
  if (verdict === "unreviewed") adminOf(event);
}
