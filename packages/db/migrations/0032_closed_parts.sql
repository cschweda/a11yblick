-- A part of a page no engine can enter (design §5.16): a mark of what was in
-- it, never the contents. A pass is kept with the mark it was given for, and
-- falls when a completed scan finds another.
alter table review_items add column evidence text;
alter table review_items add column passed_evidence text;
