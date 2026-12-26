// What Vue drew, in the pieces it drew it in, kept for the one who puts the
// nonce on the page's scripts (server/utils/nonce.ts). The name is Nuxt's own
// and may change with it: without the pieces the page is the same, and takes
// more memory to make. `test/nonce.test.ts` says so if they are gone.
export default defineNuxtPlugin((nuxt) => {
  nuxt.hook("app:rendered", ({ ssrContext }) => {
    if (ssrContext) ssrContext.event.context.pagePieces = ssrContext["~htmlChunks"];
  });
});
