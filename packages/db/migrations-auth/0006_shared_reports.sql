-- A report on one site that anyone holding its link may read without signing
-- in (design §10.6). Here and not with the scans, because the worker opens
-- that database and must not be able to make a link. The link itself is not
-- kept, only its hash.
create table shared_reports (
  id          integer primary key,
  token_hash  text not null unique,
  site_id     integer not null,
  report      text not null,                       -- 'images' | 'others'
  created_by  text not null,                       -- the person's address, as in the audit log
  created_at  text not null,
  expires_at  text not null,
  ended_at    text
) strict;
create index shared_reports_site on shared_reports(site_id);
