-- The score is passed / (passed + failed + waiting): what each entry of the
-- history was worked out from is kept with it. Null in entries from before.
alter table score_history add column waiting integer;
-- A pass given to many at once falls when a later scan speaks against it. It
-- is marked while that scan runs, and falls when the scan completes, so that a
-- running or cancelled scan moves no score (design §7.3).
alter table review_items add column reopen_scan integer;
-- Who had passed an item that a scan opened again, when, and which scan (JSON).
alter table review_items add column reopened text;
-- For a pass given to a group built the same way: how many of that build were
-- seen to change less when it was given. More than that later, and it falls.
alter table review_items add column alike_less integer;
-- The element as it was when it was passed with others: a scan writes over
-- `snippet` as it reads, also one that is then cancelled.
alter table review_items add column passed_snippet text;
