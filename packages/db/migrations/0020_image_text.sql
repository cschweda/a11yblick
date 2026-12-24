-- Images a screen reader cannot read (design §5.12). Counts only: no word
-- read in an image is stored.
-- JSON: { words, missing, pdf }, for an image a person is asked about.
alter table review_items add column image_text text;
-- Large images of the page that could not be read; null when the scan did not look.
alter table page_results add column images_unread integer;
-- How many pages had such an image when the score was settled; null when no scan had looked.
alter table score_history add column image_pages integer;
-- Where the element is in the page's picture, so that a reviewer can be shown
-- it there. JSON: { x, y, w, h }; null when it is not in the picture.
alter table review_items add column place text;
