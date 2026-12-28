// Somebody who must set up two-step sign-in first has one page until then. The
// server's gate decides it (server/middleware/01.gate.ts); this is for links
// followed inside the app, which would otherwise end in an error page.
export default defineNuxtRouteMiddleware((to) => {
  if (useMe().value?.held && to.path !== "/account" && !to.path.startsWith("/shared/")) return navigateTo("/account");
});
