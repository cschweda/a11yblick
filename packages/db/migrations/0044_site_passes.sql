-- A site that stands behind one password (design §17.4). A row means that it
-- does. The password is not here: it is in the accounts database, which the
-- worker cannot open. The worker asks for a visitor's cookie (wanted_at), the
-- web app signs in and leaves it, and the worker takes it away as it reads it.
create table site_passes (
  site_id integer primary key references sites (id) on delete cascade,
  wanted_at text,
  -- JSON: [{ "name", "value" }], for the moment between the two
  cookies text,
  -- why there is none
  problem text
) strict;
