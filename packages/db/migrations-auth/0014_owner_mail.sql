-- Messages owed to an account's owner: a sign-in from a new network, another
-- phone, a new password (design §10.2). Written down in the same step as what
-- they tell of, and kept until the mail service has taken them, so that one
-- that fails is tried again and a restart loses none.
create table owner_mail (
  id      integer primary key,
  user_id integer not null references users(id) on delete cascade,
  kind    text not null check (kind in ('sign-in', 'account', 'phone', 'password', 'codes', 'password-typed')),
  ip      text,
  at      text not null,                     -- when it happened
  next_at text not null,                     -- not to be sent before
  tries   integer not null default 0,
  last    integer not null default 0 check (last in (0, 1)), -- the last of its kind for a day
  done_at text                               -- sent, or given up
) strict;
create index owner_mail_waiting on owner_mail(next_at) where done_at is null;
create index owner_mail_user on owner_mail(user_id, kind, at);
