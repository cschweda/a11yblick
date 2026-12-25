-- A box the page opened in front of itself, with the rest switched off
-- (design §5.15). JSON: { behind, buttons, pressed }: how many elements
-- behind it were not fully tested, the names of its buttons (10 at most, with
-- personal data taken out), and the one that was pressed first. Null when
-- there was none, and for results kept before this.
alter table page_results add column pop_up text;
-- The name of the button to press first in such a box; null: press nothing.
alter table sites add column press_first text;
