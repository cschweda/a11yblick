-- a11yblick core schema (design §9). Forward-only: never edit this file once
-- it has shipped; add a new numbered file instead.
--
-- Phase 1 creates the tables the single-site scan writes. Tables that belong
-- to later phases (jobs, scan_requests, spot_checks, users, sessions,
-- invitations, audit_log) arrive in their own migrations with the code that
-- uses them.

create table sites (
  id               integer primary key,
  name             text not null,
  base_url         text not null unique,
  sitemap_urls     text not null default '[]',   -- JSON array
  scope            text not null default '{}',   -- JSON: include / exclude patterns
  page_cap         integer,
  depth_cap        integer,
  schedules        text not null default '{}',   -- JSON: full, incremental
  content_selector text,
  robots_override  integer not null default 0,
  robots_reason    text,
  enabled_modules  text not null default '[]',   -- JSON array of module ids
  created_at       text not null
) strict;

create table scans (
  id               integer primary key,
  site_id          integer not null references sites(id) on delete cascade,
  type             text not null check (type in ('full', 'incremental', 'urls')),
  trigger          text not null check (trigger in ('schedule', 'user', 'hook', 'ci')),
  state            text not null check (state in ('queued', 'discovering', 'scanning', 'paused', 'finalizing', 'completed', 'failed', 'cancelled', 'stalled')),
  pages_found      integer not null default 0,
  pages_done       integer not null default 0,
  status_counts    text not null default '{}',   -- JSON: page status -> count
  current_url      text,
  started_at       text not null,
  finished_at      text,
  last_progress_at text,
  versions         text not null,                -- JSON: engines, rule map, trust, formula, scan-core
  engine_versions  text not null,                -- "alfa x / axe y", for comparison between scans
  rule_map_version text not null,
  formula_version  text not null
) strict;
create index scans_site on scans(site_id, id);

create table pages (
  id                       integer primary key,
  site_id                  integer not null references sites(id) on delete cascade,
  url                      text not null,
  first_seen               text not null,
  last_seen                text not null,
  latest_status            text,
  latest_scanned_result_id integer,
  content_hash             text,
  unique (site_id, url)
) strict;

-- Every attempt at a page, whatever came of it (design §5.2).
create table page_attempts (
  id          integer primary key,
  scan_id     integer not null references scans(id) on delete cascade,
  page_id     integer not null references pages(id) on delete cascade,
  status      text not null,
  reason      text,
  http_status integer,
  timing      text not null default '{}',        -- JSON
  network     text not null default '{}',        -- JSON: open and unanswered requests
  attempts    integer not null default 0,        -- engine passes
  created_at  text not null,
  unique (scan_id, page_id)
) strict;

-- One row per page with status `scanned`, per scan. The only source of scores.
create table page_results (
  id              integer primary key,
  page_id         integer not null references pages(id) on delete cascade,
  scan_id         integer not null references scans(id) on delete cascade,
  -- JSON by criterion: { outcome, issues: [issue ids that fail it here] }
  pairs           text not null,
  passed          integer not null,
  failed          integer not null,
  needs_review    integer not null,
  not_applicable  integer not null,
  comparison      text not null default '[]',    -- JSON: Alfa and axe-core side by side (§5.8)
  screenshot_path text,
  created_at      text not null,
  unique (scan_id, page_id)
) strict;
create index page_results_page on page_results(page_id, id);

-- Canonical checks, copied from the rule map at the start of each scan.
create table checks (
  id        text primary key,
  name      text not null,
  criteria  text not null,                       -- JSON array
  owner     text,                                -- typical owner: content / code
  act       text not null default '[]'           -- JSON array of ACT rule ids
) strict;

create table issues (
  id              integer primary key,
  site_id         integer not null references sites(id) on delete cascade,
  fingerprint     text not null,                 -- never includes WCAG criteria (§8.1)
  check_id        text not null,
  criteria        text not null,                 -- JSON array; follows the rule map
  scored          integer not null,              -- 1 when a WCAG 2.1 A/AA criterion is among them
  owner           text,                          -- likely content / likely code
  severity        text,
  state           text not null check (state in ('open', 'fixed', 'page-gone', 'false-positive', 'acknowledged')),
  reason          text,                          -- for false-positive and acknowledged
  first_seen_scan integer not null references scans(id),
  last_seen_scan  integer not null references scans(id),
  label           text check (label in ('new', 'engine-update', 'regressed')),
  unique (site_id, fingerprint)
) strict;
create index issues_site_state on issues(site_id, state);

-- Stored once and updated, not one row per scan (§9).
create table occurrences (
  id              integer primary key,
  issue_id        integer not null references issues(id) on delete cascade,
  page_id         integer not null references pages(id) on delete cascade,
  node_path       text,                          -- null: found at page level
  snippet         text,                          -- redacted at capture (§5.6)
  found_by        text not null,                 -- JSON array of engines
  agreement       text not null,                 -- agreement label (§5.8)
  criteria        text not null,                 -- JSON array: what this finding is charged to
  state           text not null check (state in ('open', 'fixed', 'page-gone')),
  first_seen_scan integer not null references scans(id),
  last_seen_scan  integer not null references scans(id),
  fixed_scan      integer references scans(id)
) strict;
create index occurrences_issue on occurrences(issue_id, state);
create index occurrences_page on occurrences(page_id, state);

-- Results an engine could not decide (§8.5). A person's verdict is kept for
-- as long as the fingerprint exists on the page, and never changes the score.
create table review_items (
  id             integer primary key,
  site_id        integer not null references sites(id) on delete cascade,
  fingerprint    text not null,
  page_id        integer not null references pages(id) on delete cascade,
  check_id       text not null,
  node_path      text,
  snippet        text,
  agreement      text not null,
  criteria       text not null,                  -- JSON array
  present        integer not null default 1,     -- 0: no longer on the page (verdict kept)
  verdict        text not null default 'unreviewed' check (verdict in ('unreviewed', 'pass', 'fail')),
  reviewer       text,
  note           text,
  reviewed_at    text,
  first_seen_scan integer not null references scans(id),
  last_seen_scan  integer not null references scans(id)
) strict;
create index review_items_page on review_items(page_id, fingerprint);

-- What modules report. Never read by anything that computes a score.
create table module_runs (
  id          integer primary key,
  scan_id     integer not null references scans(id) on delete cascade,
  page_id     integer not null references pages(id) on delete cascade,
  module_id   text not null,
  module_version text not null,
  status      text not null check (status in ('ok', 'error', 'timeout', 'invalid')),
  error       text,
  duration_ms integer not null,
  unique (scan_id, page_id, module_id)
) strict;

create table module_findings (
  id        integer primary key,
  run_id    integer not null references module_runs(id) on delete cascade,
  code      text not null,
  message   text not null,
  node_path text,
  data      text not null default '{}'           -- JSON
) strict;
create index module_findings_run on module_findings(run_id);
