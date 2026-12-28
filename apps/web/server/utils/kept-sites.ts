import config from "../../../../a11yblick.config.ts";
import type { Db } from "@a11yblick/db";

interface Kept {
  key: string;
  mark: string;
  score: string;
  at: number;
  took: number;
  answer: { value: unknown } | { error: unknown };
}

/** Changes with every write to the database: another process's, or this one's. */
const markOf = (db: Db) => `${(db.prepare("pragma data_version").get() as { data_version: number }).data_version}/${(db.prepare("select total_changes() as n").get() as { n: number }).n}`;

/** Changes when a site's score moves, by a scan or a person's decision, and when a scan of it is completed. */
const scoreOf = (db: Db, siteId: number) => {
  const { score, scan } = db.prepare("select (select max(id) from score_history where site_id = ?1) as score, (select max(id) from scans where site_id = ?1 and state = 'completed') as scan").get(siteId) as { score: number | null; scan: number | null };
  return `${score}/${scan}`;
};

/**
 * What the public pages say about each site, worked out again only for a site
 * that may have changed. While nothing is written to the database it stands.
 * Once something is, a site whose score moved is worked out at once, and any
 * other after `restTimes` as long as that took: a large site takes a second,
 * in which the app answers nobody else. One that failed waits as long.
 */
export function keptSites() {
  const kept = new Map<number, Kept>();
  return <T>(db: Db, siteId: number, key: string, make: () => T): T => {
    const [mark, score] = [markOf(db), scoreOf(db, siteId)];
    let one = kept.get(siteId);
    const stands = one && one.key === key && (one.mark === mark || (one.score === score && Date.now() - one.at < one.took * config.publicSummary.restTimes));
    if (!one || !stands) {
      const from = Date.now();
      let answer: Kept["answer"];
      try {
        answer = { value: make() };
      } catch (error) {
        answer = { error };
      }
      const at = Date.now();
      one = { key, mark, score, at, took: at - from, answer };
      kept.set(siteId, one);
    }
    if ("error" in one.answer) throw one.answer.error;
    return one.answer.value as T;
  };
}
