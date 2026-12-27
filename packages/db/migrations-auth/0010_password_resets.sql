-- A link with which one person chooses a new password (design §10.2). Made by
-- a superadmin or on the server; the link itself is not kept, only its hash.
create table password_resets (
  id         integer primary key,
  token_hash text not null unique,
  user_id    integer not null references users(id) on delete cascade,
  created_by integer references users(id) on delete cascade, -- null: made on the server, by the command line
  created_at text not null,
  expires_at text not null,
  ended_at   text                                  -- used, or replaced by a newer one, or no longer needed
) strict;
create index password_resets_user on password_resets(user_id);
