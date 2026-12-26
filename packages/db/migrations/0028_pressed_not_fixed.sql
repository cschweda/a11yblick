-- A failure that is gone when a button was pressed first in one of the two
-- scans and not in the other: the page was tested in another state, so
-- nobody can say it was fixed (design §5.15, §8.3). Results kept before 0027
-- do not say whether a box was there; the button pressed in the later scan does.
update occurrences set by_update = 1
 where state = 'fixed' and by_update = 0 and fixed_scan is not null
   and (select case when json_valid(r.pop_up) then json_extract(r.pop_up, '$.pressed') end from page_results r where r.scan_id = occurrences.fixed_scan and r.page_id = occurrences.page_id)
       is not
       (select case when json_valid(r.pop_up) then json_extract(r.pop_up, '$.pressed') end from page_results r where r.scan_id = occurrences.last_seen_scan and r.page_id = occurrences.page_id);
update issues set by_update = 1
 where state = 'fixed' and by_update = 0 and exists (select 1 from occurrences o where o.issue_id = issues.id and o.state = 'fixed' and o.by_update = 1);
