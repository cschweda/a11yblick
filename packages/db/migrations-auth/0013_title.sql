-- What a person is called at work, shown beside or in place of the name of
-- their level (design §10.2). Words only: no right hangs on it. Null: none.
alter table users add column title text;
alter table invitations add column title text;
