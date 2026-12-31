import config from "../../../../a11yblick.config.ts";

/**
 * The help desk people are sent to, by name, when the instance names one
 * (A11YBLICK_HELP_NAME). Its address is never shown: anyone could file a
 * ticket with it, and the people meant know where it is. No person is then
 * given as a contact anywhere: not on a screen, not in the public summary's
 * data, not in an email.
 */
export function helpDesk(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.A11YBLICK_HELP_NAME?.trim().slice(0, 60) || null;
}

/** An installation's own words, on one line, or those of a11yblick.config.ts. */
const words = (own: string | undefined, usual: string): string => (own ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim().slice(0, config.notices.mostChars) || usual;
/** What is said after "file a ticket with ...". */
export const helpNote = (env: NodeJS.ProcessEnv = process.env): string => words(env.A11YBLICK_HELP_NOTE, config.notices.help);
/** The disclaimer at the top of every CSV file. */
export const csvNote = (env: NodeJS.ProcessEnv = process.env): string => words(env.A11YBLICK_CSV_NOTE, config.notices.csv);

/** The moment a link stops working, as an email says it: with the day of the week and the time zone. */
export function linkUntil(at: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone }).format(new Date(at));
}

/** Where people open this instance, without a slash at the end. */
export function appAddress(env: NodeJS.ProcessEnv = process.env): string {
  return (env.A11YBLICK_URL ?? (env.A11YBLICK_DOMAIN ? `https://${env.A11YBLICK_DOMAIN}` : `http://localhost:${env.NITRO_PORT ?? env.PORT ?? config.ports.web.dev}`)).replace(/\/$/, "");
}

/**
 * Where a link that is sent or shown leads: this instance's own address where
 * its settings give one, whatever the request says of itself. Without one (a
 * copy run by hand), the address the app was opened at.
 */
export const linkBase = (origin: string | undefined, env: NodeJS.ProcessEnv = process.env): string => (env.A11YBLICK_URL || env.A11YBLICK_DOMAIN || !origin ? appAddress(env) : origin);
