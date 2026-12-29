// Every screen of a site has the site's short name in its address, whichever
// way one comes to it. An address with the number, from before there were
// names, leads on to the one with the name; so does /issues/12, and an issue,
// a page or a scan under another site's name: the address never says a site
// that what is shown does not belong to.
const ONE = /^(?:\/sites\/[^/]+)?\/(issues|pages|scans)\/(\d+)\/?$/;
const SITE = /^\/sites\/([^/]+)(\/.*)?$/;

export default defineNuxtRouteMiddleware(async (to) => {
  const me = useMe();
  if (!me.value || me.value.held) return;
  const nuxt = useNuxtApp();
  const names = useSiteNames();
  // Not `replace`: that would take the screen one comes from out of the browser's history.
  const on = (path: string) => (path === to.path ? undefined : navigateTo({ path, query: to.query, hash: to.hash }));

  const one = ONE.exec(to.path);
  if (one) {
    const [, kind, id] = one;
    // One that is not there, or not for this person: the screen itself says so.
    const found = await useRequestFetch()<{ siteId: number }>(`/api/where/${kind}/${id}`).catch(() => null);
    return found ? nuxt.runWithContext(() => on(`${sitePath(found.siteId)}/${kind}/${id}`)) : undefined;
  }
  const at = SITE.exec(to.path);
  if (!at) return;
  const [, part = "", rest = ""] = at;
  // Added or renamed by somebody else since this page was loaded.
  const known = () => (/^\d+$/.test(part) ? !!names.value?.[Number(part)] : siteIn(names.value ?? {}, part) > 0);
  if (import.meta.client && !known()) await readSiteNames().catch(() => undefined);
  const id = siteIn(names.value ?? {}, part);
  if (id) return nuxt.runWithContext(() => on(`${sitePath(id)}${rest}`));
});
