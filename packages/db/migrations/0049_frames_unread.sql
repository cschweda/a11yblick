-- How many of the frames a visitor sees on the page gave the scanner no
-- content (design §5.2): a test that did not finish, like an image not read.
alter table page_results add column frames_unread integer;
