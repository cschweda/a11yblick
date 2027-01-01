-- What kind of thing a site is (design §11.2): a JSON list of names from
-- `siteTags` in a11yblick.config.ts. It sorts the Sites screen and nothing else.
alter table sites add column tags text not null default '[]';
