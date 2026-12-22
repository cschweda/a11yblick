import type { H3Event } from "h3";
import config from "../../../../a11yblick.config.ts";
import { fail, sessionOf } from "./http";
import { TooMany, turns } from "./turns";

/** Everybody's heavy work, one piece at a time. */
export const take = turns(config.instance.heavyRequestsPerAccount);

/** A route that reads a whole site's results: signed in, and in its turn (see turns.ts). */
export const heavyHandler = <T>(handler: (event: H3Event) => Promise<T>) =>
  defineEventHandler(async (event) => {
    const session = sessionOf(event);
    try {
      return await take(session.user.id, () => handler(event));
    } catch (error) {
      if (!(error instanceof TooMany)) throw error;
      setResponseHeader(event, "Retry-After", 5);
      return fail(429, "Too many requests from your account are waiting for an answer. Try again in a moment.");
    }
  });
