-- The files a site's pages link to (design §17.2), and which page links to
-- which. Never in the score.
create table files (
  id            integer primary key,
  site_id       integer not null references sites (id) on delete cascade,
  url           text not null,
  kind          text not null check (kind in ('pdf', 'word', 'excel', 'powerpoint')),
  -- when a scan first and last met a link to it
  first_seen_at text not null,
  last_seen_at  text not null,
  -- what the server it is on said when it was last asked
  checked_at    text,
  answer        text check (answer in ('file', 'missing', 'page', 'unknown')),
  http_status   integer,
  size          integer,
  modified_at   text,
  problem       text,
  unique (site_id, url)
);
create table file_links (
  file_id integer not null references files (id) on delete cascade,
  page_id integer not null references pages (id) on delete cascade,
  -- 0: the page has the link but does not show it
  shown   integer not null,
  primary key (file_id, page_id)
) without rowid;
create index file_links_by_page on file_links (page_id);
-- When the links on a page were last read for files: null, never.
alter table pages add column links_read_at text;
