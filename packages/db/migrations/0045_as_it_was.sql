-- A question for a person as it stood before a scan that has not ended wrote
-- to it. A scan that is cancelled or fails puts it back; one that completes
-- forgets it. Empty while no scan runs.
create table review_before (
  id       integer primary key,
  scan_id  integer not null references scans (id) on delete cascade,
  item_id  integer not null references review_items (id) on delete cascade,
  was      text not null,
  unique (scan_id, item_id)
) strict;
create index review_before_item on review_before (item_id, id);
