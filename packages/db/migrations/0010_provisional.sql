-- A score over part of a site (design §7.3): some pages could not be read
-- and have no earlier result, so the figure covers only the pages that were
-- read. It is kept, and marked, so that it is never drawn or published as
-- the site's score.
alter table score_history add column provisional integer not null default 0;
alter table score_history add column pages_not_read integer not null default 0;
