-- The size of the picture kept of a large image the scanner could not read
-- (JSON: width and height). The picture itself is a file beside the page's.
alter table review_items add column picture text;
