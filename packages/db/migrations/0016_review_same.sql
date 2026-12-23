-- One judgment for the same element on every page: finding the others by
-- check and place, without reading the site's whole list.
create index review_items_same on review_items(site_id, check_id, node_path);
