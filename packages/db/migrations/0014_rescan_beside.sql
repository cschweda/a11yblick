-- A list of pages to scan again no longer waits for a full or incremental
-- scan of the same site (design §6.3), so one of each may wait: one request
-- for the site, and one for pages of it.
drop index scan_requests_one_queued;
create unique index scan_requests_one_site_queued on scan_requests(site_id) where state = 'queued' and type <> 'urls';
create unique index scan_requests_one_pages_queued on scan_requests(site_id) where state = 'queued' and type = 'urls';
