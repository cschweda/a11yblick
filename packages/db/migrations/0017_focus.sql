-- An element seen with and without the keyboard's focus (design §5.10):
-- what is known about the two pictures, which are files beside the page's.
alter table review_items add column focus text;
-- "none", "faint" or "clear": so the list can be narrowed.
alter table review_items add column focus_seen text;
