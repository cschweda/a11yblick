-- Settings of the instance that an admin changes in the app. They are kept
-- here, with the accounts, because only the web app opens this database.
create table settings (
  key   text primary key,
  value text not null
) strict;
