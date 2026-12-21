// Reports are downloaded by those who may change a site, not by an auditor,
// who reads the same things on screen. The server refuses it too.
export const useMayDownload = () => {
  const me = useMe();
  return computed(() => !!me.value && me.value.user.role !== "viewer");
};
