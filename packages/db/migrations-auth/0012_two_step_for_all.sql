-- Two-step sign-in is required of everyone (design §10.2, decided December 29, 2026).

-- Nobody decides any more who must use it.
delete from settings where key = 'two-step-required';

-- Until when an account without it may be signed in to with its password alone,
-- to set it up. After that a superadmin's link for a new password is needed:
-- a password that others have learned must not be enough, a year later, to
-- register a phone of their own. The accounts there are now get three days.
alter table users add column two_step_by text;
update users set two_step_by = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+3 days');

-- A new phone is set up beside the old one, which works until the new one has
-- shown a code: no account goes back to its password alone by its owner's hand.
alter table two_step add column next_secret text;
alter table two_step add column next_created_at text;

-- Wrong codes that were typed after the right password. Kept for a month.
create table wrong_codes (
  id      integer primary key,
  user_id integer not null references users(id) on delete cascade,
  at      text not null
) strict;
create index wrong_codes_user on wrong_codes(user_id, at);
