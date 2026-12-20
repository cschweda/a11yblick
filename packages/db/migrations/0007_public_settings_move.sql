-- The public summary's switch, contact and chosen sites now live in the
-- accounts database, which the worker cannot open (security audit of
-- December 20, 2026, finding 3). The worker writes this database, and it runs
-- untrusted pages: what an anonymous visitor is shown must not be decided here.
drop table instance_settings;
alter table sites drop column public;
