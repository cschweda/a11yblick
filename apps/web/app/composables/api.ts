export interface Me {
  user: { id: number; email: string; name: string; title?: string | null; role: "superadmin" | "admin" | "editor" | "viewer"; theme: "dark" | "light" | "system"; timeZone?: string | null; twoStep?: boolean; accessUntil?: string | null };
  csrf: string;
  /** must set up two-step sign-in before anything else opens */
  held?: boolean;
  /** until when that can be done with the password alone */
  setUpBy?: string | null;
}

/** Who is signed in. Set on the server from the session; null on the sign-in pages. */
export const useMe = () => useState<Me | null>("me", () => null);
/** The name of this instance's help desk, if it names one: the only contact that is then shown. */
export const useHelp = () => useState<string | null>("help", () => null);
/** Whether this instance sends email: a link for a new password can then be asked for on the sign-in page. */
export const useMailSetUp = () => useState<boolean>("mail-set-up", () => false);
/** What is said after "file a ticket with ...": the installation's own words, or the usual ones. */
export const useHelpNote = () => useState<string>("help-note", () => "");
/** The instance's time zone: every time in the app is shown in it, the same on the server and in the browser. */
/** the zone the instance runs in: schedules are in it */
export const useInstanceTimeZone = () => useState<string>("instance-tz", () => "UTC");
/** the zone times are shown in: the person's own choice, or the instance's */
export const useTimeZone = () => useState<string>("tz", () => "UTC");
/**
 * The same zone, for what stands thousands of times on one page. With a value
 * to start from, Nuxt remembers everyone who asks until the page is sent;
 * plugins/me.ts has always set the zone before anything is drawn.
 */
export const useTimeZoneAsSet = () => useState<string>("tz");

export function messageOf(error: unknown): string {
  const e = error as { data?: { message?: string; statusMessage?: string; data?: { message?: string } }; statusMessage?: string } | null;
  return e?.data?.data?.message ?? e?.data?.message ?? e?.data?.statusMessage ?? e?.statusMessage ?? "That did not work. Try again.";
}

/** Call the app's own API. Anything that changes something carries the session's CSRF token. */
export async function api<T = unknown>(path: string, options: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: Record<string, unknown>; query?: Record<string, unknown> } = {}): Promise<T> {
  const me = useMe();
  const headers: Record<string, string> = {};
  if (options.method && options.method !== "GET") {
    if (me.value) headers["x-csrf-token"] = me.value.csrf;
    else headers["x-a11yblick"] = "1";
  }
  try {
    return await $fetch<T>(path, { ...options, headers });
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 401 && import.meta.client && me.value) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    const data = (error as { data?: { data?: { confirm?: boolean }; confirm?: boolean } }).data;
    if (data?.data?.confirm ?? data?.confirm) throw new AskAgain(messageOf(error));
    throw new Error(messageOf(error));
  }
}
/** The server asks who is there before it does this: `ConfirmPerson` does, and sends it again. */
export class AskAgain extends Error {}

/** The name a site's overview is kept under once loaded: the screen it leads to can use it too. */
export const overviewKey = (siteId: number) => `overview-${siteId}`;

/** A page's data. A page that cannot have its data is an error page, not a blank one. `key` names it, for another screen to find. */
export async function usePageData<T>(url: string | (() => string), query?: () => Record<string, unknown>, key?: string) {
  const result = await useFetch<T>(url, { ...(query ? { query: computed(query) } : {}), ...(key ? { key } : {}) });
  if (result.error.value) {
    const status = result.error.value.statusCode ?? 500;
    if (status === 401 && import.meta.client) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    // In the browser only a fatal error replaces the page. On the server any does, and a fatal one is also written
    // to its log at length: that is for faults, not for an address that anyone may make up.
    throw createError({ statusCode: status, statusMessage: messageOf(result.error.value), fatal: import.meta.client || status >= 500 });
  }
  const data = result.data as Ref<T>;
  // `refresh` empties the page when it fails. This keeps what is there, and
  // says whether the page now shows what it read: not if other data came first.
  const reread = async () => {
    const before = data.value;
    const now = await api<T>(typeof url === "string" ? url : url(), query ? { query: query() } : {});
    if (data.value !== before) return false;
    data.value = now;
    return true;
  };
  return { data, refresh: result.refresh, reread, pending: result.pending };
}
