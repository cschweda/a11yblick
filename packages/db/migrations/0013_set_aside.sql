-- A page set aside by an admin (design §7.3): one that no scan has managed
-- to read, taken out of the count of the site's pages until someone puts it
-- back. Scans do not visit it. It is never passed off as read: the score
-- says how many pages are set aside wherever it appears.
alter table pages add column set_aside_at text;
alter table pages add column set_aside_by text;
alter table pages add column set_aside_reason text;
