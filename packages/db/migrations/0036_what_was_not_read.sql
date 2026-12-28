-- What the scan of a whole site found and did not read (design §7.2): the
-- addresses past its limits, and those robots.txt keeps scanners out of.
-- Null: a scan from before this was kept, of which nothing is known.
alter table scans add column beyond integer;
alter table scans add column robots_out integer;
-- Known for the scans whose list of addresses is still here.
update scans set
  beyond = (select count(*) from frontier f where f.scan_id = scans.id and f.state = 'skipped' and (f.reason like 'beyond the %' or f.reason like 'crawl budget%')),
  robots_out = (select count(*) from frontier f where f.scan_id = scans.id and f.state = 'skipped' and f.reason = 'disallowed by robots.txt')
where type <> 'urls' and state = 'completed' and exists (select 1 from frontier f where f.scan_id = scans.id);
-- A page with more links to files than are kept: what is counted for its site is then "at least".
alter table pages add column links_cut integer not null default 0;
