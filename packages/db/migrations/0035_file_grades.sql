-- What a File Accessibility Audit instance said of a file (design §17.2).
-- Never in the score. Written by the web app alone.
alter table files add column grade text;
alter table files add column grade_score integer;
alter table files add column graded_at text;
alter table files add column report_url text;
-- the file has changed since it was graded
alter table files add column grade_stale integer not null default 0;
-- why there is no grade, in the File Auditor's words
alter table files add column not_graded text;
-- when to ask next; null: as soon as may be
alter table files add column grade_due_at text;
