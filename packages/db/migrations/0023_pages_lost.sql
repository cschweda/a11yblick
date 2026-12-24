-- How many times the scanner stopped while it was on this page (design §6.4).
-- A page that brings it down is given up after a few, not tried for ever.
alter table frontier add column lost integer not null default 0;
alter table spot_checks add column lost integer not null default 0;
