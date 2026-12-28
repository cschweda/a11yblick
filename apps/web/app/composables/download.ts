// Reports are downloaded by everyone who may read them, an auditor too (since 1.0.66).
export const useMayDownload = () => {
  const me = useMe();
  return computed(() => !!me.value);
};
/** A link that opens a report to people outside is made by those who may change a site, not by an auditor. The server refuses it too. */
export const useMayShare = () => {
  const me = useMe();
  return computed(() => !!me.value && me.value.user.role !== "viewer");
};
