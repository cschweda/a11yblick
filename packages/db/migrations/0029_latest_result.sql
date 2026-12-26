-- Every screen asks for a page's newest result from a completed scan, by the
-- number of the scan. The index on page_results ended with the result's own
-- number, so each question sorted the page's results, with all that is kept in
-- them. This one ends with the scan's, and takes the old one's place: a page
-- has one result in a scan, so no question needs both.
create index page_results_latest on page_results(page_id, scan_id);
drop index page_results_page;
-- The score asks which of a site's questions a person judged a pass, and read
-- every question of the site to find out. Only those are in this index, so a
-- question nobody has judged costs it nothing when a scan writes it.
create index review_items_passed on review_items(site_id) where verdict = 'pass';
-- The list of scans looks up the score each one settled, and read the whole
-- history for every scan it lists. Deleting a scan looks there too.
create index score_history_scan on score_history(scan_id);
-- The live status asks for a site's last completed scan, and sorted all of its
-- scans each time. Scan rows are never pruned, so that grew with every scan.
create index scans_completed on scans(site_id, finished_at) where state = 'completed';
