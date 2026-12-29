-- Content on another service that a site's pages link to or show, such as a
-- story map (design §10.9), and which page does. Never in the score.
create table elsewhere (
  id          integer primary key,
  site_id     integer not null references sites (id) on delete cascade,
  url         text not null,
  -- a person's word on whose it is: 1 this organization's, 0 not, null not said
  ours        integer check (ours in (0, 1)),
  decided_by  text,
  decided_at  text,
  -- when a test of it was last begun; null: as soon as may be
  asked_at    text,
  -- the last test that could be made, and what it found
  tested_at   text,
  title       text,
  failures    text,
  waiting     integer,
  -- why the last try could not test it; null when it could
  problem     text,
  unique (site_id, url)
);
create table elsewhere_links (
  content_id integer not null references elsewhere (id) on delete cascade,
  page_id    integer not null references pages (id) on delete cascade,
  how        text not null check (how in ('link', 'embed', 'both')),
  primary key (content_id, page_id)
) without rowid;
create index elsewhere_links_by_page on elsewhere_links (page_id);
