-- Which results outside WCAG 2.1 A and AA a site shows (design §7.7): a JSON
-- list of "aaa" and "other" (WCAG 2.2, best practices). Both are always
-- recorded and never scored; none is shown unless the site asks for it.
alter table sites add column also_show text not null default '[]';
