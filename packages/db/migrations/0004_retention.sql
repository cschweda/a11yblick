-- Retention (design §9): when a scan's page-by-page record was dropped. The
-- scan itself, its counts and its score stay.
alter table scans add column pruned_at text;

-- A site's id is never given to another site, even after the newest site is
-- deleted: access is recorded against ids, in a database that cannot see
-- this one. `last` is the highest id ever used.
create table site_ids (
  id   integer primary key check (id = 1),
  last integer not null
) strict;
insert into site_ids (id, last) select 1, coalesce(max(id), 0) from sites;
