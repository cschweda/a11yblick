-- Phase 2: the scan queue, the crawl frontier, schedules and alerts.

alter table sites add column crawl_delay_ms integer not null default 0;
alter table sites add column hash_routing integer not null default 0;
alter table sites add column stale_days integer not null default 30;
alter table sites add column concurrency integer;                -- pages at once for this site; null: the instance's

alter table pages add column lastmod text;                       -- from the sitemap, as written there
alter table pages add column depth integer;                      -- links from the base page; null: listed in a sitemap

alter table scans add column request_id integer;
alter table scans add column urls text;                          -- JSON array, for a URL-list scan
alter table scans add column requested_by text not null default '[]';  -- JSON array: everyone to notify
alter table scans add column cancel_requested integer not null default 0;
alter table scans add column pause_reason text;
alter table scans add column scanning_started_at text;           -- when discovery ended; the rate is counted from here
alter table scans add column note text;                          -- what discovery found worth saying (JSON array of strings)

-- A request for a scan (§6.3). At most one waits per site; later requests
-- merge into it. `started` rows are history: which request became which scan.
create table scan_requests (
  id           integer primary key,
  site_id      integer not null references sites(id) on delete cascade,
  type         text not null check (type in ('full', 'incremental', 'urls')),
  urls         text not null default '[]',       -- JSON array, for type 'urls'
  trigger      text not null check (trigger in ('schedule', 'user', 'hook', 'ci')),
  requested_by text not null default '[]',       -- JSON array
  state        text not null check (state in ('queued', 'started', 'cancelled')),
  merged       integer not null default 0,       -- how many later requests were merged into this one
  scan_id      integer references scans(id) on delete set null,
  created_at   text not null,
  updated_at   text not null
) strict;
create unique index scan_requests_one_queued on scan_requests(site_id) where state = 'queued';

-- The crawl frontier of one scan: every address the scan knows about and
-- what became of it. Kept in the database so a restart resumes (§6.1).
create table frontier (
  scan_id  integer not null references scans(id) on delete cascade,
  url      text not null,
  depth    integer,                              -- null: from a sitemap or a list
  source   text not null check (source in ('sitemap', 'base', 'link', 'list', 'known')),
  lastmod  text,
  state    text not null check (state in ('pending', 'claimed', 'done', 'skipped')),
  reason   text,                                 -- why it was skipped
  primary key (scan_id, url)
) strict, without rowid;
create index frontier_state on frontier(scan_id, state);

-- Things an admin should be told (a stalled scan, a scan paused because the
-- site is blocking the scanner). Shown and delivered by the web app.
create table alerts (
  id         integer primary key,
  site_id    integer references sites(id) on delete cascade,
  scan_id    integer references scans(id) on delete cascade,
  kind       text not null,
  message    text not null,
  created_at text not null,
  seen_at    text
) strict;
create index alerts_unseen on alerts(seen_at, id);

-- The worker says it is alive here; the web app reads it.
create table worker_state (
  id           integer primary key check (id = 1),
  heartbeat_at text not null,
  started_at   text not null,
  info         text not null default '{}'        -- JSON: versions, concurrency, sandbox
) strict;

-- For each schedule, the last time it was acted on (JSON: full, incremental).
alter table sites add column scheduled_through text not null default '{}';
