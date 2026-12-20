// The signed-in user and the instance's time zone come with the page.
export default defineNuxtPlugin(() => {
  if (!import.meta.server) return;
  const event = useRequestEvent();
  const session = event?.context.session as { csrf: string; user: { id: number; email: string; name: string; role: "superadmin" | "admin" | "editor" | "viewer"; theme: "dark" | "light" | "system" } } | null | undefined;
  const me = useMe();
  me.value = session ? { user: { id: session.user.id, email: session.user.email, name: session.user.name, role: session.user.role, theme: session.user.theme }, csrf: session.csrf } : null;
  useTimeZone().value = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
});
