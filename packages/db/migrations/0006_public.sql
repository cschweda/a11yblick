-- The public summary (design §10.5): a page anyone can open, showing each
-- chosen site's Automated WCAG 2.1 AA score and how it has moved, and
-- nothing else. Off until an admin turns it on, and a site appears on it
-- only when it is marked here.
alter table sites add column public integer not null default 0;

-- Settings of the instance that are kept with its data, not in deploy/.env:
-- an admin changes them in the app.
create table instance_settings (
  key   text primary key,
  value text not null
) strict;
