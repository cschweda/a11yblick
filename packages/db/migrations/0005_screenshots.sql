-- A page's picture (design §5.6): one for each page, replaced whenever the
-- page is scanned again. The JPEG is a file beside the database; this is
-- what is known about it (when, from which scan, its size, where each
-- outlined element is).
alter table pages add column shot text;
