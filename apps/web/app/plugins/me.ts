import { helpDesk, helpNote } from "../../server/utils/help";
import { mailConfigured } from "../../server/utils/mail";

// The signed-in user and the instance's time zone come with the page.
export default defineNuxtPlugin(() => {
  if (!import.meta.server) return;
  const event = useRequestEvent();
  const session = event?.context.session as { csrf: string; user: { id: number; email: string; name: string; title: string | null; role: "superadmin" | "admin" | "editor" | "viewer"; theme: "dark" | "light" | "system"; time_zone: string | null; two_step: 0 | 1; two_step_by: string | null; access_until: string | null } } | null | undefined;
  const me = useMe();
  me.value = session ? { user: { id: session.user.id, email: session.user.email, name: session.user.name, title: session.user.title, role: session.user.role, theme: session.user.theme, timeZone: session.user.time_zone, accessUntil: session.user.access_until, twoStep: session.user.two_step === 1 }, csrf: session.csrf, held: event?.context.held === true, setUpBy: event?.context.held === true ? session.user.two_step_by : null } : null;
  useSiteNames().value = (event?.context.siteNames as Record<number, string> | undefined) ?? {};
  useHelp().value = helpDesk();
  useHelpNote().value = helpNote();
  useMailSetUp().value = mailConfigured();
  // The instance's own zone is the one schedules run in; a person may read times in another.
  const own = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  useInstanceTimeZone().value = own;
  useTimeZone().value = session?.user.time_zone || own;
});
