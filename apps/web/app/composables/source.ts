// The address of a file in the public source (a11yblick.config.ts, `instance.repository`),
// for rows that open onto the code or the test behind what they say. With a
// commit, the file as it stood then: an audit's finding opens the code the
// audit fixed, whatever has become of the file since.
export const useSource = () => {
  const { repository, sourceBranch } = useRuntimeConfig().public as unknown as { repository: string; sourceBranch: string };
  return (path: string, commit?: string) => `${repository}/blob/${commit ?? sourceBranch}/${path.trim().replace(/^\//, "").split("/").map(encodeURIComponent).join("/")}`;
};
