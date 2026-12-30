-- Every grade a file has had (design §17.2), so that a file that was replaced
-- by a better one can be shown to have been. A row is added when the grade,
-- the score or the file itself is another than at the last grading.
create table file_grades (
  id          integer primary key,
  file_id     integer not null references files (id) on delete cascade,
  grade       text not null,
  score       integer not null,
  graded_at   text not null,
  report_url  text,
  -- the file as its server gave it then: another size or date is another file
  size        integer,
  modified_at text
);
create index file_grades_file on file_grades (file_id, id);
-- What is known today. Where the file has changed since, its size then is not known, only that it was another: -1.
insert into file_grades (file_id, grade, score, graded_at, report_url, size, modified_at)
  select id, grade, grade_score, graded_at, report_url, case when grade_stale = 1 then -1 else size end, modified_at from files where grade is not null;
