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
