-- While a site is being rebuilt none of its scans start (design §17.3): its
-- pages would change half way through. Until when, at the latest: it ends by
-- itself, so that nothing is held for ever if nobody takes it back.
alter table sites add column held_until text;
-- A scan that brings the scanner down each time it is taken up must end some
-- day. at_work: a scanner holds it, so one found like this at a start was
-- left by a crash. lost: crashes in a row without an address dealt with in
-- between; lost_at: how many had been dealt with at the last one.
alter table scans add column at_work integer not null default 0;
alter table scans add column lost integer not null default 0;
alter table scans add column lost_at integer not null default 0;
-- crashes: all while it was the only scan at work, whatever was read in
-- between; beside: those while another was at work too, which may be to blame.
alter table scans add column crashes integer not null default 0;
alter table scans add column beside integer not null default 0;
-- Since when a scan that gave its place to others waits to go on (null: it
-- goes before every request, as after a pause or a restart).
alter table scans add column waits_since text;
