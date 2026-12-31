-- A link for a new password that somebody asked for on the sign-in page, and
-- that went to the account's own address: not made by a superadmin, nor on the
-- server. It works only while two-step sign-in is on (design §10.2).
alter table password_resets add column asked integer not null default 0;

-- When too many wrong codes after the right password ended that password.
-- Until a superadmin makes a link, a link that was asked for does not work:
-- whoever reads the mailbox could otherwise go on guessing codes with it.
alter table users add column password_ended_at text;

-- How often a new password was asked for on the sign-in page, for its owner
-- and for whoever manages the account to see: one row for each 24 hours in
-- which it was asked for. No network address, and nothing for an address that
-- has no account (design §10.2).
create table password_asks (
  id integer primary key,
  user_id integer not null references users(id) on delete cascade,
  first_at text not null,
  last_at text not null,
  times integer not null default 1,
  emails integer not null default 0
);
create index password_asks_user on password_asks (user_id, first_at);
