-- Two-step sign-in (design §10.2): after the password, a code from an
-- authenticator app on the person's phone.

-- One row for a person who has begun to set it up. It counts only once a code
-- from the app has been typed in (`confirmed_at`): until then the password
-- alone still signs them in, so a set-up left halfway locks nobody out.
-- The secret has to be readable to work out the code, so it cannot be a hash:
-- it is protected as the rest of this file is, by where the file is kept.
create table two_step (
  user_id      integer primary key references users(id) on delete cascade,
  secret       text not null,                      -- base32, 160 bits
  created_at   text not null,
  confirmed_at text,
  last_step    integer not null default 0          -- the 30 seconds whose code was used last: no code works twice
) strict;

-- Codes to keep for a lost phone. Each works once.
create table backup_codes (
  id        integer primary key,
  user_id   integer not null references users(id) on delete cascade,
  code_hash text not null,
  used_at   text
) strict;
create index backup_codes_user on backup_codes(user_id);
