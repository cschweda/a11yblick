-- What the web app adds: the score's history, who decided what about an
-- issue, spot checks, and sites on their way out.

-- One row each time a site's score is settled: when a scan completes, and
-- when a reviewer's false-positive decision changes it. The trend line is
-- drawn from these, and each carries the versions it was computed with, so
-- a step in the line can be explained (design §7.6).
create table score_history (
  id               integer primary key,
  site_id          integer not null references sites(id) on delete cascade,
  scan_id          integer references scans(id) on delete cascade,
  cause            text not null check (cause in ('scan', 'review')),
  note             text,
  at               text not null,
  score            real,                         -- null: nothing to score
  passed           integer not null,
  failed           integer not null,
  needs_review     integer not null,
  pages_included   integer not null,
  pages_excluded   integer not null,
  false_positives  integer not null,
  engine_versions  text,
  rule_map_version text,
  formula_version  text
) strict;
create index score_history_site on score_history(site_id, id);

alter table issues add column decided_by text;
alter table issues add column decided_at text;

-- "Did my fix work?" One address, checked by the worker ahead of the queue.
-- The result is kept here only, for a day: a spot check never touches a
-- site's score, history or issue states (design §6.2).
create table spot_checks (
  id           integer primary key autoincrement,  -- never given out twice: a result cannot land on a later request
  site_id      integer references sites(id) on delete cascade,
  url          text not null,
  requested_by text not null,
  state        text not null check (state in ('queued', 'running', 'done', 'failed')),
  result       text,                             -- JSON
  error        text,
  created_at   text not null,
  finished_at  text
) strict;
create index spot_checks_state on spot_checks(state, id);

-- A site being deleted: hidden at once, removed as soon as no scan of it is
-- still running.
alter table sites add column deleting_at text;
