// The states of the parts, and the one word they come to. Read by health.ts.

export type Level = "ok" | "degraded" | "down";
export interface Parts {
  web: "working";
  database: "working" | "down";
  worker: "working" | "down";
  /**
   * late: one has worked before, and the newest is older than the settings
   * allow. failing: none has ever worked, and the last try failed. unknown:
   * the place they are kept in cannot be read. none: not taken yet.
   */
  backup: "working" | "late" | "failing" | "unknown" | "none";
  /** The weekly copy in a second place, in the same words. off: none is set up, which is said to no one but admins. */
  offsite: "working" | "late" | "failing" | "unknown" | "none" | "off";
  disk: "working" | "low" | "unknown";
}

/** Down: scores cannot be read. Degraded: they can, and something needs a person. */
export function judge(parts: Parts): { level: Level; degraded: string[] } {
  const degraded = [parts.worker === "down" && "scanner", ["late", "failing", "unknown"].includes(parts.backup) && "backup", ["late", "failing", "unknown"].includes(parts.offsite) && "offsite", parts.disk === "low" && "disk"].filter((x): x is string => !!x);
  return { level: parts.database !== "working" ? "down" : degraded.length ? "degraded" : "ok", degraded };
}
