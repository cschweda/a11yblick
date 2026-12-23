-- What each engine said about an element: its rule, its answer and its reason
-- ("the background color could not be determined due to a gradient"). Shown
-- beside a result; the score never reads it. Many elements share one reason,
-- so each text is kept once.
create table engine_notes (
  id   integer primary key,
  body text not null unique                      -- JSON: [{ engine, rule, outcome, message }]
) strict;
alter table occurrences add column note_id integer references engine_notes(id);
alter table review_items add column note_id integer references engine_notes(id);
