-- Accounts, sessions, invitations and the audit log.
--
-- These live in their own database file, on a volume only the web container
-- mounts. The worker runs other sites' JavaScript and shares the main
-- database; nothing in this file can be read or changed from there, so a
-- compromised worker cannot read a password hash, forge a session, make
-- itself an admin, or rewrite the audit log (design §10.1).

create table users (
  id                  integer primary key,
  email               text not null unique collate nocase,
  name                text not null,
  role                text not null check (role in ('admin', 'editor', 'viewer')),
  password_hash       text not null,               -- Argon2id, PHC string
  theme               text not null default 'dark' check (theme in ('dark', 'light', 'system')),
  password_changed_at text not null,
  created_at          text not null,
  disabled_at         text
) strict;

-- Which sites an editor or a viewer may see. Admins see all of them.
-- site_id is the id in the main database.
create table site_access (
  user_id integer not null references users(id) on delete cascade,
  site_id integer not null,
  primary key (user_id, site_id)
) strict, without rowid;

-- A session is known by the SHA-256 of its token; the token itself is only
-- ever in the user's cookie.
create table sessions (
  id           integer primary key,
  token_hash   text not null unique,
  user_id      integer not null references users(id) on delete cascade,
  csrf         text not null,
  created_at   text not null,
  last_seen_at text not null,
  expires_at   text not null,                      -- absolute lifetime
  ip           text,
  user_agent   text
) strict;
create index sessions_user on sessions(user_id);

create table invitations (
  id          integer primary key,
  token_hash  text not null unique,
  email       text not null collate nocase,
  role        text not null check (role in ('admin', 'editor', 'viewer')),
  site_ids    text not null default '[]',          -- JSON array
  created_by  integer references users(id) on delete set null,
  created_at  text not null,
  expires_at  text not null,
  accepted_at text,
  revoked_at  text
) strict;

-- The one-time link that creates the first admin (design §10.3).
create table setup_token (
  id         integer primary key check (id = 1),
  token_hash text not null,
  expires_at text not null,
  used_at    text
) strict;

-- Failed sign-ins in a row, and any lock, by the address that was typed:
-- kept whether or not there is such an account, so that the delays and the
-- lock do not tell a stranger which addresses have accounts.
create table login_state (
  email           text primary key collate nocase,
  failures        integer not null,
  locked_until    text,
  last_failure_at text not null
) strict, without rowid;

-- Every sign-in attempt, for the per-address limit. Old rows are pruned.
create table login_attempts (
  id    integer primary key,
  at    text not null,
  ip    text not null,
  email text not null,
  ok    integer not null
) strict;
create index login_attempts_ip on login_attempts(ip, at);

create table audit_log (
  id      integer primary key,
  at      text not null,
  user_id integer,                                 -- null: nobody signed in (a failed sign-in, the CLI)
  actor   text not null,                           -- the email at the time, or "cli", or "system"
  action  text not null,
  target  text,
  detail  text not null default '{}',              -- JSON
  ip      text
) strict;
create index audit_at on audit_log(at);

-- Notices for admins that concern accounts (a lockout).
create table notices (
  id         integer primary key,
  at         text not null,
  kind       text not null,
  message    text not null,
  seen_at    text
) strict;
