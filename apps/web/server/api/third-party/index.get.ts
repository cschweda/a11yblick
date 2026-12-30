import { core } from "../../utils/core";
import { heavyHandler } from "../../utils/heavy";
import { sessionOf } from "../../utils/http";

// Content from other suppliers on every site this user may see (design §10.6).
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth, shots } = await core();
  return {
    sites: lib.siteSummaries(db, auth.visibleSites(accounts, session.user)).map((site) => {
      const { sources, noFailure } = lib.othersReport(db, site.id, shots);
      return {
        id: site.id,
        elsewhere: lib.elsewhereList(db, site.id).map((c) => ({ id: c.id, url: c.url, host: c.host, name: c.name, kind: c.kind, title: c.title, elements: c.elements, result: lib.elsewhereResult(c), tried: c.problem !== null, testable: c.testable, needsPerson: c.needsPerson, waiting: c.waiting, verified: c.verified !== null, issues: c.failures.map((f) => ({ title: f.title, elements: f.elements, criteria: f.criteria.map((x) => x.id) })), pages: c.pages.map((p) => ({ id: p.id, url: p.url, title: p.title, how: p.how })) })),
        name: site.name,
        scanned: site.pagesIncluded > 0,
        fails: sources.map((s) => ({ host: s.host, name: s.name, kind: s.kind, elements: s.elements, pages: s.pages.map((p) => ({ id: p.id, url: p.url, title: p.title, issues: p.failures.map((f) => ({ title: f.title, elements: f.elements, criteria: f.criteria.map((c) => c.id) })) })) })),
        noFailure: noFailure.map((q) => ({ host: q.host, name: q.name, kind: q.kind, pages: q.pages.map((p) => ({ id: p.id, url: p.url, title: p.title })) })),
      };
    }),
  };
});
