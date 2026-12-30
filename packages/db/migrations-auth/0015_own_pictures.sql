-- A picture an admin supplies for a site, shown in place of the one a scan
-- takes of its home page. Here, and not beside the scans' pictures, because
-- the worker, which runs other people's pages, can write there (design §5.6).
create table own_pictures (
  site_id integer primary key,
  jpeg    blob not null,
  by      text not null,
  at      text not null
) strict;
