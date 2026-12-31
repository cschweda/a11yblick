-- For the email about what scans found that is new (design §6.4). The scan in
-- which a failing element appeared, or came back after it was fixed; null for
-- those from before this was kept.
alter table occurrences add column opened_scan integer;
create index occurrences_opened on occurrences(opened_scan) where opened_scan is not null;
-- When a scan first saw a piece of third-party content; null as above.
alter table elsewhere add column found_at text;
