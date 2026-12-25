-- A failure that is gone the first time its page is read after the tests
-- changed may be gone because of that change, so it is not called fixed
-- (design §8.3). 1: closed that way. An issue with any such element, and
-- none open, is "no longer reported" as a whole.
alter table occurrences add column by_update integer not null default 0 check (by_update in (0, 1));
alter table issues add column by_update integer not null default 0 check (by_update in (0, 1));

-- What was recorded before this was known, by the same rule.
update occurrences set by_update = 1
 where state = 'fixed' and fixed_scan is not null and exists (
   select 1 from scans seen, scans gone where seen.id = occurrences.last_seen_scan and gone.id = occurrences.fixed_scan
      and (seen.engine_versions is not gone.engine_versions or seen.rule_map_version is not gone.rule_map_version or seen.formula_version is not gone.formula_version));
update issues set by_update = 1
 where state = 'fixed' and exists (select 1 from occurrences o where o.issue_id = issues.id and o.state = 'fixed' and o.by_update = 1);
