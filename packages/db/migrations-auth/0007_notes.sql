-- Notes: the running record of who was told about a problem and what they
-- answered (design §10.7). Kept for good: the database refuses to change or
-- delete one. Each row says in words what it is about, so that it can still
-- be read when the page, the issue or the site is gone, and carries the hash
-- of the row before it, so that a change made around the database shows.
create table notes (
  seq          integer primary key,
  at           text not null,                 -- when it was written down, UTC; set by the server
  by_name      text not null,                 -- who wrote it down
  by_email     text not null,
  site_id      integer not null,
  site_name    text not null,
  site_address text not null,
  about_kind   text not null check (about_kind in ('site', 'page', 'issue', 'review', 'supplier')),
  about_id     text not null,                 -- the page's, issue's or item's number; a supplier's host; '' for the site
  about        text not null,                 -- what it is about, in words
  check_id     text,                          -- the check that found the problem
  page_url     text,                          -- the page, when it is about one
  found_at     text,                          -- when the problem was first found
  outcome      text not null check (outcome in ('told', 'will-fix', 'cannot-fix', 'will-not-fix', 'other')),
  person       text not null,                 -- who was told, or who answered
  body         text not null,
  prev_hash    text not null,
  hash         text not null
) strict;
create index notes_site on notes(site_id, about_kind, about_id);
create trigger notes_no_change before update on notes begin select raise(abort, 'a note is never changed'); end;
create trigger notes_no_delete before delete on notes begin select raise(abort, 'a note is never deleted'); end;
create trigger notes_no_replace before insert on notes when exists (select 1 from notes where seq = new.seq) begin select raise(abort, 'a note is never changed'); end;
