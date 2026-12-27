import type { H3Event } from "h3";
import config from "../../../../a11yblick.config.ts";
import { core } from "./core";
import { fail, sessionOf } from "./http";
import { TooMany, turns } from "./turns";

/** Everybody's heavy work, one piece at a time. */
export const take = turns(config.instance.heavyRequestsPerAccount);

/** A route that reads a whole site's results: signed in, and in its turn (see turns.ts). */
export const heavyHandler = <T>(handler: (event: H3Event) => Promise<T>) =>
  defineEventHandler(async (event) => {
    const session = sessionOf(event);
    // What was sent is read before the turn is taken: one who sends it slowly keeps nobody waiting. Reading it again gives the same.
    if (event.method === "POST") await readBody(event);
    try {
      return await take(session.user.id, async () => {
        // The wait may have been long: the session and the role are those of now.
        const { accounts, auth } = await core();
        const user = auth.sessionAlive(accounts, session);
        if (!user) return fail(401, "Sign in again.");
        session.user = user;
        return handler(event);
      });
    } catch (error) {
      if (!(error instanceof TooMany)) throw error;
      setResponseHeader(event, "Retry-After", 5);
      return fail(429, "Too many requests from your account are waiting for an answer. Try again in a moment.");
    }
  });
