-- What a scan is doing while it prepares (design §6.4): reading robots.txt,
-- reading a sitemap, setting duplicate addresses aside. Shown while the scan
-- is finding its pages; null once it is scanning them.
alter table scans add column step text;
