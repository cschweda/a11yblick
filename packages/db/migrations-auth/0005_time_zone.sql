-- The time zone a person reads times in. Null: the instance's own (TZ).
alter table users add column time_zone text;
