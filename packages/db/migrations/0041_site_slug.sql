-- A site's short name, which stands in the address of its screens
-- (/sites/library/issues; design §11.2). It is only a way to call the site:
-- everything recorded belongs to its number, so it can be changed at any time.
-- Sites from before this have none until the app next starts (nameSites).
alter table sites add column slug text;
create unique index sites_slug on sites (slug);
