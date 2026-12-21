-- Every screen asks "what was this page's status in the last completed scan
-- that visited it?", page by page. The only index on page_attempts led with
-- the scan, so each of those questions read the whole table: on a site of
-- 9,000 pages, opening one page took seconds. This one leads with the page.
create index page_attempts_page on page_attempts(page_id, scan_id);
