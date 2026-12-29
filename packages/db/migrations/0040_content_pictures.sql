-- An item on another service is for its author to verify (design §10.9): when
-- a person passed it on the author's word, who that was, the author's e-mail
-- address, and what the author confirmed.
alter table elsewhere add column verified_at text;
alter table elsewhere add column verified_by text;
alter table elsewhere add column verified_author text;
alter table elsewhere add column verified_said text;
-- Every item is opened once more, for its picture. What was found of it stays
-- until then, with its date.
update elsewhere set asked_at = null;
