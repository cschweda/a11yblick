-- The size of the picture kept of a large image the scanner could not read
-- (JSON: width, height, and a mark of its content). The picture itself is a
-- file beside the page's, named after that mark.
alter table review_items add column picture text;
