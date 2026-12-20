-- The scan ledger (design §9.1): what every scan found on every page, written
-- once. Each entry carries the hash of the one before it, so a change to any
-- entry shows. It has no foreign keys on purpose: an entry outlives the site,
-- the page and the scan it describes.
create table scan_ledger (
  seq       integer primary key,
  at        text not null,
  kind      text not null check (kind in ('page', 'scan', 'review')),
  site_id   integer not null,
  scan_id   integer,
  url       text,
  entry     text not null,                 -- JSON: the result itself
  prev_hash text not null,
  hash      text not null unique
) strict;
create index scan_ledger_site on scan_ledger(site_id, seq);
create index scan_ledger_scan on scan_ledger(scan_id);
create index scan_ledger_url on scan_ledger(url, seq);

-- How long an entry must be kept. Written from a11yblick.config.ts
-- (retention.ledgerYears) each time the ledger is pruned.
create table ledger_policy (
  id         integer primary key check (id = 1),
  keep_years integer not null check (keep_years >= 1)
) strict;
insert into ledger_policy (id, keep_years) values (1, 7);

-- Guard rails in the database itself: no code path, old or new, can change an
-- entry or delete one before its time. (They stop mistakes, not someone who
-- controls the server: the hashes and the checkpoints are for that.)
create trigger scan_ledger_never_changes before update on scan_ledger
begin
  select raise(abort, 'the scan ledger is append-only: an entry is never changed');
end;
create trigger scan_ledger_is_kept before delete on scan_ledger
when old.at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || (select keep_years from ledger_policy where id = 1) || ' years')
begin
  select raise(abort, 'the scan ledger is kept: this entry is younger than the retention period');
end;
